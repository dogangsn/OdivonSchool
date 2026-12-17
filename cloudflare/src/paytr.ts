/**
 * PayTR iFrame API on the Worker. The PayTR store (merchant keys, TEST/CANLI)
 * lives only in OdivonMainApi (mainapi.odivon.com); this Worker never sees the keys.
 *
 * POST /api/paytrStart   callable: signed-in user picks a plan; price comes from the
 *                        server table, payments/{merchantOid} is written, MainApi
 *                        (/api/v1/school-payments/paytr-token) returns the iframe token.
 * POST /api/paytrResult  MainApi forwards PayTR's hash-verified notification here
 *                        (header x-odivon-school-key); idempotent; on success
 *                        users/{uid} gets the subscription fields. Answers "OK".
 *
 * Secret MAINAPI_SCHOOL_KEY = MainApi's SCHOOL_PAYMENT_KEY. Var MAINAPI_URL.
 * PayTR Bildirim URL stays MainApi's: https://mainapi.odivon.com/api/v1/payments/callback/paytr
 */
import type { Env } from './env';
import { HttpsError, type CallableRequest } from './callable';
import { Firestore, autoId } from './firestore';
import {
  PRICES,
  basketFor,
  evaluateCouponKurus,
  installmentFields,
  isPaidPlan,
  isPeriod,
  makeMerchantOid,
  newExpiry,
  normalizeCouponCode,
  priceKurus,
  safeEqual,
  type CouponDoc,
} from '../../functions/src/paytrLogic';

export const SCHOOL_KEY_HEADER = 'x-odivon-school-key';

function cleanText(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function mainApi(env: Env) {
  const url = (env.MAINAPI_URL || 'https://mainapi.odivon.com').replace(/\/+$/, '');
  const key = env.MAINAPI_SCHOOL_KEY ?? '';
  return key.length >= 32 ? { url, key } : null;
}

export async function paytrStart({ data, auth, request }: CallableRequest, env: Env) {
  const uid = auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Ödeme için giriş yapmalısın.');
  const api = mainApi(env);
  if (!api || !env.FIREBASE_SERVICE_ACCOUNT) {
    throw new HttpsError('failed-precondition', 'Ödeme bağlantısı henüz ayarlanmadı (MAINAPI_SCHOOL_KEY).');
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
  const merchantOid = makeMerchantOid();
  const appUrl = env.APP_URL.replace(/\/$/, '');
  const body = {
    merchant_oid: merchantOid,
    email: email.slice(0, 100),
    payment_amount: String(finalKurus),
    user_basket: basketFor(plan, period, finalKurus / 100),
    ...inst,
    user_ip: ip,
    user_name: (cleanText(user.displayName, 60) || email).slice(0, 60),
    user_address: cleanText(address, 400) || 'Türkiye',
    user_phone: phoneClean,
    merchant_ok_url: `${appUrl}/odeme/sonuc?durum=basarili`,
    merchant_fail_url: `${appUrl}/odeme/sonuc?durum=basarisiz`,
  };

  const payPath = `payments/${merchantOid}`;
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
    createdAt: Date.now(),
  };
  await db.commit([{ set: payPath, data: payment }]);

  let res: Response | null = null;
  try {
    res = await fetch(`${api.url}/api/v1/school-payments/paytr-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [SCHOOL_KEY_HEADER]: api.key },
      body: JSON.stringify(body),
    });
  } catch (e) {
    console.error('MainApi unreachable', e);
  }
  // MainApi wraps answers as { success, data } (errors: { success: false, error: { message } }).
  const json = (res ? await res.json().catch(() => ({})) : {}) as {
    data?: { token?: string; testMode?: boolean };
    token?: string;
    testMode?: boolean;
    error?: { message?: string };
  };
  const out = json.data ?? json;
  if (!res?.ok || !out.token) {
    const reason = json.error?.message ?? (res ? `HTTP ${res.status}` : 'bağlantı yok');
    console.error('MainApi paytr-token failed', reason);
    await db.commit([{ merge: payPath, data: { status: 'failed', failedReason: reason.slice(0, 300) } }]);
    throw new HttpsError('unavailable', `Ödeme sayfası açılamadı: ${reason}`);
  }
  await db.commit([{ merge: payPath, data: { testMode: out.testMode !== false } }]);
  return { token: out.token, merchantOid };
}

function text(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

export async function paytrResult(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return text('POST', 405);
  const api = mainApi(env);
  if (!api) return text('PAYTR result failed: not configured', 503);
  if (!safeEqual(request.headers.get(SCHOOL_KEY_HEADER) ?? '', api.key)) return text('PAYTR result failed: bad key', 401);

  const form = await request.formData().catch(() => null);
  const b: Record<string, string> = {};
  form?.forEach((v, k) => {
    if (typeof v === 'string') b[k] = v;
  });
  const oid = b.merchant_oid ?? '';
  const status = b.status ?? '';
  const totalAmount = b.total_amount ?? '';
  if (!/^OS\d{10,16}[A-Z0-9]{6}$/.test(oid)) return text('PAYTR result failed: bad order', 400);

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
