import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer, TeneffusGameEngine } from '../../../../src/app/models/teneffus/engine';
import type { MemoryVsAction, MemoryVsView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';

const EMOJI_DECK = ['🦊', '🐼', '🦁', '🐸', '🐙', '🦋', '🚀', '🎸', '⚽', '🍕', '🌈', '🎯'];

interface MemoryConfig {
  pairs: 8 | 12;
  turnSec: number;
}

interface MemoryState {
  cols: number;
  rows: number;
  deck: string[];
  matched: boolean[];
  flipped: number[];
  players: [EnginePlayer, EnginePlayer];
  turnIdx: 0 | 1;
  scores: [number, number];
  turnSec: number;
  turnDeadline: number | null;
  hideAt: number | null;
  finished: boolean;
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const memoryVsEngine: TeneffusGameEngine<MemoryState, MemoryVsAction, MemoryConfig> = {
  meta: getTeneffusGame('memory_vs'),

  defaultConfig(): MemoryConfig {
    return { pairs: 8, turnSec: 15 };
  },

  validateConfig(raw): MemoryConfig {
    const pairs = raw?.['pairs'] === 12 ? 12 : 8;
    const turnSec = Math.min(25, Math.max(8, Number(raw?.['turnSec']) || 15));
    return { pairs, turnSec };
  },

  createInitialState(players, config, now): MemoryState {
    const p0 = players[0];
    const p1 = players[1] ?? { uid: 'bot_mem', name: 'Teneffüs Bot', isBot: true, team: null };
    const chosen = EMOJI_DECK.slice(0, config.pairs);
    const deck = shuffle([...chosen, ...chosen]);
    return {
      cols: config.pairs === 12 ? 6 : 4,
      rows: 4,
      deck,
      matched: Array<boolean>(deck.length).fill(false),
      flipped: [],
      players: [p0, p1],
      turnIdx: 0,
      scores: [0, 0],
      turnSec: config.turnSec,
      turnDeadline: now + config.turnSec * 1000,
      hideAt: null,
      finished: false,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.finished || state.hideAt !== null) return { ok: false, state, error: 'Kartların kapanmasını bekle.' };
    if (action?.kind !== 'flip' || typeof action.index !== 'number') return { ok: false, state, error: 'Geçersiz kart.' };
    const pIdx = state.players.findIndex((p) => p.uid === uid) as -1 | 0 | 1;
    if (pIdx !== state.turnIdx) return { ok: false, state, error: 'Sıra sende değil.' };
    const idx = Math.floor(action.index);
    if (idx < 0 || idx >= state.deck.length || state.matched[idx] || state.flipped.includes(idx)) {
      return { ok: false, state, error: 'Bu kart zaten açık.' };
    }

    const flipped = [...state.flipped, idx];
    if (flipped.length === 1) {
      return { ok: true, state: { ...state, flipped, turnDeadline: now + state.turnSec * 1000 } };
    }

    const [a, b] = flipped;
    if (state.deck[a] === state.deck[b]) {
      const matched = [...state.matched];
      matched[a] = true;
      matched[b] = true;
      const scores: [number, number] = [...state.scores];
      scores[pIdx] += 1;
      const finished = matched.every(Boolean);
      return {
        ok: true,
        state: {
          ...state,
          matched,
          flipped: [],
          scores,
          finished,
          turnDeadline: finished ? null : now + state.turnSec * 1000,
        },
        event: { kind: finished ? 'win' : 'score', text: `${state.players[pIdx].name} çifti buldu! (${state.deck[a]})`, byUid: uid },
      };
    }

    return {
      ok: true,
      state: { ...state, flipped, hideAt: now + 1200, turnDeadline: null },
    };
  },

  tick(state, now) {
    if (state.finished) return { state, changed: false };
    if (state.hideAt !== null && now >= state.hideAt) {
      return {
        state: {
          ...state,
          flipped: [],
          hideAt: null,
          turnIdx: state.turnIdx === 0 ? 1 : 0,
          turnDeadline: now + state.turnSec * 1000,
        },
        changed: true,
      };
    }
    if (state.turnDeadline !== null && now >= state.turnDeadline) {
      const closed = state.deck.map((_, i) => i).filter((i) => !state.matched[i] && !state.flipped.includes(i));
      if (closed.length) {
        const pick = closed[Math.floor(Math.random() * closed.length)];
        const res = this.applyAction(state, state.players[state.turnIdx].uid, { kind: 'flip', index: pick }, now, {} as EngineContext);
        return { state: res.state, changed: true, event: res.event };
      }
    }
    return { state, changed: false };
  },

  nextDeadline(state) {
    if (state.finished) return null;
    return state.hideAt ?? state.turnDeadline;
  },

  /** Gizli bilgi koruması: yalnızca açık veya eşleşmiş kartların emojisi gönderilir. */
  projectState(state): MemoryVsView {
    return {
      cols: state.cols,
      rows: state.rows,
      players: [state.players[0].uid, state.players[1].uid],
      turnIdx: state.turnIdx,
      scores: state.scores,
      cards: state.deck.map((emoji, index) => {
        const revealed = state.matched[index] || state.flipped.includes(index);
        return { index, revealed, matched: state.matched[index], emoji: revealed ? emoji : null };
      }),
      turnDeadline: state.turnDeadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (!state.finished) return null;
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
      summary: winnerUids.length ? `${rankings[0].name} Hafıza Kartları'nı ${s0}–${s1} kazandı!` : `Maç ${s0}–${s1} berabere bitti!`,
      rankings,
    };
  },

  botAction(state, botUid) {
    if (state.finished || state.hideAt !== null) return null;
    const botIdx = state.players.findIndex((p) => p.uid === botUid) as -1 | 0 | 1;
    if (botIdx !== state.turnIdx) return null;
    const closed = state.deck.map((_, i) => i).filter((i) => !state.matched[i] && !state.flipped.includes(i));
    if (!closed.length) return null;
    return { kind: 'flip', index: closed[Math.floor(Math.random() * closed.length)] };
  },
};
