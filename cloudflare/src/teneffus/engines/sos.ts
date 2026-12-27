import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer, TeneffusGameEngine } from '../../../../src/app/models/teneffus/engine';
import type { SosAction, SosLine, SosView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';

interface SosConfig {
  size: 5 | 7;
  turnSec: number;
}

interface SosState {
  size: 5 | 7;
  board: ('S' | 'O' | null)[];
  players: [EnginePlayer, EnginePlayer];
  turnIdx: 0 | 1;
  scores: [number, number];
  lines: SosLine[];
  turnSec: number;
  turnDeadline: number | null;
  finished: boolean;
}

function findNewSosLines(board: ('S' | 'O' | null)[], size: number, cell: number, by: 0 | 1): SosLine[] {
  const r = Math.floor(cell / size);
  const c = cell % size;
  const ch = board[cell];
  const found: SosLine[] = [];
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  const at = (rr: number, cc: number) => (rr >= 0 && rr < size && cc >= 0 && cc < size ? board[rr * size + cc] : null);

  if (ch === 'O') {
    for (const [dr, dc] of dirs) {
      if (at(r - dr, c - dc) === 'S' && at(r + dr, c + dc) === 'S') {
        found.push({ cells: [(r - dr) * size + (c - dc), cell, (r + dr) * size + (c + dc)], by });
      }
    }
  } else if (ch === 'S') {
    for (const [dr, dc] of dirs) {
      for (const sgn of [-1, 1]) {
        const r1 = r + dr * sgn;
        const c1 = c + dc * sgn;
        const r2 = r + dr * sgn * 2;
        const c2 = c + dc * sgn * 2;
        if (at(r1, c1) === 'O' && at(r2, c2) === 'S') {
          found.push({ cells: [cell, r1 * size + c1, r2 * size + c2], by });
        }
      }
    }
  }
  return found;
}

export const sosEngine: TeneffusGameEngine<SosState, SosAction, SosConfig> = {
  meta: getTeneffusGame('sos'),

  defaultConfig(): SosConfig {
    return { size: 5, turnSec: 20 };
  },

  validateConfig(raw): SosConfig {
    const size = raw?.['size'] === 7 ? 7 : 5;
    const turnSec = Math.min(35, Math.max(10, Number(raw?.['turnSec']) || 20));
    return { size, turnSec };
  },

  createInitialState(players, config, now): SosState {
    const p0 = players[0];
    const p1 = players[1] ?? { uid: 'bot_sos', name: 'Teneffüs Bot', isBot: true, team: null };
    return {
      size: config.size,
      board: Array<'S' | 'O' | null>(config.size * config.size).fill(null),
      players: [p0, p1],
      turnIdx: 0,
      scores: [0, 0],
      lines: [],
      turnSec: config.turnSec,
      turnDeadline: now + config.turnSec * 1000,
      finished: false,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.finished) return { ok: false, state, error: 'Oyun bitti.' };
    if (action?.kind !== 'place' || (action.letter !== 'S' && action.letter !== 'O')) {
      return { ok: false, state, error: 'S veya O seçmelisin.' };
    }
    const pIdx = state.players.findIndex((p) => p.uid === uid) as -1 | 0 | 1;
    if (pIdx !== state.turnIdx) return { ok: false, state, error: 'Sıra sende değil.' };
    const cell = Math.floor(action.cell);
    if (cell < 0 || cell >= state.board.length || state.board[cell] !== null) {
      return { ok: false, state, error: 'Bu kare dolu.' };
    }

    const board = [...state.board];
    board[cell] = action.letter;
    const newLines = findNewSosLines(board, state.size, cell, pIdx);
    const scores: [number, number] = [...state.scores];
    scores[pIdx] += newLines.length;
    const full = board.every((v) => v !== null);
    // SOS yapan oyuncu ekstra hamle kazanır!
    const nextTurn: 0 | 1 = newLines.length > 0 ? pIdx : pIdx === 0 ? 1 : 0;

    const next: SosState = {
      ...state,
      board,
      scores,
      lines: [...state.lines, ...newLines],
      turnIdx: nextTurn,
      turnDeadline: full ? null : now + state.turnSec * 1000,
      finished: full,
    };
    return {
      ok: true,
      state: next,
      event: newLines.length
        ? { kind: 'score', text: `${state.players[pIdx].name} +${newLines.length} SOS yaptı! Tekrar oynuyor.`, byUid: uid }
        : undefined,
    };
  },

  tick(state, now) {
    if (state.finished || !state.turnDeadline || now < state.turnDeadline) return { state, changed: false };
    const empty = state.board.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
    if (!empty.length) return { state: { ...state, finished: true, turnDeadline: null }, changed: true };
    const cell = empty[Math.floor(Math.random() * empty.length)];
    const letter: 'S' | 'O' = Math.random() < 0.5 ? 'S' : 'O';
    const res = this.applyAction(state, state.players[state.turnIdx].uid, { kind: 'place', cell, letter }, now, {} as EngineContext);
    return { state: res.state, changed: true, event: res.event };
  },

  nextDeadline(state) {
    return state.finished ? null : state.turnDeadline;
  },

  projectState(state): SosView {
    return {
      size: state.size,
      board: state.board,
      players: [state.players[0].uid, state.players[1].uid],
      turnIdx: state.turnIdx,
      scores: state.scores,
      lines: state.lines,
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
      summary: winnerUids.length ? `${rankings[0].name} SOS maçını ${s0}–${s1} kazandı!` : `SOS maçı ${s0}–${s1} berabere bitti!`,
      rankings,
    };
  },

  botAction(state, botUid) {
    if (state.finished) return null;
    const botIdx = state.players.findIndex((p) => p.uid === botUid) as -1 | 0 | 1;
    if (botIdx !== state.turnIdx) return null;
    const empty = state.board.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
    if (!empty.length) return null;
    // SOS yapan hamle varsa oyna
    for (const cell of empty) {
      for (const letter of ['S', 'O'] as const) {
        const b = [...state.board];
        b[cell] = letter;
        if (findNewSosLines(b, state.size, cell, botIdx).length > 0) {
          return { kind: 'place', cell, letter };
        }
      }
    }
    const cell = empty[Math.floor(Math.random() * empty.length)];
    return { kind: 'place', cell, letter: Math.random() < 0.5 ? 'S' : 'O' };
  },
};
