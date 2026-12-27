import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { BoggleAction, BoggleView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';
import { hasProfanity, trUpper } from '../wordFilter';

const VOWELS = ['A', 'E', 'İ', 'I', 'O', 'U', 'Ö', 'Ü'];
const CONSONANTS = ['K', 'L', 'M', 'N', 'R', 'S', 'T', 'B', 'D', 'Y', 'Z', 'Ç', 'Ş', 'G', 'P', 'C'];

interface BoggleConfig {
  durationSec: number;
}

interface BoggleState {
  grid: string[]; // 16 harf (4x4)
  players: EnginePlayer[];
  wordsByPlayer: Record<string, string[]>;
  scores: Record<string, number>;
  phase: 'playing' | 'done';
  deadline: number | null;
}

function makeGrid(): string[] {
  const out: string[] = [];
  for (let i = 0; i < 6; i++) out.push(VOWELS[Math.floor(Math.random() * VOWELS.length)]);
  for (let i = 0; i < 10; i++) out.push(CONSONANTS[Math.floor(Math.random() * CONSONANTS.length)]);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 4x4 tahtada bitişik (yatay/dikey/çapraz) hücrelerden kelime oluşturulabiliyor mu? */
function canTrace(grid: string[], word: string): boolean {
  const chars = [...word];
  const visited = Array<boolean>(16).fill(false);

  function dfs(idx: number, pos: number): boolean {
    if (grid[idx] !== chars[pos]) return false;
    if (pos === chars.length - 1) return true;
    visited[idx] = true;
    const r = Math.floor(idx / 4);
    const c = idx % 4;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 4 || nc < 0 || nc >= 4) continue;
        const ni = nr * 4 + nc;
        if (!visited[ni] && dfs(ni, pos + 1)) {
          visited[idx] = false;
          return true;
        }
      }
    }
    visited[idx] = false;
    return false;
  }

  for (let i = 0; i < 16; i++) {
    if (dfs(i, 0)) return true;
  }
  return false;
}

function wordPoints(w: string): number {
  const len = [...w].length;
  if (len <= 3) return 5;
  if (len === 4) return 10;
  if (len === 5) return 18;
  return 28;
}

export const boggleEngine: TeneffusGameEngine<BoggleState, BoggleAction, BoggleConfig> = {
  meta: getTeneffusGame('boggle'),

  defaultConfig(): BoggleConfig {
    return { durationSec: 75 };
  },

  validateConfig(raw): BoggleConfig {
    return { durationSec: Math.min(120, Math.max(40, Number(raw?.['durationSec']) || 75)) };
  },

  createInitialState(players, config, now): BoggleState {
    const wordsByPlayer: Record<string, string[]> = {};
    const scores: Record<string, number> = {};
    for (const p of players) {
      wordsByPlayer[p.uid] = [];
      scores[p.uid] = 0;
    }
    return {
      grid: makeGrid(),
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
    if (mine.includes(word)) return { ok: false, state, error: 'Bu kelimeyi zaten ekledin.' };
    if (!canTrace(state.grid, word)) return { ok: false, state, error: 'Bu kelime tahtadaki bitişik harflerle kurulamıyor!' };

    const pts = wordPoints(word);
    return {
      ok: true,
      state: {
        ...state,
        wordsByPlayer: { ...state.wordsByPlayer, [uid]: [...mine, word] },
        scores: { ...state.scores, [uid]: (state.scores[uid] ?? 0) + pts },
      },
      event: { kind: 'score', text: `🔤 +${pts} puan!`, byUid: uid },
    };
  },

  tick(state, now) {
    if (state.phase === 'done' || !state.deadline || now < state.deadline) return { state, changed: false };
    return { state: { ...state, phase: 'done', deadline: null }, changed: true, event: { kind: 'win', text: 'Süre doldu! Kelimeler açıldı.' } };
  },

  skipTurn(state) {
    if (state.phase === 'done') return { state, changed: false };
    return { state: { ...state, phase: 'done', deadline: null }, changed: true };
  },

  nextDeadline(state) {
    return state.phase === 'done' ? null : state.deadline;
  },

  projectState(state, viewerUid, role: ViewerRole): BoggleView {
    const counts: Record<string, number> = {};
    for (const p of state.players) counts[p.uid] = (state.wordsByPlayer[p.uid] ?? []).length;
    const mine = role === 'player' ? (state.wordsByPlayer[viewerUid] ?? []).map((w) => ({ word: w, points: wordPoints(w) })) : [];
    return {
      grid: state.grid,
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
      summary: winnerUids.length === 1 ? `${rankings[0].name} Kelime Izgarası'nı ${top} puanla kazandı!` : `Zirvede beraberlik (${top} puan)!`,
      rankings,
    };
  },
};
