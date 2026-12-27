import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { SpyfallAction, SpyfallView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';
import { SPYFALL_LOCATIONS, SPYFALL_PROMPTS } from '../wordBanks2';

interface SpyfallConfig {
  discussSec: number;
  voteSec: number;
}

interface SpyfallState {
  phase: 'discuss' | 'vote' | 'done';
  players: EnginePlayer[];
  spyUid: string;
  location: string;
  promptIdx: number;
  votes: Record<string, string>;
  spyWon: boolean | null;
  discussSec: number;
  voteSec: number;
  deadline: number | null;
}

function resolveVotes(state: SpyfallState): SpyfallState {
  const tally = new Map<string, number>();
  for (const suspect of Object.values(state.votes)) {
    tally.set(suspect, (tally.get(suspect) ?? 0) + 1);
  }
  let topUid: string | null = null;
  let topCount = 0;
  for (const [uid, c] of tally.entries()) {
    if (c > topCount) {
      topCount = c;
      topUid = uid;
    }
  }
  const caught = topUid === state.spyUid;
  return { ...state, phase: 'done', spyWon: !caught, deadline: null };
}

export const spyfallEngine: TeneffusGameEngine<SpyfallState, SpyfallAction, SpyfallConfig> = {
  meta: getTeneffusGame('spyfall'),

  defaultConfig(): SpyfallConfig {
    return { discussSec: 120, voteSec: 30 };
  },

  validateConfig(raw): SpyfallConfig {
    return {
      discussSec: Math.min(240, Math.max(45, Number(raw?.['discussSec']) || 120)),
      voteSec: Math.min(60, Math.max(15, Number(raw?.['voteSec']) || 30)),
    };
  },

  createInitialState(players, config, now): SpyfallState {
    const spy = players[Math.floor(Math.random() * players.length)];
    const location = SPYFALL_LOCATIONS[Math.floor(Math.random() * SPYFALL_LOCATIONS.length)];
    return {
      phase: 'discuss',
      players,
      spyUid: spy.uid,
      location,
      promptIdx: Math.floor(Math.random() * SPYFALL_PROMPTS.length),
      votes: {},
      spyWon: null,
      discussSec: config.discussSec,
      voteSec: config.voteSec,
      deadline: now + config.discussSec * 1000,
    };
  },

  applyAction(state, uid, action, now, ctx) {
    if (state.phase === 'done') return { ok: false, state, error: 'Oyun bitti.' };

    if (action?.kind === 'next_prompt' && state.phase === 'discuss') {
      return {
        ok: true,
        state: { ...state, promptIdx: (state.promptIdx + 1) % SPYFALL_PROMPTS.length },
      };
    }

    if (action?.kind === 'start_vote' && state.phase === 'discuss') {
      if (uid !== ctx.hostUid && !state.players.some((p) => p.uid === uid)) {
        return { ok: false, state, error: 'Yetkisiz işlem.' };
      }
      return {
        ok: true,
        state: { ...state, phase: 'vote', deadline: now + state.voteSec * 1000 },
        event: { kind: 'round', text: '🗳️ Oylama başladı! Casus olduğunu düşündüğün kişiyi seç.' },
      };
    }

    if (action?.kind === 'spy_guess') {
      if (uid !== state.spyUid) return { ok: false, state, error: 'Mekân tahmini yalnızca Casus içindir.' };
      const correct = action.location === state.location;
      return {
        ok: true,
        state: { ...state, phase: 'done', spyWon: correct, deadline: null },
        event: {
          kind: correct ? 'win' : 'tabu',
          text: correct ? `🕵️ Casus mekânı (${state.location}) bildi ve kazandı!` : `❌ Casus yanlış tahmin yaptı (${action.location})!`,
          byUid: uid,
        },
      };
    }

    if (action?.kind === 'vote' && state.phase === 'vote') {
      if (!state.players.some((p) => p.uid === uid)) return { ok: false, state, error: 'Oyuncu bulunamadı.' };
      if (!state.players.some((p) => p.uid === action.suspectUid)) return { ok: false, state, error: 'Geçersiz şüpheli.' };
      const votes = { ...state.votes, [uid]: action.suspectUid };
      const updated = { ...state, votes };
      if (Object.keys(votes).length >= state.players.length) {
        const done = resolveVotes(updated);
        return {
          ok: true,
          state: done,
          event: { kind: 'win', text: done.spyWon ? '🕵️ Casus kurtuldu ve kazandı!' : '🎉 Casus yakalandı!' },
        };
      }
      return { ok: true, state: updated };
    }

    return { ok: false, state, error: 'Geçersiz işlem.' };
  },

  tick(state, now) {
    if (state.phase === 'done' || !state.deadline || now < state.deadline) return { state, changed: false };
    if (state.phase === 'discuss') {
      return {
        state: { ...state, phase: 'vote', deadline: now + state.voteSec * 1000 },
        changed: true,
        event: { kind: 'round', text: '⏰ Tartışma bitti, oylama başladı!' },
      };
    }
    return { state: resolveVotes(state), changed: true, event: { kind: 'win', text: 'Oylama tamamlandı!' } };
  },

  skipTurn(state, now) {
    if (state.phase === 'discuss') return { state: { ...state, phase: 'vote', deadline: now + state.voteSec * 1000 }, changed: true };
    if (state.phase === 'vote') return { state: resolveVotes(state), changed: true };
    return { state, changed: false };
  },

  nextDeadline(state) {
    return state.phase === 'done' ? null : state.deadline;
  },

  /** Gizli bilgi koruması: Casus mekânı göremez; tahta/seyirci kimseyi ifşa etmez! */
  projectState(state, viewerUid, role: ViewerRole): SpyfallView {
    const isSpy = role === 'player' && viewerUid === state.spyUid;
    const isRegular = role === 'player' && viewerUid !== state.spyUid && state.players.some((p) => p.uid === viewerUid);
    return {
      phase: state.phase,
      myLocation: isRegular ? state.location : null,
      isSpy,
      locations: [...SPYFALL_LOCATIONS],
      promptQuestion: SPYFALL_PROMPTS[state.promptIdx],
      votes: state.votes,
      revealedSpyUid: state.phase === 'done' ? state.spyUid : null,
      revealedLocation: state.phase === 'done' ? state.location : null,
      deadline: state.deadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (state.phase !== 'done' || state.spyWon === null) return null;
    const spyName = state.players.find((p) => p.uid === state.spyUid)?.name ?? 'Casus';
    const winnerUids = state.spyWon
      ? [state.spyUid]
      : state.players.filter((p) => p.uid !== state.spyUid).map((p) => p.uid);
    return {
      winnerUids,
      summary: state.spyWon
        ? `Casus (${spyName}) gizlenmeyi başardı! Mekân: ${state.location}`
        : `Casus (${spyName}) yakalandı! Mekân: ${state.location}`,
      rankings: state.players
        .map((p) => {
          const won = winnerUids.includes(p.uid);
          return { uid: p.uid, name: p.name, score: won ? 25 : 0, place: won ? 1 : 2, team: p.team, isBot: p.isBot };
        })
        .sort((a, b) => b.score - a.score),
    };
  },
};
