/**
 * Düello odasının saf durum makinesi: zaman ve rastgelelik dışarıdan gelir,
 * böylece testte adım adım sürülebilir. DuelRoom (room.ts) bunu saklar,
 * zamanlayıcıyı (alarm) kurar ve sonucu yayınlar.
 */
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  type DuelAvatar,
  type DuelRanking,
  type DuelRoomConfig,
  type RevealAnswer,
  type RevealView,
  type RoomPhase,
  type RoomView,
} from '../../../src/app/models/duel-live';

/** Geri sayım (ilk soru) ve sonraki sorular için yayın payı. */
export const FIRST_LEAD_MS = 3800;
export const NEXT_LEAD_MS = 900;
export const REVEAL_MS = 3200;
/** Kapış: ilk doğrudan sonra gecikme telafisi için bekleme. */
export const GRACE_MS = 150;
/** Gecikme telafisi en çok bu kadar. */
export const MAX_COMP_MS = 150;
export const BASE_POINTS = 100;
export const MAX_BONUS = 50;
/** Kopan oyuncu bu süre içinde dönmezse oyundan düşer. */
export const DROP_AFTER_MS = 30_000;
/** Lobi ve bitmiş oda bu süre sonra kapanır. */
export const LOBBY_TTL_MS = 10 * 60_000;
export const FINISHED_TTL_MS = 10 * 60_000;

export interface RoomQuestion {
  id: string | null;
  categoryId: string | null;
  outcomeCode: string | null;
  prompt: string;
  options: string[];
  optionIds: string[] | null;
  correctIndex: number;
  explanation: string;
}

export interface Player {
  uid: string;
  name: string;
  avatar: DuelAvatar | null;
  grade: number | null;
  classIds: string[];
  joinedAt: number;
  connected: boolean;
  disconnectedAt: number | null;
  left: boolean;
  score: number;
  correct: number;
  answeredMs: number;
  /** Bu odada yanıtlanan soru sayısı (istatistik). */
  answeredCount: number;
  wonQuestions: number;
  rtt: number;
  tabAway: number;
  unlimited: boolean;
  dayPlayed: number;
}

export interface Answer {
  uid: string;
  choice: number;
  correct: boolean;
  /** Gösterimden cevaba, telafi sonrası (ms). */
  ms: number;
  at: number;
}

export interface QResult {
  index: number;
  winnerUid: string | null;
  answers: RevealAnswer[];
}

export interface RoomState {
  code: string;
  matchId: string;
  createdAt: number;
  hostUid: string;
  config: DuelRoomConfig;
  /** Seçilmiş sorular: count tanesi + 1 altın soru (beraberlik). */
  questions: RoomQuestion[];
  phase: RoomPhase;
  players: Player[];
  qIndex: number;
  showAt: number;
  endsAt: number;
  closingAt: number | null;
  revealUntil: number;
  answers: Answer[];
  history: QResult[];
  golden: boolean;
  finishedAt: number | null;
  forfeit: boolean;
  resultsSaved: boolean;
  badges: Record<string, string[]> | null;
  message: string | null;
}

export function randomCode(rand: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) s += ROOM_CODE_ALPHABET[Math.floor(rand() * ROOM_CODE_ALPHABET.length)];
  return s;
}

export function newRoom(
  code: string,
  matchId: string,
  hostUid: string,
  config: DuelRoomConfig,
  questions: RoomQuestion[],
  now: number,
): RoomState {
  return {
    code,
    matchId,
    createdAt: now,
    hostUid,
    config,
    questions,
    phase: 'lobby',
    players: [],
    qIndex: 0,
    showAt: 0,
    endsAt: 0,
    closingAt: null,
    revealUntil: 0,
    answers: [],
    history: [],
    golden: false,
    finishedAt: null,
    forfeit: false,
    resultsSaved: false,
    badges: null,
    message: null,
  };
}

/** 100 + kalan süreye göre en çok 50. */
export function pointsFor(ms: number, secPerQ: number): number {
  const total = secPerQ * 1000;
  const left = Math.max(0, total - Math.max(0, ms));
  return BASE_POINTS + Math.round((MAX_BONUS * left) / total);
}

/** Oyunda hâlâ sayılan oyuncular. */
export function activePlayers(s: RoomState): Player[] {
  return s.players.filter((p) => !p.left);
}

export function playerOf(s: RoomState, uid: string): Player | undefined {
  return s.players.find((p) => p.uid === uid);
}

export type JoinResult = { ok: true } | { ok: false; code: 'full' | 'started' };

export function join(
  s: RoomState,
  p: Omit<Player, 'joinedAt' | 'connected' | 'disconnectedAt' | 'left' | 'score' | 'correct' | 'answeredMs' | 'answeredCount' | 'wonQuestions' | 'rtt' | 'tabAway'>,
  now: number,
): JoinResult {
  const existing = playerOf(s, p.uid);
  if (existing) {
    existing.connected = true;
    existing.disconnectedAt = null;
    if (s.phase === 'lobby') existing.left = false;
    existing.name = p.name;
    existing.avatar = p.avatar;
    return { ok: true };
  }
  if (s.phase !== 'lobby') return { ok: false, code: 'started' };
  if (s.players.length >= s.config.maxPlayers) return { ok: false, code: 'full' };
  s.players.push({
    ...p,
    joinedAt: now,
    connected: true,
    disconnectedAt: null,
    left: false,
    score: 0,
    correct: 0,
    answeredMs: 0,
    answeredCount: 0,
    wonQuestions: 0,
    rtt: 0,
    tabAway: 0,
  });
  return { ok: true };
}

export function disconnect(s: RoomState, uid: string, now: number): void {
  const p = playerOf(s, uid);
  if (!p) return;
  p.connected = false;
  p.disconnectedAt = now;
  if (s.phase === 'lobby') {
    // Lobide bağlantısı kopan yer tutmasın (geri gelirse tekrar katılır).
    s.players = s.players.filter((x) => x.uid !== uid);
  }
}

/** Oyuncu kendisi çıktı. */
export function leave(s: RoomState, uid: string, now: number): void {
  if (s.phase === 'lobby') {
    s.players = s.players.filter((x) => x.uid !== uid);
    return;
  }
  const p = playerOf(s, uid);
  if (!p) return;
  p.left = true;
  p.connected = false;
  p.disconnectedAt = now;
  if (s.phase === 'question') maybeCloseEarly(s, now);
}

export function minPlayers(s: RoomState): number {
  return 2;
}

export type StartResult = { ok: true } | { ok: false; message: string };

export function canStart(s: RoomState, uid: string): StartResult {
  if (s.phase !== 'lobby') return { ok: false, message: 'Oyun zaten başladı.' };
  if (uid !== s.hostUid) return { ok: false, message: 'Oyunu odayı kuran başlatır.' };
  const ready = s.players.filter((p) => p.connected);
  if (ready.length < minPlayers(s)) return { ok: false, message: 'Başlamak için en az 2 oyuncu gerekli.' };
  const blocked = ready.filter((p) => p.dayPlayed < 0);
  if (blocked.length) return { ok: false, message: `${blocked[0].name} bugünkü ücretsiz düello hakkını kullandı.` };
  return { ok: true };
}

/** Lobiden ilk soruya. Bağlı olmayanlar atılır. */
export function start(s: RoomState, now: number): void {
  s.players = s.players.filter((p) => p.connected);
  s.qIndex = 0;
  s.golden = false;
  openQuestion(s, now + FIRST_LEAD_MS);
}

function openQuestion(s: RoomState, showAt: number): void {
  s.phase = 'question';
  s.showAt = showAt;
  s.endsAt = showAt + s.config.secPerQ * 1000;
  s.closingAt = null;
  s.answers = [];
}

export type AnswerResult = 'ok' | 'ignored';

export function answer(s: RoomState, uid: string, q: number, choice: number, now: number): AnswerResult {
  if (s.phase !== 'question' || q !== s.qIndex) return 'ignored';
  const p = playerOf(s, uid);
  if (!p || p.left) return 'ignored';
  if (s.answers.some((a) => a.uid === uid)) return 'ignored';
  if (now < s.showAt || now > s.endsAt + MAX_COMP_MS) return 'ignored';
  if (s.closingAt !== null && now > s.closingAt) return 'ignored';
  const question = s.questions[s.qIndex];
  if (!question || !Number.isInteger(choice) || choice < 0 || choice >= question.options.length) return 'ignored';
  const comp = Math.min(MAX_COMP_MS, Math.max(0, Math.round(p.rtt / 2)));
  const ms = Math.max(0, now - s.showAt - comp);
  const correct = choice === question.correctIndex;
  s.answers.push({ uid, choice, correct, ms, at: now });
  if (correct && s.config.mode === 'kapis' && s.closingAt === null) s.closingAt = now + GRACE_MS;
  maybeCloseEarly(s, now);
  return 'ok';
}

/** Herkes cevapladıysa beklemeden kapat. */
function maybeCloseEarly(s: RoomState, now: number): void {
  const active = activePlayers(s);
  const all = active.length > 0 && active.every((p) => s.answers.some((a) => a.uid === p.uid));
  if (all) s.closingAt = s.closingAt === null ? now : Math.min(s.closingAt, now);
}

/** Soruyu kapatır, puanları dağıtır, açıklamaya geçer. */
export function closeQuestion(s: RoomState, now: number): void {
  if (s.phase !== 'question') return;
  const q = s.questions[s.qIndex];
  const correct = s.answers.filter((a) => a.correct).sort((a, b) => a.ms - b.ms || a.at - b.at);
  const results: RevealAnswer[] = s.answers.map((a) => ({ uid: a.uid, choice: a.choice, correct: a.correct, ms: a.ms, points: 0 }));
  let winnerUid: string | null = null;
  if (s.config.mode === 'kapis') {
    const w = correct[0];
    if (w) {
      winnerUid = w.uid;
      const pts = pointsFor(w.ms, s.config.secPerQ);
      results.find((r) => r.uid === w.uid)!.points = pts;
    }
  } else {
    for (const a of correct) results.find((r) => r.uid === a.uid)!.points = pointsFor(a.ms, s.config.secPerQ);
    winnerUid = correct[0]?.uid ?? null;
  }
  for (const r of results) {
    const p = playerOf(s, r.uid);
    if (!p) continue;
    p.answeredCount++;
    if (r.correct) {
      p.correct++;
      p.answeredMs += r.ms;
    }
    if (r.points > 0) {
      p.score += r.points;
      if (s.config.mode === 'kapis') p.wonQuestions++;
    }
  }
  s.history.push({ index: s.qIndex, winnerUid, answers: results });
  s.phase = 'reveal';
  s.revealUntil = now + REVEAL_MS;
  s.closingAt = null;
  void q;
}

export function ranking(s: RoomState): DuelRanking[] {
  const sorted = [...s.players].sort(
    (a, b) =>
      Number(a.left) - Number(b.left) ||
      b.score - a.score ||
      b.correct - a.correct ||
      a.answeredMs - b.answeredMs ||
      a.joinedAt - b.joinedAt,
  );
  const out: DuelRanking[] = [];
  sorted.forEach((p, i) => {
    const prev = out[i - 1];
    const prevP = sorted[i - 1];
    const tied =
      !!prev && !!prevP && !p.left && !prevP.left && prevP.score === p.score && prevP.correct === p.correct && prevP.answeredMs === p.answeredMs;
    out.push({
      uid: p.uid,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      correct: p.correct,
      answeredMs: p.answeredMs,
      place: tied ? prev.place : i + 1,
      left: p.left,
      tabAway: p.tabAway,
    });
  });
  return out;
}

/** İlk iki oyuncu puanda berabere mi (altın soru gerekir mi)? */
export function topTied(s: RoomState): boolean {
  const r = [...activePlayers(s)].sort((a, b) => b.score - a.score);
  return r.length >= 2 && r[0].score === r[1].score;
}

/** Açıklamadan sonra: sonraki soru, altın soru ya da bitiş. */
export function advance(s: RoomState, now: number): void {
  if (s.phase !== 'reveal') return;
  const count = s.config.count;
  const next = s.qIndex + 1;
  if (activePlayers(s).length < 2) return finish(s, now, true);
  if (!s.golden && next < count && next < s.questions.length) {
    s.qIndex = next;
    return openQuestion(s, now + NEXT_LEAD_MS);
  }
  if (!s.golden && topTied(s) && s.questions.length > count) {
    s.golden = true;
    s.qIndex = count;
    return openQuestion(s, now + NEXT_LEAD_MS);
  }
  finish(s, now, false);
}

export function finish(s: RoomState, now: number, forfeit: boolean): void {
  s.phase = 'finished';
  s.finishedAt = now;
  s.forfeit = forfeit;
  s.closingAt = null;
}

/** Bir sonraki zamanlanmış iş (alarm), yoksa null. */
export function nextDeadline(s: RoomState): number | null {
  const drops = s.players
    .filter((p) => !p.left && !p.connected && p.disconnectedAt !== null && (s.phase === 'question' || s.phase === 'reveal'))
    .map((p) => p.disconnectedAt! + DROP_AFTER_MS);
  const base =
    s.phase === 'question'
      ? (s.closingAt ?? s.endsAt + MAX_COMP_MS)
      : s.phase === 'reveal'
        ? s.revealUntil
        : s.phase === 'lobby'
          ? s.createdAt + LOBBY_TTL_MS
          : s.phase === 'finished'
            ? (s.finishedAt ?? s.createdAt) + FINISHED_TTL_MS
            : null;
  const all = [...drops, ...(base === null ? [] : [base])];
  return all.length ? Math.min(...all) : null;
}

/** Zamanı gelmiş her şeyi yapar. Değişiklik olduysa true. */
export function tick(s: RoomState, now: number): boolean {
  let changed = false;
  if (s.phase === 'question' || s.phase === 'reveal') {
    for (const p of s.players) {
      if (!p.left && !p.connected && p.disconnectedAt !== null && now >= p.disconnectedAt + DROP_AFTER_MS) {
        p.left = true;
        changed = true;
      }
    }
    if (changed && activePlayers(s).length < 2) {
      if (s.phase === 'question') closeQuestion(s, now);
      finish(s, now, true);
      return true;
    }
    if (changed && s.phase === 'question') maybeCloseEarly(s, now);
  }
  for (let guard = 0; guard < 4; guard++) {
    if (s.phase === 'question' && now >= (s.closingAt ?? s.endsAt + MAX_COMP_MS)) {
      closeQuestion(s, now);
      changed = true;
    } else if (s.phase === 'reveal' && now >= s.revealUntil) {
      advance(s, now);
      changed = true;
    } else if (s.phase === 'lobby' && now >= s.createdAt + LOBBY_TTL_MS) {
      s.phase = 'closed';
      s.message = 'Oda süresi doldu.';
      changed = true;
    } else if (s.phase === 'finished' && now >= (s.finishedAt ?? 0) + FINISHED_TTL_MS) {
      s.phase = 'closed';
      changed = true;
    } else break;
  }
  return changed;
}

/** Rövanş: aynı oyuncular, yeni sorular. */
export function rematch(s: RoomState, matchId: string, questions: RoomQuestion[], now: number): void {
  s.matchId = matchId;
  s.questions = questions;
  s.phase = 'lobby';
  s.createdAt = now;
  s.players = s.players
    .filter((p) => p.connected && !p.left)
    .map((p) => ({ ...p, score: 0, correct: 0, answeredMs: 0, answeredCount: 0, wonQuestions: 0, tabAway: 0 }));
  s.qIndex = 0;
  s.history = [];
  s.answers = [];
  s.golden = false;
  s.finishedAt = null;
  s.forfeit = false;
  s.resultsSaved = false;
  s.badges = null;
  s.message = null;
}

/** Herkese giden görünüm: açık sorunun cevabı yok. */
export function view(s: RoomState): RoomView {
  const { refs: _refs, ...config } = s.config;
  const q = s.questions[s.qIndex];
  const showQuestion = (s.phase === 'question' || s.phase === 'reveal') && !!q;
  const last = s.history[s.history.length - 1];
  const reveal: RevealView | null =
    s.phase === 'reveal' && q && last && last.index === s.qIndex
      ? {
          index: s.qIndex,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          winnerUid: last.winnerUid,
          winnerMs: last.answers.find((a) => a.uid === last.winnerUid)?.ms ?? null,
          answers: last.answers,
          questionId: q.id,
          categoryId: q.categoryId,
          outcomeCode: q.outcomeCode,
          optionIds: q.optionIds,
        }
      : null;
  return {
    code: s.code,
    matchId: s.matchId,
    phase: s.phase,
    hostUid: s.hostUid,
    config,
    total: Math.min(s.config.count, s.questions.length),
    qIndex: s.qIndex,
    showAt: s.showAt,
    endsAt: s.endsAt,
    revealUntil: s.revealUntil,
    question: showQuestion ? { index: s.qIndex, prompt: q.prompt, options: q.options, golden: s.golden } : null,
    reveal,
    ranking: s.phase === 'finished' ? ranking(s) : null,
    forfeit: s.forfeit,
    badges: s.phase === 'finished' ? s.badges : null,
    message: s.message,
    players: s.players.map((p) => {
      const a = s.phase === 'question' ? s.answers.find((x) => x.uid === p.uid) : undefined;
      return {
        uid: p.uid,
        name: p.name,
        avatar: p.avatar,
        grade: p.grade,
        connected: p.connected,
        left: p.left,
        score: p.score,
        correct: p.correct,
        answered: !!a,
        // Kapış: yanlış yapan kilitlenir; hangi şıkkı seçtiği rakibe gitmez.
        locked: !!a && !a.correct && s.config.mode === 'kapis',
        rtt: p.rtt,
        limitReached: p.dayPlayed < 0,
      };
    }),
  };
}

/** Oyuncunun kendi cevabı (yalnız ona gider): soru açıkken neyi seçtiği. */
export function myAnswer(s: RoomState, uid: string): { choice: number; correct: boolean } | null {
  if (s.phase !== 'question') return null;
  const a = s.answers.find((x) => x.uid === uid);
  return a ? { choice: a.choice, correct: a.correct } : null;
}
