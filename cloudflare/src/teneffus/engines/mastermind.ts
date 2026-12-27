import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { MastermindAction, MastermindGuess, MastermindView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';

interface MastermindConfig {
  maxTries: number;
  turnSec: number;
}

interface MastermindState {
  players: [EnginePlayer, EnginePlayer];
  secrets: [string, string]; // secrets[0] = P0'ın gizli kodu (P1 bunu tahmin eder)
  guesses: [MastermindGuess[], MastermindGuess[]]; // guesses[0] = P0'ın tahminleri
  turnIdx: 0 | 1;
  maxTries: number;
  turnSec: number;
  turnDeadline: number | null;
  winnerIdx: 0 | 1 | 'draw' | null;
}

function randomSecret(): string {
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  const first = digits.splice(Math.floor(Math.random() * digits.length), 1)[0];
  digits.push('0');
  let out = first;
  for (let i = 0; i < 3; i++) {
    out += digits.splice(Math.floor(Math.random() * digits.length), 1)[0];
  }
  return out;
}

function scoreGuess(secret: string, guess: string): { plus: number; minus: number } {
  let plus = 0;
  let minus = 0;
  for (let i = 0; i < 4; i++) {
    if (guess[i] === secret[i]) plus += 1;
    else if (secret.includes(guess[i])) minus += 1;
  }
  return { plus, minus };
}

function isValidCode(code: string): boolean {
  if (!/^[1-9][0-9]{3}$/.test(code)) return false;
  return new Set(code.split('')).size === 4;
}

export const mastermindEngine: TeneffusGameEngine<MastermindState, MastermindAction, MastermindConfig> = {
  meta: getTeneffusGame('mastermind'),

  defaultConfig(): MastermindConfig {
    return { maxTries: 8, turnSec: 30 };
  },

  validateConfig(raw): MastermindConfig {
    return {
      maxTries: Math.min(12, Math.max(5, Number(raw?.['maxTries']) || 8)),
      turnSec: Math.min(45, Math.max(15, Number(raw?.['turnSec']) || 30)),
    };
  },

  createInitialState(players, config, now): MastermindState {
    const p0 = players[0];
    const p1 = players[1] ?? { uid: 'bot_mm', name: 'Kod Bot', isBot: true, team: null };
    return {
      players: [p0, p1],
      secrets: [randomSecret(), randomSecret()],
      guesses: [[], []],
      turnIdx: 0,
      maxTries: config.maxTries,
      turnSec: config.turnSec,
      turnDeadline: now + config.turnSec * 1000,
      winnerIdx: null,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.winnerIdx !== null) return { ok: false, state, error: 'Oyun bitti.' };
    const pIdx = state.players.findIndex((p) => p.uid === uid) as -1 | 0 | 1;
    if (pIdx !== state.turnIdx) return { ok: false, state, error: 'Sıra sende değil.' };
    if (action?.kind !== 'guess' || typeof action.code !== 'string') return { ok: false, state, error: '4 basamaklı sayı gir.' };

    const code = action.code.trim();
    if (!isValidCode(code)) {
      return { ok: false, state, error: 'Rakamları birbirinden farklı, 0 ile başlamayan 4 basamaklı sayı yaz.' };
    }

    const oppIdx: 0 | 1 = pIdx === 0 ? 1 : 0;
    const { plus, minus } = scoreGuess(state.secrets[oppIdx], code);
    const guesses: [MastermindGuess[], MastermindGuess[]] = [[...state.guesses[0]], [...state.guesses[1]]];
    guesses[pIdx].push({ guess: code, plus, minus });

    if (plus === 4) {
      return {
        ok: true,
        state: { ...state, guesses, winnerIdx: pIdx, turnDeadline: null },
        event: { kind: 'win', text: `🔓 ${state.players[pIdx].name} gizli sayıyı (${code}) çözdü!`, byUid: uid },
      };
    }

    const bothOut = guesses[0].length >= state.maxTries && guesses[1].length >= state.maxTries;
    return {
      ok: true,
      state: {
        ...state,
        guesses,
        turnIdx: oppIdx,
        winnerIdx: bothOut ? 'draw' : null,
        turnDeadline: bothOut ? null : now + state.turnSec * 1000,
      },
      event: { kind: 'info', text: `${state.players[pIdx].name}: ${code} → +${plus} / -${minus}`, byUid: uid },
    };
  },

  tick(state, now) {
    if (state.winnerIdx !== null || !state.turnDeadline || now < state.turnDeadline) return { state, changed: false };
    const code = randomSecret();
    const res = this.applyAction(state, state.players[state.turnIdx].uid, { kind: 'guess', code }, now, {} as EngineContext);
    return { state: res.state, changed: true, event: res.event };
  },

  nextDeadline(state) {
    return state.winnerIdx !== null ? null : state.turnDeadline;
  },

  projectState(state, viewerUid, role: ViewerRole): MastermindView {
    const idx = state.players.findIndex((p) => p.uid === viewerUid) as -1 | 0 | 1;
    const done = state.winnerIdx !== null;
    return {
      players: [state.players[0].uid, state.players[1].uid],
      turnIdx: state.turnIdx,
      mySecret: role === 'player' && idx !== -1 ? state.secrets[idx] : null,
      revealedSecrets: done ? [state.secrets[0], state.secrets[1]] : [null, null],
      guesses: state.guesses,
      maxTries: state.maxTries,
      turnDeadline: state.turnDeadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (state.winnerIdx === null) return null;
    if (state.winnerIdx === 'draw') {
      return {
        winnerUids: [],
        summary: `Deneme hakları doldu! Gizli sayılar: ${state.secrets[0]} & ${state.secrets[1]}`,
        rankings: state.players.map((p) => ({ uid: p.uid, name: p.name, score: 5, place: 1, team: p.team, isBot: p.isBot })),
      };
    }
    const w = state.winnerIdx;
    const l: 0 | 1 = w === 0 ? 1 : 0;
    const scoreW = Math.max(10, (state.maxTries - state.guesses[w].length + 1) * 15);
    return {
      winnerUids: [state.players[w].uid],
      summary: `${state.players[w].name} gizli kodu ${state.guesses[w].length}. denemede çözdü!`,
      rankings: [
        { uid: state.players[w].uid, name: state.players[w].name, score: scoreW, place: 1, team: state.players[w].team, isBot: state.players[w].isBot },
        { uid: state.players[l].uid, name: state.players[l].name, score: 0, place: 2, team: state.players[l].team, isBot: state.players[l].isBot },
      ],
    };
  },

  botAction(state, botUid) {
    if (state.winnerIdx !== null) return null;
    const botIdx = state.players.findIndex((p) => p.uid === botUid) as -1 | 0 | 1;
    if (botIdx !== state.turnIdx) return null;
    // Geçmiş tahminlerle tutarlı bir kod bulmaya çalış
    const prev = state.guesses[botIdx];
    for (let tries = 0; tries < 250; tries++) {
      const cand = randomSecret();
      if (prev.every((g) => {
        const s = scoreGuess(cand, g.guess);
        return s.plus === g.plus && s.minus === g.minus;
      })) {
        return { kind: 'guess', code: cand };
      }
    }
    return { kind: 'guess', code: randomSecret() };
  },
};
