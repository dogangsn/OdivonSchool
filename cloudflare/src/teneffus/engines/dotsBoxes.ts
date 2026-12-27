import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer, TeneffusGameEngine } from '../../../../src/app/models/teneffus/engine';
import type { DotsBoxesAction, DotsBoxesView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';

interface DotsBoxesConfig {
  size: 4 | 5;
  turnSec: number;
}

interface DotsBoxesState {
  size: 4 | 5;
  hEdges: (0 | 1 | null)[]; // (size + 1) * size
  vEdges: (0 | 1 | null)[]; // size * (size + 1)
  boxes: (0 | 1 | null)[];
  players: [EnginePlayer, EnginePlayer];
  turnIdx: 0 | 1;
  scores: [number, number];
  turnSec: number;
  turnDeadline: number | null;
  finished: boolean;
}

function checkCompletedBoxes(s: DotsBoxesState, pIdx: 0 | 1): number {
  const n = s.size;
  let gained = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const bIdx = r * n + c;
      if (s.boxes[bIdx] !== null) continue;
      const top = s.hEdges[r * n + c] !== null;
      const bottom = s.hEdges[(r + 1) * n + c] !== null;
      const left = s.vEdges[r * (n + 1) + c] !== null;
      const right = s.vEdges[r * (n + 1) + (c + 1)] !== null;
      if (top && bottom && left && right) {
        s.boxes[bIdx] = pIdx;
        gained += 1;
      }
    }
  }
  return gained;
}

export const dotsBoxesEngine: TeneffusGameEngine<DotsBoxesState, DotsBoxesAction, DotsBoxesConfig> = {
  meta: getTeneffusGame('dots_boxes'),

  defaultConfig(): DotsBoxesConfig {
    return { size: 4, turnSec: 20 };
  },

  validateConfig(raw): DotsBoxesConfig {
    return {
      size: raw?.['size'] === 5 ? 5 : 4,
      turnSec: Math.min(35, Math.max(10, Number(raw?.['turnSec']) || 20)),
    };
  },

  createInitialState(players, config, now): DotsBoxesState {
    const p0 = players[0];
    const p1 = players[1] ?? { uid: 'bot_dots', name: 'Teneffüs Bot', isBot: true, team: null };
    const n = config.size;
    return {
      size: n,
      hEdges: Array<0 | 1 | null>((n + 1) * n).fill(null),
      vEdges: Array<0 | 1 | null>(n * (n + 1)).fill(null),
      boxes: Array<0 | 1 | null>(n * n).fill(null),
      players: [p0, p1],
      turnIdx: 0,
      scores: [0, 0],
      turnSec: config.turnSec,
      turnDeadline: now + config.turnSec * 1000,
      finished: false,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.finished) return { ok: false, state, error: 'Oyun bitti.' };
    if (action?.kind !== 'edge' || (action.orient !== 'h' && action.orient !== 'v')) {
      return { ok: false, state, error: 'Geçersiz çizgi.' };
    }
    const pIdx = state.players.findIndex((p) => p.uid === uid) as -1 | 0 | 1;
    if (pIdx !== state.turnIdx) return { ok: false, state, error: 'Sıra sende değil.' };

    const hEdges = [...state.hEdges];
    const vEdges = [...state.vEdges];
    const boxes = [...state.boxes];
    const idx = Math.floor(action.index);

    if (action.orient === 'h') {
      if (idx < 0 || idx >= hEdges.length || hEdges[idx] !== null) return { ok: false, state, error: 'Bu çizgi zaten çizilmiş.' };
      hEdges[idx] = pIdx;
    } else {
      if (idx < 0 || idx >= vEdges.length || vEdges[idx] !== null) return { ok: false, state, error: 'Bu çizgi zaten çizilmiş.' };
      vEdges[idx] = pIdx;
    }

    const next: DotsBoxesState = { ...state, hEdges, vEdges, boxes, scores: [...state.scores] };
    const gained = checkCompletedBoxes(next, pIdx);
    next.scores[pIdx] += gained;
    next.finished = next.boxes.every((b) => b !== null);
    next.turnIdx = gained > 0 ? pIdx : pIdx === 0 ? 1 : 0;
    next.turnDeadline = next.finished ? null : now + next.turnSec * 1000;

    return {
      ok: true,
      state: next,
      event: gained > 0 ? { kind: 'score', text: `🟦 ${state.players[pIdx].name} +${gained} kutu kapattı! Tekrar oynuyor.`, byUid: uid } : undefined,
    };
  },

  tick(state, now) {
    if (state.finished || !state.turnDeadline || now < state.turnDeadline) return { state, changed: false };
    const act = this.botAction!(state, state.players[state.turnIdx].uid, now);
    if (!act) return { state, changed: false };
    const res = this.applyAction(state, state.players[state.turnIdx].uid, act, now, {} as EngineContext);
    return { state: res.state, changed: true, event: res.event };
  },

  nextDeadline(state) {
    return state.finished ? null : state.turnDeadline;
  },

  projectState(state): DotsBoxesView {
    return {
      size: state.size,
      hEdges: state.hEdges,
      vEdges: state.vEdges,
      boxes: state.boxes,
      players: [state.players[0].uid, state.players[1].uid],
      turnIdx: state.turnIdx,
      scores: state.scores,
      turnDeadline: state.turnDeadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (!state.finished) return null;
    const [s0, s1] = state.scores;
    const winnerUids = s0 > s1 ? [state.players[0].uid] : s1 > s0 ? [state.players[1].uid] : [];
    const rankings = [0, 1]
      .map((i) => ({ uid: state.players[i].uid, name: state.players[i].name, score: state.scores[i], place: 1, team: state.players[i].team, isBot: state.players[i].isBot }))
      .sort((a, b) => b.score - a.score);
    rankings[0].place = 1;
    rankings[1].place = rankings[0].score === rankings[1].score ? 1 : 2;
    return {
      winnerUids,
      summary: winnerUids.length ? `${rankings[0].name} Noktalar ve Kutular'ı ${s0}–${s1} kazandı!` : `Maç ${s0}–${s1} berabere!`,
      rankings,
    };
  },

  botAction(state, botUid) {
    if (state.finished) return null;
    const botIdx = state.players.findIndex((p) => p.uid === botUid) as -1 | 0 | 1;
    if (botIdx !== state.turnIdx) return null;
    const moves: DotsBoxesAction[] = [];
    state.hEdges.forEach((v, i) => {
      if (v === null) moves.push({ kind: 'edge', orient: 'h', index: i });
    });
    state.vEdges.forEach((v, i) => {
      if (v === null) moves.push({ kind: 'edge', orient: 'v', index: i });
    });
    if (!moves.length) return null;
    // Kutu kapatan hamleyi hemen oyna
    for (const m of moves) {
      const sim: DotsBoxesState = { ...state, hEdges: [...state.hEdges], vEdges: [...state.vEdges], boxes: [...state.boxes], scores: [...state.scores] };
      if (m.orient === 'h') sim.hEdges[m.index] = botIdx;
      else sim.vEdges[m.index] = botIdx;
      if (checkCompletedBoxes(sim, botIdx) > 0) return m;
    }
    return moves[Math.floor(Math.random() * moves.length)];
  },
};
