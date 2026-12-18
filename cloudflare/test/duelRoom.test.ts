// DuelRoom Durable Object'i sahte depo, sahte WebSocket ve sahte Firestore ile
// uçtan uca sürer: oda kur, iki oyuncu katılır, Kapış oynanır, sonuç yazılır.
import assert from 'node:assert';
import { generateKeyPairSync } from 'node:crypto';
import { DuelRoom } from '../src/duel/room';
import { bytesToB64url, strToB64url } from '../src/base64';
import * as L from '../src/duel/logic';
import { arkadasEkle, arkadasKodum, arkadasSil, arkadasYanit } from '../src/duel/friends';
import { duelCreate, duelInvite } from '../src/duel/api';

let clock = Date.now();
const realNow = Date.now;
Date.now = () => clock;
(globalThis as any).setTimeout = () => 0;
(globalThis as any).clearTimeout = () => undefined;

const kp = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
const jwk: any = await crypto.subtle.exportKey('jwk', kp.publicKey);
jwk.kid = 'k1';
const { privateKey: saPem } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });

const str = (s: string) => ({ stringValue: s });
const int = (n: number) => ({ integerValue: String(n) });
const docs: Record<string, any> = {
  'users/a': { fields: { displayName: str('Ayşe'), role: str('student'), grade: int(5), subscriptionStatus: str('none'), classIds: { arrayValue: { values: [str('cls1')] } } } },
  'users/b': { fields: { displayName: str('Ali'), role: str('student'), grade: int(5), subscriptionStatus: str('none') } },
  'users/p': { fields: { displayName: str('Veli'), role: str('parent') } },
  'users/a/friends/b': { fields: { uid: str('b'), wins: int(0) } },
  'classes/cls1/progress/a': { fields: { uid: str('a') } },
};
for (let i = 0; i < 6; i++) {
  docs[`questions/q${i}`] = {
    fields: {
      categoryId: str('cat1'), reviewStatus: str('approved'), prompt: str(`Soru ${i}`), explanation: str('Açıklama'),
      correctOptionId: str('b'),
      options: { arrayValue: { values: ['a', 'b', 'c', 'd'].map((id) => ({ mapValue: { fields: { id: str(id), text: str(id.toUpperCase()) } } })) } },
    },
  };
}
const commits: any[] = [];
const fcmSent: any[] = [];
(globalThis as any).fetch = async (url: string, init: any = {}) => {
  url = String(url);
  if (url.includes('jwk')) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { 'cache-control': 'max-age=100' } });
  if (url.includes('oauth2')) return Response.json({ access_token: 'AT', expires_in: 3600 });
  if (url.endsWith(':runQuery')) {
    const q = JSON.parse(init.body).structuredQuery;
    if (q.startAt) return Response.json([]);
    const parent = (url.split('/documents')[1] ?? '').replace(/:runQuery$/, '').replace(/^\//, '');
    const prefix = `${parent ? parent + '/' : ''}${q.from[0].collectionId}/`;
    const out = Object.entries(docs)
      .filter(([p]) => p.startsWith(prefix) && !p.slice(prefix.length).includes('/'))
      .map(([p, d]) => ({ document: { name: `projects/x/databases/(default)/documents/${p}`, fields: d.fields } }));
    return Response.json(out);
  }
  if (url.includes('fcm.googleapis.com')) {
    fcmSent.push(JSON.parse(init.body).message);
    return Response.json({ name: 'm1' });
  }
  if (url.endsWith(':commit')) {
    const body = JSON.parse(init.body);
    commits.push(body);
    for (const w of body.writes) {
      if (w.delete) continue;
      const p = w.update.name.split('/documents/')[1];
      if (w.currentDocument?.exists === true && !docs[p]) return new Response('FAILED_PRECONDITION', { status: 400 });
      docs[p] = { fields: { ...(w.updateMask ? docs[p]?.fields ?? {} : {}), ...w.update.fields } };
    }
    return Response.json({});
  }
  const p = url.split('/documents/')[1];
  if (p && docs[p]) return Response.json({ ...docs[p], updateTime: 't' });
  return new Response('', { status: 404 });
};

async function token(uid: string) {
  const now = Math.floor(realNow() / 1000);
  const claims = { aud: 'p', iss: 'https://securetoken.google.com/p', sub: uid, exp: now + 3600, iat: now - 10, auth_time: now - 10 };
  const h = strToB64url(JSON.stringify({ alg: 'RS256', kid: 'k1' }));
  const c = strToB64url(JSON.stringify(claims));
  const s = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(`${h}.${c}`));
  return `${h}.${c}.${bytesToB64url(s)}`;
}

// --- sahte Durable Object ortamı ---
const store = new Map<string, any>();
let alarmAt: number | null = null;
const sockets: FakeWS[] = [];
class FakeWS {
  att: any = null;
  sent: any[] = [];
  closed: number | null = null;
  send(m: string) { this.sent.push(JSON.parse(m)); }
  close(code: number) { this.closed = code; }
  serializeAttachment(a: any) { this.att = structuredClone(a); }
  deserializeAttachment() { return this.att; }
  last(t: string) { return [...this.sent].reverse().find((m) => m.t === t); }
}
const ctx = {
  storage: {
    get: async (k: string) => structuredClone(store.get(k)),
    put: async (k: string, v: any) => void store.set(k, structuredClone(v)),
    deleteAll: async () => store.clear(),
    setAlarm: async (t: number) => void (alarmAt = t),
    deleteAlarm: async () => void (alarmAt = null),
  },
  acceptWebSocket: (ws: FakeWS) => sockets.push(ws),
  getWebSockets: () => sockets.filter((s) => s.closed === null),
};
const env: any = { FIREBASE_PROJECT_ID: 'p', APP_URL: 'https://x', FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'sa@x', private_key: saPem }) };
const room = new DuelRoom(ctx as any, env);

function connect(): FakeWS {
  const ws = new FakeWS();
  ws.serializeAttachment({ uid: null });
  sockets.push(ws);
  return ws;
}
const msg = (ws: FakeWS, m: any) => room.webSocketMessage(ws as any, JSON.stringify(m));

// Oda kur.
const cfg = { source: 'pool', refs: ['cat1'], title: 'Mat', subject: 'Matematik', levelLabel: '5. Sınıf', grade: 5, mode: 'kapis', count: 3, secPerQ: 20, maxPlayers: 2, hostPlays: true, classId: null };
let res = await room.fetch(new Request('https://room/init', { method: 'POST', body: JSON.stringify({ code: 'K7M4PX', hostUid: 'a', config: cfg, teacherRoom: false }) }));
assert.equal(res.status, 200);
res = await room.fetch(new Request('https://room/init', { method: 'POST', body: JSON.stringify({ code: 'K7M4PX', hostUid: 'z', config: cfg, teacherRoom: false }) }));
assert.equal(res.status, 409, 'açık oda ezilmez');
const info = (await (await room.fetch(new Request('https://room/info'))).json()) as any;
assert.equal(info.exists, true);
assert.equal(info.hostUid, 'a');

// Katılım: geçersiz token, veli, iki oyuncu.
const wa = connect();
let wb = connect();
const wp = connect();
await msg(wp, { t: 'hello', token: 'bozuk' });
assert.equal(wp.last('error').code, 'auth');
const wp2 = connect();
await msg(wp2, { t: 'hello', token: await token('p') });
assert.match(wp2.last('error').message, /öğrenciler/);
await msg(wa, { t: 'hello', token: await token('a') });
assert.equal(wa.last('welcome').uid, 'a');
await msg(wb, { t: 'start' });
assert.equal(wb.last('error').code, 'auth', 'hello olmadan komut yok');
assert.notEqual(wb.closed, null, 'kimliksiz bağlantı kapanır');
wb = connect();
await msg(wb, { t: 'hello', token: await token('b') });
let st = wa.last('state');
assert.equal(st.room.players.length, 2);
assert.equal(st.room.phase, 'lobby');

// Sadece kuran başlatır.
await msg(wb, { t: 'start' });
assert.equal(wb.last('error').code, 'not-host');
await msg(wa, { t: 'start' });
st = wb.last('state');
assert.equal(st.room.phase, 'question');
assert.equal(st.room.question.prompt.startsWith('Soru'), true);
assert.equal(JSON.stringify(st).includes('correctIndex'), false, 'açık soruda cevap yok');
assert.ok(commits.some((c) => c.writes.some((w: any) => w.update?.name.endsWith('duelStats/a') && w.update.fields.dayPlayed)), 'günlük hak sayıldı');

// Ping ile gecikme bildirimi.
await msg(wb, { t: 'ping', c: 5, rtt: 100 });
assert.equal(wb.last('pong').c, 5);

// 3 soru: a ilk ikisini kapar, b üçüncüyü.
for (let i = 0; i < 3; i++) {
  st = wa.last('state');
  clock = st.room.showAt + 1000;
  const first = i < 2 ? wa : wb;
  const second = i < 2 ? wb : wa;
  await msg(second, { t: 'answer', q: i, choice: 0 }); // yanlış: kilit
  assert.equal(second.last('state').mine.correct, false);
  assert.equal(first.last('state').room.players.find((p: any) => p.uid === (i < 2 ? 'b' : 'a')).locked, true);
  clock += 400;
  await msg(first, { t: 'answer', q: i, choice: 1 });
  st = wa.last('state');
  assert.equal(st.room.phase, 'reveal', 'herkes cevaplayınca hemen açıklama');
  assert.equal(st.room.reveal.winnerUid, i < 2 ? 'a' : 'b');
  assert.equal(st.room.reveal.questionId, `q${st.room.reveal.questionId.slice(1)}`);
  clock = st.room.revealUntil;
  await room.alarm();
}
st = wa.last('state');
assert.equal(st.room.phase, 'finished');
assert.equal(st.room.ranking[0].uid, 'a');
assert.deepEqual(st.room.badges.a, ['duello-ilk']);

// Sonuç yazıldı: geçmiş, istatistik, rozet, arkadaş skoru, sınıf sayaçları.
assert.equal(docs['users/a/duelHistory/' + st.room.matchId].fields.outcome.stringValue, 'win');
assert.equal(docs['users/b/duelHistory/' + st.room.matchId].fields.outcome.stringValue, 'loss');
assert.equal(docs['duelStats/a'].fields.wins.integerValue, '1');
assert.equal(docs['duelStats/a'].fields.dayPlayed.integerValue, '1');
const allWrites = commits.flatMap((c) => c.writes);
assert.ok(allWrites.some((w: any) => w.update?.name.endsWith('users/a') && w.updateTransforms?.[0]?.appendMissingElements));
assert.ok(allWrites.some((w: any) => w.update?.name.endsWith('users/a/friends/b') && w.updateTransforms?.[0]?.fieldPath === 'wins'));
assert.ok(allWrites.some((w: any) => w.update?.name.endsWith('classes/cls1/progress/a') && w.updateTransforms?.some((t: any) => t.fieldPath === 'duel.played')));

// Rövanş: aynı oyuncular lobiye döner.
await msg(wb, { t: 'rematch' });
assert.equal(wb.last('state').room.phase, 'finished', 'rövanşı kuran ister');
await msg(wa, { t: 'rematch' });
st = wb.last('state');
assert.equal(st.room.phase, 'lobby');
assert.equal(st.room.players.every((p: any) => p.score === 0), true);

// Lobide kuran çıkarsa oda kapanır.
await msg(wa, { t: 'leave' });
assert.equal(wb.last('state').room.phase, 'closed');
const hello = connect();
await msg(hello, { t: 'hello', token: await token('b') });
assert.equal(hello.last('error').code, 'not-found');

// Hükmen: başka bir oda, oyun ortasında rakip kopar ve 30 sn dönmez.
store.clear();
const room2 = new DuelRoom(ctx as any, env);
sockets.length = 0;
await room2.fetch(new Request('https://room/init', { method: 'POST', body: JSON.stringify({ code: 'ABCDEF', hostUid: 'a', config: cfg, teacherRoom: false }) }));
const x = new FakeWS(); x.serializeAttachment({ uid: null }); sockets.push(x);
const y = new FakeWS(); y.serializeAttachment({ uid: null }); sockets.push(y);
await room2.webSocketMessage(x as any, JSON.stringify({ t: 'hello', token: await token('a') }));
await room2.webSocketMessage(y as any, JSON.stringify({ t: 'hello', token: await token('b') }));
await room2.webSocketMessage(x as any, JSON.stringify({ t: 'start' }));
y.closed = 1006;
await room2.webSocketClose(y as any);
let s2 = x.last('state').room;
assert.equal(s2.players.find((p: any) => p.uid === 'b').connected, false);
clock += L.DROP_AFTER_MS + 60_000;
await room2.alarm();
s2 = x.last('state').room;
assert.equal(s2.phase, 'finished');
assert.equal(s2.forfeit, true);
assert.equal(s2.ranking[0].uid, 'a');
assert.ok(alarmAt !== null);

// --- Arkadaşlık ve davet (callable'lar) ---
const call = (fn: any, uid: string, data: any) => fn({ data, auth: { uid }, request: new Request('https://x') }, env);
docs['users/c'] = { fields: { displayName: str('Can'), role: str('student'), classIds: { arrayValue: { values: [str('cls2')] } } } };
docs['classes/cls2'] = { fields: { name: str('5-B'), friendsClassOnly: { booleanValue: true } } };
const { code: codeB } = await call(arkadasKodum, 'b', {});
assert.match(codeB, /^ODI-[2-9A-Z]{4}$/);
assert.equal((await call(arkadasKodum, 'b', {})).code, codeB, 'kod sabit');
await assert.rejects(call(arkadasEkle, 'c', { code: codeB }), /sınıf arkadaşlarıyla/, 'öğretmen kısıtı');
await assert.rejects(call(arkadasEkle, 'b', { code: codeB }), /Kendini/);
await assert.rejects(call(arkadasEkle, 'b', { code: 'ODI-2222' }), /bulunamadı/);
delete docs['users/a/friends/b'];
assert.equal((await call(arkadasEkle, 'b', { uid: 'a' })).status, 'sent');
await assert.rejects(call(arkadasEkle, 'b', { uid: 'a' }), /zaten istek/);
assert.equal(docs['friendRequests/b_a'].fields.status.stringValue, 'pending');
await call(arkadasYanit, 'a', { from: 'b', accept: true });
assert.ok(docs['users/a/friends/b'] && docs['users/b/friends/a'], 'iki tarafa da yazıldı');
assert.equal(docs['friendRequests/b_a'].fields.status.stringValue, 'accepted');
assert.equal((await call(arkadasEkle, 'a', { uid: 'b' })).status, 'friends');

// Davet: oda açıkken arkadaşa; arkadaş olmayana olmaz.
const ns = { idFromName: (n: string) => n, get: () => ({ fetch: (u: any, i?: any) => room3.fetch(new Request(u, i)) }) };
env.DUEL_ROOM = ns;
store.clear();
sockets.length = 0;
const room3 = new DuelRoom(ctx as any, env);
const created = await call(duelCreate, 'a', { ...cfg, count: 5, refs: ['cat1'] });
assert.equal(created.count, 5);
const host = new FakeWS(); host.serializeAttachment({ uid: null }); sockets.push(host);
await room3.webSocketMessage(host as any, JSON.stringify({ t: 'hello', token: await token('a') }));
docs['users/b/fcmTokens/t1'] = { fields: { token: str('TOKEN-B'), role: str('student') } };
await call(duelInvite, 'a', { code: created.code, to: 'b' });
assert.equal(fcmSent.length, 1, 'davet bildirimi gitti');
assert.equal(fcmSent[0].token, 'TOKEN-B');
assert.equal(fcmSent[0].data.link, `/duello/${created.code}`);
assert.match(fcmSent[0].data.title, /düelloya çağırıyor/);
const inv = Object.keys(docs).find((k) => k.startsWith('users/b/duelInvites/'));
assert.ok(inv, 'davet yazıldı');
assert.equal(docs[inv!].fields.code.stringValue, created.code);
await assert.rejects(call(duelInvite, 'a', { code: created.code, to: 'c' }), /arkadaşlarını/);
await assert.rejects(call(duelInvite, 'c', { code: created.code, to: 'b' }), /odada değilsin/);
// Engel: b, a'yı engellerse a artık b'yi çağıramaz.
await call(arkadasSil, 'b', { uid: 'a', block: true });
assert.ok(docs['users/b/blocks/a']);
await assert.rejects(call(duelInvite, 'a', { code: created.code, to: 'b' }), /gönderilemiyor/);
// Günlük ücretsiz hak dolunca oda kurulmaz.
docs['duelStats/c'] = { fields: { day: str(new Date(realNow() + 3 * 3600_000).toISOString().slice(0, 10)), dayPlayed: int(5) } };
Date.now = realNow;
await assert.rejects(call(duelCreate, 'c', { ...cfg }), /günde 5 düello/);

console.log('duel room tests ok');
