/**
 * Arkadaşlık (çocuk güvenli): isimle arama yok, mesaj yok. Arkadaş kodu ya
 * da ortak sınıf ile istek gönderilir, karşı taraf kabul edince iki tarafa
 * da users/{uid}/friends/{diğer} yazılır. Engellenen kişi istek ve davet
 * gönderemez. Öğretmen sınıfa friendsClassOnly koyarsa o sınıfın
 * öğrencileri yalnız sınıf arkadaşlarıyla arkadaş olabilir.
 */
import type { Env } from '../env';
import { HttpsError, type CallableRequest } from '../callable';
import { Firestore, type Write } from '../firestore';
import { avatarOf, displayName } from './results';
import { shareClass } from './api';
import { ROOM_CODE_ALPHABET, type FriendEntry, type FriendRequest } from '../../../src/app/models/duel-live';

const safeId = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v) ? v : '');
const REQUEST_COOLDOWN_MS = 24 * 3600_000;

function requireAuth(req: CallableRequest): string {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Önce giriş yapmalısın.');
  return req.auth.uid;
}

/** "ODI-7K3P" biçimi; kullanıcının yazdığını sadeleştirir. */
export function normalizeFriendCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.toUpperCase().replace(/[\s-]/g, '');
  if (s.startsWith('ODI')) s = s.slice(3);
  if (s.length !== 4) return null;
  for (const ch of s) if (!ROOM_CODE_ALPHABET.includes(ch)) return null;
  return `ODI-${s}`;
}

function randomFriendCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(4));
  return `ODI-${Array.from(b, (x) => ROOM_CODE_ALPHABET[x % ROOM_CODE_ALPHABET.length]).join('')}`;
}

function classIds(u: Record<string, any>): string[] {
  return Array.isArray(u.classIds) ? u.classIds.filter((x: unknown) => typeof x === 'string').slice(0, 10) : [];
}

function canDuel(u: Record<string, any>): boolean {
  return u.role !== 'parent' && u.gradeLevel !== 'okuloncesi' && !u.suspended;
}

/** Kendi arkadaş kodum (yoksa üretir). */
export async function arkadasKodum(req: CallableRequest, env: Env): Promise<{ code: string }> {
  const uid = requireAuth(req);
  const db = new Firestore(env);
  const me = await db.get(`users/${uid}`);
  if (!me.exists) throw new HttpsError('not-found', 'Hesap bulunamadı.');
  if (typeof me.data.friendCode === 'string' && me.data.friendCode) return { code: me.data.friendCode };
  for (let i = 0; i < 8; i++) {
    const code = randomFriendCode();
    const ok = await db.commit([
      { set: `friendCodes/${code}`, data: { uid, createdAt: Date.now() }, ifUpdateTime: null },
      { merge: `users/${uid}`, data: { friendCode: code }, mustExist: true },
    ]);
    if (ok) return { code };
  }
  throw new HttpsError('unavailable', 'Kod üretilemedi, tekrar dene.');
}

/** Sınıf arkadaşlarım (davet ve arkadaş ekleme için). */
export async function sinifArkadaslari(
  req: CallableRequest,
  env: Env,
): Promise<{ classmates: { uid: string; name: string; classId: string; className: string }[] }> {
  const uid = requireAuth(req);
  const db = new Firestore(env);
  const me = await db.get(`users/${uid}`);
  const ids = classIds(me.data).slice(0, 4);
  const out = new Map<string, { uid: string; name: string; classId: string; className: string }>();
  await Promise.all(
    ids.map(async (cid) => {
      const [cls, members] = await Promise.all([
        db.get(`classes/${cid}`),
        db.query({ parent: `classes/${cid}`, collection: 'members', limit: 60 }),
      ]);
      if (!cls.exists || !members.some((m) => m.id === uid)) return;
      for (const m of members) {
        if (m.id === uid || out.has(m.id)) continue;
        out.set(m.id, { uid: m.id, name: String(m.data.displayName ?? 'Öğrenci').slice(0, 40), classId: cid, className: String(cls.data.name ?? '') });
      }
    }),
  );
  return { classmates: [...out.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr')) };
}

/** Sınıfta "sadece sınıf içi arkadaşlık" açık mı? */
async function classOnly(db: Firestore, ids: string[]): Promise<boolean> {
  if (ids.length === 0) return false;
  const docs = await Promise.all(ids.map((cid) => db.get(`classes/${cid}`).catch(() => null)));
  return docs.some((d) => d?.exists && d.data.friendsClassOnly === true && !d.data.archived);
}

function friendDoc(uid: string, u: Record<string, any>, now: number): FriendEntry {
  return { uid, name: displayName(u), avatar: avatarOf(u), since: now, wins: 0, losses: 0, draws: 0 };
}

/** requests: var olan istek belgeleri ("from_to"), kabul edildi olarak işaretlenir. */
function befriendWrites(a: string, au: Record<string, any>, b: string, bu: Record<string, any>, now: number, requests: string[]): Write[] {
  return [
    { set: `users/${a}/friends/${b}`, data: friendDoc(b, bu, now) as unknown as Record<string, unknown> },
    { set: `users/${b}/friends/${a}`, data: friendDoc(a, au, now) as unknown as Record<string, unknown> },
    ...requests.map((id): Write => ({ merge: `friendRequests/${id}`, data: { status: 'accepted' }, mustExist: true })),
  ];
}

export async function arkadasEkle(req: CallableRequest, env: Env): Promise<{ status: 'sent' | 'friends' }> {
  const uid = requireAuth(req);
  const db = new Firestore(env);
  let target = safeId(req.data?.uid);
  if (!target) {
    const code = normalizeFriendCode(req.data?.code);
    if (!code) throw new HttpsError('invalid-argument', 'Arkadaş kodu ODI-XXXX biçiminde olmalı.');
    const c = await db.get(`friendCodes/${code}`);
    if (!c.exists) throw new HttpsError('not-found', 'Bu koda ait kimse bulunamadı.');
    target = String(c.data.uid);
  }
  if (target === uid) throw new HttpsError('invalid-argument', 'Kendini arkadaş ekleyemezsin 🙂');
  const now = Date.now();
  const [me, them, already, blockedByThem, blockedByMe, mine, reverse] = await Promise.all([
    db.get(`users/${uid}`),
    db.get(`users/${target}`),
    db.get(`users/${uid}/friends/${target}`),
    db.get(`users/${target}/blocks/${uid}`),
    db.get(`users/${uid}/blocks/${target}`),
    db.get(`friendRequests/${uid}_${target}`),
    db.get(`friendRequests/${target}_${uid}`),
  ]);
  if (!them.exists || !canDuel(them.data) || !canDuel(me.data)) throw new HttpsError('not-found', 'Bu kişi eklenemiyor.');
  if (already.exists) return { status: 'friends' };
  if (blockedByThem.exists || blockedByMe.exists) throw new HttpsError('permission-denied', 'Bu kişi eklenemiyor.');
  const myClasses = classIds(me.data);
  const theirClasses = classIds(them.data);
  if (!shareClass(myClasses, theirClasses) && ((await classOnly(db, myClasses)) || (await classOnly(db, theirClasses)))) {
    throw new HttpsError('permission-denied', 'Öğretmenin bu sınıfta sadece sınıf arkadaşlarıyla arkadaşlığa izin veriyor.');
  }
  if (reverse.exists && reverse.data.status === 'pending') {
    await db.commit(befriendWrites(uid, me.data, target, them.data, now, [`${target}_${uid}`, ...(mine.exists ? [`${uid}_${target}`] : [])]));
    return { status: 'friends' };
  }
  if (mine.exists && mine.data.status === 'pending' && now - Number(mine.data.createdAt ?? 0) < REQUEST_COOLDOWN_MS) {
    throw new HttpsError('resource-exhausted', 'Bu kişiye bugün zaten istek gönderdin.');
  }
  const request: Omit<FriendRequest, 'id'> = {
    from: uid,
    to: target,
    fromName: displayName(me.data),
    fromAvatar: avatarOf(me.data),
    toName: displayName(them.data),
    status: 'pending',
    createdAt: now,
  };
  await db.commit([{ set: `friendRequests/${uid}_${target}`, data: request as unknown as Record<string, unknown> }]);
  return { status: 'sent' };
}

export async function arkadasYanit(req: CallableRequest, env: Env): Promise<{ ok: true }> {
  const uid = requireAuth(req);
  const from = safeId(req.data?.from);
  if (!from) throw new HttpsError('invalid-argument', 'İstek bulunamadı.');
  const db = new Firestore(env);
  const r = await db.get(`friendRequests/${from}_${uid}`);
  if (!r.exists || r.data.to !== uid || r.data.status !== 'pending') throw new HttpsError('not-found', 'İstek bulunamadı.');
  if (req.data?.accept !== true) {
    await db.commit([{ merge: `friendRequests/${from}_${uid}`, data: { status: 'declined' } }]);
    return { ok: true };
  }
  const [me, them, blocked, mine] = await Promise.all([
    db.get(`users/${uid}`),
    db.get(`users/${from}`),
    db.get(`users/${uid}/blocks/${from}`),
    db.get(`friendRequests/${uid}_${from}`),
  ]);
  if (!them.exists || blocked.exists) throw new HttpsError('not-found', 'Bu kişi eklenemiyor.');
  await db.commit(befriendWrites(uid, me.data, from, them.data, Date.now(), [`${from}_${uid}`, ...(mine.exists ? [`${uid}_${from}`] : [])]));
  return { ok: true };
}

export async function arkadasSil(req: CallableRequest, env: Env): Promise<{ ok: true }> {
  const uid = requireAuth(req);
  const other = safeId(req.data?.uid);
  if (!other) throw new HttpsError('invalid-argument', 'Kişi seçilmedi.');
  const db = new Firestore(env);
  const writes: Write[] = [{ delete: `users/${uid}/friends/${other}` }, { delete: `users/${other}/friends/${uid}` }];
  if (req.data?.block === true) {
    writes.push({ set: `users/${uid}/blocks/${other}`, data: { uid: other, at: Date.now() } });
    writes.push({ delete: `friendRequests/${uid}_${other}` });
    writes.push({ delete: `friendRequests/${other}_${uid}` });
  }
  await db.commit(writes);
  return { ok: true };
}

export async function engelKaldir(req: CallableRequest, env: Env): Promise<{ ok: true }> {
  const uid = requireAuth(req);
  const other = safeId(req.data?.uid);
  if (!other) throw new HttpsError('invalid-argument', 'Kişi seçilmedi.');
  await new Firestore(env).commit([{ delete: `users/${uid}/blocks/${other}` }]);
  return { ok: true };
}

