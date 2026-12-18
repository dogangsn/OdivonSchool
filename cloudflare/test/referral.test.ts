// Davet linki ödülü: kod üretme, ödül yazma, kötüye kullanım kontrolleri (sahte Firestore).
import { davetKodum, davetKullan, proDaysUpdate, milestoneAt, INVITEE_XP, INVITER_XP, INVITEE_PRO_DAYS, CODE_RE } from '../src/referral';
import { toFields, fromFields } from '../src/firestore';
import { generateKeyPairSync } from 'node:crypto';
import assert from 'node:assert';

const DAY = 86400000;
const { privateKey: saPem } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const env: any = { FIREBASE_PROJECT_ID: 'p', FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'sa@x', private_key: saPem }) };
const now = Date.now();
const docs: Record<string, any> = {
  'users/A': { displayName: 'Ayşe Kaya', email: 'a@x.com', xp: 40, badges: ['ilk-adim'], subscriptionStatus: 'none', createdAt: now - 100 * DAY },
  'users/B': { displayName: 'Bora', email: 'b@x.com', xp: 0, subscriptionStatus: 'none', createdAt: now - DAY, pendingInvite: '' },
  'users/C': { displayName: 'Cem', email: 'c@x.com', xp: 0, subscriptionStatus: 'none', createdAt: now - 30 * DAY },
};
const versions: Record<string, number> = {};
const ver = (p: string) => `2026-01-01T00:00:${String(versions[p] ?? 0).padStart(2, '0')}Z`;

(globalThis as any).fetch = async (url: string, init: any = {}) => {
  url = String(url);
  if (url.includes('oauth2')) return Response.json({ access_token: 'AT', expires_in: 3600 });
  if (url.includes('firestore.googleapis.com')) {
    if (url.endsWith(':commit')) {
      const writes = JSON.parse(init.body).writes;
      for (const w of writes) {
        const p = w.update.name.split('/documents/')[1];
        if (w.currentDocument?.exists === false && docs[p]) return new Response('FAILED_PRECONDITION', { status: 400 });
        if (w.currentDocument?.updateTime && w.currentDocument.updateTime !== ver(p)) return new Response('FAILED_PRECONDITION', { status: 400 });
      }
      for (const w of writes) {
        const p = w.update.name.split('/documents/')[1];
        const data = fromFields(w.update.fields ?? {});
        docs[p] = w.updateMask ? { ...(docs[p] ?? {}), ...data } : data;
        versions[p] = (versions[p] ?? 0) + 1;
      }
      return Response.json({});
    }
    const path = url.split('/documents/')[1];
    const d = docs[path];
    return d ? Response.json({ fields: toFields(d), updateTime: ver(path) }) : new Response('', { status: 404 });
  }
  return new Response('', { status: 404 });
};
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e: any) { return e.code ?? e.message; } };
const req = (data: any, uid: string | null, extra: any = { email_verified: true }) =>
  ({ data, auth: uid ? { uid, email: `${uid.toLowerCase()}@x.com`, ...extra } : null, request: new Request('https://x') }) as any;

// --- saf fonksiyonlar
assert.deepEqual(proDaysUpdate({ subscriptionStatus: 'active', subscriptionExpiresAt: now + DAY }, 7, now), { subscriptionExpiresAt: now + 8 * DAY });
const fresh = proDaysUpdate({ subscriptionStatus: 'expired', subscriptionExpiresAt: now - DAY }, 7, now);
assert.equal(fresh.subscriptionStatus, 'trial');
assert.equal(fresh.subscriptionPlan, 'pro');
assert.equal(fresh.subscriptionExpiresAt, now + 7 * DAY);
assert.equal(milestoneAt(3)?.proDays, 7);
assert.equal(milestoneAt(4), null);

// --- kod
assert.equal(await code(davetKodum(req(null, null), env)), 'unauthenticated');
const k1 = await davetKodum(req(null, 'A'), env);
assert.match(k1.code, CODE_RE);
assert.equal(docs[`referralCodes/${k1.code}`].uid, 'A');
assert.equal(docs[`referralCodes/${k1.code}`].name, 'Ayşe');
const k2 = await davetKodum(req(null, 'A'), env);
assert.equal(k2.code, k1.code, 'aynı kod tekrar döner');

// --- kullanma: kontroller
assert.equal(await code(davetKullan(req({ code: k1.code }, 'B', { email_verified: false }), env)), 'failed-precondition');
assert.equal(await code(davetKullan(req({ code: k1.code }, 'A'), env)), 'invalid-argument', 'kendini davet edemez');
assert.equal(await code(davetKullan(req({ code: 'ZZZZZZ' }, 'B'), env)), 'not-found');
assert.equal(await code(davetKullan(req({ code: k1.code }, 'C'), env)), 'failed-precondition', 'eski hesap');
assert.equal((await davetKullan(req({}, 'B'), env)).status, 'none');
assert.equal(await code(davetKullan({ data: { code: k1.code }, auth: { uid: 'S', email: 's@ogrenci.odivonschool.firebaseapp.com', email_verified: true }, request: new Request('https://x') } as any, env)), 'failed-precondition');

// --- kullanma: kayıttaki pendingInvite ile
docs['users/B'].pendingInvite = k1.code.toLowerCase();
const r = await davetKullan(req({}, 'B'), env);
assert.equal(r.status, 'ok');
assert.equal(r.inviterName, 'Ayşe');
assert.equal(docs['users/B'].xp, INVITEE_XP);
assert.equal(docs['users/B'].referredBy, 'A');
assert.equal(docs['users/B'].pendingInvite, null);
assert.equal(docs['users/B'].subscriptionStatus, 'trial');
assert.ok(Math.abs(docs['users/B'].subscriptionExpiresAt - (now + INVITEE_PRO_DAYS * DAY)) < 5000);
assert.equal(docs['users/A'].xp, 40 + INVITER_XP);
assert.equal(docs['users/A'].referralCount, 1);
assert.deepEqual(docs['users/A'].badges, ['ilk-adim', 'davetci']);
assert.equal(docs['users/A'].subscriptionStatus, 'none', '1. davette Pro gün yok');
assert.equal(docs['referrals/B'].inviterUid, 'A');

// --- ikinci kez: ödül tekrar yazılmaz
assert.equal((await davetKullan(req({ code: k1.code }, 'B'), env)).status, 'already');
assert.equal(docs['users/A'].referralCount, 1);

// --- 3. davet: davet edene 7 gün Pro
for (const id of ['D', 'E']) {
  docs[`users/${id}`] = { displayName: id, email: `${id}@x.com`, xp: 0, subscriptionStatus: 'none', createdAt: now };
  assert.equal((await davetKullan(req({ code: k1.code }, id), env)).status, 'ok');
}
assert.equal(docs['users/A'].referralCount, 3);
assert.equal(docs['users/A'].referralProDays, 7);
assert.equal(docs['users/A'].subscriptionStatus, 'trial');
assert.equal(docs['users/A'].xp, 40 + 3 * INVITER_XP);
assert.ok(Object.keys(docs).some((p) => p.startsWith('subscriptionEvents/') && docs[p].uid === 'A'));

console.log('referral tests passed');
