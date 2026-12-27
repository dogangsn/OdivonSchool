import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { TriviaTfAction, TriviaTfView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';
import { TRIVIA_TF_BANK, type TriviaStatement } from '../wordBanks2';

interface TriviaConfig {
  maxRounds: number;
  roundSec: number;
}

interface TriviaState {
  phase: 'question' | 'reveal' | 'done';
  round: number;
  maxRounds: number;
  roundSec: number;
  deck: TriviaStatement[];
  players: EnginePlayer[];
  answers: Record<string, { value: boolean; at: number }>;
  startedAt: number;
  scores: Record<string, number>;
  deadline: number | null;
}

function shuffle<T>(arr: readonly T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function scoreRound(state: TriviaState, now: number): TriviaState {
  const q = state.deck[(state.round - 1) % state.deck.length];
  const scores = { ...state.scores };
  for (const p of state.players) {
    const ans = state.answers[p.uid];
    if (ans && ans.value === q.correct) {
      const elapsed = Math.max(0, ans.at - state.startedAt);
      const speedBonus = Math.max(0, Math.round(10 - elapsed / 1500));
      scores[p.uid] = (scores[p.uid] ?? 0) + 15 + speedBonus;
    }
  }
  return { ...state, scores, phase: 'reveal', deadline: now + 3500 };
}

export const triviaTfEngine: TeneffusGameEngine<TriviaState, TriviaTfAction, TriviaConfig> = {
  meta: getTeneffusGame('trivia_tf'),

  defaultConfig(): TriviaConfig {
    return { maxRounds: 6, roundSec: 12 };
  },

  validateConfig(raw): TriviaConfig {
    return {
      maxRounds: Math.min(10, Math.max(3, Number(raw?.['maxRounds']) || 6)),
      roundSec: Math.min(20, Math.max(8, Number(raw?.['roundSec']) || 12)),
    };
  },

  createInitialState(players, config, now): TriviaState {
    const scores: Record<string, number> = {};
    for (const p of players) scores[p.uid] = 0;
    return {
      phase: 'question',
      round: 1,
      maxRounds: config.maxRounds,
      roundSec: config.roundSec,
      deck: shuffle(TRIVIA_TF_BANK),
      players,
      answers: {},
      startedAt: now,
      scores,
      deadline: now + config.roundSec * 1000,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.phase !== 'question') return { ok: false, state, error: 'Sonraki soru bekleniyor.' };
    if (!state.players.some((p) => p.uid === uid)) return { ok: false, state, error: 'Oyuncu bulunamadı.' };
    if (action?.kind !== 'answer' || typeof action.value !== 'boolean') return { ok: false, state, error: 'Doğru veya Uydurma seç.' };
    if (state.answers[uid]) return { ok: false, state, error: 'Bu soruda seçimini yaptın.' };

    const answers = { ...state.answers, [uid]: { value: action.value, at: now } };
    const updated = { ...state, answers };
    if (Object.keys(answers).length >= state.players.length) {
      return { ok: true, state: scoreRound(updated, now) };
    }
    return { ok: true, state: updated };
  },

  tick(state, now) {
    if (state.phase === 'done' || !state.deadline || now < state.deadline) return { state, changed: false };
    if (state.phase === 'question') return { state: scoreRound(state, now), changed: true };
    if (state.round >= state.maxRounds) return { state: { ...state, phase: 'done', deadline: null }, changed: true };
    return {
      state: {
        ...state,
        phase: 'question',
        round: state.round + 1,
        answers: {},
        startedAt: now,
        deadline: now + state.roundSec * 1000,
      },
      changed: true,
    };
  },

  skipTurn(state, now) {
    if (state.phase === 'question') return { state: scoreRound(state, now), changed: true };
    if (state.phase === 'reveal') return this.tick(state, state.deadline ?? now, {} as any);
    return { state, changed: false };
  },

  nextDeadline(state) {
    return state.phase === 'done' ? null : state.deadline;
  },

  projectState(state, viewerUid, role: ViewerRole): TriviaTfView {
    const q = state.deck[(state.round - 1) % state.deck.length];
    return {
      phase: state.phase,
      round: state.round,
      maxRounds: state.maxRounds,
      statement: q.statement,
      myChoice: role === 'player' ? state.answers[viewerUid]?.value ?? null : null,
      answeredCount: Object.keys(state.answers).length,
      correct: state.phase === 'question' ? null : q.correct,
      fact: state.phase === 'question' ? null : q.fact,
      scores: state.scores,
      deadline: state.deadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (state.phase !== 'done') return null;
    const rankings = state.players
      .map((p) => ({ uid: p.uid, name: p.name, score: state.scores[p.uid] ?? 0, place: 1, team: p.team, isBot: p.isBot }))
      .sort((a, b) => b.score - a.score);
    rankings.forEach((r, i) => {
      r.place = i > 0 && r.score === rankings[i - 1].score ? rankings[i - 1].place : i + 1;
    });
    const top = rankings[0]?.score ?? 0;
    const winnerUids = rankings.filter((r) => r.score === top).map((r) => r.uid);
    return {
      winnerUids,
      summary: winnerUids.length === 1 ? `${rankings[0].name} ${top} puanla kazandı!` : `Zirvede beraberlik (${top} puan)!`,
      rankings,
    };
  },
};
