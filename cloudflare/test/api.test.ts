// Uçtan uca: ID token doğrulama + PayTR başlat/bildirim akışı (fetch taklit edilir).
// npm test: esbuild ile paketlenir ve node ile çalıştırılır.
import { verifyIdToken } from '../src/auth';
import { paytrResult, paytrStart } from '../src/paytr';
import { bytesToB64url, strToB64url } from '../src/base64';
import { generateKeyPairSync } from 'node:crypto';
import assert from 'node:assert';

const kp = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: 'SHA-256' }, true, ['sign','verify'])) as CryptoKeyPair;
const jwk: any = await crypto.subtle.exportKey('jwk', kp.publicKey); jwk.kid = 'k1';
const { privateKey: saPem } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });

const docs: Record<string, any> = { 'users/u1': { fields: { email: { stringValue: 'a@b.com' }, subscriptionStatus: { stringValue: 'free' } }, updateTime: 't1' } };
const commits: any[] = [];
const tokenCalls: any[] = [];
const KEY = 'k'.repeat(40);
(globalThis as any).fetch = async (url: string, init: any = {}) => {
  url = String(url);
  if (url.includes('jwk')) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { 'cache-control': 'max-age=100' } });
  if (url.includes('oauth2')) return Response.json({ access_token: 'AT', expires_in: 3600 });
  if (url.includes('/school-payments/paytr-token')) {
    tokenCalls.push({ key: init.headers['x-odivon-school-key'], body: JSON.parse(init.body) });
    return Response.json({ success: true, data: { token: 'TOK', testMode: true } });
  }
  if (url.endsWith(':commit')) {
    const body = JSON.parse(init.body); commits.push(body);
    for (const w of body.writes) { const p = w.update.name.split('/documents/')[1]; docs[p] = { fields: { ...(docs[p]?.fields ?? {}), ...w.update.fields }, updateTime: 't' + commits.length }; }
    return Response.json({});
  }
  const p = url.split('/documents/')[1];
  if (docs[p]) return Response.json(docs[p]);
  return new Response('', { status: 404 });
};

async function token(claims: any) {
  const h = strToB64url(JSON.stringify({ alg: 'RS256', kid: 'k1' })); const c = strToB64url(JSON.stringify(claims));
  const s = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(`${h}.${c}`));
  return `${h}.${c}.${bytesToB64url(s)}`;
}
const now = Math.floor(Date.now()/1000);
const good = { aud: 'p', iss: 'https://securetoken.google.com/p', sub: 'u1', exp: now+3600, iat: now, auth_time: now, email: 'a@b.com' };
assert.equal((await verifyIdToken(await token(good), 'p'))?.uid, 'u1');
assert.equal(await verifyIdToken(await token({ ...good, aud: 'x' }), 'p'), null);
assert.equal(await verifyIdToken(await token({ ...good, exp: now-3600 }), 'p'), null);
const t = await token(good); assert.equal(await verifyIdToken(t.slice(0,-4)+'AAAA', 'p'), null);

const env: any = { FIREBASE_PROJECT_ID: 'p', APP_URL: 'https://x', MAINAPI_URL: 'https://api', MAINAPI_SCHOOL_KEY: KEY, FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'sa@x', private_key: saPem }) };
const r: any = await paytrStart({ data: { plan: 'pro', period: 'monthly', phone: '05551112233' }, auth: { uid: 'u1' }, request: new Request('https://x', { headers: { 'CF-Connecting-IP': '1.2.3.4' } }) }, env);
assert.equal(r.token, 'TOK');
assert.equal(tokenCalls[0].key, KEY);
assert.equal(tokenCalls[0].body.payment_amount, '9900');
assert.equal(tokenCalls[0].body.merchant_ok_url, 'https://x/odeme/sonuc?durum=basarili');
const oid = r.merchantOid;
assert.equal(docs[`payments/${oid}`].fields.status.stringValue, 'pending');
const result = (fields: Record<string, string>, key = KEY) => paytrResult(new Request('https://x/api/paytrResult', { method: 'POST', headers: { 'x-odivon-school-key': key }, body: new URLSearchParams(fields) }), env);
const send = (status: string, amt = '9900') => result({ merchant_oid: oid, status, total_amount: amt, payment_amount: amt });
const res = await send('success'); assert.equal(await res.text(), 'OK');
const u = docs['users/u1'].fields;
assert.equal(u.subscriptionStatus.stringValue, 'active'); assert.equal(u.subscriptionPlan.stringValue, 'pro'); assert.equal(u.email.stringValue, 'a@b.com');
assert.equal(docs[`payments/${oid}`].fields.status.stringValue, 'success');
const n = commits.length; assert.equal(await (await send('success')).text(), 'OK'); assert.equal(commits.length, n, 'idempotent');
const bad = await result({ merchant_oid: oid, status: 'success', total_amount: '1' }, 'x'.repeat(40));
assert.equal(bad.status, 401);

// Eksik veya sayısal olmayan tutar (geçerli hash ile bile) aboneliği açmamalı.
docs['users/u2'] = { fields: { email: { stringValue: 'b@b.com' }, subscriptionStatus: { stringValue: 'free' } }, updateTime: 't1' };
const r2: any = await paytrStart({ data: { plan: 'pro', period: 'monthly', phone: '05551112233' }, auth: { uid: 'u2' }, request: new Request('https://x', { headers: { 'CF-Connecting-IP': '1.2.3.4' } }) }, env);
const badAmtRes = await result({
    merchant_oid: r2.merchantOid,
    status: 'success',
    total_amount: 'not-a-number',
    payment_amount: '9900',
});
assert.equal(await badAmtRes.text(), 'OK');
assert.equal(docs[`payments/${r2.merchantOid}`].fields.status.stringValue, 'amount_mismatch');
assert.equal(docs['users/u2'].fields.subscriptionStatus.stringValue, 'free');

// Kupon kodu: %20 indirimli yıllık Pro (790 TL -> 632 TL = 63200 kuruş).
docs['coupons/OKUL20'] = { fields: { active: { booleanValue: true }, percentOff: { integerValue: '20' } }, updateTime: 't1' };
const r3: any = await paytrStart({
  data: { plan: 'pro', period: 'yearly', phone: '05551112233', couponCode: 'okul20' },
  auth: { uid: 'u2' },
  request: new Request('https://x', { headers: { 'CF-Connecting-IP': '1.2.3.4' } }),
}, env);
assert.equal(docs[`payments/${r3.merchantOid}`].fields.expectedKurus.integerValue, '63200');
const okCouponRes = await result({
    merchant_oid: r3.merchantOid,
    status: 'success',
    total_amount: '63200',
});
assert.equal(await okCouponRes.text(), 'OK');
assert.equal(docs['users/u2'].fields.subscriptionStatus.stringValue, 'active');

console.log('ALL OK', JSON.stringify(commits[1].writes.map((w: any) => [w.update.name.split('/documents/')[1], w.updateMask, w.currentDocument])));
