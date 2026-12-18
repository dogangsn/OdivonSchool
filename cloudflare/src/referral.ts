/**
 * Arkadaşını davet et (davet linki ile üyelik ödülü).
 *
 *  - davetKodum: kullanıcının kişisel davet kodunu verir (yoksa üretir) ve
 *    davet istatistiklerini döner. Link: https://school.odivon.com/kayit?davet=KOD
 *  - davetKullan: davet linkiyle üye olan kişi e-postasını doğruladıktan sonra
 *    çağrılır; iki tarafa XP verir, davet edilene Pro deneme günleri, davet
 *    edene de basamak ödülleri (Pro gün + rozet) tanımlar.
 *
 * Ödüller yalnızca burada (sunucuda) yazılır: users/{uid} üzerindeki
 * referral* alanları, referrals/ ve referralCodes/ koleksiyonları istemciye
 * kapalıdır (firestore.rules). İstemci yalnızca kayıtta `pendingInvite`
 * alanına kodu yazar.
 *
 * Kötüye kullanıma karşı: e-postası doğrulanmış hesap şartı, hesap en fazla
 * CLAIM_WINDOW_DAYS gün önce açılmış olmalı, kişi başı tek davet (referrals/{uid}
 * yalnızca bir kez oluşur), kendini davet edemez, davet edene en fazla
 * MAX_REWARDED_INVITES davet için XP / gün yazılır, kullanıcı başı hız sınırı.
 *
 * Ödül tablosu istemcide de gösterilir: src/app/core/referral.ts ile aynı tutun.
 */
import type { Env } from './env';
import { HttpsError, type CallableRequest } from './callable';
import { Firestore, autoId, type Write } from './firestore';
import { STUDENT_EMAIL_DOMAIN } from './studentAccounts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Davet edilen (yeni üye) ne kazanır. */
export const INVITEE_XP = 100;
export const INVITEE_PRO_DAYS = 7;
/** Davet eden her başarılı davette ne kazanır. */
export const INVITER_XP = 250;
/** Bu sayıdan sonraki davetler sayılır ama ödül yazılmaz. */
export const MAX_REWARDED_INVITES = 50;
/** Davet ödülü yalnızca son 14 günde açılan hesaplar için. */
export const CLAIM_WINDOW_DAYS = 14;

/** Davet eden için basamak ödülleri (başarılı davet sayısına ulaşınca bir kez). */
export interface ReferralMilestone {
  count: number;
  proDays: number;
  badge?: string;
}
export const REFERRAL_MILESTONES: ReferralMilestone[] = [
  { count: 1, proDays: 0, badge: 'davetci' },
  { count: 3, proDays: 7 },
  { count: 5, proDays: 14, badge: 'elci' },
  { count: 10, proDays: 30, badge: 'buyukelci' },
];

/** Karışmayan harfler (0/O, 1/I/L yok). */
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

export function newReferralCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

export function normalizeCode(v: unknown): string {
  return typeof v === 'string' ? v.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) : '';
}

/** Herkese görünen ad: yalnızca ilk isim. */
export function publicName(displayName: unknown): string {
  const first = typeof displayName === 'string' ? displayName.trim().split(/\s+/)[0] ?? '' : '';
  return first.slice(0, 20) || 'Bir arkadaşın';
}

/**
 * `days` gün Pro: aboneliği sürüyorsa bitişini uzatır, yoksa Pro deneme başlatır.
 * Dönen alanlar users/{uid} üzerine merge edilir.
 */
export function proDaysUpdate(user: Record<string, any>, days: number, now: number): Record<string, unknown> {
  const status = user.subscriptionStatus;
  const exp = typeof user.subscriptionExpiresAt === 'number' ? user.subscriptionExpiresAt : 0;
  if ((status === 'active' || status === 'trial') && exp > now) {
    return { subscriptionExpiresAt: exp + days * DAY_MS };
  }
  return {
    subscriptionStatus: 'trial',
    subscriptionPlan: 'pro',
    subscriptionSource: 'referral',
    subscriptionStartedAt: now,
    subscriptionExpiresAt: now + days * DAY_MS,
  };
}

/** Davet eden, `count`. başarılı davetinde hangi basamağa ulaştı (yoksa null). */
export function milestoneAt(count: number): ReferralMilestone | null {
  return REFERRAL_MILESTONES.find((m) => m.count === count) ?? null;
}

async function limit(env: Env, uid: string) {
  if (!env.TEACHER_LIMITER) return;
  const { success } = await env.TEACHER_LIMITER.limit({ key: `davet:${uid}` });
  if (!success) throw new HttpsError('resource-exhausted', 'Çok sık denendi. Bir dakika sonra tekrar dene.');
}

function stats(user: Record<string, any>, code: string) {
  return {
    code,
    count: Number(user.referralCount ?? 0),
    xp: Number(user.referralXp ?? 0),
    proDays: Number(user.referralProDays ?? 0),
  };
}

/** Kişisel davet kodu + istatistikler. */
export async function davetKodum(req: CallableRequest, env: Env) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Önce giriş yapmalısın.');
  const uid = req.auth.uid;
  const db = new Firestore(env);
  for (let attempt = 0; attempt < 5; attempt++) {
    const snap = await db.get(`users/${uid}`);
    if (!snap.exists) throw new HttpsError('failed-precondition', 'Profilin henüz hazır değil.');
    const existing = normalizeCode(snap.data.referralCode);
    if (CODE_RE.test(existing)) return stats(snap.data, existing);
    const code = newReferralCode();
    const ok = await db.commit([
      { set: `referralCodes/${code}`, ifUpdateTime: null, data: { uid, name: publicName(snap.data.displayName), createdAt: Date.now() } },
      { merge: `users/${uid}`, ifUpdateTime: snap.updateTime, data: { referralCode: code } },
    ]);
    if (ok) return stats(snap.data, code);
  }
  throw new HttpsError('unavailable', 'Davet kodu oluşturulamadı, tekrar dene.');
}

export interface ClaimResult {
  status: 'ok' | 'already' | 'none';
  xp?: number;
  proDays?: number;
  inviterName?: string;
}

/** Davet linkiyle üye olanın ödülünü (ve davet edenin ödülünü) yazar. */
export async function davetKullan(req: CallableRequest, env: Env): Promise<ClaimResult> {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Önce giriş yapmalısın.');
  const uid = req.auth.uid;
  const email = String(req.auth.email ?? '').toLowerCase();
  if (email.endsWith(`@${STUDENT_EMAIL_DOMAIN}`)) {
    throw new HttpsError('failed-precondition', 'Öğretmenin açtığı hesaplar davet ödülü alamaz.');
  }
  await limit(env, uid);
  const db = new Firestore(env);

  for (let attempt = 0; attempt < 4; attempt++) {
    const now = Date.now();
    const meSnap = await db.get(`users/${uid}`);
    if (!meSnap.exists) throw new HttpsError('failed-precondition', 'Profilin henüz hazır değil.');
    const me = meSnap.data;
    if (me.referredBy) return { status: 'already' };
    if (req.auth.email_verified !== true && me.emailConfirmed !== true) {
      throw new HttpsError('failed-precondition', 'Önce e-posta adresini doğrulamalısın.');
    }
    const code = normalizeCode(req.data?.code) || normalizeCode(me.pendingInvite);
    if (!code) return { status: 'none' };
    if (!CODE_RE.test(code)) throw new HttpsError('invalid-argument', 'Davet kodu geçersiz.');

    const codeSnap = await db.get(`referralCodes/${code}`);
    if (!codeSnap.exists) throw new HttpsError('not-found', 'Bu davet kodu bulunamadı.');
    const inviterUid = String(codeSnap.data.uid ?? '');
    if (!inviterUid || inviterUid === uid) throw new HttpsError('invalid-argument', 'Kendi davet kodunu kullanamazsın.');
    if (typeof me.createdAt === 'number' && me.createdAt < now - CLAIM_WINDOW_DAYS * DAY_MS) {
      throw new HttpsError('failed-precondition', 'Davet ödülü yalnızca yeni açılan hesaplar içindir.');
    }
    const invSnap = await db.get(`users/${inviterUid}`);
    if (!invSnap.exists) throw new HttpsError('not-found', 'Davet eden hesap bulunamadı.');
    const inv = invSnap.data;

    const count = Number(inv.referralCount ?? 0) + 1;
    const rewarded = count <= MAX_REWARDED_INVITES;
    const inviterXp = rewarded ? INVITER_XP : 0;
    const milestone = rewarded ? milestoneAt(count) : null;
    const inviterDays = milestone?.proDays ?? 0;
    const inviterName = publicName(inv.displayName);
    const meName = publicName(me.displayName);

    const meUpdate: Record<string, unknown> = {
      xp: Number(me.xp ?? 0) + INVITEE_XP,
      referredBy: inviterUid,
      referredCode: code,
      pendingInvite: null,
      ...proDaysUpdate(me, INVITEE_PRO_DAYS, now),
    };
    const invUpdate: Record<string, unknown> = {
      xp: Number(inv.xp ?? 0) + inviterXp,
      referralCount: count,
      referralXp: Number(inv.referralXp ?? 0) + inviterXp,
      referralProDays: Number(inv.referralProDays ?? 0) + inviterDays,
      lastReferralAt: now,
    };
    if (inviterDays > 0) Object.assign(invUpdate, proDaysUpdate(inv, inviterDays, now));
    const badges: string[] = Array.isArray(inv.badges) ? inv.badges : [];
    if (milestone?.badge && !badges.includes(milestone.badge)) invUpdate.badges = [...badges, milestone.badge];

    const endText = (u: Record<string, unknown>) =>
      new Date(Number(u.subscriptionExpiresAt)).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });
    const writes: Write[] = [
      {
        set: `referrals/${uid}`,
        ifUpdateTime: null,
        data: {
          inviterUid,
          inviteeUid: uid,
          inviteeName: meName,
          inviterName,
          code,
          inviterXp,
          inviteeXp: INVITEE_XP,
          inviterProDays: inviterDays,
          inviteeProDays: INVITEE_PRO_DAYS,
          createdAt: now,
        },
      },
      { merge: `users/${uid}`, ifUpdateTime: meSnap.updateTime, data: meUpdate },
      { merge: `users/${inviterUid}`, ifUpdateTime: invSnap.updateTime, data: invUpdate },
      {
        set: `subscriptionEvents/${autoId()}`,
        data: {
          uid,
          email: String(me.email ?? ''),
          type: 'trial',
          summary: `Davet ödülü: ${INVITEE_PRO_DAYS} gün Pro (davet eden ${inviterName}) → bitiş ${endText({ ...me, ...meUpdate })}`,
          byUid: 'referral',
          byName: 'Davet',
          at: now,
        },
      },
    ];
    if (inviterDays > 0) {
      writes.push({
        set: `subscriptionEvents/${autoId()}`,
        data: {
          uid: inviterUid,
          email: String(inv.email ?? ''),
          type: 'extend',
          summary: `Davet basamağı (${count} arkadaş): ${inviterDays} gün Pro → bitiş ${endText({ ...inv, ...invUpdate })}`,
          byUid: 'referral',
          byName: 'Davet',
          at: now,
        },
      });
    }
    const ok = await db.commit(writes);
    if (ok) return { status: 'ok', xp: INVITEE_XP, proDays: INVITEE_PRO_DAYS, inviterName };
    // Biri belgeyi değiştirdi (ya da bu davet zaten yazıldı): yeniden oku.
    const done = await db.get(`referrals/${uid}`);
    if (done.exists) return { status: 'already' };
  }
  throw new HttpsError('unavailable', 'Davet ödülü şu an yazılamadı, birazdan tekrar denenecek.');
}
