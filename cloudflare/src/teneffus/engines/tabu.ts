import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { TabuAction, TabuClue, TabuView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';
import { filterByBand, TABU_CARDS, type TabuCard } from '../wordBanks';
import { hasProfanity, looseTr } from '../wordFilter';

interface TabuConfig {
  mode: 'online_text' | 'classroom_voice';
  turnSec: number;
  targetScore: number;
  passLimit: number;
}

interface TabuState {
  mode: 'online_text' | 'classroom_voice';
  phase: 'ready_turn' | 'describing' | 'done';
  turnSec: number;
  targetScore: number;
  passLimit: number;
  players: EnginePlayer[];
  scores: { A: number; B: number };
  activeTeam: 'A' | 'B';
  teamCursors: { A: number; B: number };
  narratorUid: string;
  controllerUid: string | null;
  deck: TabuCard[];
  deckIndex: number;
  passLeft: number;
  clues: TabuClue[];
  clueSeq: number;
  lastGuess: { uid: string; name: string; text: string; correct: boolean } | null;
  turnDeadline: number | null;
  roundNumber: number;
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function assignTeams(players: EnginePlayer[]): EnginePlayer[] {
  return players.map((p, idx) => ({ ...p, team: p.team ?? (idx % 2 === 0 ? 'A' : 'B') }));
}

function pickRoles(players: EnginePlayer[], activeTeam: 'A' | 'B', cursors: { A: number; B: number }) {
  const teamA = players.filter((p) => p.team === activeTeam);
  const oppTeam = players.filter((p) => p.team !== activeTeam);
  const narrator = teamA.length ? teamA[cursors[activeTeam] % teamA.length] : players[0];
  const controller = oppTeam.length ? oppTeam[cursors[activeTeam] % oppTeam.length] : null;
  return { narratorUid: narrator.uid, controllerUid: controller?.uid ?? null };
}

function containsForbidden(text: string, card: TabuCard): string | null {
  const norm = looseTr(text);
  const words = [card.word, ...card.forbidden];
  for (const w of words) {
    const lw = looseTr(w);
    const stem = lw.length >= 5 ? lw.slice(0, lw.length - 1) : lw;
    if (lw && (norm.includes(lw) || (stem.length >= 4 && norm.includes(stem)))) {
      return w;
    }
  }
  return null;
}

function nextCard(state: TabuState): { deck: TabuCard[]; deckIndex: number } {
  const nextIdx = state.deckIndex + 1;
  if (nextIdx < state.deck.length) return { deck: state.deck, deckIndex: nextIdx };
  return { deck: shuffle(state.deck), deckIndex: 0 };
}

function switchTurn(state: TabuState): TabuState {
  const nextTeam: 'A' | 'B' = state.activeTeam === 'A' ? 'B' : 'A';
  const teamCursors = { ...state.teamCursors, [state.activeTeam]: state.teamCursors[state.activeTeam] + 1 };
  const roles = pickRoles(state.players, nextTeam, teamCursors);
  const { deck, deckIndex } = nextCard(state);
  return {
    ...state,
    phase: 'ready_turn',
    activeTeam: nextTeam,
    teamCursors,
    narratorUid: roles.narratorUid,
    controllerUid: roles.controllerUid,
    deck,
    deckIndex,
    passLeft: state.passLimit,
    clues: [],
    lastGuess: null,
    turnDeadline: null,
    roundNumber: state.roundNumber + 1,
  };
}

export const tabuEngine: TeneffusGameEngine<TabuState, TabuAction, TabuConfig> = {
  meta: getTeneffusGame('tabu'),

  defaultConfig(): TabuConfig {
    return { mode: 'online_text', turnSec: 60, targetScore: 10, passLimit: 3 };
  },

  validateConfig(raw): TabuConfig {
    const mode = raw?.['mode'] === 'classroom_voice' ? 'classroom_voice' : 'online_text';
    const turnSec = Math.min(90, Math.max(30, Number(raw?.['turnSec']) || 60));
    const targetScore = Math.min(30, Math.max(5, Number(raw?.['targetScore']) || 10));
    const passLimit = Math.min(5, Math.max(1, Number(raw?.['passLimit']) || 3));
    return { mode, turnSec, targetScore, passLimit };
  },

  createInitialState(rawPlayers, config, _now, ctx: EngineContext): TabuState {
    const players = assignTeams(rawPlayers);
    const deck = shuffle(filterByBand(TABU_CARDS, ctx.gradeBand));
    const cursors = { A: 0, B: 0 };
    const roles = pickRoles(players, 'A', cursors);
    return {
      mode: ctx.classroomMode ? 'classroom_voice' : config.mode,
      phase: 'ready_turn',
      turnSec: config.turnSec,
      targetScore: config.targetScore,
      passLimit: config.passLimit,
      players,
      scores: { A: 0, B: 0 },
      activeTeam: 'A',
      teamCursors: cursors,
      narratorUid: roles.narratorUid,
      controllerUid: roles.controllerUid,
      deck,
      deckIndex: 0,
      passLeft: config.passLimit,
      clues: [],
      clueSeq: 0,
      lastGuess: null,
      turnDeadline: null,
      roundNumber: 1,
    };
  },

  applyAction(state, uid, action, now, ctx) {
    if (state.phase === 'done') return { ok: false, state, error: 'Oyun bitti.' };
    const card = state.deck[state.deckIndex];
    const isHost = uid === ctx.hostUid;
    const isNarrator = uid === state.narratorUid;
    const isController = uid === state.controllerUid || isHost;

    if (action?.kind === 'begin_turn') {
      if (state.phase !== 'ready_turn') return { ok: false, state, error: 'Tur zaten başladı.' };
      if (!isNarrator && !isHost) return { ok: false, state, error: 'Turu anlatıcı veya öğretmen başlatabilir.' };
      return {
        ok: true,
        state: { ...state, phase: 'describing', turnDeadline: now + state.turnSec * 1000, clues: [], lastGuess: null },
        event: { kind: 'round', text: `Takım ${state.activeTeam} anlatmaya başladı!` },
      };
    }

    if (state.phase !== 'describing') return { ok: false, state, error: 'Önce turu başlat.' };

    if (action?.kind === 'clue') {
      if (!isNarrator) return { ok: false, state, error: 'Yalnızca anlatıcı ipucu yazabilir.' };
      const text = typeof action.text === 'string' ? action.text.trim().slice(0, 80) : '';
      if (!text) return { ok: false, state, error: 'İpucu boş olamaz.' };
      if (hasProfanity(text)) return { ok: false, state, error: 'Uygunsuz ifade kullanılamaz.' };
      const hit = containsForbidden(text, card);
      if (hit) {
        const scores = { ...state.scores, [state.activeTeam]: Math.max(0, state.scores[state.activeTeam] - 1) };
        const { deck, deckIndex } = nextCard(state);
        return {
          ok: true,
          state: { ...state, scores, deck, deckIndex, clues: [] },
          event: { kind: 'tabu', text: `🚨 TABU! Yasaklı kelime algılandı (${hit}). -1 puan!`, byUid: uid },
        };
      }
      const clueSeq = state.clueSeq + 1;
      return {
        ok: true,
        state: { ...state, clueSeq, clues: [...state.clues.slice(-12), { id: clueSeq, text, at: now }] },
      };
    }

    if (action?.kind === 'guess') {
      if (isNarrator) return { ok: false, state, error: 'Anlatıcı tahmin yapamaz.' };
      const player = state.players.find((p) => p.uid === uid);
      if (!player) return { ok: false, state, error: 'Oyuncu bulunamadı.' };
      // 2 kişilik oyunda rakip tahminci gibi oynayabilir; 3+ kişide sadece aktif takım tahmin eder.
      const twoPlayer = state.players.length === 2;
      if (!twoPlayer && player.team !== state.activeTeam) {
        return { ok: false, state, error: 'Sıra diğer takımda.' };
      }
      const text = typeof action.text === 'string' ? action.text.trim().slice(0, 40) : '';
      if (!text || hasProfanity(text)) return { ok: false, state, error: 'Geçerli bir tahmin yaz.' };
      const correct = looseTr(text) === looseTr(card.word);
      if (correct) {
        const scores = { ...state.scores, [state.activeTeam]: state.scores[state.activeTeam] + 1 };
        const finished = scores[state.activeTeam] >= state.targetScore;
        const { deck, deckIndex } = nextCard(state);
        return {
          ok: true,
          state: {
            ...state,
            scores,
            deck,
            deckIndex,
            clues: [],
            lastGuess: { uid, name: player.name, text, correct: true },
            phase: finished ? 'done' : 'describing',
            turnDeadline: finished ? null : state.turnDeadline,
          },
          event: { kind: finished ? 'win' : 'score', text: `✅ ${player.name} bildi: ${card.word}! (+1)`, byUid: uid },
        };
      }
      return { ok: true, state: { ...state, lastGuess: { uid, name: player.name, text, correct: false } } };
    }

    if (action?.kind === 'correct') {
      if (!isNarrator && !isHost) return { ok: false, state, error: 'Sadece anlatıcı veya öğretmen onaylayabilir.' };
      const scores = { ...state.scores, [state.activeTeam]: state.scores[state.activeTeam] + 1 };
      const finished = scores[state.activeTeam] >= state.targetScore;
      const { deck, deckIndex } = nextCard(state);
      return {
        ok: true,
        state: {
          ...state,
          scores,
          deck,
          deckIndex,
          clues: [],
          phase: finished ? 'done' : 'describing',
          turnDeadline: finished ? null : state.turnDeadline,
        },
        event: { kind: finished ? 'win' : 'score', text: `✅ Doğru! (${card.word}) +1 puan`, byUid: uid },
      };
    }

    if (action?.kind === 'tabu') {
      if (!isController) return { ok: false, state, error: 'Sadece kontrolör veya öğretmen Tabu basabilir.' };
      const scores = { ...state.scores, [state.activeTeam]: Math.max(0, state.scores[state.activeTeam] - 1) };
      const { deck, deckIndex } = nextCard(state);
      return {
        ok: true,
        state: { ...state, scores, deck, deckIndex, clues: [] },
        event: { kind: 'tabu', text: `🚨 TABU! Takım ${state.activeTeam} -1 puan!`, byUid: uid },
      };
    }

    if (action?.kind === 'pass') {
      if (!isNarrator && !isHost) return { ok: false, state, error: 'Sadece anlatıcı pas geçebilir.' };
      if (state.passLeft <= 0) return { ok: false, state, error: 'Pas hakkın bitti.' };
      const { deck, deckIndex } = nextCard(state);
      return {
        ok: true,
        state: { ...state, passLeft: state.passLeft - 1, deck, deckIndex, clues: [] },
        event: { kind: 'info', text: '⏭️ Pas geçildi.' },
      };
    }

    return { ok: false, state, error: 'Geçersiz işlem.' };
  },

  tick(state, now) {
    if (state.phase !== 'describing' || !state.turnDeadline || now < state.turnDeadline) return { state, changed: false };
    return {
      state: switchTurn(state),
      changed: true,
      event: { kind: 'round', text: '⏰ Süre doldu! Sıra diğer takıma geçti.' },
    };
  },

  skipTurn(state) {
    if (state.phase === 'done') return { state, changed: false };
    return { state: switchTurn(state), changed: true, event: { kind: 'round', text: 'Sıra diğer takıma geçirildi.' } };
  },

  nextDeadline(state) {
    return state.phase === 'describing' ? state.turnDeadline : null;
  },

  /** Gizli bilgi koruması: kart yalnızca Anlatıcı ve Kontrolör'e gönderilir! */
  projectState(state, viewerUid, role: ViewerRole): TabuView {
    const card = state.deck[state.deckIndex];
    let myRole: TabuView['myRole'] = 'board';
    if (role === 'player') {
      if (viewerUid === state.narratorUid) myRole = 'narrator';
      else if (viewerUid === state.controllerUid) myRole = 'controller';
      else {
        const p = state.players.find((x) => x.uid === viewerUid);
        myRole = state.players.length === 2 || p?.team === state.activeTeam ? 'guesser' : 'opponent';
      }
    }
    const canSeeCard = state.phase === 'describing' && (myRole === 'narrator' || myRole === 'controller');
    return {
      mode: state.mode,
      phase: state.phase,
      targetScore: state.targetScore,
      scores: state.scores,
      activeTeam: state.activeTeam,
      narratorUid: state.narratorUid,
      controllerUid: state.controllerUid,
      myRole,
      card: canSeeCard ? { word: card.word, forbidden: [...card.forbidden] } : null,
      passLeft: state.passLeft,
      clues: state.clues,
      lastGuess: state.lastGuess,
      turnDeadline: state.turnDeadline,
      roundNumber: state.roundNumber,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (state.phase !== 'done') return null;
    const winnerTeam: 'A' | 'B' | 'draw' = state.scores.A > state.scores.B ? 'A' : state.scores.B > state.scores.A ? 'B' : 'draw';
    const winnerUids = winnerTeam === 'draw' ? [] : state.players.filter((p) => p.team === winnerTeam).map((p) => p.uid);
    const rankings = state.players.map((p) => ({
      uid: p.uid,
      name: p.name,
      score: p.team === 'B' ? state.scores.B : state.scores.A,
      place: winnerTeam === 'draw' || p.team === winnerTeam ? 1 : 2,
      team: p.team,
      isBot: p.isBot,
    }));
    return {
      winnerUids,
      winnerTeam,
      summary:
        winnerTeam === 'draw'
          ? `Tabu maçı ${state.scores.A}–${state.scores.B} berabere bitti!`
          : `Takım ${winnerTeam} Tabu maçını ${state.scores.A}–${state.scores.B} kazandı!`,
      rankings,
    };
  },
};
