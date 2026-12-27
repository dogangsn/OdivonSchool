import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { BattleshipAction, BattleshipShipSpec, BattleshipView, PlacedShip } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';

interface BattleshipConfig {
  size: 8 | 10;
  placementSec: number;
  turnSec: number;
}

const SHIPS_8: BattleshipShipSpec[] = [
  { id: 'carrier', name: 'Amiral (4)', length: 4 },
  { id: 'cruiser', name: 'Kruvazör (3)', length: 3 },
  { id: 'sub', name: 'Denizaltı (3)', length: 3 },
  { id: 'patrol', name: 'Hücumbot (2)', length: 2 },
];

const SHIPS_10: BattleshipShipSpec[] = [
  { id: 'carrier', name: 'Uçak Gemisi (5)', length: 5 },
  { id: 'battleship', name: 'Amiral (4)', length: 4 },
  { id: 'cruiser', name: 'Kruvazör (3)', length: 3 },
  { id: 'sub', name: 'Denizaltı (3)', length: 3 },
  { id: 'patrol', name: 'Hücumbot (2)', length: 2 },
];

interface BattleshipState {
  size: 8 | 10;
  phase: 'placement' | 'battle' | 'done';
  players: [EnginePlayer, EnginePlayer];
  turnIdx: 0 | 1;
  shipSpecs: BattleshipShipSpec[];
  ships: [PlacedShip[], PlacedShip[]];
  ready: [boolean, boolean];
  /** shots[0] = 0. oyuncunun 1. oyuncunun tahtasına yaptığı atışlar. */
  shots: [Record<number, 'hit' | 'miss'>, Record<number, 'hit' | 'miss'>];
  winnerIdx: 0 | 1 | null;
  placementSec: number;
  turnSec: number;
  phaseDeadline: number | null;
}

function randomFleet(size: number, specs: BattleshipShipSpec[]): PlacedShip[] {
  const occupied = new Set<number>();
  const placed: PlacedShip[] = [];
  for (const spec of specs) {
    let ok = false;
    for (let tries = 0; tries < 200; tries++) {
      const horiz = Math.random() < 0.5;
      const r = Math.floor(Math.random() * (horiz ? size : size - spec.length + 1));
      const c = Math.floor(Math.random() * (horiz ? size - spec.length + 1 : size));
      const cells: number[] = [];
      let clash = false;
      for (let k = 0; k < spec.length; k++) {
        const idx = (horiz ? r : r + k) * size + (horiz ? c + k : c);
        if (occupied.has(idx)) {
          clash = true;
          break;
        }
        cells.push(idx);
      }
      if (!clash) {
        cells.forEach((x) => occupied.add(x));
        placed.push({ id: spec.id, cells, sunk: false });
        ok = true;
        break;
      }
    }
    if (!ok) return randomFleet(size, specs);
  }
  return placed;
}

function validateFleet(size: number, specs: BattleshipShipSpec[], raw: { id: string; cells: number[] }[]): PlacedShip[] | null {
  if (!Array.isArray(raw) || raw.length !== specs.length) return null;
  const used = new Set<number>();
  const out: PlacedShip[] = [];
  for (const spec of specs) {
    const found = raw.find((s) => s.id === spec.id);
    if (!found || !Array.isArray(found.cells) || found.cells.length !== spec.length) return null;
    const cells = [...found.cells].map((x) => Math.floor(x)).sort((a, b) => a - b);
    if (cells.some((x) => x < 0 || x >= size * size || used.has(x))) return null;
    const rows = cells.map((x) => Math.floor(x / size));
    const cols = cells.map((x) => x % size);
    const sameRow = rows.every((r) => r === rows[0]) && cols.every((c, i) => i === 0 || c === cols[i - 1] + 1);
    const sameCol = cols.every((c) => c === cols[0]) && rows.every((r, i) => i === 0 || r === rows[i - 1] + 1);
    if (!sameRow && !sameCol) return null;
    cells.forEach((x) => used.add(x));
    out.push({ id: spec.id, cells, sunk: false });
  }
  return out;
}

export const battleshipEngine: TeneffusGameEngine<BattleshipState, BattleshipAction, BattleshipConfig> = {
  meta: getTeneffusGame('battleship'),

  defaultConfig(): BattleshipConfig {
    return { size: 8, placementSec: 45, turnSec: 20 };
  },

  validateConfig(raw): BattleshipConfig {
    const size = raw?.['size'] === 10 ? 10 : 8;
    const placementSec = Math.min(90, Math.max(20, Number(raw?.['placementSec']) || 45));
    const turnSec = Math.min(35, Math.max(10, Number(raw?.['turnSec']) || 20));
    return { size, placementSec, turnSec };
  },

  createInitialState(players, config, now): BattleshipState {
    const p0 = players[0];
    const p1 = players[1] ?? { uid: 'bot_ship', name: 'Amiral Bot', isBot: true, team: null };
    const shipSpecs = config.size === 10 ? SHIPS_10 : SHIPS_8;
    const s0 = randomFleet(config.size, shipSpecs);
    const s1 = randomFleet(config.size, shipSpecs);
    return {
      size: config.size,
      phase: 'placement',
      players: [p0, p1],
      turnIdx: 0,
      shipSpecs,
      ships: [s0, s1],
      ready: [p0.isBot, p1.isBot],
      shots: [{}, {}],
      winnerIdx: null,
      placementSec: config.placementSec,
      turnSec: config.turnSec,
      phaseDeadline: now + config.placementSec * 1000,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.phase === 'done') return { ok: false, state, error: 'Maç tamamlandı.' };
    const pIdx = state.players.findIndex((p) => p.uid === uid) as -1 | 0 | 1;
    if (pIdx === -1) return { ok: false, state, error: 'Bu maçın oyuncusu değilsin.' };

    if (state.phase === 'placement') {
      const ships: [PlacedShip[], PlacedShip[]] = [[...state.ships[0]], [...state.ships[1]]];
      const ready: [boolean, boolean] = [...state.ready];
      if (action?.kind === 'auto_place') {
        ships[pIdx] = randomFleet(state.size, state.shipSpecs);
        ready[pIdx] = true;
      } else if (action?.kind === 'place_ships') {
        const valid = validateFleet(state.size, state.shipSpecs, action.ships);
        if (!valid) return { ok: false, state, error: 'Gemiler geçersiz veya çakışıyor.' };
        ships[pIdx] = valid;
        ready[pIdx] = true;
      } else {
        return { ok: false, state, error: 'Önce gemilerini yerleştir.' };
      }
      const bothReady = ready[0] && ready[1];
      return {
        ok: true,
        state: {
          ...state,
          ships,
          ready,
          phase: bothReady ? 'battle' : 'placement',
          phaseDeadline: bothReady ? now + state.turnSec * 1000 : state.phaseDeadline,
        },
        event: bothReady ? { kind: 'round', text: 'Tüm filolar hazır! Savaş başladı!' } : undefined,
      };
    }

    if (action?.kind !== 'fire' || typeof action.cell !== 'number') {
      return { ok: false, state, error: 'Geçersiz atış.' };
    }
    if (pIdx !== state.turnIdx) return { ok: false, state, error: 'Sıra sende değil.' };
    const cell = Math.floor(action.cell);
    if (cell < 0 || cell >= state.size * state.size) return { ok: false, state, error: 'Tahta dışı koordinat.' };
    if (state.shots[pIdx][cell]) return { ok: false, state, error: 'Bu kareye zaten ateş ettin.' };

    const oppIdx: 0 | 1 = pIdx === 0 ? 1 : 0;
    const shots: [Record<number, 'hit' | 'miss'>, Record<number, 'hit' | 'miss'>] = [
      { ...state.shots[0] },
      { ...state.shots[1] },
    ];
    const oppShips = state.ships[oppIdx].map((sh) => ({ ...sh, cells: [...sh.cells] }));
    const hitShip = oppShips.find((sh) => sh.cells.includes(cell));
    shots[pIdx][cell] = hitShip ? 'hit' : 'miss';

    let sunkName: string | null = null;
    if (hitShip) {
      const allHit = hitShip.cells.every((c) => shots[pIdx][c] === 'hit');
      if (allHit) {
        hitShip.sunk = true;
        sunkName = state.shipSpecs.find((sp) => sp.id === hitShip.id)?.name ?? 'Gemi';
      }
    }

    const ships: [PlacedShip[], PlacedShip[]] = oppIdx === 0 ? [oppShips, state.ships[1]] : [state.ships[0], oppShips];
    const allSunk = oppShips.every((sh) => sh.sunk);
    // İsabet eden tekrar ateş eder!
    const nextTurn: 0 | 1 = hitShip ? pIdx : oppIdx;

    return {
      ok: true,
      state: {
        ...state,
        ships,
        shots,
        phase: allSunk ? 'done' : 'battle',
        winnerIdx: allSunk ? pIdx : null,
        turnIdx: nextTurn,
        phaseDeadline: allSunk ? null : now + state.turnSec * 1000,
      },
      event: allSunk
        ? { kind: 'win', text: `${state.players[pIdx].name} tüm filoyu batırdı!`, byUid: uid }
        : sunkName
          ? { kind: 'sink', text: `💥 ${state.players[pIdx].name} rakibin ${sunkName} gemisini batırdı!`, byUid: uid }
          : hitShip
            ? { kind: 'hit', text: `🎯 İsabet! ${state.players[pIdx].name} tekrar ateş ediyor.`, byUid: uid }
            : { kind: 'miss', text: '🌊 Karavana!', byUid: uid },
    };
  },

  tick(state, now) {
    if (state.phase === 'done' || !state.phaseDeadline || now < state.phaseDeadline) return { state, changed: false };
    if (state.phase === 'placement') {
      return {
        state: { ...state, ready: [true, true], phase: 'battle', phaseDeadline: now + state.turnSec * 1000 },
        changed: true,
        event: { kind: 'round', text: 'Yerleştirme süresi doldu, savaş başladı!' },
      };
    }
    const pIdx = state.turnIdx;
    const total = state.size * state.size;
    const open: number[] = [];
    for (let i = 0; i < total; i++) if (!state.shots[pIdx][i]) open.push(i);
    if (!open.length) return { state, changed: false };
    const pick = open[Math.floor(Math.random() * open.length)];
    const res = this.applyAction(state, state.players[pIdx].uid, { kind: 'fire', cell: pick }, now, {} as EngineContext);
    return { state: res.state, changed: true, event: res.event };
  },

  nextDeadline(state) {
    return state.phase === 'done' ? null : state.phaseDeadline;
  },

  /** Gizli bilgi koruması: oyuncu yalnızca KENDİ gemilerini ve rakibin BATAN gemilerini görür. */
  projectState(state, viewerUid, role: ViewerRole): BattleshipView {
    const idx = state.players.findIndex((p) => p.uid === viewerUid) as -1 | 0 | 1;
    const isPlayer = role === 'player' && idx !== -1;
    const myIdx: 0 | 1 = isPlayer ? (idx as 0 | 1) : 0;
    const oppIdx: 0 | 1 = myIdx === 0 ? 1 : 0;

    return {
      size: state.size,
      phase: state.phase,
      players: [state.players[0].uid, state.players[1].uid],
      turnIdx: state.turnIdx,
      ready: state.ready,
      shipSpecs: state.shipSpecs,
      myShips: isPlayer ? state.ships[myIdx] : state.ships[0].filter((s) => s.sunk || state.phase === 'done'),
      enemySunkShips: state.ships[oppIdx].filter((s) => s.sunk || state.phase === 'done'),
      incomingShots: state.shots[oppIdx],
      outgoingShots: state.shots[myIdx],
      shipsLeft: [
        state.ships[0].filter((s) => !s.sunk).length,
        state.ships[1].filter((s) => !s.sunk).length,
      ],
      phaseDeadline: state.phaseDeadline,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (state.phase !== 'done' || state.winnerIdx === null) return null;
    const w = state.winnerIdx;
    const l: 0 | 1 = w === 0 ? 1 : 0;
    const hitsW = Object.values(state.shots[w]).filter((v) => v === 'hit').length;
    const hitsL = Object.values(state.shots[l]).filter((v) => v === 'hit').length;
    return {
      winnerUids: [state.players[w].uid],
      summary: `${state.players[w].name} tüm rakip filoyu batırarak kazandı!`,
      rankings: [
        { uid: state.players[w].uid, name: state.players[w].name, score: hitsW * 10, place: 1, team: state.players[w].team, isBot: state.players[w].isBot },
        { uid: state.players[l].uid, name: state.players[l].name, score: hitsL * 10, place: 2, team: state.players[l].team, isBot: state.players[l].isBot },
      ],
    };
  },

  botAction(state, botUid) {
    if (state.phase !== 'battle') return null;
    const botIdx = state.players.findIndex((p) => p.uid === botUid) as -1 | 0 | 1;
    if (botIdx !== state.turnIdx) return null;
    const shots = state.shots[botIdx];
    const size = state.size;
    // Önce batmamış isabetin komşusunu hedefle
    for (const [k, v] of Object.entries(shots)) {
      if (v !== 'hit') continue;
      const cell = Number(k);
      const r = Math.floor(cell / size);
      const c = cell % size;
      const neighbors = [
        [r - 1, c],
        [r + 1, c],
        [r, c - 1],
        [r, c + 1],
      ];
      for (const [nr, nc] of neighbors) {
        if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
          const nIdx = nr * size + nc;
          if (!shots[nIdx]) return { kind: 'fire', cell: nIdx };
        }
      }
    }
    const open: number[] = [];
    for (let i = 0; i < size * size; i++) if (!shots[i]) open.push(i);
    if (!open.length) return null;
    return { kind: 'fire', cell: open[Math.floor(Math.random() * open.length)] };
  },
};
