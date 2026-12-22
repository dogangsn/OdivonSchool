/**
 * Düellonun Firestore ile tek temas noktaları: katılırken profil (ad, avatar,
 * abonelik, günlük hak), başlarken günlük sayaç, bitince sonuçlar
 * (duelHistory, duelStats, rozet, arkadaş skoru, sınıf Takip sayaçları).
 */
import type { Env } from '../env';
import { Firestore, type Write } from '../firestore';
import type { Player, RoomState } from './logic';
import { ranking } from './logic';
import { effectivePlan } from '../../../src/app/models/subscription';
import {
  DEFAULT_DUEL_ELO,
  DUEL_BADGES,
  DUEL_XP,
  computeEloDelta,
  istanbulDay,
  istanbulWeek,
  type DuelAvatar,
  type DuelHistoryEntry,
  type DuelStats,
} from '../../../src/app/models/duel-live';

export interface Profile {
  uid: string;
  name: string;
  avatar: DuelAvatar | null;
  grade: number | null;
  role: string;
  classIds: string[];
  badges: string[];
  unlimited: boolean;
  /** Bugün (İstanbul) başlatılan düello sayısı. */
  dayPlayed: number;
  /** Katılamaz: nedeni. */
  denied: string | null;
}

export function displayName(u: Record<string, any>): string {
  const n = typeof u.displayName === 'string' ? u.displayName.trim() : '';
  if (n) return n.slice(0, 40);
  if (typeof u.username === 'string' && u.username) return u.username.slice(0, 40);
  return 'Öğrenci';
}

export function avatarOf(u: Record<string, any>): DuelAvatar | null {
  const a = u.avatar;
  return a && typeof a.a === 'string' && typeof a.bg === 'string' && typeof a.f === 'string' ? { a: a.a, bg: a.bg, f: a.f } : null;
}

export async function loadProfile(env: Env, uid: string, now: number): Promise<Profile> {
  const db = new Firestore(env);
  const [user, seat, stats] = await Promise.all([
    db.get(`users/${uid}`),
    db.get(`schoolSeats/${uid}`).catch(() => null),
    db.get(`duelStats/${uid}`).catch(() => null),
  ]);
  const u = user.data;
  const role = String(u.role ?? 'student');
  const withSeat = seat?.exists ? { ...u, schoolLicense: { expiresAt: Number(seat.data.expiresAt ?? 0) } } : u;
  const unlimited = role === 'teacher' || role === 'admin' || effectivePlan(withSeat as any, now) !== 'free';
  const st = stats?.exists ? stats.data : {};
  const dayPlayed = st.day === istanbulDay(now) ? Number(st.dayPlayed ?? 0) : 0;
  let denied: string | null = null;
  if (!user.exists) denied = 'Hesap bulunamadı.';
  else if (u.suspended) denied = 'Hesabın askıya alınmış.';
  else if (role === 'parent') denied = 'Düello öğrenciler içindir.';
  else if (u.gradeLevel === 'okuloncesi') denied = 'Düello okul öncesi için kapalı.';
  return {
    uid,
    name: displayName(u),
    avatar: avatarOf(u),
    grade: typeof u.grade === 'number' ? u.grade : null,
    role,
    classIds: Array.isArray(u.classIds) ? u.classIds.filter((x: unknown) => typeof x === 'string').slice(0, 20) : [],
    badges: Array.isArray(u.badges) ? u.badges : [],
    unlimited,
    dayPlayed,
    denied,
  };
}

/** Ücretsiz oyuncuların bugünkü hakkından bir düşer. */
export async function countDailyStart(env: Env, players: Player[], now: number): Promise<void> {
  if (players.length === 0) return;
  const db = new Firestore(env);
  const day = istanbulDay(now);
  const writes: Write[] = players.map((p) => ({
    merge: `duelStats/${p.uid}`,
    data: { uid: p.uid, day, dayPlayed: Math.max(0, p.dayPlayed) + 1, updatedAt: now },
  }));
  await db.commit(writes);
}

export type Outcome = 'win' | 'loss' | 'draw';

/** 2 kişide klasik; kalabalıkta tek birinci kazanır, ortak birincilik beraberlik. */
export function outcomes(s: RoomState): Map<string, Outcome> {
  const r = ranking(s);
  const out = new Map<string, Outcome>();
  const firsts = r.filter((x) => x.place === 1 && !x.left);
  for (const x of r) {
    if (x.left) out.set(x.uid, 'loss');
    else if (x.place === 1) out.set(x.uid, firsts.length > 1 ? 'draw' : 'win');
    else out.set(x.uid, 'loss');
  }
  return out;
}

/** Bu maçla kazanılan düello rozetleri. */
export function earnedBadges(before: Partial<DuelStats>, after: DuelStats, p: Player, mode: string, owned: string[]): string[] {
  const got: string[] = [];
  if ((before.played ?? 0) === 0) got.push(DUEL_BADGES.first);
  if (after.streak >= 5) got.push(DUEL_BADGES.streak5);
  if (after.wins >= 25) got.push(DUEL_BADGES.wins25);
  if (mode === 'kapis' && p.wonQuestions >= 8) got.push(DUEL_BADGES.kapis8);
  return got.filter((b) => !owned.includes(b));
}

export function nextStats(
  prev: Partial<DuelStats>,
  p: Player,
  o: Outcome,
  points: number,
  now: number,
  oppAvgElo = DEFAULT_DUEL_ELO,
): DuelStats {
  const week = istanbulWeek(now);
  const day = istanbulDay(now);
  const sameWeek = prev.week === week;
  const streak = o === 'win' ? (prev.streak ?? 0) + 1 : o === 'draw' ? (prev.streak ?? 0) : 0;
  const prevElo = typeof prev.elo === 'number' && Number.isFinite(prev.elo) ? prev.elo : DEFAULT_DUEL_ELO;
  const elo = Math.max(600, prevElo + computeEloDelta(prevElo, oppAvgElo, o));
  const bestElo = Math.max(prev.bestElo ?? DEFAULT_DUEL_ELO, elo);
  return {
    uid: p.uid,
    name: p.name,
    avatar: p.avatar,
    played: (prev.played ?? 0) + 1,
    wins: (prev.wins ?? 0) + (o === 'win' ? 1 : 0),
    losses: (prev.losses ?? 0) + (o === 'loss' ? 1 : 0),
    draws: (prev.draws ?? 0) + (o === 'draw' ? 1 : 0),
    streak,
    bestStreak: Math.max(prev.bestStreak ?? 0, streak),
    answered: (prev.answered ?? 0) + p.answeredCount,
    correct: (prev.correct ?? 0) + p.correct,
    day,
    dayPlayed: prev.day === day ? Number(prev.dayPlayed ?? 0) : 0,
    week,
    weekWins: (sameWeek ? (prev.weekWins ?? 0) : 0) + (o === 'win' ? 1 : 0),
    weekPoints: (sameWeek ? (prev.weekPoints ?? 0) : 0) + points,
    elo,
    bestElo,
    updatedAt: now,
  };
}

/** Sonuçları yazar; oyuncu başına yeni rozetleri döner. */
export async function saveResults(
  env: Env,
  s: RoomState,
  profiles: Map<string, Profile>,
  now: number,
): Promise<Record<string, string[]>> {
  const db = new Firestore(env);
  const r = ranking(s);
  const outs = outcomes(s);
  const total = Math.min(s.config.count, s.questions.length) + (s.golden ? 1 : 0);
  const badges: Record<string, string[]> = {};
  const players = s.players;
  const prevStats = await Promise.all(players.map((p) => db.get(`duelStats/${p.uid}`).catch(() => null)));

  const prevElos = players.map((_, i) => {
    const raw = prevStats[i]?.exists ? prevStats[i]!.data.elo : undefined;
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : DEFAULT_DUEL_ELO;
  });

  const writes: Write[] = [];
  players.forEach((p, i) => {
    const me = r.find((x) => x.uid === p.uid)!;
    const o = outs.get(p.uid) ?? 'loss';
    const prev = (prevStats[i]?.exists ? prevStats[i]!.data : {}) as Partial<DuelStats>;
    const oppElos = prevElos.filter((_, idx) => idx !== i);
    const oppAvgElo = oppElos.length ? oppElos.reduce((a, b) => a + b, 0) / oppElos.length : DEFAULT_DUEL_ELO;
    const next = nextStats(prev, p, o, p.score, now, oppAvgElo);
    const hist: DuelHistoryEntry = {
      matchId: s.matchId,
      code: s.code,
      title: s.config.title,
      subject: s.config.subject,
      mode: s.config.mode,
      players: r.map((x) => ({ uid: x.uid, name: x.name, score: x.score, place: x.place })),
      myScore: p.score,
      myCorrect: p.correct,
      total,
      place: me.place,
      outcome: o,
      forfeit: s.forfeit,
      at: now,
    };
    writes.push({ set: `users/${p.uid}/duelHistory/${s.matchId}`, data: hist as unknown as Record<string, unknown> });
    writes.push({ set: `duelStats/${p.uid}`, data: next as unknown as Record<string, unknown> });
    const owned = profiles.get(p.uid)?.badges ?? [];
    const got = earnedBadges(prev, next, p, s.config.mode, owned);
    badges[p.uid] = got;
    const userTransforms: { field: string; increment?: number; arrayUnion?: unknown[] }[] = [];
    if (got.length) userTransforms.push({ field: 'badges', arrayUnion: got });
    userTransforms.push({ field: 'xp', increment: DUEL_XP[o] });
    writes.push({
      merge: `users/${p.uid}`,
      data: {},
      mustExist: true,
      transforms: userTransforms as any,
    });
  });
  await db.commit(writes);

  // Arkadaş skoru (iki kişilik maçta, arkadaşlarsa).
  if (players.length === 2) {
    const [a, b] = players;
    const [ab, ba] = await Promise.all([
      db.get(`users/${a.uid}/friends/${b.uid}`).catch(() => null),
      db.get(`users/${b.uid}/friends/${a.uid}`).catch(() => null),
    ]);
    const field = (o: Outcome) => (o === 'win' ? 'wins' : o === 'loss' ? 'losses' : 'draws');
    const fw: Write[] = [];
    if (ab?.exists) fw.push({ merge: `users/${a.uid}/friends/${b.uid}`, data: {}, mustExist: true, transforms: [{ field: field(outs.get(a.uid)!), increment: 1 }] });
    if (ba?.exists) fw.push({ merge: `users/${b.uid}/friends/${a.uid}`, data: {}, mustExist: true, transforms: [{ field: field(outs.get(b.uid)!), increment: 1 }] });
    if (fw.length) await db.commit(fw).catch(() => undefined);
  }

  // Öğretmenin Takip sekmesi: sınıf ilerleme belgesine düello sayaçları.
  await Promise.all(
    players.flatMap((p) =>
      p.classIds.map((cid) =>
        db
          .commit([
            {
              merge: `classes/${cid}/progress/${p.uid}`,
              data: {},
              mustExist: true,
              transforms: [
                { field: 'duel.played', increment: 1 },
                { field: 'duel.wins', increment: outs.get(p.uid) === 'win' ? 1 : 0 },
                { field: 'duel.answered', increment: p.answeredCount },
                { field: 'duel.correct', increment: p.correct },
              ],
            },
          ])
          .catch(() => undefined),
      ),
    ),
  );
  return badges;
}
