import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { AnagramAction, AnagramView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';
import { hasProfanity, trUpper } from '../wordFilter';

const ANAGRAM_SETS = [
  ['K', 'A', 'L', 'E', 'M', 'L', 'İ', 'K'],
  ['B', 'İ', 'L', 'G', 'İ', 'S', 'A', 'R'],
  ['K', 'A', 'R', 'A', 'D', 'E', 'N', 'İ'],
  ['M', 'A', 'T', 'E', 'M', 'A', 'T', 'İ'],
  ['G', 'Ö', 'K', 'K', 'U', 'Ş', 'A', 'N'],
  ['D', 'E', 'N', 'İ', 'Z', 'A', 'L', 'T'],
  ['K', 'E', 'L', 'E', 'B', 'E', 'K', 'S'],
  ['O', 'R', 'M', 'A', 'N', 'L', 'I', 'K'],
];

interface AnagramConfig {
  durationSec: number;
}

interface AnagramState {
  letters: string[];
  players: EnginePlayer[];
  wordsByPlayer: Record<string, string[]>;
  scores: Record<string, number>;
  phase: 'playing' | 'done';
  deadline: number | null;
}

function shuffle<T>(arr: readonly T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function canBuildFrom(letters: string[], word: string): boolean {
  const pool = [...letters];
  for (const ch of [...word]) {
    const idx = pool.indexOf(ch);
    if (idx === -1) return false;
    pool.splice(idx, 1);
  }
  return true;
}

function ptsFor(word: string): number {
  const l = [...word].length;
  return l <= 3 ? 5 : l === 4 ? 10 : l === 5 ? 16 : 25;
}

export const anagramEngine: TeneffusGameEngine<AnagramState, AnagramAction, AnagramConfig> = {
  meta: getTeneffusGame('anagram'),

  defaultConfig(): AnagramConfig {
    return { durationSec: 60 };
  },

  validateConfig(raw): AnagramConfig {
    return { durationSec: Math.min(120, Math.max(35, Number(raw?.['durationSec']) || 60)) };
  },

  createInitialState(players, config, now): AnagramState {
    const letters = shuffle(ANAGRAM_SETS[Math.floor(Math.random() * ANAGRAM_SETS.length)]);
    const wordsByPlayer: Record<string, string[]> = {};
    const scores: Record<string, number> = {};
    for (const p of players) {
      wordsByPlayer[p.uid] = [];
      scores[p.uid] = 0;
    }
    return {
      letters,
      players,
      wordsByPlayer,
      scores,
      phase: 'playing',
      deadline: now + config.durationSec * 1000,
    };
  },

  applyAction(state, uid, action) {
    if (state.phase !== 'playing') return { ok: false, state, error: 'Süre doldu.' };
    if (!state.players.some((p) => p.uid === uid)) return { ok: false, state, error: 'Oyuncu bulunamadı.' };
    if (action?.kind !== 'word' || typeof action.text !== 'string') return { ok: false, state, error: 'Kelime yaz.' };

    const word = trUpper(action.text.trim().replace(/\s+/g, ''));
    if ([...word].length < 3 || !/^[A-ZÇĞİÖŞÜ]+$/.test(word) || hasProfanity(word)) {
      return { ok: false, state, error: 'En az 3 harfli geçerli Türkçe kelime yaz.' };
    }
    const mine = state.wordsByPlayer[uid] ?? [];
    if (mine.includes(word)) return { ok: false, state, error: 'Bu kelimeyi zaten yazdın.' };
    if (!canBuildFrom(state.letters, word)) return { ok: false, state, error: 'Yalnızca ekrandaki harfleri kullanabilirsin!' };

    const pts = ptsFor(word);
    return {
      ok: true,
      state: {
        ...state,
        wordsByPlayer: { ...state.wordsByPlayer, [uid]: [...mine, word] },
        scores: { ...state.scores, [uid]: (state.scores[uid] ?? 0) + pts },
      },
    };
  },

  tick(state, now) {
    if (state.phase === 'done' || !state.deadline || now < state.deadline) return { state, changed: false };
    return { state: { ...state, phase: 'done', deadline: null }, changed: true, event: { kind: 'win', text: 'Süre doldu!' } };
  },

  skipTurn(state) {
    if (state.phase === 'done') return { state, changed: false };
    return { state: { ...state, phase: 'done', deadline: null }, changed: true };
  },

  nextDeadline(state) {
    return state.phase === 'done' ? null : state.deadline;
  },

  projectState(state, viewerUid, role: ViewerRole): AnagramView {
    const counts: Record<string, number> = {};
    for (const p of state.players) counts[p.uid] = (state.wordsByPlayer[p.uid] ?? []).length;
    const mine = role === 'player' ? (state.wordsByPlayer[viewerUid] ?? []).map((w) => ({ word: w, points: ptsFor(w) })) : [];
    return {
      letters: state.letters,
      myWords: mine,
      counts,
      scores: state.scores,
      phase: state.phase,
      allWords: state.phase === 'done' ? state.wordsByPlayer : {},
      deadline: state.deadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (state.phase !== 'done') return null;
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
      summary: winnerUids.length === 1 ? `${rankings[0].name} Harf Çorbası'nı ${top} puanla kazandı!` : `Zirvede beraberlik (${top} puan)!`,
      rankings,
    };
  },
};
