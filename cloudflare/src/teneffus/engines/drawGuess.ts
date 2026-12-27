import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { DrawGuessAction, DrawGuessMessage, DrawGuessView, DrawStroke } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';
import { DRAW_WORDS, filterByBand } from '../wordBanks';
import { hasProfanity, looseTr } from '../wordFilter';

interface DrawGuessConfig {
  maxRounds: number;
  drawSec: number;
}

interface DrawGuessState {
  phase: 'picking' | 'drawing' | 'reveal' | 'done';
  round: number;
  maxRounds: number;
  drawSec: number;
  players: EnginePlayer[];
  drawerIdx: number;
  pool: string[];
  wordChoices: string[];
  word: string;
  strokes: DrawStroke[];
  guessedUids: string[];
  messages: DrawGuessMessage[];
  msgSeq: number;
  scores: Record<string, number>;
  deadline: number | null;
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function pick3(pool: string[]): string[] {
  return shuffle(pool).slice(0, 3);
}

function makeHint(word: string): string {
  return [...word].map((ch) => (ch === ' ' ? '  ' : '_')).join(' ');
}

function startNextDrawer(state: DrawGuessState, now: number): DrawGuessState {
  if (state.round >= state.maxRounds) {
    return { ...state, phase: 'done', deadline: null };
  }
  const drawerIdx = (state.drawerIdx + 1) % state.players.length;
  const wordChoices = pick3(state.pool);
  return {
    ...state,
    phase: 'picking',
    round: state.round + 1,
    drawerIdx,
    wordChoices,
    word: wordChoices[0],
    strokes: [],
    guessedUids: [],
    messages: [],
    deadline: now + 12_000,
  };
}

export const drawGuessEngine: TeneffusGameEngine<DrawGuessState, DrawGuessAction, DrawGuessConfig> = {
  meta: getTeneffusGame('draw_guess'),

  defaultConfig(): DrawGuessConfig {
    return { maxRounds: 4, drawSec: 60 };
  },

  validateConfig(raw): DrawGuessConfig {
    return {
      maxRounds: Math.min(12, Math.max(2, Number(raw?.['maxRounds']) || 4)),
      drawSec: Math.min(90, Math.max(30, Number(raw?.['drawSec']) || 60)),
    };
  },

  createInitialState(players, config, now, ctx: EngineContext): DrawGuessState {
    const pool = filterByBand(DRAW_WORDS, ctx.gradeBand).map((x) => x.word);
    const wordChoices = pick3(pool);
    const scores: Record<string, number> = {};
    for (const p of players) scores[p.uid] = 0;
    return {
      phase: 'picking',
      round: 1,
      maxRounds: Math.max(config.maxRounds, Math.min(players.length, 6)),
      drawSec: config.drawSec,
      players,
      drawerIdx: 0,
      pool,
      wordChoices,
      word: wordChoices[0],
      strokes: [],
      guessedUids: [],
      messages: [],
      msgSeq: 0,
      scores,
      deadline: now + 12_000,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.phase === 'done') return { ok: false, state, error: 'Oyun bitti.' };
    const drawer = state.players[state.drawerIdx];

    if (state.phase === 'picking') {
      if (uid !== drawer.uid) return { ok: false, state, error: 'Çizer kelime seçiyor.' };
      if (action?.kind !== 'pick_word') return { ok: false, state, error: 'Bir kelime seç.' };
      const idx = Math.max(0, Math.min(state.wordChoices.length - 1, Math.floor(action.index)));
      return {
        ok: true,
        state: { ...state, phase: 'drawing', word: state.wordChoices[idx], deadline: now + state.drawSec * 1000 },
        event: { kind: 'round', text: `🎨 ${drawer.name} çizmeye başladı!` },
      };
    }

    if (state.phase !== 'drawing') return { ok: false, state, error: 'Yeni tur hazırlanıyor.' };

    if (action?.kind === 'stroke') {
      if (uid !== drawer.uid) return { ok: false, state, error: 'Sadece çizer çizebilir.' };
      const st = action.stroke;
      if (!st || !Array.isArray(st.points) || st.points.length === 0) return { ok: false, state, error: 'Geçersiz çizim.' };
      const cleanStroke: DrawStroke = {
        color: typeof st.color === 'string' ? st.color.slice(0, 16) : '#111827',
        width: Math.min(20, Math.max(1, Number(st.width) || 4)),
        points: st.points.slice(0, 120).map(([x, y]) => [
          Math.max(0, Math.min(1, Number(x) || 0)),
          Math.max(0, Math.min(1, Number(y) || 0)),
        ]),
      };
      return { ok: true, state: { ...state, strokes: [...state.strokes.slice(-180), cleanStroke] } };
    }

    if (action?.kind === 'clear_canvas') {
      if (uid !== drawer.uid) return { ok: false, state, error: 'Sadece çizer temizleyebilir.' };
      return { ok: true, state: { ...state, strokes: [] } };
    }

    if (action?.kind === 'guess') {
      if (uid === drawer.uid) return { ok: false, state, error: 'Çizer tahmin yazamaz.' };
      if (state.guessedUids.includes(uid)) return { ok: false, state, error: 'Zaten doğru bildin!' };
      const player = state.players.find((p) => p.uid === uid);
      if (!player) return { ok: false, state, error: 'Oyuncu bulunamadı.' };
      const text = typeof action.text === 'string' ? action.text.trim().slice(0, 32) : '';
      if (!text || hasProfanity(text)) return { ok: false, state, error: 'Geçerli bir tahmin yaz.' };

      const correct = looseTr(text) === looseTr(state.word);
      const msgSeq = state.msgSeq + 1;
      if (correct) {
        const rankBonus = Math.max(10, 30 - state.guessedUids.length * 5);
        const scores = {
          ...state.scores,
          [uid]: (state.scores[uid] ?? 0) + rankBonus,
          [drawer.uid]: (state.scores[drawer.uid] ?? 0) + 10,
        };
        const guessedUids = [...state.guessedUids, uid];
        const allGuessed = guessedUids.length >= state.players.length - 1;
        return {
          ok: true,
          state: {
            ...state,
            scores,
            guessedUids,
            msgSeq,
            messages: [...state.messages.slice(-20), { id: msgSeq, uid, name: player.name, text: '✅ Doğru bildi!', correct: true }],
            phase: allGuessed ? 'reveal' : 'drawing',
            deadline: allGuessed ? now + 2600 : state.deadline,
          },
          event: { kind: 'score', text: `🎉 ${player.name} çizimi bildi! (+${rankBonus})`, byUid: uid },
        };
      }
      return {
        ok: true,
        state: {
          ...state,
          msgSeq,
          messages: [...state.messages.slice(-20), { id: msgSeq, uid, name: player.name, text, correct: false }],
        },
      };
    }

    return { ok: false, state, error: 'Geçersiz işlem.' };
  },

  tick(state, now) {
    if (state.phase === 'done' || !state.deadline || now < state.deadline) return { state, changed: false };
    if (state.phase === 'picking') {
      return {
        state: { ...state, phase: 'drawing', deadline: now + state.drawSec * 1000 },
        changed: true,
        event: { kind: 'round', text: 'Kelime otomatik seçildi, çizim başladı!' },
      };
    }
    if (state.phase === 'drawing') {
      return {
        state: { ...state, phase: 'reveal', deadline: now + 2800 },
        changed: true,
        event: { kind: 'round', text: `Süre doldu! Kelime: ${state.word}` },
      };
    }
    const next = startNextDrawer(state, now);
    return { state: next, changed: true };
  },

  skipTurn(state, now) {
    if (state.phase === 'done') return { state, changed: false };
    return { state: startNextDrawer(state, now), changed: true };
  },

  nextDeadline(state) {
    return state.phase === 'done' ? null : state.deadline;
  },

  /** Gizli bilgi koruması: çizilen kelime yalnızca Çizer'e (ve reveal/done fazında herkese) gönderilir. */
  projectState(state, viewerUid, role: ViewerRole): DrawGuessView {
    const drawerUid = state.players[state.drawerIdx]?.uid ?? '';
    const isDrawer = role === 'player' && viewerUid === drawerUid;
    const revealed = state.phase === 'reveal' || state.phase === 'done';
    return {
      phase: state.phase,
      round: state.round,
      maxRounds: state.maxRounds,
      drawerUid,
      wordChoices: isDrawer && state.phase === 'picking' ? state.wordChoices : null,
      word: isDrawer || revealed ? state.word : null,
      wordHint: makeHint(state.word),
      strokes: state.strokes,
      guessedUids: state.guessedUids,
      messages: state.messages,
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
      summary: winnerUids.length === 1 ? `${rankings[0].name} Çiz ve Bil'i ${top} puanla kazandı!` : `Zirvede beraberlik (${top} puan)!`,
      rankings,
    };
  },
};
