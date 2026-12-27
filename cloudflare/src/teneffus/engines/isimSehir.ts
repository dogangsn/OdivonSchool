import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { IsimSehirAction, IsimSehirRowResult, IsimSehirView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';
import { DEFAULT_ISIM_SEHIR_CATEGORIES, ISIM_SEHIR_LETTERS } from '../wordBanks';
import { firstTrLetter, hasProfanity, normalizeTrWord } from '../wordFilter';

interface IsimSehirConfig {
  maxRounds: number;
  writeSec: number;
  voteSec: number;
  categories: string[];
}

interface IsimSehirState {
  phase: 'writing' | 'voting' | 'done';
  round: number;
  maxRounds: number;
  writeSec: number;
  voteSec: number;
  categories: string[];
  usedLetters: string[];
  letter: string;
  players: EnginePlayer[];
  /** uid -> category -> raw text */
  answers: Record<string, Record<string, string>>;
  submitted: string[];
  stoppedBy: string | null;
  /** "uid:category" -> oy veren uid listesi */
  rejectVotes: Record<string, string[]>;
  /** Öğretmen/Host kesin kararı: "uid:category" -> true (geçerli) | false (geçersiz) */
  hostOverrides: Record<string, boolean>;
  totals: Record<string, number>;
  deadline: number | null;
}

function pickLetter(used: string[]): string {
  const pool = ISIM_SEHIR_LETTERS.filter((l) => !used.includes(l));
  const list = pool.length ? pool : [...ISIM_SEHIR_LETTERS];
  return list[Math.floor(Math.random() * list.length)];
}

function computeRows(state: IsimSehirState): IsimSehirRowResult[] {
  const freq = new Map<string, number>();
  const rejectedMap = new Map<string, boolean>();
  const majority = Math.max(1, Math.ceil(state.players.length / 2));

  for (const p of state.players) {
    const ans = state.answers[p.uid] ?? {};
    for (const cat of state.categories) {
      const key = `${p.uid}:${cat}`;
      const raw = (ans[cat] ?? '').trim();
      const norm = normalizeTrWord(raw);
      const startsRight = norm.length >= 2 && firstTrLetter(norm) === state.letter;
      const badWord = hasProfanity(raw);
      let isRejected = !startsRight || badWord;
      if (key in state.hostOverrides) {
        isRejected = !state.hostOverrides[key];
      } else if (!isRejected && (state.rejectVotes[key]?.length ?? 0) >= majority) {
        isRejected = true;
      }
      rejectedMap.set(key, isRejected);
      if (!isRejected && norm) {
        const fKey = `${cat}::${norm}`;
        freq.set(fKey, (freq.get(fKey) ?? 0) + 1);
      }
    }
  }

  return state.players.map((p) => {
    const ans = state.answers[p.uid] ?? {};
    const points: Record<string, number> = {};
    const rejected: Record<string, boolean> = {};
    let roundTotal = 0;
    for (const cat of state.categories) {
      const key = `${p.uid}:${cat}`;
      const isRej = rejectedMap.get(key) ?? true;
      rejected[cat] = isRej;
      if (isRej) {
        points[cat] = 0;
      } else {
        const norm = normalizeTrWord(ans[cat] ?? '');
        const count = freq.get(`${cat}::${norm}`) ?? 1;
        const pts = count > 1 ? 5 : 10;
        points[cat] = pts;
        roundTotal += pts;
      }
    }
    return { uid: p.uid, name: p.name, answers: ans, points, rejected, roundTotal };
  });
}

function finalizeRound(state: IsimSehirState, now: number): IsimSehirState {
  const rows = computeRows(state);
  const totals = { ...state.totals };
  for (const r of rows) totals[r.uid] = (totals[r.uid] ?? 0) + r.roundTotal;

  if (state.round >= state.maxRounds) {
    return { ...state, totals, phase: 'done', deadline: null };
  }
  const letter = pickLetter(state.usedLetters);
  return {
    ...state,
    totals,
    phase: 'writing',
    round: state.round + 1,
    letter,
    usedLetters: [...state.usedLetters, letter],
    answers: {},
    submitted: [],
    stoppedBy: null,
    rejectVotes: {},
    hostOverrides: {},
    deadline: now + state.writeSec * 1000,
  };
}

export const isimSehirEngine: TeneffusGameEngine<IsimSehirState, IsimSehirAction, IsimSehirConfig> = {
  meta: getTeneffusGame('isim_sehir'),

  defaultConfig(): IsimSehirConfig {
    return { maxRounds: 3, writeSec: 75, voteSec: 18, categories: [...DEFAULT_ISIM_SEHIR_CATEGORIES] };
  },

  validateConfig(raw): IsimSehirConfig {
    const maxRounds = Math.min(8, Math.max(1, Number(raw?.['maxRounds']) || 3));
    const writeSec = Math.min(120, Math.max(30, Number(raw?.['writeSec']) || 75));
    const voteSec = Math.min(35, Math.max(10, Number(raw?.['voteSec']) || 18));
    const rawCats = Array.isArray(raw?.['categories'])
      ? (raw['categories'] as unknown[])
          .filter((c): c is string => typeof c === 'string' && c.trim().length >= 2)
          .map((c) => c.trim().slice(0, 18))
          .slice(0, 6)
      : [];
    return { maxRounds, writeSec, voteSec, categories: rawCats.length >= 3 ? rawCats : [...DEFAULT_ISIM_SEHIR_CATEGORIES] };
  },

  createInitialState(players, config, now): IsimSehirState {
    const letter = pickLetter([]);
    const totals: Record<string, number> = {};
    for (const p of players) totals[p.uid] = 0;
    return {
      phase: 'writing',
      round: 1,
      maxRounds: config.maxRounds,
      writeSec: config.writeSec,
      voteSec: config.voteSec,
      categories: config.categories,
      usedLetters: [letter],
      letter,
      players,
      answers: {},
      submitted: [],
      stoppedBy: null,
      rejectVotes: {},
      hostOverrides: {},
      totals,
      deadline: now + config.writeSec * 1000,
    };
  },

  applyAction(state, uid, action, now, ctx) {
    if (state.phase === 'done') return { ok: false, state, error: 'Oyun bitti.' };
    const isPlayer = state.players.some((p) => p.uid === uid);

    if (state.phase === 'writing') {
      if (!isPlayer) return { ok: false, state, error: 'Sadece oyuncular yazabilir.' };
      if (action?.kind !== 'update' && action?.kind !== 'finish') return { ok: false, state, error: 'Geçersiz işlem.' };
      const cleaned: Record<string, string> = {};
      for (const cat of state.categories) {
        const val = typeof action.answers?.[cat] === 'string' ? action.answers[cat].trim().slice(0, 28) : '';
        cleaned[cat] = val;
      }
      const answers = { ...state.answers, [uid]: cleaned };
      if (action.kind === 'update') {
        return { ok: true, state: { ...state, answers } };
      }
      const allFilled = state.categories.every((c) => cleaned[c].length >= 2);
      if (!allFilled) return { ok: false, state, error: 'Bitti demek için tüm kutuları doldurmalısın.' };

      const submitted = state.submitted.includes(uid) ? state.submitted : [...state.submitted, uid];
      const allDone = submitted.length >= state.players.length;
      if (allDone) {
        return {
          ok: true,
          state: { ...state, answers, submitted, phase: 'voting', deadline: now + state.voteSec * 1000 },
          event: { kind: 'round', text: 'Herkes bitirdi! Cevaplar açıldı.' },
        };
      }
      // İlk bitiren süreyi 10 saniyeye indirir.
      const shortDeadline = Math.min(state.deadline ?? now + 10_000, now + 10_000);
      return {
        ok: true,
        state: {
          ...state,
          answers,
          submitted,
          stoppedBy: state.stoppedBy ?? uid,
          deadline: shortDeadline,
        },
        event: state.stoppedBy ? undefined : { kind: 'round', text: '⚡ Biri "Bitti!" dedi! Son 10 saniye!', byUid: uid },
      };
    }

    if (state.phase === 'voting') {
      if (action?.kind === 'vote_reject' && isPlayer) {
        if (action.targetUid === uid) return { ok: false, state, error: 'Kendi cevabına itiraz edemezsin.' };
        const key = `${action.targetUid}:${action.category}`;
        const list = state.rejectVotes[key] ?? [];
        const nextList = list.includes(uid) ? list.filter((x) => x !== uid) : [...list, uid];
        return { ok: true, state: { ...state, rejectVotes: { ...state.rejectVotes, [key]: nextList } } };
      }
      if (action?.kind === 'host_judge' && uid === ctx.hostUid) {
        const key = `${action.targetUid}:${action.category}`;
        return { ok: true, state: { ...state, hostOverrides: { ...state.hostOverrides, [key]: Boolean(action.valid) } } };
      }
    }
    return { ok: false, state, error: 'Geçersiz işlem.' };
  },

  tick(state, now) {
    if (state.phase === 'done' || !state.deadline || now < state.deadline) return { state, changed: false };
    if (state.phase === 'writing') {
      return {
        state: { ...state, phase: 'voting', deadline: now + state.voteSec * 1000 },
        changed: true,
        event: { kind: 'round', text: 'Süre doldu! Cevaplar karşılaştırılıyor.' },
      };
    }
    const next = finalizeRound(state, now);
    return {
      state: next,
      changed: true,
      event: next.phase === 'done' ? { kind: 'win', text: 'Tüm turlar tamamlandı!' } : { kind: 'round', text: `Yeni harf: ${next.letter}!` },
    };
  },

  skipTurn(state, now) {
    if (state.phase === 'writing') {
      return {
        state: { ...state, phase: 'voting', deadline: now + state.voteSec * 1000 },
        changed: true,
        event: { kind: 'round', text: 'Öğretmen yazma turunu bitirdi.' },
      };
    }
    if (state.phase === 'voting') {
      const next = finalizeRound(state, now);
      return { state: next, changed: true };
    }
    return { state, changed: false };
  },

  nextDeadline(state) {
    return state.phase === 'done' ? null : state.deadline;
  },

  /** Gizli bilgi koruması: writing fazında diğer oyuncuların cevapları gönderilmez. */
  projectState(state, viewerUid, role: ViewerRole): IsimSehirView {
    return {
      phase: state.phase,
      round: state.round,
      maxRounds: state.maxRounds,
      letter: state.letter,
      categories: state.categories,
      deadline: state.deadline,
      stoppedBy: state.stoppedBy,
      submittedUids: state.submitted,
      myAnswers: role === 'player' ? state.answers[viewerUid] ?? {} : {},
      rows: state.phase === 'writing' ? [] : computeRows(state),
      rejectVotes: state.phase === 'writing' ? {} : state.rejectVotes,
      totals: state.totals,
    };
  },

  getResult(state): TeneffusGameResult | null {
    if (state.phase !== 'done') return null;
    const rankings = state.players
      .map((p) => ({ uid: p.uid, name: p.name, score: state.totals[p.uid] ?? 0, place: 1, team: p.team, isBot: p.isBot }))
      .sort((a, b) => b.score - a.score);
    rankings.forEach((r, i) => {
      r.place = i > 0 && r.score === rankings[i - 1].score ? rankings[i - 1].place : i + 1;
    });
    const top = rankings[0]?.score ?? 0;
    const winnerUids = rankings.filter((r) => r.score === top).map((r) => r.uid);
    return {
      winnerUids,
      summary: winnerUids.length === 1 ? `${rankings[0].name} ${top} puanla kazandı!` : `Zirvede beraberlik (${top} puan)!`,
      rankings,
    };
  },
};
