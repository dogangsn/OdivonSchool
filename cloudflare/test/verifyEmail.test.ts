// Doğrulama e-postası: şablon, MIME, SMTP konuşması (sahte soket), callable akışı.
import { dogrulamaMaili, actionLink, setSmtpSender } from '../src/verifyEmail';
import { verificationMail } from '../src/mailTemplates';
import { sendMail, findMailboxId } from '../src/mailer';
import { generateKeyPairSync } from 'node:crypto';
import assert from 'node:assert';

// --- şablon
const m = verificationMail({ name: 'Ayşe <b>', email: 'a@b.com', link: 'https://s/hesap-islem?mode=verifyEmail&oobCode=X', appUrl: 'https://s' });
assert.equal(m.subject, 'Odivon hesabını doğrula');
assert.ok(m.html.includes('Merhaba Ayşe &lt;b&gt;,'), 'ad kaçışlanır');
assert.ok(m.html.includes('href="https://s/hesap-islem?mode=verifyEmail&amp;oobCode=X"'));
assert.ok(m.text.includes('https://s/hesap-islem?mode=verifyEmail&oobCode=X'));
assert.ok(verificationMail({ email: 'a', link: 'l', appUrl: 'u' }).text.startsWith('Merhaba,'));

// --- actionLink
assert.equal(
  actionLink('https://school.odivon.com', 'https://odivonschool.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=AbC-1&apiKey=k&lang=en'),
  'https://school.odivon.com/hesap-islem?mode=verifyEmail&oobCode=AbC-1',
);

// --- sahte gönderici
function fakeSender(fail = false) {
  const sent: any[] = [];
  const sender = async (cfg: any, msg: any) => { if (fail) throw new Error('Hostinger Mail API HTTP 401'); sent.push({ cfg, msg }); };
  return { sent, sender };
}
const cfg465 = { token: 't', mailboxId: 'AC1', fromAddress: 'info@odivon.com', displayName: 'Odivon' };
{
  const f = fakeSender();
  await sendMail(cfg465, { ...m, to: 'a@b.com' }, f.sender);
  assert.equal(f.sent[0].msg.to, 'a@b.com');
}
await assert.rejects(sendMail(cfg465, { ...m, to: 'a@b.com>\r\nRCPT TO:<x@y>' }, fakeSender().sender), /Geçersiz/);
await assert.rejects(sendMail(cfg465, { ...m, to: 'a@b.com, c@d.com' }, fakeSender().sender), /Geçersiz/);

// --- callable
const { privateKey: saPem } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
let oobBody: any = null;
(globalThis as any).fetch = async (url: string, init: any = {}) => {
  url = String(url);
  if (url.includes('oauth2')) return Response.json({ access_token: 'AT', expires_in: 3600 });
  if (url.includes('accounts:sendOobCode')) {
    oobBody = JSON.parse(init.body);
    assert.equal(init.headers.Authorization, 'Bearer AT');
    return Response.json({ oobLink: 'https://odivonschool.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=CODE1&apiKey=k&lang=en' });
  }
  return new Response('', { status: 404 });
};
const baseEnv: any = {
  FIREBASE_PROJECT_ID: 'odivonschool', APP_URL: 'https://school.odivon.com',
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'sa@x', private_key: saPem }),
};
const smtpEnv = { ...baseEnv, HOSTINGER_MAIL_API_TOKEN: 't', HOSTINGER_MAILBOX_RESOURCE_ID: 'AC1' };
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e: any) { return e.code ?? e.message; } };
const call = (env: any, auth: any) => dogrulamaMaili({ data: null, auth, request: new Request('https://x') }, env);
const user = { uid: 'u1', email: 'a@b.com', email_verified: false, name: 'Ayşe' };

assert.equal(await code(call(smtpEnv, null)), 'unauthenticated');
assert.equal(await code(call(baseEnv, user)), 'failed-precondition', 'Mail secret yoksa istemci Firebase e-postasına düşer');
assert.deepEqual(await call(smtpEnv, { ...user, email_verified: true }), { sent: false, alreadyVerified: true });

const srv = fakeSender();
setSmtpSender(srv.sender);
assert.deepEqual(await call(smtpEnv, user), { sent: true });
assert.deepEqual(oobBody, { requestType: 'VERIFY_EMAIL', email: 'a@b.com', returnOobLink: true });
assert.equal(srv.sent[0].msg.to, 'a@b.com');
assert.deepEqual(srv.sent[0].cfg, { token: 't', mailboxId: 'AC1', fromAddress: 'info@odivon.com', displayName: 'Odivon' });
assert.ok(srv.sent[0].msg.html.includes('/hesap-islem?mode=verifyEmail&amp;oobCode=CODE1'));

assert.equal(await code(call({ ...smtpEnv, EMAIL_LIMITER: { limit: async () => ({ success: false }) } }, user)), 'resource-exhausted');
setSmtpSender(fakeSender(true).sender);
assert.equal(await code(call(smtpEnv, user)), 'unavailable');

// --- gerçek Hostinger göndericisi (fetch taklidi)
setSmtpSender(undefined);
let apiCall: any = null; let apiStatus = 204;
const prevFetch = (globalThis as any).fetch;
(globalThis as any).fetch = async (url: string, init: any = {}) => {
  if (String(url).startsWith('https://api.mail.hostinger.com/')) { apiCall = { url: String(url), init }; return new Response(apiStatus === 204 ? null : 'err', { status: apiStatus }); }
  return prevFetch(url, init);
};
assert.deepEqual(await call(smtpEnv, user), { sent: true });
assert.equal(apiCall.url, 'https://api.mail.hostinger.com/api/v1/mailboxes/AC1/send');
assert.equal(apiCall.init.headers.Authorization, 'Bearer t');
const apiBody = JSON.parse(apiCall.init.body);
assert.deepEqual(apiBody.to, ['a@b.com']);
assert.equal(apiBody.displayName, 'Odivon');
assert.equal(apiBody.subject, 'Odivon hesabını doğrula');
apiStatus = 401;
assert.equal(await code(call(smtpEnv, user)), 'unavailable');

// --- resource ID token'dan bulunur
assert.equal(findMailboxId({ data: { mailboxes: [{ resourceId: 'AC9', address: 'x@odivon.com' }, { resourceId: 'AC7', address: 'INFO@odivon.com' }] } }, 'info@odivon.com'), 'AC7');
assert.equal(findMailboxId({ data: [{ resourceId: 'AC5', mailbox: 'info' }] }, 'info@odivon.com'), 'AC5');
assert.equal(findMailboxId({ data: [{ resourceId: 'AC5' }, { resourceId: 'AC6' }] }, 'info@odivon.com'), null);
apiStatus = 204; let meCalls = 0;
(globalThis as any).fetch = async (url: string, init: any = {}) => {
  url = String(url);
  if (url.endsWith('/api/v1/me')) { meCalls++; return Response.json({ data: { mailboxes: [{ resourceId: 'ACX', address: 'info@odivon.com' }] } }); }
  if (url.startsWith('https://api.mail.hostinger.com/')) { apiCall = { url, init }; return new Response(null, { status: 204 }); }
  return prevFetch(url, init);
};
const tokenOnly = { ...baseEnv, HOSTINGER_MAIL_API_TOKEN: 't2' };
assert.deepEqual(await call(tokenOnly, user), { sent: true });
assert.deepEqual(await call(tokenOnly, user), { sent: true });
assert.equal(apiCall.url, 'https://api.mail.hostinger.com/api/v1/mailboxes/ACX/send');
assert.equal(meCalls, 1, 'resource ID önbelleğe alınır');

console.log('verifyEmail tests ok');
