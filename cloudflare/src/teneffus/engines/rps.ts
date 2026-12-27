import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { RpsAction, RpsChoice, RpsRoundLog, RpsView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';

interface RpsConfig {
  maxRounds: number;
  roundSec: number;
}

interface RpsState {
  players: [EnginePlayer, EnginePlayer];
  round: number;
  maxRounds: number;
  roundSec: number;
  phase: 'choosing' | 'reveal' | 'done';
  scores: [number, number];
  choices: [RpsChoice | null, RpsChoice | null];
  history: RpsRoundLog[];
  deadline: number | null;
}

const CHOICES: RpsChoice[] = ['rock', 'paper', 'scissors'];

function judge(a: RpsChoice | null, b: RpsChoice | null): 0 | 1 | 'draw' {
  if (a === b) return 'draw';
  if (!a) return 1;
  if (!b) return 0;
  if ((a === 'rock' && b === 'scissors') || (a === 'paper' && b === 'rock') || (a === 'scissors' && b === 'paper')) return 0;
  return 1;
}

function resolveRound(state: RpsState, now: number): RpsState {
  const c0 = state.choices[0];
  const c1 = state.choices[1];
  const w = judge(c0, c1);
  const scores: [number, number] = [...state.scores];
  if (w === 0) scores[0] += 1;
  if (w === 1) scores[1] += 1;
  const log: RpsRoundLog = { round: state.round, choices: [c0, c1], winner: w };
  const needed = Math.floor(state.maxRounds / 2) + 1;
  const done = scores[0] >= needed || scores[1] >= needed || state.round >= state.maxRounds;
  return {
    ...state,
    scores,
    history: [...state.history, log],
    phase: done ? 'done' : 'reveal',
    deadline: done ? null : now + 2200,
  };
}

export const rpsEngine: TeneffusGameEngine<RpsState, RpsAction, RpsConfig> = {
  meta: getTeneffusGame('rps'),

  defaultConfig(): RpsConfig {
    return { maxRounds: 5, roundSec: 12 };
  },

  validateConfig(raw): RpsConfig {
    const maxRounds = [3, 5, 7].includes(Number(raw?.['maxRounds'])) ? Number(raw?.['maxRounds']) : 5;
    const roundSec = Math.min(20, Math.max(6, Number(raw?.['roundSec']) || 12));
    return { maxRounds, roundSec };
  },

  createInitialState(players, config, now): RpsState {
    const p0 = players[0];
    const p1 = players[1] ?? { uid: 'bot_rps', name: 'Teneffüs Bot', isBot: true, team: null };
    return {
      players: [p0, p1],
      round: 1,
      maxRounds: config.maxRounds,
      roundSec: config.roundSec,
      phase: 'choosing',
      scores: [0, 0],
      choices: [null, null],
      history: [],
      deadline: now + config.roundSec * 1000,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.phase !== 'choosing') return { ok: false, state, error: 'Yeni tur hazırlanıyor.' };
    if (action?.kind !== 'choose' || !CHOICES.includes(action.choice)) {
      return { ok: false, state, error: 'Taş, Kağıt veya Makas seç.' };
    }
    const pIdx = state.players.findIndex((p) => p.uid === uid) as -1 | 0 | 1;
    if (pIdx === -1) return { ok: false, state, error: 'Oyuncu bulunamadı.' };
    if (state.choices[pIdx] !== null) return { ok: false, state, error: 'Bu turda seçimini yaptın.' };

    const choices: [RpsChoice | null, RpsChoice | null] = [...state.choices];
    choices[pIdx] = action.choice;
    const updated: RpsState = { ...state, choices };
    if (choices[0] !== null && choices[1] !== null) {
      const resolved = resolveRound(updated, now);
      const last = resolved.history[resolved.history.length - 1];
      return {
        ok: true,
        state: resolved,
        event:
          last.winner === 'draw'
            ? { kind: 'round', text: 'Tur berabere!' }
            : { kind: 'score', text: `${state.players[last.winner].name} turu aldı!` },
      };
    }
    return { ok: true, state: updated };
  },

  tick(state, now) {
    if (state.phase === 'done' || !state.deadline || now < state.deadline) return { state, changed: false };
    if (state.phase === 'choosing') {
      const resolved = resolveRound(state, now);
      return { state: resolved, changed: true, event: { kind: 'round', text: 'Süre doldu, seçimler açıldı!' } };
    }
    return {
      state: {
        ...state,
        round: state.round + 1,
        phase: 'choosing',
        choices: [null, null],
        deadline: now + state.roundSec * 1000,
      },
      changed: true,
    };
  },

  nextDeadline(state) {
    return state.phase === 'done' ? null : state.deadline;
  },

  /** Gizli bilgi koruması: choosing fazında oyuncu yalnızca KENDİ seçimini görür. */
  projectState(state, viewerUid, role: ViewerRole): RpsView {
    const idx = state.players.findIndex((p) => p.uid === viewerUid) as -1 | 0 | 1;
    return {
      players: [state.players[0].uid, state.players[1].uid],
      round: state.round,
      maxRounds: state.maxRounds,
      phase: state.phase,
      scores: state.scores,
      myChoice: role === 'player' && idx !== -1 ? state.choices[idx] : null,
      picked: [state.choices[0] !== null, state.choices[1] !== null],
      lastRound: state.history.length ? state.history[state.history.length - 1] : null,
      history: state.history,
      deadline: state.deadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (state.phase !== 'done') return null;
    const [s0, s1] = state.scores;
    const winnerUids = s0 > s1 ? [state.players[0].uid] : s1 > s0 ? [state.players[1].uid] : [];
    const rankings = [0, 1]
      .map((i) => ({
        uid: state.players[i].uid,
        name: state.players[i].name,
        score: state.scores[i],
        place: 1,
        team: state.players[i].team,
        isBot: state.players[i].isBot,
      }))
      .sort((a, b) => b.score - a.score);
    rankings[0].place = 1;
    rankings[1].place = rankings[0].score === rankings[1].score ? 1 : 2;
    return {
      winnerUids,
      summary: winnerUids.length ? `${rankings[0].name} Taş-Kağıt-Makas maçını ${s0}–${s1} kazandı!` : `Maç ${s0}–${s1} berabere bitti!`,
      rankings,
    };
  },

  botAction(state, botUid) {
    if (state.phase !== 'choosing') return null;
    const botIdx = state.players.findIndex((p) => p.uid === botUid) as -1 | 0 | 1;
    if (botIdx === -1 || state.choices[botIdx] !== null) return null;
    return { kind: 'choose', choice: CHOICES[Math.floor(Math.random() * CHOICES.length)] };
  },
};
