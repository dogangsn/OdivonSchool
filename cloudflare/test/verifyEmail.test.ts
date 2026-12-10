// Doğrulama e-postası: şablon, MIME, SMTP konuşması (sahte soket), callable akışı.
import { dogrulamaMaili, actionLink, setSmtpConnector } from '../src/verifyEmail';
import { verificationMail } from '../src/mailTemplates';
import { buildMime, encodeHeader, sendMail, type SmtpSocket } from '../src/smtp';
import { generateKeyPairSync } from 'node:crypto';
import assert from 'node:assert';

// --- şablon
const m = verificationMail({ name: 'Ayşe <b>', email: 'a@b.com', link: 'https://s/hesap-islem?mode=verifyEmail&oobCode=X', appUrl: 'https://s' });
assert.equal(m.subject, 'Odivon hesabını doğrula');
assert.ok(m.html.includes('Merhaba Ayşe &lt;b&gt;,'), 'ad kaçışlanır');
assert.ok(m.html.includes('href="https://s/hesap-islem?mode=verifyEmail&amp;oobCode=X"'));
assert.ok(m.text.includes('https://s/hesap-islem?mode=verifyEmail&oobCode=X'));
assert.ok(verificationMail({ email: 'a', link: 'l', appUrl: 'u' }).text.startsWith('Merhaba,'));

// --- başlık / MIME
assert.equal(encodeHeader('Odivon'), 'Odivon');
assert.ok(encodeHeader('doğrula').startsWith('=?UTF-8?B?'));
const mime = buildMime('Odivon <info@odivon.com>', { ...m, to: 'a@b.com' });
assert.ok(mime.includes('From: Odivon <info@odivon.com>'));
assert.ok(mime.includes('To: <a@b.com>'));
assert.ok(/Subject: =\?UTF-8\?B\?/.test(mime));
assert.ok(mime.includes('multipart/alternative'));
assert.ok(mime.split('\r\n').every((l) => l.length <= 998));

// --- actionLink
assert.equal(
  actionLink('https://school.odivon.com', 'https://odivonschool.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=AbC-1&apiKey=k&lang=en'),
  'https://school.odivon.com/hesap-islem?mode=verifyEmail&oobCode=AbC-1',
);

// --- sahte SMTP sunucusu
function fakeServer(opts: { tls: boolean; authFail?: boolean }) {
  const log: string[] = [];
  let upgraded = false;
  const make = (): SmtpSocket => {
    let ctrl!: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({ start: (c) => { ctrl = c; } });
    const say = (s: string) => ctrl.enqueue(new TextEncoder().encode(s + '\r\n'));
    let inData = false; let dataBuf = '';
    const writable = new WritableStream<Uint8Array>({
      write(chunk) {
        const text = new TextDecoder().decode(chunk);
        if (inData) {
          dataBuf += text;
          if (dataBuf.endsWith('\r\n.\r\n')) { inData = false; log.push('DATA:' + dataBuf.length); say('250 2.0.0 queued'); }
          return;
        }
        const line = text.replace(/\r\n$/, '');
        log.push(line.startsWith('AUTH PLAIN') ? 'AUTH PLAIN ***' : line);
        if (line.startsWith('EHLO')) { say('250-smtp.test'); if (!opts.tls && !upgraded) say('250-STARTTLS'); say('250 AUTH LOGIN PLAIN'); }
        else if (line === 'STARTTLS') say('220 go');
        else if (line.startsWith('AUTH PLAIN')) say(opts.authFail ? '535 bad' : '235 ok');
        else if (line.startsWith('MAIL FROM') || line.startsWith('RCPT TO')) say('250 ok');
        else if (line === 'DATA') { inData = true; say('354 go'); }
        else if (line === 'QUIT') say('221 bye');
      },
    });
    queueMicrotask(() => { if (!upgraded) say('220 smtp.test ESMTP'); });
    return { readable, writable, startTls: () => { upgraded = true; log.push('<tls>'); return make(); }, close: async () => {} };
  };
  return { log, connector: (_h: string, _p: number, tls: boolean) => { log.push(`connect tls=${tls}`); return make(); } };
}

const cfg465 = { host: 'h', port: 465, user: 'info@odivon.com', pass: 'p', from: 'Odivon <info@odivon.com>' };
{
  const s = fakeServer({ tls: true });
  await sendMail(cfg465, { ...m, to: 'a@b.com' }, s.connector);
  assert.deepEqual(s.log.slice(0, 3), ['connect tls=true', 'EHLO odivon.com', 'AUTH PLAIN ***']);
  assert.ok(s.log.includes('MAIL FROM:<info@odivon.com>') && s.log.includes('RCPT TO:<a@b.com>'));
  assert.ok(s.log.some((l) => l.startsWith('DATA:')));
}
{
  const s = fakeServer({ tls: false });
  await sendMail({ ...cfg465, port: 587 }, { ...m, to: 'a@b.com' }, s.connector);
  assert.deepEqual(s.log.slice(0, 4), ['connect tls=false', 'EHLO odivon.com', 'STARTTLS', '<tls>']);
}
{
  const s = fakeServer({ tls: true, authFail: true });
  await assert.rejects(sendMail(cfg465, { ...m, to: 'a@b.com' }, s.connector), /AUTH/);
}
await assert.rejects(sendMail(cfg465, { ...m, to: 'a@b.com>\r\nRCPT TO:<x@y>' }, fakeServer({ tls: true }).connector), /Geçersiz/);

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
const smtpEnv = { ...baseEnv, SMTP_HOST: 'h', SMTP_PORT: '465', SMTP_USER: 'info@odivon.com', SMTP_PASS: 'p' };
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e: any) { return e.code ?? e.message; } };
const call = (env: any, auth: any) => dogrulamaMaili({ data: null, auth, request: new Request('https://x') }, env);
const user = { uid: 'u1', email: 'a@b.com', email_verified: false, name: 'Ayşe' };

assert.equal(await code(call(smtpEnv, null)), 'unauthenticated');
assert.equal(await code(call(baseEnv, user)), 'failed-precondition', 'SMTP yoksa istemci Firebase e-postasına düşer');
assert.deepEqual(await call(smtpEnv, { ...user, email_verified: true }), { sent: false, alreadyVerified: true });

const srv = fakeServer({ tls: true });
setSmtpConnector(srv.connector);
assert.deepEqual(await call(smtpEnv, user), { sent: true });
assert.deepEqual(oobBody, { requestType: 'VERIFY_EMAIL', email: 'a@b.com', returnOobLink: true });
assert.ok(srv.log.includes('RCPT TO:<a@b.com>'));

assert.equal(await code(call({ ...smtpEnv, EMAIL_LIMITER: { limit: async () => ({ success: false }) } }, user)), 'resource-exhausted');
setSmtpConnector(fakeServer({ tls: true, authFail: true }).connector);
assert.equal(await code(call(smtpEnv, user)), 'unavailable');

console.log('verifyEmail tests ok');
