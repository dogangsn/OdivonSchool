/**
 * PayTR iFrame API on the Worker (was functions/src/paytr.ts).
 *
 * POST /api/paytrStart     callable: signed-in user picks a plan; price comes
 *                          from the server table, payments/{merchantOid} is
 *                          written and a PayTR iframe token is returned.
 * POST /api/paytrCallback  PayTR "Bildirim URL": hash-verified, idempotent;
 *                          on success users/{uid} gets the subscription fields.
 *
 * Secrets: PAYTR_MERCHANT_ID / _KEY / _SALT (wrangler secret put or CI).
 * PAYTR_TEST_MODE var in wrangler.jsonc: '1' while testing, '0' when live.
 */
import type { Env } from './env';
import { HttpsError, type CallableRequest } from './callable';
import { Firestore, autoId } from './firestore';
import {
  PRICES,
  basketFor,
  callbackHash,
  evaluateCouponKurus,
  installmentFields,
  isPaidPlan,
  isPeriod,
  makeMerchantOid,
  newExpiry,
  normalizeCouponCode,
  priceKurus,
  safeEqual,
  tokenHash,
  type CouponDoc,
} from '../../functions/src/paytrLogic';

const GET_TOKEN_URL = 'https://www.paytr.com/odeme/api/get-token';

function cleanText(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function merchant(env: Env) {
  const id = env.PAYTR_MERCHANT_ID ?? '';
  const key = env.PAYTR_MERCHANT_KEY ?? '';
  const salt = env.PAYTR_MERCHANT_SALT ?? '';
  return id && key && salt ? { id, key, salt } : null;
}

export async function paytrStart({ data, auth, request }: CallableRequest, env: Env) {
  const uid = auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Ödeme için giriş yapmalısın.');
  const m = merchant(env);
  if (!m || !env.FIREBASE_SERVICE_ACCOUNT) {
    throw new HttpsError('failed-precondition', 'PayTR mağaza bilgileri henüz girilmedi.');
  }

  const { plan, period, phone, address, couponCode } = (data ?? {}) as Record<string, unknown>;
  if (!isPaidPlan(plan) || !isPeriod(period)) throw new HttpsError('invalid-argument', 'Geçersiz paket.');
  const phoneClean = cleanText(phone, 20).replace(/[^\d+]/g, '');
  if (phoneClean.replace(/\D/g, '').length < 10) {
    throw new HttpsError('invalid-argument', 'Lütfen geçerli bir telefon numarası gir.');
  }

  const db = new Firestore(env);
  const user = (await db.get(`users/${uid}`)).data;
  const email: string = (user.email as string) || auth.email || '';
  if (!email || !email.includes('@')) {
    throw new HttpsError('failed-precondition', 'Ödeme için hesabında geçerli bir e-posta adresi olmalı.');
  }
  if (user.suspended) throw new HttpsError('permission-denied', 'Hesabın askıya alınmış.');

  const baseKurus = priceKurus(plan, period);
  let finalKurus = baseKurus;
  let appliedCoupon = '';
  let discountTl = 0;
  const code = normalizeCouponCode(couponCode);
  if (code) {
    const cSnap = await db.get(`coupons/${code}`);
    const evaluated = cSnap.exists ? evaluateCouponKurus(baseKurus, plan, cSnap.data as CouponDoc) : null;
    if (!evaluated) {
      throw new HttpsError('invalid-argument', 'İndirim kodu geçersiz veya süresi dolmuş.');
    }
    finalKurus = evaluated.finalKurus;
    discountTl = evaluated.discountKurus / 100;
    appliedCoupon = code;
  }

  const ip = (request.headers.get('CF-Connecting-IP') ?? '127.0.0.1').replace(/^::ffff:/, '').slice(0, 39);
  const inst = installmentFields(period);
  const fields = {
    merchant_id: m.id,
    user_ip: ip,
    merchant_oid: makeMerchantOid(),
    email: email.slice(0, 100),
    payment_amount: String(finalKurus),
    user_basket: basketFor(plan, period, finalKurus / 100),
    no_installment: inst.no_installment,
    max_installment: inst.max_installment,
    currency: 'TL',
    test_mode: env.PAYTR_TEST_MODE === '0' ? '0' : '1',
  };
  const appUrl = env.APP_URL.replace(/\/$/, '');
  const body = new URLSearchParams({
    ...fields,
    paytr_token: tokenHash(fields, m.key, m.salt),
    debug_on: fields.test_mode,
    user_name: (cleanText(user.displayName, 60) || email).slice(0, 60),
    user_address: cleanText(address, 400) || 'Türkiye',
    user_phone: phoneClean,
    merchant_ok_url: `${appUrl}/odeme/sonuc?durum=basarili`,
    merchant_fail_url: `${appUrl}/odeme/sonuc?durum=basarisiz`,
    timeout_limit: '30',
    lang: 'tr',
  });

  const payPath = `payments/${fields.merchant_oid}`;
  const payment = {
    uid,
    email,
    plan,
    period,
    amount: finalKurus / 100,
    expectedKurus: finalKurus,
    couponCode: appliedCoupon,
    discountTl,
    currency: 'TRY',
    provider: 'paytr',
    status: 'pending',
    testMode: fields.test_mode === '1',
    createdAt: Date.now(),
  };
  await db.commit([{ set: payPath, data: payment }]);

  const res = await fetch(GET_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const json = (await res.json().catch(() => ({}))) as { status?: string; token?: string; reason?: string };
  if (json.status !== 'success' || !json.token) {
    console.error('PayTR get-token failed', res.status, json.reason);
    await db.commit([{ merge: payPath, data: { status: 'failed', failedReason: json.reason ?? 'token' } }]);
    throw new HttpsError('unavailable', `Ödeme sayfası açılamadı: ${json.reason ?? 'PayTR yanıt vermedi'}`);
  }
  return { token: json.token, merchantOid: fields.merchant_oid };
}

function text(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

export async function paytrCallback(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return text('POST', 405);
  const m = merchant(env);
  if (!m) return text('PAYTR notification failed: not configured', 503);

  const form = await request.formData().catch(() => null);
  const b: Record<string, string> = {};
  form?.forEach((v, k) => {
    if (typeof v === 'string') b[k] = v;
  });
  const oid = b.merchant_oid ?? '';
  const status = b.status ?? '';
  const totalAmount = b.total_amount ?? '';
  const expected = callbackHash({ merchant_oid: oid, status, total_amount: totalAmount }, m.key, m.salt);
  if (!oid || !safeEqual(b.hash ?? '', expected)) {
    console.warn('PayTR callback with bad hash', oid);
    return text('PAYTR notification failed: bad hash', 400);
  }

  const db = new Firestore(env);
  const payPath = `payments/${oid}`;
  // Read-check-write with updateTime preconditions; retry if a duplicate
  // notification raced us (PayTR may send the same notification twice).
  for (let attempt = 0; attempt < 5; attempt++) {
    const paySnap = await db.get(payPath);
    if (!paySnap.exists) {
      console.error('PayTR callback for unknown order', oid);
      return text('OK');
    }
    const pay = paySnap.data;
    if (pay.status === 'success' || pay.status === 'failed_final') return text('OK');

    const now = Date.now();
    if (status !== 'success') {
      const ok = await db.commit([
        {
          merge: payPath,
          ifUpdateTime: paySnap.updateTime,
          data: {
            status: 'failed_final',
            failedReasonCode: b.failed_reason_code ?? '',
            failedReason: (b.failed_reason_msg ?? '').slice(0, 300),
            updatedAt: now,
          },
        },
      ]);
      if (ok) return text('OK');
      continue;
    }

    const plan = pay.plan;
    const period = pay.period;
    if (!isPaidPlan(plan) || !isPeriod(period)) {
      console.error('PayTR payment doc has bad plan', oid);
      return text('OK');
    }
    const expectedKurus = typeof pay.expectedKurus === 'number' && pay.expectedKurus >= 100 ? pay.expectedKurus : priceKurus(plan, period);
    const paid = Number(totalAmount);
    if (!Number.isFinite(paid) || paid < expectedKurus) {
      console.error('PayTR paid amount lower than price', oid, paid);
      const ok = await db.commit([
        { merge: payPath, ifUpdateTime: paySnap.updateTime, data: { status: 'amount_mismatch', totalAmount: Number.isFinite(paid) ? paid : 0, updatedAt: now } },
      ]);
      if (ok) return text('OK');
      continue;
    }

    const userPath = `users/${pay.uid}`;
    const userSnap = await db.get(userPath);
    const user = userSnap.data;
    const expiresAt = newExpiry(user, period, now);
    const keepStart = user.subscriptionStatus === 'active' && (user.subscriptionExpiresAt ?? 0) > now;
    const endText = new Date(expiresAt).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });

    const ok = await db.commit([
      {
        merge: payPath,
        ifUpdateTime: paySnap.updateTime,
        data: {
          status: 'success',
          totalAmount: Number(totalAmount) / 100,
          paymentType: b.payment_type ?? '',
          paidAt: now,
          expiresAt,
          updatedAt: now,
        },
      },
      {
        merge: userPath,
        // Also guard the user doc so a parallel renewal cannot be lost.
        ifUpdateTime: userSnap.updateTime,
        data: {
          subscriptionStatus: 'active',
          subscriptionPlan: plan,
          subscriptionPeriod: period,
          subscriptionSource: 'paytr',
          subscriptionId: oid,
          subscriptionExpiresAt: expiresAt,
          subscriptionStartedAt: keepStart ? (user.subscriptionStartedAt ?? now) : now,
        },
      },
      {
        set: `subscriptionEvents/${autoId()}`,
        data: {
          uid: pay.uid,
          email: pay.email ?? '',
          type: 'plan',
          summary: `PayTR ödemesi: ${PRICES[plan].label} ${period === 'yearly' ? 'yıllık' : 'aylık'} ₺${pay.amount}${pay.testMode ? ' (test)' : ''} → bitiş ${endText}`.slice(0, 300),
          byUid: 'paytr',
          byName: 'PayTR',
          at: now,
        },
      },
    ]);
    if (ok) return text('OK');
  }
  // PayTR retries until it gets "OK".
  return text('PAYTR notification failed: busy', 503);
}
