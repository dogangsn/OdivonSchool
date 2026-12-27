import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer, TeneffusGameEngine } from '../../../../src/app/models/teneffus/engine';
import type { HangmanAction, HangmanView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';
import { filterByBand, HANGMAN_WORDS, type HangmanEntry } from '../wordBanks';
import { looseTr, trUpper } from '../wordFilter';

interface HangmanConfig {
  maxRounds: number;
  turnSec: number;
}

interface HangmanState {
  round: number;
  maxRounds: number;
  turnSec: number;
  deck: HangmanEntry[];
  word: string;
  category: string;
  guessed: string[];
  wrongLetters: string[];
  maxWrong: number;
  players: EnginePlayer[];
  turnIdx: number;
  scores: Record<string, number>;
  lastResult: { word: string; solvedBy: string | null } | null;
  nextRoundAt: number | null;
  turnDeadline: number | null;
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

function maskWord(word: string, guessed: string[]): string[] {
  return [...word].map((ch) => (ch === ' ' || guessed.includes(ch) ? ch : '_'));
}

function advanceRound(state: HangmanState, now: number): HangmanState {
  const nextRound = state.round + 1;
  const entry = state.deck[(nextRound - 1) % state.deck.length];
  return {
    ...state,
    round: nextRound,
    word: entry.word,
    category: entry.category,
    guessed: [],
    wrongLetters: [],
    lastResult: null,
    nextRoundAt: null,
    turnIdx: (state.turnIdx + 1) % state.players.length,
    turnDeadline: now + state.turnSec * 1000,
  };
}

export const hangmanEngine: TeneffusGameEngine<HangmanState, HangmanAction, HangmanConfig> = {
  meta: getTeneffusGame('hangman'),

  defaultConfig(): HangmanConfig {
    return { maxRounds: 3, turnSec: 18 };
  },

  validateConfig(raw): HangmanConfig {
    return {
      maxRounds: Math.min(8, Math.max(1, Number(raw?.['maxRounds']) || 3)),
      turnSec: Math.min(30, Math.max(10, Number(raw?.['turnSec']) || 18)),
    };
  },

  createInitialState(players, config, now, ctx: EngineContext): HangmanState {
    const deck = shuffle(filterByBand(HANGMAN_WORDS, ctx.gradeBand));
    const entry = deck[0];
    const scores: Record<string, number> = {};
    for (const p of players) scores[p.uid] = 0;
    return {
      round: 1,
      maxRounds: config.maxRounds,
      turnSec: config.turnSec,
      deck,
      word: entry.word,
      category: entry.category,
      guessed: [],
      wrongLetters: [],
      maxWrong: 6,
      players,
      turnIdx: 0,
      scores,
      lastResult: null,
      nextRoundAt: null,
      turnDeadline: now + config.turnSec * 1000,
      finished: false,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.finished || state.nextRoundAt !== null) return { ok: false, state, error: 'Yeni kelime hazırlanıyor.' };
    const pIdx = state.players.findIndex((p) => p.uid === uid);
    if (pIdx !== state.turnIdx) return { ok: false, state, error: 'Sıra sende değil.' };
    const player = state.players[pIdx];

    if (action?.kind === 'solve') {
      const guess = typeof action.word === 'string' ? action.word.trim() : '';
      if (!guess) return { ok: false, state, error: 'Kelime yazmalısın.' };
      if (looseTr(guess) === looseTr(state.word)) {
        const scores = { ...state.scores, [uid]: (state.scores[uid] ?? 0) + 25 };
        const finished = state.round >= state.maxRounds;
        return {
          ok: true,
          state: {
            ...state,
            guessed: [...new Set([...state.word])],
            scores,
            lastResult: { word: state.word, solvedBy: player.name },
            finished,
            turnDeadline: null,
            nextRoundAt: finished ? null : now + 2600,
          },
          event: { kind: finished ? 'win' : 'score', text: `🎉 ${player.name} kelimeyi bildi: ${state.word}! (+25)`, byUid: uid },
        };
      }
      const wrongLetters = [...state.wrongLetters, '✗'];
      const lost = wrongLetters.length >= state.maxWrong;
      const finished = lost && state.round >= state.maxRounds;
      return {
        ok: true,
        state: {
          ...state,
          wrongLetters,
          turnIdx: (state.turnIdx + 1) % state.players.length,
          lastResult: lost ? { word: state.word, solvedBy: null } : null,
          finished,
          turnDeadline: lost ? null : now + state.turnSec * 1000,
          nextRoundAt: lost && !finished ? now + 2600 : null,
        },
        event: lost
          ? { kind: 'round', text: `Haklar bitti! Kelime: ${state.word}` }
          : { kind: 'miss', text: `${player.name} yanlış tahmin yaptı.` },
      };
    }

    if (action?.kind !== 'letter' || typeof action.ch !== 'string') {
      return { ok: false, state, error: 'Bir harf seç.' };
    }
    const ch = trUpper(action.ch.trim()).slice(0, 1);
    if (!ch || !/^[A-ZÇĞİÖŞÜ]$/.test(ch)) return { ok: false, state, error: 'Geçerli Türkçe harf seç.' };
    if (state.guessed.includes(ch) || state.wrongLetters.includes(ch)) {
      return { ok: false, state, error: 'Bu harf zaten denendi.' };
    }

    if (state.word.includes(ch)) {
      const guessed = [...state.guessed, ch];
      const solved = maskWord(state.word, guessed).every((c) => c !== '_');
      const gain = solved ? 20 : 5;
      const scores = { ...state.scores, [uid]: (state.scores[uid] ?? 0) + gain };
      const finished = solved && state.round >= state.maxRounds;
      return {
        ok: true,
        state: {
          ...state,
          guessed,
          scores,
          lastResult: solved ? { word: state.word, solvedBy: player.name } : null,
          finished,
          turnDeadline: solved ? null : now + state.turnSec * 1000,
          nextRoundAt: solved && !finished ? now + 2600 : null,
        },
        event: solved
          ? { kind: finished ? 'win' : 'score', text: `🎉 ${player.name} kelimeyi tamamladı: ${state.word}!`, byUid: uid }
          : { kind: 'hit', text: `✅ "${ch}" harfi var! (+5)`, byUid: uid },
      };
    }

    const wrongLetters = [...state.wrongLetters, ch];
    const lost = wrongLetters.length >= state.maxWrong;
    const finished = lost && state.round >= state.maxRounds;
    return {
      ok: true,
      state: {
        ...state,
        wrongLetters,
        turnIdx: (state.turnIdx + 1) % state.players.length,
        lastResult: lost ? { word: state.word, solvedBy: null } : null,
        finished,
        turnDeadline: lost ? null : now + state.turnSec * 1000,
        nextRoundAt: lost && !finished ? now + 2600 : null,
      },
      event: lost
        ? { kind: 'round', text: `6 hata doldu! Kelime: ${state.word}` }
        : { kind: 'miss', text: `"${ch}" yok!` },
    };
  },

  tick(state, now) {
    if (state.finished) return { state, changed: false };
    if (state.nextRoundAt !== null && now >= state.nextRoundAt) {
      return { state: advanceRound(state, now), changed: true, event: { kind: 'round', text: `${state.round + 1}. Kelime geldi!` } };
    }
    if (state.turnDeadline !== null && now >= state.turnDeadline) {
      return {
        state: { ...state, turnIdx: (state.turnIdx + 1) % state.players.length, turnDeadline: now + state.turnSec * 1000 },
        changed: true,
        event: { kind: 'info', text: 'Süre doldu, sıra geçti.' },
      };
    }
    return { state, changed: false };
  },

  skipTurn(state, now) {
    if (state.finished) return { state, changed: false };
    if (state.nextRoundAt !== null) return { state: advanceRound(state, now), changed: true };
    return {
      state: { ...state, turnIdx: (state.turnIdx + 1) % state.players.length, turnDeadline: now + state.turnSec * 1000 },
      changed: true,
    };
  },

  nextDeadline(state) {
    if (state.finished) return null;
    return state.nextRoundAt ?? state.turnDeadline;
  },

  projectState(state): HangmanView {
    return {
      round: state.round,
      maxRounds: state.maxRounds,
      category: state.category,
      masked: state.lastResult ? [...state.word] : maskWord(state.word, state.guessed),
      guessed: state.guessed,
      wrongLetters: state.wrongLetters,
      maxWrong: state.maxWrong,
      turnUid: state.nextRoundAt || state.finished ? null : state.players[state.turnIdx]?.uid ?? null,
      scores: state.scores,
      lastResult: state.lastResult,
      deadline: state.nextRoundAt ?? state.turnDeadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (!state.finished) return null;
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
      summary: winnerUids.length === 1 ? `${rankings[0].name} Adam Asmaca'yı ${top} puanla kazandı!` : `Zirvede beraberlik (${top} puan)!`,
      rankings,
    };
  },
};
