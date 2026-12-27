import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { StroopAction, StroopOption, StroopView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';

const STROOP_COLORS: StroopOption[] = [
  { id: 'red', label: 'KIRMIZI', hex: '#dc2626' },
  { id: 'blue', label: 'MAVİ', hex: '#2563eb' },
  { id: 'green', label: 'YEŞİL', hex: '#16a34a' },
  { id: 'yellow', label: 'SARI', hex: '#ca8a04' },
  { id: 'purple', label: 'MOR', hex: '#9333ea' },
];

interface StroopConfig {
  maxRounds: number;
  roundSec: number;
}

interface StroopPrompt {
  wordText: string;
  inkId: string;
  inkHex: string;
}

interface StroopState {
  phase: 'question' | 'reveal' | 'done';
  round: number;
  maxRounds: number;
  roundSec: number;
  prompt: StroopPrompt;
  players: EnginePlayer[];
  answers: Record<string, { colorId: string; at: number }>;
  startedAt: number;
  scores: Record<string, number>;
  deadline: number | null;
}

function makePrompt(): StroopPrompt {
  const word = STROOP_COLORS[Math.floor(Math.random() * STROOP_COLORS.length)];
  const others = STROOP_COLORS.filter((c) => c.id !== word.id);
  const ink = others[Math.floor(Math.random() * others.length)];
  return { wordText: word.label, inkId: ink.id, inkHex: ink.hex };
}

function finishPrompt(state: StroopState, now: number): StroopState {
  const scores = { ...state.scores };
  for (const p of state.players) {
    const a = state.answers[p.uid];
    if (a && a.colorId === state.prompt.inkId) {
      const bonus = Math.max(0, Math.round(12 - (a.at - state.startedAt) / 600));
      scores[p.uid] = (scores[p.uid] ?? 0) + 10 + bonus;
    }
  }
  return { ...state, scores, phase: 'reveal', deadline: now + 1800 };
}

export const stroopEngine: TeneffusGameEngine<StroopState, StroopAction, StroopConfig> = {
  meta: getTeneffusGame('stroop'),

  defaultConfig(): StroopConfig {
    return { maxRounds: 8, roundSec: 6 };
  },

  validateConfig(raw): StroopConfig {
    return {
      maxRounds: Math.min(12, Math.max(4, Number(raw?.['maxRounds']) || 8)),
      roundSec: Math.min(10, Math.max(4, Number(raw?.['roundSec']) || 6)),
    };
  },

  createInitialState(players, config, now): StroopState {
    const scores: Record<string, number> = {};
    for (const p of players) scores[p.uid] = 0;
    return {
      phase: 'question',
      round: 1,
      maxRounds: config.maxRounds,
      roundSec: config.roundSec,
      prompt: makePrompt(),
      players,
      answers: {},
      startedAt: now,
      scores,
      deadline: now + config.roundSec * 1000,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.phase !== 'question') return { ok: false, state, error: 'Yeni renk geliyor.' };
    if (!state.players.some((p) => p.uid === uid)) return { ok: false, state, error: 'Oyuncu bulunamadı.' };
    if (action?.kind !== 'pick' || !STROOP_COLORS.some((c) => c.id === action.colorId)) {
      return { ok: false, state, error: 'Bir renk seç.' };
    }
    if (state.answers[uid]) return { ok: false, state, error: 'Zaten seçtin.' };

    const answers = { ...state.answers, [uid]: { colorId: action.colorId, at: now } };
    const updated = { ...state, answers };
    if (Object.keys(answers).length >= state.players.length) {
      return { ok: true, state: finishPrompt(updated, now) };
    }
    return { ok: true, state: updated };
  },

  tick(state, now) {
    if (state.phase === 'done' || !state.deadline || now < state.deadline) return { state, changed: false };
    if (state.phase === 'question') return { state: finishPrompt(state, now), changed: true };
    if (state.round >= state.maxRounds) return { state: { ...state, phase: 'done', deadline: null }, changed: true };
    return {
      state: {
        ...state,
        phase: 'question',
        round: state.round + 1,
        prompt: makePrompt(),
        answers: {},
        startedAt: now,
        deadline: now + state.roundSec * 1000,
      },
      changed: true,
    };
  },

  skipTurn(state, now) {
    if (state.phase === 'question') return { state: finishPrompt(state, now), changed: true };
    return this.tick(state, state.deadline ?? now, {} as any);
  },

  nextDeadline(state) {
    return state.phase === 'done' ? null : state.deadline;
  },

  projectState(state, viewerUid, role: ViewerRole): StroopView {
    return {
      phase: state.phase,
      round: state.round,
      maxRounds: state.maxRounds,
      wordText: state.prompt.wordText,
      inkHex: state.prompt.inkHex,
      options: STROOP_COLORS,
      myAnswer: role === 'player' ? state.answers[viewerUid]?.colorId ?? null : null,
      correctId: state.phase === 'question' ? null : state.prompt.inkId,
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
      summary: winnerUids.length === 1 ? `${rankings[0].name} Renk Tuzağı'nı ${top} puanla kazandı!` : `Zirvede beraberlik (${top} puan)!`,
      rankings,
    };
  },
};
