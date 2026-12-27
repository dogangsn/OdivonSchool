import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { XoxAction, XoxView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';

interface XoxConfig {
  size: 3 | 5;
  maxRounds: number;
  turnSec: number;
}

interface XoxState {
  size: 3 | 5;
  winLen: 3 | 4;
  board: (0 | 1 | null)[];
  players: [EnginePlayer, EnginePlayer];
  turnIdx: 0 | 1;
  starterIdx: 0 | 1;
  round: number;
  maxRounds: number;
  scores: [number, number];
  winLine: number[] | null;
  roundWinner: 0 | 1 | 'draw' | null;
  turnSec: number;
  turnDeadline: number | null;
  nextRoundAt: number | null;
  finished: boolean;
}

function findWinLine(board: (0 | 1 | null)[], size: number, winLen: number, mark: 0 | 1): number[] | null {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r * size + c] !== mark) continue;
      for (const [dr, dc] of dirs) {
        const line: number[] = [];
        for (let k = 0; k < winLen; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= size || nc < 0 || nc >= size) break;
          const idx = nr * size + nc;
          if (board[idx] !== mark) break;
          line.push(idx);
        }
        if (line.length === winLen) return line;
      }
    }
  }
  return null;
}

function startNextRound(s: XoxState, now: number): XoxState {
  const starterIdx: 0 | 1 = s.starterIdx === 0 ? 1 : 0;
  return {
    ...s,
    board: Array<0 | 1 | null>(s.size * s.size).fill(null),
    starterIdx,
    turnIdx: starterIdx,
    round: s.round + 1,
    winLine: null,
    roundWinner: null,
    nextRoundAt: null,
    turnDeadline: now + s.turnSec * 1000,
  };
}

export const xoxEngine: TeneffusGameEngine<XoxState, XoxAction, XoxConfig> = {
  meta: getTeneffusGame('xox'),

  defaultConfig(): XoxConfig {
    return { size: 3, maxRounds: 3, turnSec: 15 };
  },

  validateConfig(raw): XoxConfig {
    const size = raw?.['size'] === 5 ? 5 : 3;
    const maxRounds = [1, 3, 5].includes(Number(raw?.['maxRounds'])) ? Number(raw?.['maxRounds']) : 3;
    const turnSec = Math.min(30, Math.max(8, Number(raw?.['turnSec']) || 15));
    return { size, maxRounds, turnSec };
  },

  createInitialState(players, config, now): XoxState {
    const p0 = players[0];
    const p1 = players[1] ?? { uid: 'bot_xox', name: 'Teneffüs Bot', isBot: true, team: null };
    return {
      size: config.size,
      winLen: config.size === 5 ? 4 : 3,
      board: Array<0 | 1 | null>(config.size * config.size).fill(null),
      players: [p0, p1],
      turnIdx: 0,
      starterIdx: 0,
      round: 1,
      maxRounds: config.maxRounds,
      scores: [0, 0],
      winLine: null,
      roundWinner: null,
      turnSec: config.turnSec,
      turnDeadline: now + config.turnSec * 1000,
      nextRoundAt: null,
      finished: false,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.finished || state.roundWinner !== null) {
      return { ok: false, state, error: 'Tur tamamlandı, yeni tur bekleniyor.' };
    }
    if (action?.kind !== 'place' || typeof action.cell !== 'number') {
      return { ok: false, state, error: 'Geçersiz hamle.' };
    }
    const pIdx = state.players.findIndex((p) => p.uid === uid) as -1 | 0 | 1;
    if (pIdx !== state.turnIdx) return { ok: false, state, error: 'Sıra sende değil.' };
    const cell = Math.floor(action.cell);
    if (cell < 0 || cell >= state.board.length || state.board[cell] !== null) {
      return { ok: false, state, error: 'Bu kare dolu.' };
    }

    const board = [...state.board];
    board[cell] = pIdx;
    const winLine = findWinLine(board, state.size, state.winLen, pIdx);
    const scores: [number, number] = [...state.scores];

    if (winLine) {
      scores[pIdx] += 1;
      const needed = Math.floor(state.maxRounds / 2) + 1;
      const finished = scores[pIdx] >= needed || state.round >= state.maxRounds;
      const next: XoxState = {
        ...state,
        board,
        scores,
        winLine,
        roundWinner: pIdx,
        turnDeadline: null,
        nextRoundAt: finished ? null : now + 2200,
        finished,
      };
      return {
        ok: true,
        state: next,
        event: { kind: finished ? 'win' : 'score', text: `${state.players[pIdx].name} turu kazandı!`, byUid: uid },
      };
    }

    if (board.every((c) => c !== null)) {
      const finished = state.round >= state.maxRounds;
      const next: XoxState = {
        ...state,
        board,
        roundWinner: 'draw',
        turnDeadline: null,
        nextRoundAt: finished ? null : now + 2000,
        finished,
      };
      return { ok: true, state: next, event: { kind: 'round', text: 'Tur berabere bitti!' } };
    }

    const nextTurn: 0 | 1 = pIdx === 0 ? 1 : 0;
    return {
      ok: true,
      state: { ...state, board, turnIdx: nextTurn, turnDeadline: now + state.turnSec * 1000 },
    };
  },

  tick(state, now) {
    if (state.finished) return { state, changed: false };
    if (state.nextRoundAt !== null && now >= state.nextRoundAt) {
      return { state: startNextRound(state, now), changed: true, event: { kind: 'round', text: `${state.round + 1}. Tur başladı!` } };
    }
    if (state.turnDeadline !== null && now >= state.turnDeadline) {
      // Süre dolduysa rastgele boş kareye otomatik oyna.
      const empty = state.board.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
      if (empty.length > 0) {
        const pick = empty[Math.floor(Math.random() * empty.length)];
        const res = this.applyAction(state, state.players[state.turnIdx].uid, { kind: 'place', cell: pick }, now, {} as EngineContext);
        return { state: res.state, changed: true, event: res.event };
      }
    }
    return { state, changed: false };
  },

  nextDeadline(state) {
    if (state.finished) return null;
    return state.nextRoundAt ?? state.turnDeadline;
  },

  projectState(state, _viewerUid, _role: ViewerRole): XoxView {
    return {
      size: state.size,
      winLen: state.winLen,
      board: state.board,
      players: [state.players[0].uid, state.players[1].uid],
      turnIdx: state.turnIdx,
      round: state.round,
      maxRounds: state.maxRounds,
      scores: state.scores,
      winLine: state.winLine,
      roundWinner: state.roundWinner,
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
      summary: winnerUids.length ? `${rankings[0].name} XOX maçını kazandı (${s0}–${s1})!` : `Maç berabere bitti (${s0}–${s1})!`,
      rankings,
    };
  },

  botAction(state, botUid) {
    if (state.finished || state.roundWinner !== null) return null;
    const botIdx = state.players.findIndex((p) => p.uid === botUid) as -1 | 0 | 1;
    if (botIdx !== state.turnIdx) return null;
    const oppIdx: 0 | 1 = botIdx === 0 ? 1 : 0;
    const empty = state.board.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
    if (empty.length === 0) return null;
    // 1. Kazanma hamlesi
    for (const c of empty) {
      const b = [...state.board];
      b[c] = botIdx;
      if (findWinLine(b, state.size, state.winLen, botIdx)) return { kind: 'place', cell: c };
    }
    // 2. Bloklama hamlesi
    for (const c of empty) {
      const b = [...state.board];
      b[c] = oppIdx;
      if (findWinLine(b, state.size, state.winLen, oppIdx)) return { kind: 'place', cell: c };
    }
    // 3. Merkez veya rastgele
    const center = Math.floor(state.board.length / 2);
    if (state.board[center] === null) return { kind: 'place', cell: center };
    return { kind: 'place', cell: empty[Math.floor(Math.random() * empty.length)] };
  },
};
