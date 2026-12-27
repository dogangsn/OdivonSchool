import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer, TeneffusGameEngine } from '../../../../src/app/models/teneffus/engine';
import type { ReversiAction, ReversiView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';

const N = 8;
const DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

interface ReversiConfig {
  turnSec: number;
}

interface ReversiState {
  board: (0 | 1 | null)[];
  players: [EnginePlayer, EnginePlayer];
  turnIdx: 0 | 1;
  lastCell: number | null;
  turnSec: number;
  turnDeadline: number | null;
  finished: boolean;
}

function flippedCells(board: (0 | 1 | null)[], cell: number, p: 0 | 1): number[] {
  if (board[cell] !== null) return [];
  const opp: 0 | 1 = p === 0 ? 1 : 0;
  const r = Math.floor(cell / N);
  const c = cell % N;
  const flipped: number[] = [];
  for (const [dr, dc] of DIRS) {
    const line: number[] = [];
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < N && nc >= 0 && nc < N && board[nr * N + nc] === opp) {
      line.push(nr * N + nc);
      nr += dr;
      nc += dc;
    }
    if (line.length > 0 && nr >= 0 && nr < N && nc >= 0 && nc < N && board[nr * N + nc] === p) {
      flipped.push(...line);
    }
  }
  return flipped;
}

function validMovesFor(board: (0 | 1 | null)[], p: 0 | 1): number[] {
  const out: number[] = [];
  for (let i = 0; i < N * N; i++) {
    if (flippedCells(board, i, p).length > 0) out.push(i);
  }
  return out;
}

function countDiscs(board: (0 | 1 | null)[]): [number, number] {
  let a = 0;
  let b = 0;
  for (const v of board) {
    if (v === 0) a++;
    else if (v === 1) b++;
  }
  return [a, b];
}

export const reversiEngine: TeneffusGameEngine<ReversiState, ReversiAction, ReversiConfig> = {
  meta: getTeneffusGame('reversi'),

  defaultConfig(): ReversiConfig {
    return { turnSec: 20 };
  },

  validateConfig(raw): ReversiConfig {
    return { turnSec: Math.min(35, Math.max(10, Number(raw?.['turnSec']) || 20)) };
  },

  createInitialState(players, config, now): ReversiState {
    const p0 = players[0];
    const p1 = players[1] ?? { uid: 'bot_rev', name: 'Reversi Bot', isBot: true, team: null };
    const board = Array<0 | 1 | null>(N * N).fill(null);
    board[3 * N + 3] = 1;
    board[3 * N + 4] = 0;
    board[4 * N + 3] = 0;
    board[4 * N + 4] = 1;
    return {
      board,
      players: [p0, p1],
      turnIdx: 0,
      lastCell: null,
      turnSec: config.turnSec,
      turnDeadline: now + config.turnSec * 1000,
      finished: false,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.finished) return { ok: false, state, error: 'Oyun bitti.' };
    if (action?.kind !== 'place' || typeof action.cell !== 'number') return { ok: false, state, error: 'Geçersiz hamle.' };
    const pIdx = state.players.findIndex((p) => p.uid === uid) as -1 | 0 | 1;
    if (pIdx !== state.turnIdx) return { ok: false, state, error: 'Sıra sende değil.' };

    const cell = Math.floor(action.cell);
    const flips = flippedCells(state.board, cell, pIdx);
    if (!flips.length) return { ok: false, state, error: 'Bu kareye geçerli hamle yok.' };

    const board = [...state.board];
    board[cell] = pIdx;
    for (const f of flips) board[f] = pIdx;

    const opp: 0 | 1 = pIdx === 0 ? 1 : 0;
    const oppMoves = validMovesFor(board, opp);
    const myMoves = validMovesFor(board, pIdx);

    let finished = false;
    let nextTurn: 0 | 1 = opp;
    let eventText: string | undefined;

    if (oppMoves.length > 0) {
      nextTurn = opp;
    } else if (myMoves.length > 0) {
      nextTurn = pIdx;
      eventText = `${state.players[opp].name} hamle yapamadı, sıra tekrar ${state.players[pIdx].name}'da!`;
    } else {
      finished = true;
    }

    return {
      ok: true,
      state: {
        ...state,
        board,
        turnIdx: nextTurn,
        lastCell: cell,
        finished,
        turnDeadline: finished ? null : now + state.turnSec * 1000,
      },
      event: eventText ? { kind: 'info', text: eventText } : undefined,
    };
  },

  tick(state, now) {
    if (state.finished || !state.turnDeadline || now < state.turnDeadline) return { state, changed: false };
    const moves = validMovesFor(state.board, state.turnIdx);
    if (!moves.length) return { state: { ...state, finished: true, turnDeadline: null }, changed: true };
    const pick = moves[Math.floor(Math.random() * moves.length)];
    const res = this.applyAction(state, state.players[state.turnIdx].uid, { kind: 'place', cell: pick }, now, {} as EngineContext);
    return { state: res.state, changed: true, event: res.event };
  },

  nextDeadline(state) {
    return state.finished ? null : state.turnDeadline;
  },

  projectState(state): ReversiView {
    return {
      board: state.board,
      players: [state.players[0].uid, state.players[1].uid],
      turnIdx: state.turnIdx,
      validMoves: state.finished ? [] : validMovesFor(state.board, state.turnIdx),
      counts: countDiscs(state.board),
      lastCell: state.lastCell,
      turnDeadline: state.turnDeadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (!state.finished) return null;
    const [s0, s1] = countDiscs(state.board);
    const winnerUids = s0 > s1 ? [state.players[0].uid] : s1 > s0 ? [state.players[1].uid] : [];
    const rankings = [0, 1]
      .map((i) => ({ uid: state.players[i].uid, name: state.players[i].name, score: i === 0 ? s0 : s1, place: 1, team: state.players[i].team, isBot: state.players[i].isBot }))
      .sort((a, b) => b.score - a.score);
    rankings[0].place = 1;
    rankings[1].place = rankings[0].score === rankings[1].score ? 1 : 2;
    return {
      winnerUids,
      summary: winnerUids.length ? `${rankings[0].name} Reversi maçını ${s0}–${s1} kazandı!` : `Maç ${s0}–${s1} berabere!`,
      rankings,
    };
  },

  botAction(state, botUid) {
    if (state.finished) return null;
    const botIdx = state.players.findIndex((p) => p.uid === botUid) as -1 | 0 | 1;
    if (botIdx !== state.turnIdx) return null;
    const moves = validMovesFor(state.board, botIdx);
    if (!moves.length) return null;
    const corners = [0, 7, 56, 63];
    const corner = moves.find((m) => corners.includes(m));
    if (corner !== undefined) return { kind: 'place', cell: corner };
    // En çok taş çeviren hamleyi seç
    let best = moves[0];
    let bestLen = 0;
    for (const m of moves) {
      const len = flippedCells(state.board, m, botIdx).length;
      if (len > bestLen) {
        bestLen = len;
        best = m;
      }
    }
    return { kind: 'place', cell: best };
  },
};
