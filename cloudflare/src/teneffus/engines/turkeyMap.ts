import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { TurkeyMapAction, TurkeyMapPin, TurkeyMapView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';
import { TURKEY_CITIES, type TurkeyCity } from '../wordBanks2';

interface TurkeyMapConfig {
  maxRounds: number;
  roundSec: number;
}

interface TurkeyMapState {
  phase: 'guessing' | 'reveal' | 'done';
  round: number;
  maxRounds: number;
  roundSec: number;
  deck: TurkeyCity[];
  players: EnginePlayer[];
  rawPins: Record<string, { x: number; y: number }>;
  lastPins: TurkeyMapPin[];
  scores: Record<string, number>;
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

function revealRound(state: TurkeyMapState, now: number): TurkeyMapState {
  const city = state.deck[(state.round - 1) % state.deck.length];
  const scores = { ...state.scores };
  const pins: TurkeyMapPin[] = [];
  for (const p of state.players) {
    const pin = state.rawPins[p.uid];
    if (!pin) continue;
    // Türkiye ~1650 km doğu-batı, ~650 km kuzey-güney
    const dx = (pin.x - city.x) * 1650;
    const dy = (pin.y - city.y) * 650;
    const km = Math.round(Math.hypot(dx, dy));
    const points = Math.max(0, Math.round(100 - km / 5));
    scores[p.uid] = (scores[p.uid] ?? 0) + points;
    pins.push({ uid: p.uid, name: p.name, x: pin.x, y: pin.y, km, points });
  }
  pins.sort((a, b) => a.km - b.km);
  return {
    ...state,
    phase: 'reveal',
    lastPins: pins,
    scores,
    deadline: now + 4000,
  };
}

export const turkeyMapEngine: TeneffusGameEngine<TurkeyMapState, TurkeyMapAction, TurkeyMapConfig> = {
  meta: getTeneffusGame('turkey_map'),

  defaultConfig(): TurkeyMapConfig {
    return { maxRounds: 5, roundSec: 18 };
  },

  validateConfig(raw): TurkeyMapConfig {
    return {
      maxRounds: Math.min(10, Math.max(3, Number(raw?.['maxRounds']) || 5)),
      roundSec: Math.min(30, Math.max(10, Number(raw?.['roundSec']) || 18)),
    };
  },

  createInitialState(players, config, now): TurkeyMapState {
    const scores: Record<string, number> = {};
    for (const p of players) scores[p.uid] = 0;
    return {
      phase: 'guessing',
      round: 1,
      maxRounds: config.maxRounds,
      roundSec: config.roundSec,
      deck: shuffle(TURKEY_CITIES),
      players,
      rawPins: {},
      lastPins: [],
      scores,
      deadline: now + config.roundSec * 1000,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.phase !== 'guessing') return { ok: false, state, error: 'Yeni şehir bekleniyor.' };
    if (!state.players.some((p) => p.uid === uid)) return { ok: false, state, error: 'Oyuncu bulunamadı.' };
    if (action?.kind !== 'pin') return { ok: false, state, error: 'Haritada bir nokta seç.' };
    const x = Math.max(0, Math.min(1, Number(action.x)));
    const y = Math.max(0, Math.min(1, Number(action.y)));
    if (Number.isNaN(x) || Number.isNaN(y)) return { ok: false, state, error: 'Geçersiz koordinat.' };

    const rawPins = { ...state.rawPins, [uid]: { x, y } };
    const updated = { ...state, rawPins };
    if (Object.keys(rawPins).length >= state.players.length) {
      const rev = revealRound(updated, now);
      const best = rev.lastPins[0];
      return {
        ok: true,
        state: rev,
        event: best ? { kind: 'score', text: `🗺️ En yakın tahmin: ${best.name} (${best.km} km, +${best.points} puan)!` } : undefined,
      };
    }
    return { ok: true, state: updated };
  },

  tick(state, now) {
    if (state.phase === 'done' || !state.deadline || now < state.deadline) return { state, changed: false };
    if (state.phase === 'guessing') {
      return { state: revealRound(state, now), changed: true, event: { kind: 'round', text: 'Süre doldu, konum açıldı!' } };
    }
    if (state.round >= state.maxRounds) {
      return { state: { ...state, phase: 'done', deadline: null }, changed: true };
    }
    return {
      state: {
        ...state,
        phase: 'guessing',
        round: state.round + 1,
        rawPins: {},
        lastPins: [],
        deadline: now + state.roundSec * 1000,
      },
      changed: true,
    };
  },

  skipTurn(state, now) {
    if (state.phase === 'guessing') return { state: revealRound(state, now), changed: true };
    if (state.phase === 'reveal') return this.tick(state, state.deadline ?? now, {} as any);
    return { state, changed: false };
  },

  nextDeadline(state) {
    return state.phase === 'done' ? null : state.deadline;
  },

  projectState(state, viewerUid, role: ViewerRole): TurkeyMapView {
    const city = state.deck[(state.round - 1) % state.deck.length];
    return {
      phase: state.phase,
      round: state.round,
      maxRounds: state.maxRounds,
      cityName: city.name,
      hint: city.hint,
      myPin: role === 'player' ? state.rawPins[viewerUid] ?? null : null,
      submittedCount: Object.keys(state.rawPins).length,
      target: state.phase === 'guessing' ? null : { x: city.x, y: city.y },
      pins: state.phase === 'guessing' ? [] : state.lastPins,
      scores: state.scores,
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
      summary: winnerUids.length === 1 ? `${rankings[0].name} Türkiye Haritası'nda ${top} puanla 1. oldu!` : `Zirvede beraberlik (${top} puan)!`,
      rankings,
    };
  },
};
