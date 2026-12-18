/**
 * Düello uçları:
 *  - duelCreate (callable): oda kurar, KEY döner.
 *  - duelInvite (callable): arkadaşa / sınıf arkadaşına davet bırakır.
 *  - GET /api/duel/ws?code=: WebSocket'i odaya devreder.
 */
import type { Env } from '../env';
import { HttpsError, type CallableRequest } from '../callable';
import { Firestore } from '../firestore';
import { pushToUser } from '../push';
import type { PushMessage } from '../pushLogic';
import { randomCode } from './logic';
import { loadProfile } from './results';
import type { InitBody, RoomInfo } from './room';
import {
  DUEL_COUNTS,
  DUEL_INVITE_TTL_MS,
  DUEL_SECONDS,
  FREE_DAILY_DUELS,
  MAX_STUDENT_ROOM,
  MAX_TEACHER_ROOM,
  normalizeRoomCode,
  type DuelInvite,
  type DuelRoomConfig,
} from '../../../src/app/models/duel-live';
import { MAX_MIX_CATEGORIES } from './questions';

const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const safeId = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v) ? v : '');

function stub(env: Env, code: string): DurableObjectStub {
  return env.DUEL_ROOM.get(env.DUEL_ROOM.idFromName(code));
}

export async function roomInfo(env: Env, code: string): Promise<RoomInfo> {
  const res = await stub(env, code).fetch('https://room/info');
  return (await res.json()) as RoomInfo;
}

/** İstemciden gelen ayarı doğrular ve sınırlar. */
export function cleanConfig(data: any, teacher: boolean): DuelRoomConfig {
  const source = data?.source === 'speed' ? 'speed' : 'pool';
  const refs = Array.isArray(data?.refs) ? data.refs.map(safeId).filter(Boolean) : [];
  const unique = [...new Set<string>(refs)].slice(0, 60);
  if (unique.length === 0) throw new HttpsError('invalid-argument', 'Bir ders ya da konu seç.');
  if (source === 'speed' && unique.length !== 1) throw new HttpsError('invalid-argument', 'Bir Hız Turu seç.');
  const count = (DUEL_COUNTS as readonly number[]).includes(Number(data?.count)) ? Number(data.count) : 10;
  const secPerQ = (DUEL_SECONDS as readonly number[]).includes(Number(data?.secPerQ)) ? Number(data.secPerQ) : 20;
  const hostPlays = teacher ? data?.hostPlays !== false : true;
  const cap = teacher ? MAX_TEACHER_ROOM : MAX_STUDENT_ROOM;
  const maxPlayers = Math.min(cap, Math.max(2, Math.floor(Number(data?.maxPlayers) || 2)));
  const mode = data?.mode === 'herkes' ? 'herkes' : 'kapis';
  const grade = Number.isInteger(data?.grade) && data.grade >= 1 && data.grade <= 12 ? data.grade : null;
  return {
    source,
    refs: unique.length > MAX_MIX_CATEGORIES * 5 ? unique.slice(0, MAX_MIX_CATEGORIES * 5) : unique,
    title: clip(data?.title, 80) || 'Düello',
    subject: clip(data?.subject, 40),
    levelLabel: clip(data?.levelLabel, 30),
    grade,
    mode,
    count,
    secPerQ,
    maxPlayers,
    hostPlays,
    classId: teacher ? safeId(data?.classId) || null : null,
  };
}

export async function duelCreate(req: CallableRequest, env: Env): Promise<{ code: string; count: number }> {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Önce giriş yapmalısın.');
  const uid = req.auth.uid;
  const prof = await loadProfile(env, uid, Date.now());
  if (prof.denied) throw new HttpsError('permission-denied', prof.denied);
  const teacher = prof.role === 'teacher' || prof.role === 'admin';
  const config = cleanConfig(req.data, teacher);
  if (config.classId) {
    const cls = await new Firestore(env).get(`classes/${config.classId}`);
    if (!cls.exists || cls.data.teacherId !== uid) throw new HttpsError('permission-denied', 'Bu sınıfın öğretmeni değilsin.');
  }
  const teacherRoom = teacher && !config.hostPlays;
  if (!teacherRoom && !prof.unlimited && prof.dayPlayed >= FREE_DAILY_DUELS) {
    throw new HttpsError('resource-exhausted', `Ücretsiz hesapta günde ${FREE_DAILY_DUELS} düello oynanabilir. Yarın yine gel!`);
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = randomCode();
    const body: InitBody = { code, hostUid: uid, config, teacherRoom };
    const res = await stub(env, code).fetch('https://room/init', { method: 'POST', body: JSON.stringify(body) });
    if (res.status === 409) continue;
    if (res.status === 422) {
      const j = (await res.json()) as { available?: number };
      throw new HttpsError(
        'failed-precondition',
        j.available
          ? `Bu seçimde sadece ${j.available} soru var. Daha az soru seç ya da "Karışık" dene.`
          : 'Bu seçimde henüz soru yok. Başka bir konu ya da "Karışık" dene.',
      );
    }
    if (!res.ok) throw new HttpsError('internal', 'Oda kurulamadı, biraz sonra tekrar dene.');
    const j = (await res.json()) as { count: number };
    return { code, count: j.count };
  }
  throw new HttpsError('unavailable', 'Oda kodu üretilemedi, tekrar dene.');
}

/** İki kullanıcı ortak bir sınıfta mı? */
export function shareClass(a: string[], b: string[]): boolean {
  return a.some((x) => b.includes(x));
}

/** Düello daveti bildirimi; tag aynı oda için tek bildirim bırakır. */
export function inviteMessage(fromName: string, title: string, code: string): PushMessage {
  return {
    title: `⚔️ ${fromName} seni düelloya çağırıyor`,
    body: `${title} · Kod: ${code} · 2 dakika içinde katıl!`,
    link: `/duello/${code}`,
    tag: `duel-${code}`,
  };
}

export async function duelInvite(req: CallableRequest, env: Env, ctx?: ExecutionContext): Promise<{ ok: true }> {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Önce giriş yapmalısın.');
  const uid = req.auth.uid;
  const to = safeId(req.data?.to);
  const code = normalizeRoomCode(req.data?.code);
  if (!to || !code || to === uid) throw new HttpsError('invalid-argument', 'Davet bilgisi eksik.');
  const info = await roomInfo(env, code);
  if (!info.exists || info.phase !== 'lobby') throw new HttpsError('failed-precondition', 'Oda artık açık değil.');
  if (info.hostUid !== uid && !info.players?.includes(uid)) throw new HttpsError('permission-denied', 'Bu odada değilsin.');
  if (info.players?.includes(to)) return { ok: true };
  const db = new Firestore(env);
  const [friend, blocked, me, them] = await Promise.all([
    db.get(`users/${uid}/friends/${to}`),
    db.get(`users/${to}/blocks/${uid}`),
    db.get(`users/${uid}`),
    db.get(`users/${to}`),
  ]);
  if (blocked.exists || !them.exists) throw new HttpsError('permission-denied', 'Bu kişiye davet gönderilemiyor.');
  const mine: string[] = Array.isArray(me.data.classIds) ? me.data.classIds : [];
  const theirs: string[] = Array.isArray(them.data.classIds) ? them.data.classIds : [];
  if (!friend.exists && !shareClass(mine, theirs)) {
    throw new HttpsError('permission-denied', 'Sadece arkadaşlarını ve sınıf arkadaşlarını çağırabilirsin.');
  }
  const now = Date.now();
  const id = `${uid}_${code}`;
  const invite: Omit<DuelInvite, 'id'> = {
    fromUid: uid,
    fromName: clip(me.data.displayName, 40) || 'Bir arkadaşın',
    code,
    title: info.title ?? 'Düello',
    subject: info.subject ?? '',
    createdAt: now,
    expiresAt: now + DUEL_INVITE_TTL_MS,
  };
  await db.commit([{ set: `users/${to}/duelInvites/${id}`, data: invite as unknown as Record<string, unknown> }]);
  // Site kapalıysa da haberi olsun: tarayıcı bildirimi (anahtarı yoksa sessizce geçer).
  const push = pushToUser(env, to, inviteMessage(invite.fromName, invite.title, code)).catch((err) => {
    console.warn('duel invite push', String(err));
    return 0;
  });
  if (ctx) ctx.waitUntil(push);
  else await push;
  return { ok: true };
}

/** WebSocket bağlantısını kodun odasına devreder. */
export async function duelSocket(request: Request, env: Env): Promise<Response> {
  if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket gerekli', { status: 426 });
  const code = normalizeRoomCode(new URL(request.url).searchParams.get('code'));
  if (!code) return new Response('geçersiz kod', { status: 400 });
  const origin = request.headers.get('Origin');
  if (origin && !isAllowedOrigin(origin, env)) return new Response('origin', { status: 403 });
  return stub(env, code).fetch(request);
}

export function isAllowedOrigin(origin: string, env: Env): boolean {
  try {
    const host = new URL(origin).host;
    const app = new URL(env.APP_URL).host;
    return host === app || host.startsWith('localhost:') || host.endsWith('.workers.dev') || origin === 'capacitor://localhost' || origin === 'https://localhost';
  } catch {
    return false;
  }
}
