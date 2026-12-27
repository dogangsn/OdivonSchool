import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer, TeneffusGameEngine } from '../../../../src/app/models/teneffus/engine';
import type { Connect4Action, Connect4View } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';

const COLS = 7;
const ROWS = 6;

interface Connect4Config {
  turnSec: number;
}

interface Connect4State {
  board: (0 | 1 | null)[];
  players: [EnginePlayer, EnginePlayer];
  turnIdx: 0 | 1;
  winLine: number[] | null;
  winnerIdx: 0 | 1 | 'draw' | null;
  lastCell: number | null;
  turnSec: number;
  turnDeadline: number | null;
}

function dropRow(board: (0 | 1 | null)[], col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r * COLS + col] === null) return r;
  }
  return -1;
}

function find4(board: (0 | 1 | null)[], mark: 0 | 1): number[] | null {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r * COLS + c] !== mark) continue;
      for (const [dr, dc] of dirs) {
        const line: number[] = [];
        for (let k = 0; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) break;
          const idx = nr * COLS + nc;
          if (board[idx] !== mark) break;
          line.push(idx);
        }
        if (line.length === 4) return line;
      }
    }
  }
  return null;
}

export const connect4Engine: TeneffusGameEngine<Connect4State, Connect4Action, Connect4Config> = {
  meta: getTeneffusGame('connect4'),

  defaultConfig(): Connect4Config {
    return { turnSec: 15 };
  },

  validateConfig(raw): Connect4Config {
    return { turnSec: Math.min(30, Math.max(8, Number(raw?.['turnSec']) || 15)) };
  },

  createInitialState(players, config, now): Connect4State {
    const p0 = players[0];
    const p1 = players[1] ?? { uid: 'bot_c4', name: 'Teneffüs Bot', isBot: true, team: null };
    return {
      board: Array<0 | 1 | null>(ROWS * COLS).fill(null),
      players: [p0, p1],
      turnIdx: 0,
      winLine: null,
      winnerIdx: null,
      lastCell: null,
      turnSec: config.turnSec,
      turnDeadline: now + config.turnSec * 1000,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.winnerIdx !== null) return { ok: false, state, error: 'Oyun bitti.' };
    if (action?.kind !== 'drop' || typeof action.col !== 'number') return { ok: false, state, error: 'Geçersiz sütun.' };
    const pIdx = state.players.findIndex((p) => p.uid === uid) as -1 | 0 | 1;
    if (pIdx !== state.turnIdx) return { ok: false, state, error: 'Sıra sende değil.' };
    const col = Math.floor(action.col);
    if (col < 0 || col >= COLS) return { ok: false, state, error: 'Geçersiz sütun.' };
    const row = dropRow(state.board, col);
    if (row === -1) return { ok: false, state, error: 'Bu sütun dolu.' };

    const board = [...state.board];
    const cell = row * COLS + col;
    board[cell] = pIdx;
    const winLine = find4(board, pIdx);
    if (winLine) {
      return {
        ok: true,
        state: { ...state, board, winLine, winnerIdx: pIdx, lastCell: cell, turnDeadline: null },
        event: { kind: 'win', text: `${state.players[pIdx].name} dörtlü bağladı!`, byUid: uid },
      };
    }
    if (board.every((v) => v !== null)) {
      return {
        ok: true,
        state: { ...state, board, winnerIdx: 'draw', lastCell: cell, turnDeadline: null },
        event: { kind: 'round', text: 'Tahta doldu, maç berabere!' },
      };
    }
    return {
      ok: true,
      state: { ...state, board, turnIdx: pIdx === 0 ? 1 : 0, lastCell: cell, turnDeadline: now + state.turnSec * 1000 },
    };
  },

  tick(state, now) {
    if (state.winnerIdx !== null || !state.turnDeadline || now < state.turnDeadline) return { state, changed: false };
    const validCols = Array.from({ length: COLS }, (_, c) => c).filter((c) => dropRow(state.board, c) !== -1);
    if (!validCols.length) return { state, changed: false };
    const col = validCols[Math.floor(Math.random() * validCols.length)];
    const res = this.applyAction(state, state.players[state.turnIdx].uid, { kind: 'drop', col }, now, {} as EngineContext);
    return { state: res.state, changed: true, event: res.event };
  },

  nextDeadline(state) {
    return state.winnerIdx !== null ? null : state.turnDeadline;
  },

  projectState(state): Connect4View {
    return {
      cols: COLS,
      rows: ROWS,
      board: state.board,
      players: [state.players[0].uid, state.players[1].uid],
      turnIdx: state.turnIdx,
      winLine: state.winLine,
      lastCell: state.lastCell,
      turnDeadline: state.turnDeadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (state.winnerIdx === null) return null;
    if (state.winnerIdx === 'draw') {
      return {
        winnerUids: [],
        summary: 'Dörtlü Bağla maçı berabere bitti!',
        rankings: state.players.map((p) => ({ uid: p.uid, name: p.name, score: 5, place: 1, team: p.team, isBot: p.isBot })),
      };
    }
    const w = state.winnerIdx;
    const l: 0 | 1 = w === 0 ? 1 : 0;
    return {
      winnerUids: [state.players[w].uid],
      summary: `${state.players[w].name} Dörtlü Bağla maçını kazandı!`,
      rankings: [
        { uid: state.players[w].uid, name: state.players[w].name, score: 10, place: 1, team: state.players[w].team, isBot: state.players[w].isBot },
        { uid: state.players[l].uid, name: state.players[l].name, score: 0, place: 2, team: state.players[l].team, isBot: state.players[l].isBot },
      ],
    };
  },

  botAction(state, botUid) {
    if (state.winnerIdx !== null) return null;
    const botIdx = state.players.findIndex((p) => p.uid === botUid) as -1 | 0 | 1;
    if (botIdx !== state.turnIdx) return null;
    const oppIdx: 0 | 1 = botIdx === 0 ? 1 : 0;
    const validCols = Array.from({ length: COLS }, (_, c) => c).filter((c) => dropRow(state.board, c) !== -1);
    if (!validCols.length) return null;
    for (const col of validCols) {
      const b = [...state.board];
      b[dropRow(b, col) * COLS + col] = botIdx;
      if (find4(b, botIdx)) return { kind: 'drop', col };
    }
    for (const col of validCols) {
      const b = [...state.board];
      b[dropRow(b, col) * COLS + col] = oppIdx;
      if (find4(b, oppIdx)) return { kind: 'drop', col };
    }
    if (validCols.includes(3)) return { kind: 'drop', col: 3 };
    return { kind: 'drop', col: validCols[Math.floor(Math.random() * validCols.length)] };
  },
};
