import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { WordleTile, WordleVsAction, WordleVsView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';
import { WORDLE_5_WORDS } from '../wordBanks2';
import { hasProfanity, trUpper } from '../wordFilter';

interface WordleConfig {
  maxRounds: number;
  roundSec: number;
}

interface WordleState {
  round: number;
  maxRounds: number;
  roundSec: number;
  deck: string[];
  secret: string;
  players: EnginePlayer[];
  guesses: Record<string, { word: string; tiles: WordleTile[] }[]>;
  solvedOrder: string[];
  scores: Record<string, number>;
  revealAt: number | null;
  deadline: number | null;
  finished: boolean;
}

function shuffle<T>(arr: readonly T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function evalWordle(secret: string, guess: string): WordleTile[] {
  const sArr = [...secret];
  const gArr = [...guess];
  const res: WordleTile[] = ['X', 'X', 'X', 'X', 'X'];
  const used = [false, false, false, false, false];
  for (let i = 0; i < 5; i++) {
    if (gArr[i] === sArr[i]) {
      res[i] = 'G';
      used[i] = true;
    }
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] === 'G') continue;
    const j = sArr.findIndex((ch, idx) => !used[idx] && ch === gArr[i]);
    if (j !== -1) {
      res[i] = 'Y';
      used[j] = true;
    }
  }
  return res;
}

function nextRound(state: WordleState, now: number): WordleState {
  if (state.round >= state.maxRounds) {
    return { ...state, finished: true, revealAt: null, deadline: null };
  }
  const r = state.round + 1;
  return {
    ...state,
    round: r,
    secret: state.deck[(r - 1) % state.deck.length],
    guesses: {},
    solvedOrder: [],
    revealAt: null,
    deadline: now + state.roundSec * 1000,
  };
}

export const wordleVsEngine: TeneffusGameEngine<WordleState, WordleVsAction, WordleConfig> = {
  meta: getTeneffusGame('wordle_vs'),

  defaultConfig(): WordleConfig {
    return { maxRounds: 2, roundSec: 90 };
  },

  validateConfig(raw): WordleConfig {
    return {
      maxRounds: Math.min(5, Math.max(1, Number(raw?.['maxRounds']) || 2)),
      roundSec: Math.min(120, Math.max(45, Number(raw?.['roundSec']) || 90)),
    };
  },

  createInitialState(players, config, now): WordleState {
    const deck = shuffle(WORDLE_5_WORDS);
    const scores: Record<string, number> = {};
    for (const p of players) scores[p.uid] = 0;
    return {
      round: 1,
      maxRounds: config.maxRounds,
      roundSec: config.roundSec,
      deck,
      secret: deck[0],
      players,
      guesses: {},
      solvedOrder: [],
      scores,
      revealAt: null,
      deadline: now + config.roundSec * 1000,
      finished: false,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.finished || state.revealAt !== null) return { ok: false, state, error: 'Yeni kelime hazırlanıyor.' };
    if (!state.players.some((p) => p.uid === uid)) return { ok: false, state, error: 'Oyuncu bulunamadı.' };
    if (action?.kind !== 'guess' || typeof action.word !== 'string') return { ok: false, state, error: '5 harfli kelime yaz.' };
    if (state.solvedOrder.includes(uid)) return { ok: false, state, error: 'Bu kelimeyi zaten buldun!' };

    const mine = state.guesses[uid] ?? [];
    if (mine.length >= 6) return { ok: false, state, error: '6 hakkın doldu.' };

    const word = trUpper(action.word.trim().replace(/\s+/g, ''));
    if ([...word].length !== 5 || !/^[A-ZÇĞİÖŞÜ]{5}$/.test(word) || hasProfanity(word)) {
      return { ok: false, state, error: 'Geçerli 5 harfli Türkçe kelime yaz.' };
    }

    const tiles = evalWordle(state.secret, word);
    const updatedMine = [...mine, { word, tiles }];
    const guesses = { ...state.guesses, [uid]: updatedMine };
    const solved = tiles.every((t) => t === 'G');
    const solvedOrder = solved ? [...state.solvedOrder, uid] : state.solvedOrder;
    const scores = { ...state.scores };

    if (solved) {
      const bonus = Math.max(10, 35 - (updatedMine.length - 1) * 4 - (solvedOrder.length - 1) * 3);
      scores[uid] = (scores[uid] ?? 0) + bonus;
    }

    const allDone = state.players.every((p) => solvedOrder.includes(p.uid) || (guesses[p.uid]?.length ?? 0) >= 6);
    const pName = state.players.find((p) => p.uid === uid)?.name ?? 'Oyuncu';
    return {
      ok: true,
      state: {
        ...state,
        guesses,
        solvedOrder,
        scores,
        revealAt: allDone ? now + 3000 : null,
        deadline: allDone ? null : state.deadline,
      },
      event: solved ? { kind: 'score', text: `🟩 ${pName} ${updatedMine.length}. denemede buldu!`, byUid: uid } : undefined,
    };
  },

  tick(state, now) {
    if (state.finished) return { state, changed: false };
    if (state.revealAt !== null && now >= state.revealAt) {
      return { state: nextRound(state, now), changed: true };
    }
    if (state.deadline !== null && now >= state.deadline) {
      return {
        state: { ...state, revealAt: now + 3000, deadline: null },
        changed: true,
        event: { kind: 'round', text: `Süre doldu! Gizli kelime: ${state.secret}` },
      };
    }
    return { state, changed: false };
  },

  skipTurn(state, now) {
    if (state.finished) return { state, changed: false };
    return { state: nextRound(state, now), changed: true };
  },

  nextDeadline(state) {
    if (state.finished) return null;
    return state.revealAt ?? state.deadline;
  },

  /** Gizli bilgi koruması: herkes diğerlerinin SADECE renkli kutucuklarını görür, harflerini görmez! */
  projectState(state, viewerUid, role: ViewerRole): WordleVsView {
    return {
      round: state.round,
      maxRounds: state.maxRounds,
      myGuesses: role === 'player' ? state.guesses[viewerUid] ?? [] : [],
      progress: state.players.map((p) => {
        const g = state.guesses[p.uid] ?? [];
        return {
          uid: p.uid,
          name: p.name,
          rows: g.map((x) => x.tiles),
          solved: state.solvedOrder.includes(p.uid),
          attempts: g.length,
          score: state.scores[p.uid] ?? 0,
        };
      }),
      revealedWord: state.revealAt !== null || state.finished ? state.secret : null,
      deadline: state.revealAt ?? state.deadline,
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
      summary: winnerUids.length === 1 ? `${rankings[0].name} Wordle Düellosu'nu ${top} puanla kazandı!` : `Zirvede beraberlik (${top} puan)!`,
      rankings,
    };
  },
};
