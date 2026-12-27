import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EnginePlayer, TeneffusGameEngine } from '../../../../src/app/models/teneffus/engine';
import type { WordChainAction, WordChainEntry, WordChainView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';
import { firstTrLetter, hasProfanity, lastTrLetter, normalizeTrWord, trUpper } from '../wordFilter';

interface WordChainConfig {
  turnSec: number;
}

interface WordChainState {
  requiredLetter: string;
  history: WordChainEntry[];
  usedWords: string[];
  players: EnginePlayer[];
  activeOrder: string[];
  eliminated: string[];
  turnPos: number;
  scores: Record<string, number>;
  turnSec: number;
  turnDeadline: number | null;
  finished: boolean;
}

const STARTER_WORDS = ['ELMA', 'OKUL', 'KALEM', 'DENİZ', 'GÜNEŞ', 'KİTAP', 'BİLİM', 'ROBOT'];

function eliminateCurrent(state: WordChainState, now: number): WordChainState {
  const uid = state.activeOrder[state.turnPos];
  const activeOrder = state.activeOrder.filter((x) => x !== uid);
  const eliminated = [...state.eliminated, uid];
  const finished = activeOrder.length <= 1;
  const turnPos = activeOrder.length ? state.turnPos % activeOrder.length : 0;
  return {
    ...state,
    activeOrder,
    eliminated,
    turnPos,
    finished,
    turnDeadline: finished ? null : now + state.turnSec * 1000,
  };
}

export const wordChainEngine: TeneffusGameEngine<WordChainState, WordChainAction, WordChainConfig> = {
  meta: getTeneffusGame('word_chain'),

  defaultConfig(): WordChainConfig {
    return { turnSec: 12 };
  },

  validateConfig(raw): WordChainConfig {
    return { turnSec: Math.min(25, Math.max(8, Number(raw?.['turnSec']) || 12)) };
  },

  createInitialState(players, config, now): WordChainState {
    const starter = STARTER_WORDS[Math.floor(Math.random() * STARTER_WORDS.length)];
    const scores: Record<string, number> = {};
    for (const p of players) scores[p.uid] = 0;
    return {
      requiredLetter: lastTrLetter(starter),
      history: [{ uid: 'system', name: 'Başlangıç', word: starter }],
      usedWords: [normalizeTrWord(starter)],
      players,
      activeOrder: players.map((p) => p.uid),
      eliminated: [],
      turnPos: 0,
      scores,
      turnSec: config.turnSec,
      turnDeadline: now + config.turnSec * 1000,
      finished: false,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.finished) return { ok: false, state, error: 'Oyun bitti.' };
    const currentUid = state.activeOrder[state.turnPos];
    if (uid !== currentUid) return { ok: false, state, error: 'Sıra sende değil.' };
    if (action?.kind !== 'word' || typeof action.text !== 'string') return { ok: false, state, error: 'Bir kelime yaz.' };

    const norm = normalizeTrWord(action.text);
    if (norm.length < 2 || norm.includes(' ')) return { ok: false, state, error: 'Tek bir Türkçe kelime yaz (en az 2 harf).' };
    if (hasProfanity(norm)) return { ok: false, state, error: 'Uygunsuz kelime kullanılamaz.' };
    if (firstTrLetter(norm) !== state.requiredLetter) {
      return { ok: false, state, error: `Kelime "${state.requiredLetter}" harfi ile başlamalı!` };
    }
    if (state.usedWords.includes(norm)) {
      return { ok: false, state, error: 'Bu kelime daha önce kullanıldı!' };
    }
    const nextLetter = lastTrLetter(norm);
    if (nextLetter === 'Ğ') {
      return { ok: false, state, error: '"Ğ" ile biten kelime kullanılamaz!' };
    }

    const player = state.players.find((p) => p.uid === uid)!;
    const display = trUpper(norm);
    const scores = { ...state.scores, [uid]: (state.scores[uid] ?? 0) + 10 };
    const turnPos = (state.turnPos + 1) % state.activeOrder.length;
    return {
      ok: true,
      state: {
        ...state,
        requiredLetter: nextLetter,
        history: [...state.history.slice(-24), { uid, name: player.name, word: display }],
        usedWords: [...state.usedWords, norm],
        scores,
        turnPos,
        turnDeadline: now + state.turnSec * 1000,
      },
      event: { kind: 'score', text: `🔗 ${player.name}: ${display} → "${nextLetter}"`, byUid: uid },
    };
  },

  tick(state, now) {
    if (state.finished || !state.turnDeadline || now < state.turnDeadline) return { state, changed: false };
    const uid = state.activeOrder[state.turnPos];
    const name = state.players.find((p) => p.uid === uid)?.name ?? 'Oyuncu';
    const next = eliminateCurrent(state, now);
    return {
      state: next,
      changed: true,
      event: { kind: next.finished ? 'win' : 'miss', text: `⏰ ${name} süre dolduğu için elendi!` },
    };
  },

  skipTurn(state, now) {
    if (state.finished) return { state, changed: false };
    return {
      state: { ...state, turnPos: (state.turnPos + 1) % state.activeOrder.length, turnDeadline: now + state.turnSec * 1000 },
      changed: true,
    };
  },

  nextDeadline(state) {
    return state.finished ? null : state.turnDeadline;
  },

  projectState(state): WordChainView {
    return {
      requiredLetter: state.requiredLetter,
      history: state.history,
      activeOrder: state.activeOrder,
      eliminated: state.eliminated,
      turnUid: state.activeOrder[state.turnPos] ?? '',
      scores: state.scores,
      turnDeadline: state.turnDeadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (!state.finished) return null;
    const winnerUid = state.activeOrder[0] ?? null;
    const rankings = state.players
      .map((p) => ({
        uid: p.uid,
        name: p.name,
        score: (state.scores[p.uid] ?? 0) + (p.uid === winnerUid ? 20 : 0),
        place: 1,
        team: p.team,
        isBot: p.isBot,
      }))
      .sort((a, b) => (a.uid === winnerUid ? -1 : b.uid === winnerUid ? 1 : b.score - a.score));
    rankings.forEach((r, i) => {
      r.place = i + 1;
    });
    return {
      winnerUids: winnerUid ? [winnerUid] : [],
      summary: winnerUid ? `${rankings[0].name} Kelime Zinciri'nde ayakta kalan son oyuncu oldu!` : 'Oyun tamamlandı!',
      rankings,
    };
  },
};
