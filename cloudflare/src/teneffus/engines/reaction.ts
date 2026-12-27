import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EnginePlayer, TeneffusGameEngine } from '../../../../src/app/models/teneffus/engine';
import type { ReactionAction, ReactionView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';

interface ReactionConfig {
  maxRounds: number;
}

interface ReactionState {
  players: [EnginePlayer, EnginePlayer];
  round: number;
  maxRounds: number;
  phase: 'wait' | 'go' | 'reveal' | 'done';
  scores: [number, number];
  goAt: number;
  lastSummary: string | null;
  lastMs: [number | null, number | null];
  deadline: number | null;
}

function randomDelayMs(): number {
  return 1800 + Math.floor(Math.random() * 2800);
}

export const reactionEngine: TeneffusGameEngine<ReactionState, ReactionAction, ReactionConfig> = {
  meta: getTeneffusGame('reaction'),

  defaultConfig(): ReactionConfig {
    return { maxRounds: 5 };
  },

  validateConfig(raw): ReactionConfig {
    const maxRounds = [3, 5, 7].includes(Number(raw?.['maxRounds'])) ? Number(raw?.['maxRounds']) : 5;
    return { maxRounds };
  },

  createInitialState(players, config, now): ReactionState {
    const p0 = players[0];
    const p1 = players[1] ?? { uid: 'bot_react', name: 'Refleks Bot', isBot: true, team: null };
    const goAt = now + randomDelayMs();
    return {
      players: [p0, p1],
      round: 1,
      maxRounds: config.maxRounds,
      phase: 'wait',
      scores: [0, 0],
      goAt,
      lastSummary: null,
      lastMs: [null, null],
      deadline: goAt,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.phase === 'done' || state.phase === 'reveal') return { ok: false, state, error: 'Yeni tur hazırlanıyor.' };
    if (action?.kind !== 'tap') return { ok: false, state, error: 'Geçersiz hamle.' };
    const pIdx = state.players.findIndex((p) => p.uid === uid) as -1 | 0 | 1;
    if (pIdx === -1) return { ok: false, state, error: 'Oyuncu bulunamadı.' };
    const oppIdx: 0 | 1 = pIdx === 0 ? 1 : 0;
    const scores: [number, number] = [...state.scores];
    const needed = Math.floor(state.maxRounds / 2) + 1;

    if (state.phase === 'wait') {
      // Erken basma faulü! Rakip puanı alır.
      scores[oppIdx] += 1;
      const done = scores[oppIdx] >= needed || state.round >= state.maxRounds;
      const summary = `🚫 ${state.players[pIdx].name} erken bastı (FAUL)! Puan ${state.players[oppIdx].name}'a gitti!`;
      return {
        ok: true,
        state: { ...state, scores, phase: done ? 'done' : 'reveal', lastSummary: summary, lastMs: [null, null], deadline: done ? null : now + 2200 },
        event: { kind: 'miss', text: summary, byUid: uid },
      };
    }

    const ms = Math.max(1, now - state.goAt);
    scores[pIdx] += 1;
    const done = scores[pIdx] >= needed || state.round >= state.maxRounds;
    const lastMs: [number | null, number | null] = pIdx === 0 ? [ms, null] : [null, ms];
    const summary = `⚡ ${state.players[pIdx].name} ${ms} ms ile turu aldı!`;
    return {
      ok: true,
      state: { ...state, scores, phase: done ? 'done' : 'reveal', lastSummary: summary, lastMs, deadline: done ? null : now + 2200 },
      event: { kind: done ? 'win' : 'score', text: summary, byUid: uid },
    };
  },

  tick(state, now) {
    if (state.phase === 'done' || !state.deadline || now < state.deadline) return { state, changed: false };
    if (state.phase === 'wait') {
      return {
        state: { ...state, phase: 'go', goAt: now, deadline: now + 5000 },
        changed: true,
        event: { kind: 'hit', text: '🟢 ŞİMDİ BAS!' },
      };
    }
    if (state.phase === 'go') {
      const done = state.round >= state.maxRounds;
      return {
        state: { ...state, phase: done ? 'done' : 'reveal', lastSummary: 'Kimse basmadı!', deadline: done ? null : now + 1800 },
        changed: true,
      };
    }
    const goAt = now + randomDelayMs();
    return {
      state: { ...state, round: state.round + 1, phase: 'wait', goAt, lastSummary: null, lastMs: [null, null], deadline: goAt },
      changed: true,
    };
  },

  nextDeadline(state) {
    return state.phase === 'done' ? null : state.deadline;
  },

  projectState(state): ReactionView {
    return {
      players: [state.players[0].uid, state.players[1].uid],
      round: state.round,
      maxRounds: state.maxRounds,
      phase: state.phase,
      scores: state.scores,
      lastSummary: state.lastSummary,
      lastMs: state.lastMs,
      deadline: state.phase === 'wait' ? null : state.deadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (state.phase !== 'done') return null;
    const [s0, s1] = state.scores;
    const winnerUids = s0 > s1 ? [state.players[0].uid] : s1 > s0 ? [state.players[1].uid] : [];
    const rankings = [0, 1]
      .map((i) => ({ uid: state.players[i].uid, name: state.players[i].name, score: state.scores[i], place: 1, team: state.players[i].team, isBot: state.players[i].isBot }))
      .sort((a, b) => b.score - a.score);
    rankings[0].place = 1;
    rankings[1].place = rankings[0].score === rankings[1].score ? 1 : 2;
    return {
      winnerUids,
      summary: winnerUids.length ? `${rankings[0].name} Reaksiyon Düellosu'nu ${s0}–${s1} kazandı!` : `Maç ${s0}–${s1} berabere!`,
      rankings,
    };
  },

  botAction(state, _botUid) {
    if (state.phase !== 'go') return null;
    return { kind: 'tap' };
  },
};
