// Bildirimler: hedefleme, öğrenci başına tek "yeni soru" mesajı, ölü anahtar silme, sahiplenme.
import { processPendingPush } from '../src/push';
import { announcementMatches, fcmMessage, poolMessage, poolUpdateMatches, safeLink } from '../src/pushLogic';
import { generateKeyPairSync } from 'node:crypto';
import assert from 'node:assert';

const { privateKey: saPem } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });

// Saf yardımcılar
const stu5 = { path: 'users/s5/fcmTokens/a', token: 'T-s5', role: 'student', gradeLevel: 'ortaokul', grade: 5 };
const stu3 = { path: 'users/s3/fcmTokens/a', token: 'T-s3', role: 'user', gradeLevel: 'ilkokul', grade: 3 };
const tea = { path: 'users/t1/fcmTokens/a', token: 'T-t1', role: 'teacher' };
assert.ok(announcementMatches({ title: 'x', body: 'y' }, tea));
assert.ok(!announcementMatches({ title: 'x', body: 'y', audience: 'student' }, tea));
assert.ok(announcementMatches({ title: 'x', body: 'y', audience: 'student' }, stu3));
assert.ok(!announcementMatches({ title: 'x', body: 'y', audience: 'student', level: 'ortaokul' }, stu3));
assert.ok(announcementMatches({ title: 'x', body: 'y', audience: 'student', level: 'ortaokul', grade: 5 }, stu5));
assert.ok(!announcementMatches({ title: 'x', body: 'y', grade: 6 }, stu5));
assert.ok(poolUpdateMatches({ level: 'ortaokul', grades: [5, 6], subject: 'M', topic: 't', count: 1 }, stu5));
assert.ok(!poolUpdateMatches({ level: 'ortaokul', grades: [7], subject: 'M', topic: 't', count: 1 }, stu5));
assert.ok(poolUpdateMatches({ level: 'ortaokul', grades: [], subject: 'M', topic: 't', count: 1 }, stu5));
assert.ok(!poolUpdateMatches({ level: 'ortaokul', subject: 'M', topic: 't', count: 1 }, tea));
assert.equal(safeLink('https://evil.com'), '/'); assert.equal(safeLink('//evil.com'), '/'); assert.equal(safeLink('/kpss'), '/kpss');
const pm = poolMessage([
  { level: 'ortaokul', categoryId: 'c1', subject: 'Matematik', topic: 'Kesirler', count: 4 },
  { level: 'ortaokul', categoryId: 'c2', subject: 'Fen', topic: 'Hücre', count: 3 },
])!;
assert.equal(pm.title, '7 yeni soru eklendi 🆕');
assert.ok(pm.body.includes('Matematik · Kesirler ve 1 konu daha'));
assert.equal(pm.link, '/kategoriler');
assert.equal(poolMessage([{ level: 'x', categoryId: 'c1', subject: 'M', topic: 'K', count: 1 }])!.link, '/test/c1');
assert.equal(poolMessage([]), null);

// Uçtan uca (Firestore REST + FCM taklidi)
const S = (v: string) => ({ stringValue: v });
const I = (v: number) => ({ integerValue: String(v) });
const docs: Record<string, { fields: Record<string, any>; updateTime: string }> = {
  'announcements/a1': { fields: { title: S('Yeni özellik'), body: S('Deneme Merkezi açıldı'), link: S('/deneme'), audience: S('student'), pushStatus: S('pending') }, updateTime: 'u1' },
  'announcements/a2': { fields: { title: S('Eski'), body: S('x'), pushStatus: S('done') }, updateTime: 'u2' },
  'poolUpdates/p1': { fields: { level: S('ortaokul'), grades: { arrayValue: { values: [I(5)] } }, categoryId: S('c1'), subject: S('Matematik'), topic: S('Kesirler'), count: I(4), pushStatus: S('pending') }, updateTime: 'u3' },
  'poolUpdates/p2': { fields: { level: S('ortaokul'), grades: { arrayValue: { values: [] } }, categoryId: S('c2'), subject: S('Fen'), topic: S('Hücre'), count: I(3), pushStatus: S('pending') }, updateTime: 'u4' },
  'poolUpdates/p3': { fields: { level: S('ilkokul'), categoryId: S('c3'), subject: S('Türkçe'), topic: S('Okuma'), count: I(2) }, updateTime: 'u5' },
  'users/s5/fcmTokens/a': { fields: { token: S('T-s5'), role: S('student'), gradeLevel: S('ortaokul'), grade: I(5) }, updateTime: 'u6' },
  'users/s6/fcmTokens/a': { fields: { token: S('T-dead'), role: S('student'), gradeLevel: S('ortaokul'), grade: I(6) }, updateTime: 'u7' },
  'users/s3/fcmTokens/a': { fields: { token: S('T-s3'), role: S('user'), gradeLevel: S('ilkokul'), grade: I(3) }, updateTime: 'u8' },
  'users/t1/fcmTokens/a': { fields: { token: S('T-t1'), role: S('teacher') }, updateTime: 'u9' },
};
const sent: { token: string; data: Record<string, string> }[] = [];
let raceOnCommit = false;
(globalThis as any).fetch = async (url: string, init: any = {}) => {
  url = String(url);
  if (url.includes('oauth2')) return Response.json({ access_token: 'AT', expires_in: 3600 });
  if (url.includes('fcm.googleapis.com')) {
    const m = JSON.parse(init.body).message;
    if (m.token === 'T-dead') return new Response('{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}', { status: 404 });
    sent.push({ token: m.token, data: m.data });
    return Response.json({ name: 'msg' });
  }
  if (url.endsWith(':runQuery')) {
    const q = JSON.parse(init.body).structuredQuery;
    const col = q.from[0].collectionId;
    const eq = q.where?.fieldFilter;
    const rows = Object.entries(docs)
      .filter(([p]) => (q.from[0].allDescendants ? p.split('/').slice(-2)[0] === col : p.split('/')[0] === col && p.split('/').length === 2))
      .filter(([, d]) => !eq || d.fields[eq.field.fieldPath]?.stringValue === eq.value.stringValue)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(0, q.limit ?? 1e9)
      .map(([p, d]) => ({ document: { name: `projects/p/databases/(default)/documents/${p}`, fields: d.fields, updateTime: d.updateTime } }));
    return Response.json(rows.length ? rows : [{ readTime: 'x' }]);
  }
  if (url.endsWith(':commit')) {
    const body = JSON.parse(init.body);
    if (raceOnCommit) return new Response('FAILED_PRECONDITION', { status: 409 });
    for (const w of body.writes) {
      if (w.delete) { delete docs[w.delete.split('/documents/')[1]]; continue; }
      const p = w.update.name.split('/documents/')[1];
      if (w.currentDocument?.updateTime && docs[p]?.updateTime !== w.currentDocument.updateTime) return new Response('FAILED_PRECONDITION', { status: 409 });
      docs[p] = { fields: w.updateMask ? { ...(docs[p]?.fields ?? {}), ...w.update.fields } : w.update.fields, updateTime: 'u' + Math.random() };
    }
    return Response.json({});
  }
  return new Response('', { status: 404 });
};
const env: any = { FIREBASE_PROJECT_ID: 'p', FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'sa@x', private_key: saPem }) };

// Başka bir çalıştırma sahiplendiyse hiçbir şey gönderilmez.
raceOnCommit = true;
assert.equal((await processPendingPush(env)).sent, 0);
assert.equal(sent.length, 0);
raceOnCommit = false;

const r = await processPendingPush(env);
const to = (t: string) => sent.filter((s) => s.token === t);
// Duyuru (yalnız öğrenciler): s5, s3 aldı; s6 ölü; öğretmen almadı.
assert.equal(to('T-t1').length, 0);
assert.ok(to('T-s3').some((s) => s.data.title === 'Yeni özellik' && s.data.link === '/deneme'));
// Yeni sorular: s5 iki kaydı TEK mesajda aldı; ilkokul öğrencisi soru bildirimi almadı (p3 bekleyen değildi).
const s5pool = to('T-s5').filter((s) => s.data.tag === 'yeni-soru');
assert.equal(s5pool.length, 1);
assert.equal(s5pool[0].data.title, '7 yeni soru eklendi 🆕');
assert.equal(to('T-s3').filter((s) => s.data.tag === 'yeni-soru').length, 0);
// Ölü anahtar silindi, sonuçlar yazıldı.
assert.ok(!docs['users/s6/fcmTokens/a']);
assert.equal(r.removedTokens, 1);
assert.equal(docs['announcements/a1'].fields.pushStatus.stringValue, 'done');
assert.equal(docs['announcements/a1'].fields.pushSent.integerValue, '2');
assert.equal(docs['poolUpdates/p1'].fields.pushStatus.stringValue, 'done');
assert.equal(docs['poolUpdates/p3'].fields.pushStatus, undefined);
// İkinci çalıştırma: bekleyen yok, gönderim yok.
const before = sent.length;
assert.equal((await processPendingPush(env)).sent, 0);
assert.equal(sent.length, before);

// Mobil uygulama anahtarı: notification + android bloğu; tarayıcı: yalnız data.
const msgX = { title: 'T', body: 'B', link: '/deneme', tag: 'x' };
const mob = fcmMessage({ token: 'm', userAgent: 'OdivonMobile android' }, msgX);
assert.deepEqual(mob.notification, { title: 'T', body: 'B' });
assert.equal((mob.android as { priority: string }).priority, 'high');
const web = fcmMessage({ token: 'w', userAgent: 'Mozilla/5.0' }, msgX);
assert.equal(web.notification, undefined);
assert.deepEqual(web.data, { title: 'T', body: 'B', link: '/deneme', tag: 'x' });

console.log('push tests ok');
