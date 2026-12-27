import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer, TeneffusGameEngine } from '../../../../src/app/models/teneffus/engine';
import type { MangalaAction, MangalaView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';

interface MangalaConfig {
  turnSec: number;
}

interface MangalaState {
  pits: number[]; // 0..5 = P0, 6 = P0 hazine, 7..12 = P1, 13 = P1 hazine
  players: [EnginePlayer, EnginePlayer];
  turnIdx: 0 | 1;
  lastPit: number | null;
  turnSec: number;
  turnDeadline: number | null;
  finished: boolean;
}

function ownRange(p: 0 | 1): [number, number] {
  return p === 0 ? [0, 5] : [7, 12];
}

function ownStore(p: 0 | 1): number {
  return p === 0 ? 6 : 13;
}

function oppStore(p: 0 | 1): number {
  return p === 0 ? 13 : 6;
}

function isOwnPit(p: 0 | 1, pit: number): boolean {
  const [lo, hi] = ownRange(p);
  return pit >= lo && pit <= hi;
}

function isOppPit(p: 0 | 1, pit: number): boolean {
  return isOwnPit(p === 0 ? 1 : 0, pit);
}

function oppositePit(pit: number): number {
  return 12 - pit;
}

export const mangalaEngine: TeneffusGameEngine<MangalaState, MangalaAction, MangalaConfig> = {
  meta: getTeneffusGame('mangala'),

  defaultConfig(): MangalaConfig {
    return { turnSec: 25 };
  },

  validateConfig(raw): MangalaConfig {
    return { turnSec: Math.min(45, Math.max(12, Number(raw?.['turnSec']) || 25)) };
  },

  createInitialState(players, config, now): MangalaState {
    const p0 = players[0];
    const p1 = players[1] ?? { uid: 'bot_mangala', name: 'Mangala Bot', isBot: true, team: null };
    return {
      pits: [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0],
      players: [p0, p1],
      turnIdx: 0,
      lastPit: null,
      turnSec: config.turnSec,
      turnDeadline: now + config.turnSec * 1000,
      finished: false,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.finished) return { ok: false, state, error: 'Oyun bitti.' };
    if (action?.kind !== 'sow' || typeof action.pit !== 'number') return { ok: false, state, error: 'Geçersiz kuyu.' };
    const pIdx = state.players.findIndex((p) => p.uid === uid) as -1 | 0 | 1;
    if (pIdx !== state.turnIdx) return { ok: false, state, error: 'Sıra sende değil.' };
    const pit = Math.floor(action.pit);
    if (!isOwnPit(pIdx, pit) || state.pits[pit] <= 0) {
      return { ok: false, state, error: 'Kendi dolu kuyularından birini seçmelisin.' };
    }

    const pits = [...state.pits];
    const stones = pits[pit];
    pits[pit] = 0;

    let cur = pit;
    // Türk Mangala kuralı: 1 taş varsa sağdaki kuyuya gider; 2+ taş varsa ilki kendi kuyusuna bırakılır.
    if (stones === 1) {
      cur = (pit + 1) % 14;
      if (cur === oppStore(pIdx)) cur = (cur + 1) % 14;
      pits[cur] += 1;
    } else {
      pits[pit] += 1;
      let rem = stones - 1;
      while (rem > 0) {
        cur = (cur + 1) % 14;
        if (cur === oppStore(pIdx)) continue;
        pits[cur] += 1;
        rem -= 1;
      }
    }

    let extraTurn = false;
    let eventText: string | undefined;

    if (cur === ownStore(pIdx)) {
      extraTurn = true;
      eventText = `✨ ${state.players[pIdx].name} hazineye denk getirdi! Ekstra hamle!`;
    } else if (isOppPit(pIdx, cur) && pits[cur] % 2 === 0) {
      const cap = pits[cur];
      pits[cur] = 0;
      pits[ownStore(pIdx)] += cap;
      eventText = `🪨 ${state.players[pIdx].name} rakip kuyuyu çiftledi (+${cap} taş)!`;
    } else if (isOwnPit(pIdx, cur) && pits[cur] === 1) {
      const opp = oppositePit(cur);
      if (pits[opp] > 0) {
        const cap = pits[opp] + 1;
        pits[opp] = 0;
        pits[cur] = 0;
        pits[ownStore(pIdx)] += cap;
        eventText = `🎯 ${state.players[pIdx].name} karşı kuyudaki taşları topladı (+${cap} taş)!`;
      }
    }

    // Bir tarafın tüm kuyuları boşaldıysa diğer tarafın taşları rakip hazineye geçer (Türk Mangala kuralı)
    const p0Empty = pits.slice(0, 6).every((v) => v === 0);
    const p1Empty = pits.slice(7, 13).every((v) => v === 0);
    let finished = false;
    if (p0Empty || p1Empty) {
      finished = true;
      if (p0Empty) {
        for (let i = 7; i <= 12; i++) {
          pits[6] += pits[i];
          pits[i] = 0;
        }
      } else {
        for (let i = 0; i <= 5; i++) {
          pits[13] += pits[i];
          pits[i] = 0;
        }
      }
    }

    const nextTurn: 0 | 1 = extraTurn ? pIdx : pIdx === 0 ? 1 : 0;
    return {
      ok: true,
      state: {
        ...state,
        pits,
        turnIdx: nextTurn,
        lastPit: cur,
        finished,
        turnDeadline: finished ? null : now + state.turnSec * 1000,
      },
      event: eventText ? { kind: 'score', text: eventText, byUid: uid } : undefined,
    };
  },

  tick(state, now) {
    if (state.finished || !state.turnDeadline || now < state.turnDeadline) return { state, changed: false };
    const [lo, hi] = ownRange(state.turnIdx);
    const valid = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((p) => state.pits[p] > 0);
    if (!valid.length) return { state: { ...state, finished: true, turnDeadline: null }, changed: true };
    const pick = valid[Math.floor(Math.random() * valid.length)];
    const res = this.applyAction(state, state.players[state.turnIdx].uid, { kind: 'sow', pit: pick }, now, {} as EngineContext);
    return { state: res.state, changed: true, event: res.event };
  },

  nextDeadline(state) {
    return state.finished ? null : state.turnDeadline;
  },

  projectState(state): MangalaView {
    return {
      pits: state.pits,
      players: [state.players[0].uid, state.players[1].uid],
      turnIdx: state.turnIdx,
      lastPit: state.lastPit,
      turnDeadline: state.turnDeadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (!state.finished) return null;
    const s0 = state.pits[6];
    const s1 = state.pits[13];
    const winnerUids = s0 > s1 ? [state.players[0].uid] : s1 > s0 ? [state.players[1].uid] : [];
    const rankings = [
      { uid: state.players[0].uid, name: state.players[0].name, score: s0, place: 1, team: state.players[0].team, isBot: state.players[0].isBot },
      { uid: state.players[1].uid, name: state.players[1].name, score: s1, place: 1, team: state.players[1].team, isBot: state.players[1].isBot },
    ].sort((a, b) => b.score - a.score);
    rankings[0].place = 1;
    rankings[1].place = rankings[0].score === rankings[1].score ? 1 : 2;
    return {
      winnerUids,
      summary: winnerUids.length ? `${rankings[0].name} Mangala maçını ${s0}–${s1} kazandı!` : `Mangala maçı ${s0}–${s1} berabere bitti!`,
      rankings,
    };
  },

  botAction(state, botUid) {
    if (state.finished) return null;
    const botIdx = state.players.findIndex((p) => p.uid === botUid) as -1 | 0 | 1;
    if (botIdx !== state.turnIdx) return null;
    const [lo, hi] = ownRange(botIdx);
    const valid = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((p) => state.pits[p] > 0);
    if (!valid.length) return null;
    // Hazineye denk getiren hamleyi tercih et
    const store = ownStore(botIdx);
    for (const p of valid) {
      const dist = store - p;
      const s = state.pits[p];
      if ((s === 1 && dist === 1) || (s > 1 && s - 1 === dist)) return { kind: 'sow', pit: p };
    }
    return { kind: 'sow', pit: valid[Math.floor(Math.random() * valid.length)] };
  },
};
