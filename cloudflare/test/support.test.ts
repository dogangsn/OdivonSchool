// Canlı destek: misafir/üye mesajları, erişim, hız sınırı, engelleme (fetch taklit edilir).
import { destekMesaj, resetSupportCache } from '../src/support';
import { cleanMessage, cleanPage, hasLink, isChatId } from '../src/supportLogic';
import { generateKeyPairSync } from 'node:crypto';
import assert from 'node:assert';

const { privateKey: saPem } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const docs: Record<string, any> = {
  'users/u1': { fields: { displayName: { stringValue: 'Ayşe Öğretmen' }, email: { stringValue: 'a@b.com' }, role: { stringValue: 'teacher' }, subscriptionStatus: { stringValue: 'none' } }, updateTime: 't0' },
};
let turnstileOk = true; const telegram: string[] = [];
(globalThis as any).fetch = async (url: string, init: any = {}) => {
  url = String(url);
  if (url.includes('oauth2')) return Response.json({ access_token: 'AT', expires_in: 3600 });
  if (url.includes('turnstile')) return Response.json({ success: turnstileOk });
  if (url.includes('api.telegram.org')) { telegram.push(JSON.parse(init.body).text); return Response.json({ ok: true }); }
  if (url.endsWith(':commit')) {
    const body = JSON.parse(init.body);
    for (const w of body.writes) {
      const p = w.update.name.split('/documents/')[1];
      if (w.currentDocument?.exists === false && docs[p]) return new Response('FAILED_PRECONDITION', { status: 409 });
      docs[p] = { fields: w.updateMask ? { ...(docs[p]?.fields ?? {}), ...w.update.fields } : w.update.fields, updateTime: 't' + Math.random() };
    }
    return Response.json({});
  }
  const p = url.split('/documents/')[1];
  if (docs[p]) return Response.json(docs[p]);
  return new Response('', { status: 404 });
};
const waits: Promise<unknown>[] = [];
const ctx: any = { waitUntil: (p: Promise<unknown>) => waits.push(p) };
let allow = true;
const env: any = {
  FIREBASE_PROJECT_ID: 'p', ADMIN_URL: 'https://adm', TURNSTILE_SECRET: 'ts', TELEGRAM_BOT_TOKEN: 'B', TELEGRAM_CHAT_ID: '1',
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'sa@x', private_key: saPem }),
  SUPPORT_LIMITER: { limit: async () => ({ success: allow }) },
};
const req = () => new Request('https://x/api/destekMesaj', { headers: { 'CF-Connecting-IP': '9.9.9.9', 'User-Agent': 'UA' } });
const call = (data: any, auth: any = null) => destekMesaj({ data, auth, request: req() }, env, ctx);
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e: any) { return e.code; } };
const f = (p: string) => docs[p].fields;
const msgs = (id: string) => Object.keys(docs).filter((k) => k.startsWith(`supportChats/${id}/messages/`));

// Saf yardımcılar
assert.equal(cleanMessage('  a\r\n\n\n\n\nb\u0007 '), 'a\n\n\nb');
assert.equal(cleanPage('/fiyat?x=1#a'), '/fiyat'); assert.equal(cleanPage('https://evil.com'), '/');
assert.ok(hasLink('bak www.site.com')); assert.ok(!hasLink('merhaba nasılsınız'));

// Misafir: ad, onay ve Turnstile zorunlu
assert.equal(await code(call({ text: 'Merhaba', consent: true, turnstileToken: 'x' })), 'invalid-argument');
assert.equal(await code(call({ text: 'Merhaba', name: 'Ali', turnstileToken: 'x' })), 'invalid-argument');
assert.equal(await code(call({ text: 'Merhaba', name: 'Ali', consent: true, email: 'kotu' , turnstileToken: 'x'})), 'invalid-argument');
turnstileOk = false;
assert.equal(await code(call({ text: 'Merhaba', name: 'Ali', consent: true, turnstileToken: 'x' })), 'permission-denied');
turnstileOk = true;
assert.equal(await code(call({ text: '   ', name: 'Ali', consent: true })), 'invalid-argument');
assert.equal(await code(call({ text: 'a'.repeat(1001), name: 'Ali', consent: true })), 'invalid-argument');

const g: any = await call({ text: 'Okul lisansı fiyatı nedir?', name: 'Ali Veli', email: 'ali@x.com', consent: true, topic: 'okul', pageUrl: '/fiyatlandirma?a=1', turnstileToken: 'x' });
assert.ok(isChatId(g.chatId));
const gc = f(`supportChats/${g.chatId}`);
assert.equal(gc.kind.stringValue, 'guest'); assert.ok('nullValue' in gc.uid); assert.equal(gc.status.stringValue, 'open');
assert.equal(gc.pageUrl.stringValue, '/fiyatlandirma'); assert.equal(gc.userStreak.integerValue, '1'); assert.equal(gc.topic.stringValue, 'okul');
assert.equal(msgs(g.chatId).length, 1);
assert.equal(f(`supportPrivate/${g.chatId}`).ip.stringValue, '9.9.9.9');

// Misafirin ikinci mesajı: Turnstile gerekmez; bağlantı işaretlenir
await call({ chatId: g.chatId, text: 'bakın www.spam.com' });
assert.equal(f(`supportChats/${g.chatId}`).userStreak.integerValue, '2');
assert.equal(f(`supportChats/${g.chatId}`).flagged.booleanValue, true);
assert.equal(msgs(g.chatId).length, 2);

// Cevapsız mesaj sınırı
docs[`supportChats/${g.chatId}`].fields.userStreak = { integerValue: '10' };
assert.equal(await code(call({ chatId: g.chatId, text: 'yine ben' })), 'resource-exhausted');
docs[`supportChats/${g.chatId}`].fields.userStreak = { integerValue: '0' };

// Misafir giriş yaparsa sohbet hesabına bağlanır
await call({ chatId: g.chatId, text: 'Giriş yaptım' }, { uid: 'u1' });
assert.equal(f(`supportChats/${g.chatId}`).uid.stringValue, 'u1');
assert.equal(f(`supportChats/${g.chatId}`).kind.stringValue, 'member');
assert.equal(f(`supportChats/${g.chatId}`).role.stringValue, 'teacher');
// Artık başkası (misafir ya da başka üye) yazamaz
assert.equal(await code(call({ chatId: g.chatId, text: 'ben de' })), 'permission-denied');
assert.equal(await code(call({ chatId: g.chatId, text: 'ben de' }, { uid: 'u2' })), 'permission-denied');

// Üye yeni sohbet: ad hesaptan
const m: any = await call({ text: 'Ödeme sorunu', topic: 'uyelik' }, { uid: 'u1' });
assert.equal(f(`supportChats/${m.chatId}`).name.stringValue, 'Ayşe Öğretmen');
assert.equal(f(`supportChats/${m.chatId}`).plan.stringValue, 'free');

// Hız sınırı ve engelleme
allow = false; assert.equal(await code(call({ text: 'x', name: 'Ali', consent: true })), 'resource-exhausted'); allow = true;
docs['supportSettings/main'] = { fields: { blockedIps: { arrayValue: { values: [{ stringValue: '9.9.9.9' }] } } }, updateTime: 't' };
resetSupportCache();
assert.equal(await code(call({ text: 'x', name: 'Ali', consent: true, turnstileToken: 'x' })), 'permission-denied');
docs['supportSettings/main'] = { fields: {}, updateTime: 't' };
docs['supportSettings/public'] = { fields: { enabled: { booleanValue: false } }, updateTime: 't' };
resetSupportCache();
assert.equal(await code(call({ text: 'x' }, { uid: 'u1' })), 'failed-precondition');

await Promise.all(waits);
assert.ok(telegram.length >= 4 && telegram[0].includes('Yeni destek sohbeti') && telegram[0].includes('https://adm/destek/'));
console.log('SUPPORT OK', telegram.length, 'telegram');
