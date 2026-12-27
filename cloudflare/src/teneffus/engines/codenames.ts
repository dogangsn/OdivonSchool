import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { CodenamesAction, CodenamesColor, CodenamesView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';
import { CODENAMES_WORDS } from '../wordBanks2';
import { hasProfanity, trUpper } from '../wordFilter';

interface CodenamesConfig {
  turnSec: number;
}

interface CardInternal {
  word: string;
  color: CodenamesColor;
  revealed: boolean;
}

interface CodenamesState {
  cards: CardInternal[];
  players: EnginePlayer[];
  spymasters: { A: string; B: string };
  activeTeam: 'A' | 'B';
  phase: 'clue' | 'guess' | 'done';
  clue: { word: string; count: number } | null;
  guessesLeft: number;
  winnerTeam: 'A' | 'B' | null;
  turnSec: number;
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

function remainingCounts(cards: CardInternal[]): { A: number; B: number } {
  return {
    A: cards.filter((c) => c.color === 'A' && !c.revealed).length,
    B: cards.filter((c) => c.color === 'B' && !c.revealed).length,
  };
}

export const codenamesEngine: TeneffusGameEngine<CodenamesState, CodenamesAction, CodenamesConfig> = {
  meta: getTeneffusGame('codenames'),

  defaultConfig(): CodenamesConfig {
    return { turnSec: 60 };
  },

  validateConfig(raw): CodenamesConfig {
    return { turnSec: Math.min(90, Math.max(30, Number(raw?.['turnSec']) || 60)) };
  },

  createInitialState(rawPlayers, config, now): CodenamesState {
    const players = rawPlayers.map((p, idx) => ({ ...p, team: p.team ?? (idx % 2 === 0 ? 'A' : 'B') }));
    const teamA = players.filter((p) => p.team === 'A');
    const teamB = players.filter((p) => p.team === 'B');
    const spymasters = {
      A: teamA[0]?.uid ?? players[0].uid,
      B: teamB[0]?.uid ?? players[1]?.uid ?? players[0].uid,
    };

    const words = shuffle(CODENAMES_WORDS).slice(0, 25);
    const colors: CodenamesColor[] = shuffle([
      ...Array<CodenamesColor>(9).fill('A'),
      ...Array<CodenamesColor>(8).fill('B'),
      ...Array<CodenamesColor>(7).fill('N'),
      'X',
    ]);
    const cards: CardInternal[] = words.map((word, i) => ({ word, color: colors[i], revealed: false }));

    return {
      cards,
      players,
      spymasters,
      activeTeam: 'A',
      phase: 'clue',
      clue: null,
      guessesLeft: 0,
      winnerTeam: null,
      turnSec: config.turnSec,
      deadline: now + config.turnSec * 1000,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.phase === 'done') return { ok: false, state, error: 'Oyun bitti.' };
    const isSpymaster = uid === state.spymasters[state.activeTeam];
    const player = state.players.find((p) => p.uid === uid);

    if (state.phase === 'clue') {
      if (!isSpymaster) return { ok: false, state, error: 'İpucunu yalnızca aktif takım kaptanı verebilir.' };
      if (action?.kind !== 'clue' || typeof action.word !== 'string') return { ok: false, state, error: 'Tek kelimelik ipucu yaz.' };
      const word = trUpper(action.word.trim().split(/\s+/)[0] || '').slice(0, 20);
      if (word.length < 2 || hasProfanity(word)) return { ok: false, state, error: 'Geçerli tek bir kelime yaz.' };
      const count = Math.min(9, Math.max(1, Math.floor(Number(action.count) || 1)));
      return {
        ok: true,
        state: {
          ...state,
          phase: 'guess',
          clue: { word, count },
          guessesLeft: count + 1,
          deadline: now + state.turnSec * 1000,
        },
        event: { kind: 'info', text: `🕵️ Takım ${state.activeTeam} İpucu: "${word} — ${count}"`, byUid: uid },
      };
    }

    if (action?.kind === 'end_turn') {
      if (player?.team !== state.activeTeam) return { ok: false, state, error: 'Sıra diğer takımda.' };
      const nextTeam: 'A' | 'B' = state.activeTeam === 'A' ? 'B' : 'A';
      return {
        ok: true,
        state: { ...state, activeTeam: nextTeam, phase: 'clue', clue: null, guessesLeft: 0, deadline: now + state.turnSec * 1000 },
        event: { kind: 'round', text: `Sıra Takım ${nextTeam}'ya geçti.` },
      };
    }

    if (action?.kind !== 'pick' || typeof action.index !== 'number') return { ok: false, state, error: 'Bir kart seç.' };
    const twoPlayer = state.players.length === 2;
    if (!twoPlayer && (isSpymaster || player?.team !== state.activeTeam)) {
      return { ok: false, state, error: 'Kartı aktif takımın tahmincileri seçebilir.' };
    }
    const idx = Math.floor(action.index);
    if (idx < 0 || idx >= 25 || state.cards[idx].revealed) return { ok: false, state, error: 'Bu kart zaten açık.' };

    const cards = state.cards.map((c, i) => (i === idx ? { ...c, revealed: true } : c));
    const picked = cards[idx];
    const oppTeam: 'A' | 'B' = state.activeTeam === 'A' ? 'B' : 'A';

    if (picked.color === 'X') {
      return {
        ok: true,
        state: { ...state, cards, phase: 'done', winnerTeam: oppTeam, deadline: null },
        event: { kind: 'tabu', text: `💣 MAYIN! "${picked.word}" açıldı — Takım ${oppTeam} kazandı!`, byUid: uid },
      };
    }

    const rem = remainingCounts(cards);
    if (rem.A === 0 || rem.B === 0) {
      const winnerTeam: 'A' | 'B' = rem.A === 0 ? 'A' : 'B';
      return {
        ok: true,
        state: { ...state, cards, phase: 'done', winnerTeam, deadline: null },
        event: { kind: 'win', text: `🎉 Takım ${winnerTeam} tüm kartlarını açtı!`, byUid: uid },
      };
    }

    if (picked.color === state.activeTeam) {
      const left = state.guessesLeft - 1;
      if (left <= 0) {
        return {
          ok: true,
          state: { ...state, cards, activeTeam: oppTeam, phase: 'clue', clue: null, guessesLeft: 0, deadline: now + state.turnSec * 1000 },
          event: { kind: 'score', text: `✅ Doğru (${picked.word})! Hak doldu, sıra Takım ${oppTeam}'ya geçti.`, byUid: uid },
        };
      }
      return {
        ok: true,
        state: { ...state, cards, guessesLeft: left },
        event: { kind: 'score', text: `✅ Doğru kart: ${picked.word}!`, byUid: uid },
      };
    }

    return {
      ok: true,
      state: { ...state, cards, activeTeam: oppTeam, phase: 'clue', clue: null, guessesLeft: 0, deadline: now + state.turnSec * 1000 },
      event: { kind: 'miss', text: `❌ "${picked.word}" yanlış kart! Sıra Takım ${oppTeam}'ya geçti.`, byUid: uid },
    };
  },

  tick(state, now) {
    if (state.phase === 'done' || !state.deadline || now < state.deadline) return { state, changed: false };
    const nextTeam: 'A' | 'B' = state.activeTeam === 'A' ? 'B' : 'A';
    return {
      state: { ...state, activeTeam: nextTeam, phase: 'clue', clue: null, guessesLeft: 0, deadline: now + state.turnSec * 1000 },
      changed: true,
      event: { kind: 'round', text: `⏰ Süre doldu! Sıra Takım ${nextTeam}'ya geçti.` },
    };
  },

  skipTurn(state, now) {
    if (state.phase === 'done') return { state, changed: false };
    const nextTeam: 'A' | 'B' = state.activeTeam === 'A' ? 'B' : 'A';
    return {
      state: { ...state, activeTeam: nextTeam, phase: 'clue', clue: null, guessesLeft: 0, deadline: now + state.turnSec * 1000 },
      changed: true,
    };
  },

  nextDeadline(state) {
    return state.phase === 'done' ? null : state.deadline;
  },

  /** Gizli bilgi koruması: kart renkleri YALNIZCA Kaptanlara (spymaster) veya açılmış kartlarda gönderilir! */
  projectState(state, viewerUid, role: ViewerRole): CodenamesView {
    const isSpy = role === 'player' && (viewerUid === state.spymasters.A || viewerUid === state.spymasters.B);
    const player = state.players.find((p) => p.uid === viewerUid);
    return {
      cards: state.cards.map((c) => ({
        word: c.word,
        revealed: c.revealed,
        color: c.revealed || isSpy || state.phase === 'done' ? c.color : null,
      })),
      activeTeam: state.activeTeam,
      spymasters: state.spymasters,
      myRole: role === 'board' ? 'board' : isSpy ? 'spymaster' : 'operative',
      myTeam: player?.team ?? null,
      clue: state.clue,
      guessesLeft: state.guessesLeft,
      remaining: remainingCounts(state.cards),
      phase: state.phase,
      deadline: state.deadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (state.phase !== 'done' || !state.winnerTeam) return null;
    const w = state.winnerTeam;
    const winnerUids = state.players.filter((p) => p.team === w).map((p) => p.uid);
    return {
      winnerUids,
      winnerTeam: w,
      summary: `Takım ${w} Kod Adları maçını kazandı!`,
      rankings: state.players.map((p) => ({
        uid: p.uid,
        name: p.name,
        score: p.team === w ? 25 : 5,
        place: p.team === w ? 1 : 2,
        team: p.team,
        isBot: p.isBot,
      })),
    };
  },
};
