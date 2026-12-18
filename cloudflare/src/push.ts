/**
 * Tarayıcı bildirimleri (Firebase Cloud Messaging HTTP v1, Blaze gerekmez).
 *
 * Yönetim paneli bir duyuru yayınladığında ya da soru onayladığında
 * Firestore'a `pushStatus: 'pending'` ile bir belge yazar ve
 * POST /api/bildirimTetikle çağırır; ayrıca cron (wrangler.jsonc, 15 dk)
 * kaçan bekleyenleri toplar (ör. scripts/soru-bankasi.js --seed).
 *
 * Akış: bekleyenleri 'sending' olarak sahiplen (updateTime önkoşulu, aynı
 * belge iki kez gönderilmez) → tüm FCM anahtarlarını oku (collection group)
 * → her duyuruyu hedefine, yeni soru kayıtlarını öğrenci başına tek mesaj
 * olarak gönder → geçersiz anahtarları sil → sonuçları belgeye yaz.
 */
import type { Env } from './env';
import { Firestore, type Write } from './firestore';
import { googleAccessToken } from './google';
import {
  announcementMatches,
  announcementMessage,
  isDeadToken,
  poolMessage,
  poolUpdateMatches,
  type AnnouncementLite,
  type PoolUpdateLite,
  type PushMessage,
  type TokenLite,
} from './pushLogic';

const MAX_ANNOUNCEMENTS = 10;
const MAX_POOL_UPDATES = 200;
const TOKEN_PAGE = 300;
const PARALLEL = 20;

export interface PushRunResult {
  announcements: number;
  poolUpdates: number;
  sent: number;
  failed: number;
  removedTokens: number;
}

async function loadTokens(db: Firestore): Promise<TokenLite[]> {
  const out: TokenLite[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await db.query('fcmTokens', {
      allDescendants: true,
      limit: TOKEN_PAGE,
      select: ['token', 'role', 'gradeLevel', 'grade'],
      startAfter: after,
    });
    for (const d of page) {
      if (typeof d.data['token'] === 'string' && d.data['token']) {
        out.push({
          path: d.path,
          token: d.data['token'],
          role: d.data['role'],
          gradeLevel: d.data['gradeLevel'],
          grade: typeof d.data['grade'] === 'number' ? d.data['grade'] : null,
        });
      }
    }
    if (page.length < TOKEN_PAGE) return out;
    after = page[page.length - 1].path;
  }
}

type SendResult = 'ok' | 'dead' | 'error';

async function sendOne(env: Env, accessToken: string, token: string, msg: PushMessage): Promise<SendResult> {
  try {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          token,
          // Yalnız data: firebase-messaging-sw.js bildirimi kendisi gösterir (tıklayınca siteye döner).
          data: { title: msg.title, body: msg.body, link: msg.link, tag: msg.tag },
          webpush: { headers: { TTL: '172800', Urgency: 'high' } },
        },
      }),
    });
    if (res.ok) return 'ok';
    const text = await res.text();
    if (isDeadToken(res.status, text)) return 'dead';
    console.warn('fcm send failed', res.status, text.slice(0, 300));
    return 'error';
  } catch (err) {
    console.warn('fcm send error', String(err));
    return 'error';
  }
}

/** Sends `jobs` with limited parallelism; returns the result of each. */
async function sendAll(env: Env, jobs: { token: TokenLite; msg: PushMessage }[]): Promise<SendResult[]> {
  if (!jobs.length) return [];
  const accessToken = await googleAccessToken(env);
  const results: SendResult[] = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await sendOne(env, accessToken, jobs[i].token.token, jobs[i].msg);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, worker));
  return results;
}

/** Bekleyen duyuru ve yeni soru bildirimlerini gönderir. Bekleyen yoksa 2 okuma. */
export async function processPendingPush(env: Env): Promise<PushRunResult> {
  const db = new Firestore(env);
  const result: PushRunResult = { announcements: 0, poolUpdates: 0, sent: 0, failed: 0, removedTokens: 0 };

  const [anns, pools] = await Promise.all([
    db.query('announcements', { where: [['pushStatus', 'pending']], limit: MAX_ANNOUNCEMENTS }),
    db.query('poolUpdates', { where: [['pushStatus', 'pending']], limit: MAX_POOL_UPDATES }),
  ]);
  if (!anns.length && !pools.length) return result;

  // Sahiplen: başka bir çalıştırma aynı anda aldıysa önkoşul tutmaz, biz çekiliriz.
  const now = Date.now();
  const claimed = await db.commit(
    [...anns, ...pools].map((d) => ({
      merge: d.path,
      data: { pushStatus: 'sending', pushClaimedAt: now },
      ifUpdateTime: d.updateTime,
    })),
  );
  if (!claimed) return result;

  const tokens = await loadTokens(db);
  const dead = new Set<string>();
  const writes: Write[] = [];

  // Duyurular: her biri kendi hedefine.
  for (const a of anns) {
    const data = a.data as AnnouncementLite;
    const msg = announcementMessage(a.path.split('/').pop()!, data);
    const targets = tokens.filter((t) => !dead.has(t.path) && announcementMatches(data, t));
    const res = await sendAll(env, targets.map((token) => ({ token, msg })));
    const sent = res.filter((r) => r === 'ok').length;
    targets.forEach((t, i) => res[i] === 'dead' && dead.add(t.path));
    result.sent += sent;
    result.failed += res.length - sent;
    result.announcements++;
    writes.push({
      merge: a.path,
      data: { pushStatus: 'done', pushSent: sent, pushFailed: res.length - sent, pushTargets: targets.length, pushDoneAt: Date.now() },
    });
  }

  // Yeni sorular: öğrenci (anahtar) başına, ilgili tüm kayıtları tek mesajda topla.
  if (pools.length) {
    const updates = pools.map((p) => ({ path: p.path, data: p.data as PoolUpdateLite }));
    const jobs: { token: TokenLite; msg: PushMessage }[] = [];
    const perUpdate = new Map<string, number>();
    for (const t of tokens) {
      if (dead.has(t.path)) continue;
      const mine = updates.filter((u) => poolUpdateMatches(u.data, t));
      const msg = poolMessage(mine.map((u) => u.data));
      if (!msg) continue;
      jobs.push({ token: t, msg });
      for (const u of mine) perUpdate.set(u.path, (perUpdate.get(u.path) ?? 0) + 1);
    }
    const res = await sendAll(env, jobs);
    const sent = res.filter((r) => r === 'ok').length;
    jobs.forEach((j, i) => res[i] === 'dead' && dead.add(j.token.path));
    result.sent += sent;
    result.failed += res.length - sent;
    result.poolUpdates = pools.length;
    for (const u of updates) {
      writes.push({ merge: u.path, data: { pushStatus: 'done', pushTargets: perUpdate.get(u.path) ?? 0, pushDoneAt: Date.now() } });
    }
  }

  for (const path of dead) writes.push({ remove: path });
  result.removedTokens = dead.size;
  for (let i = 0; i < writes.length; i += 400) await db.commit(writes.slice(i, i + 400));
  console.log('push run', JSON.stringify(result));
  return result;
}

/** Yönetim paneli (ve seed betiği) gönderimi hemen başlatsın; işi arka planda yapar. */
export async function bildirimTetikle(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = env.ADMIN_URL && origin === env.ADMIN_URL ? origin : env.APP_URL;
  const headers = {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'POST',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return new Response('POST gerekli', { status: 405, headers });
  if (env.PUSH_LIMITER) {
    const { success } = await env.PUSH_LIMITER.limit({ key: 'push' });
    if (!success) return new Response('Çok sık. Cron birkaç dakika içinde gönderecek.', { status: 429, headers });
  }
  ctx.waitUntil(processPendingPush(env).catch((err) => console.error('push run failed', String((err as Error)?.stack ?? err))));
  return new Response('Bildirimler gönderiliyor', { status: 202, headers });
}


/**
 * Tek kullanıcıya anlık bildirim (ör. düello daveti). Kullanıcının kayıtlı
 * tarayıcı anahtarlarına gönderir, geçersizleri siler. Anahtar yoksa 1 okuma.
 */
export async function pushToUser(env: Env, uid: string, msg: PushMessage): Promise<number> {
  const db = new Firestore(env);
  const docs = await db.find({ parent: `users/${uid}`, collection: 'fcmTokens', limit: 10 });
  const tokens: TokenLite[] = docs
    .filter((d) => typeof d.data['token'] === 'string' && d.data['token'])
    .map((d) => ({ path: d.path, token: d.data['token'], role: d.data['role'], gradeLevel: d.data['gradeLevel'], grade: null }));
  if (!tokens.length) return 0;
  const results = await sendAll(env, tokens.map((token) => ({ token, msg })));
  const dead = tokens.filter((_, i) => results[i] === 'dead');
  if (dead.length) await db.commit(dead.map((t) => ({ remove: t.path }) as Write));
  return results.filter((r) => r === 'ok').length;
}
