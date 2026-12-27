import { getTeneffusGame } from '../../../../src/app/models/teneffus/catalog';
import type { EnginePlayer, TeneffusGameEngine, ViewerRole } from '../../../../src/app/models/teneffus/engine';
import type { TargetNumAction, TargetNumSubmission, TargetNumView } from '../../../../src/app/models/teneffus/games';
import type { TeneffusGameResult } from '../../../../src/app/models/teneffus/protocol';

interface TargetNumConfig {
  maxRounds: number;
  roundSec: number;
}

interface TargetNumState {
  phase: 'solving' | 'reveal' | 'done';
  round: number;
  maxRounds: number;
  roundSec: number;
  numbers: number[];
  target: number;
  players: EnginePlayer[];
  submissions: Record<string, { expr: string; value: number; diff: number }>;
  lastList: TargetNumSubmission[];
  scores: Record<string, number>;
  deadline: number | null;
}

function makePuzzle(): { numbers: number[]; target: number } {
  const bigs = [25, 50, 75, 100];
  const big = bigs[Math.floor(Math.random() * bigs.length)];
  const smalls = Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 9));
  const target = 100 + Math.floor(Math.random() * 400);
  return { numbers: [big, ...smalls], target };
}

/** Güvenli, eval içermeyen 4 işlem ifade çözücü + verilen sayıları aşmama kontrolü. */
function safeEvalExpr(expr: string, allowed: number[]): { ok: true; value: number } | { ok: false; error: string } {
  const cleaned = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  if (!cleaned || !/^[0-9+\-*/()]+$/.test(cleaned)) {
    return { ok: false, error: 'Sadece rakamlar ve + - * / ( ) kullanabilirsin.' };
  }
  const tokens = cleaned.match(/\d+|[+\-*/()]/g);
  if (!tokens) return { ok: false, error: 'Geçersiz ifade.' };

  // Kullanılan sayıların havuzda olduğunu doğrula
  const pool = [...allowed];
  for (const t of tokens) {
    if (/^\d+$/.test(t)) {
      const n = Number(t);
      const idx = pool.indexOf(n);
      if (idx === -1) return { ok: false, error: `"${n}" sayısı kullanılabilir listede yok (veya fazla kullanıldı).` };
      pool.splice(idx, 1);
    }
  }

  let pos = 0;
  function parseExpr(): number {
    let val = parseTerm();
    while (pos < tokens!.length && (tokens![pos] === '+' || tokens![pos] === '-')) {
      const op = tokens![pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }
  function parseTerm(): number {
    let val = parseFactor();
    while (pos < tokens!.length && (tokens![pos] === '*' || tokens![pos] === '/')) {
      const op = tokens![pos++];
      const rhs = parseFactor();
      if (op === '/' && rhs === 0) throw new Error('Sıfıra bölünemez.');
      val = op === '*' ? val * rhs : val / rhs;
    }
    return val;
  }
  function parseFactor(): number {
    const t = tokens![pos];
    if (t === '(') {
      pos++;
      const val = parseExpr();
      if (tokens![pos++] !== ')') throw new Error('Parantez eksik.');
      return val;
    }
    if (/^\d+$/.test(t ?? '')) {
      pos++;
      return Number(t);
    }
    throw new Error('Geçersiz işlem.');
  }

  try {
    const value = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(value)) return { ok: false, error: 'Geçersiz matematik ifadesi.' };
    if (!Number.isInteger(value)) return { ok: false, error: 'Sonuç tam sayı olmalıdır.' };
    return { ok: true, value };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'İfade hesaplanamadı.' };
  }
}

function finishRound(state: TargetNumState, now: number): TargetNumState {
  const scores = { ...state.scores };
  const list: TargetNumSubmission[] = state.players
    .filter((p) => Boolean(state.submissions[p.uid]))
    .map((p) => {
      const s = state.submissions[p.uid];
      const points = s.diff === 0 ? 50 : Math.max(5, 40 - s.diff);
      scores[p.uid] = (scores[p.uid] ?? 0) + points;
      return { uid: p.uid, name: p.name, expr: s.expr, value: s.value, diff: s.diff, points };
    })
    .sort((a, b) => a.diff - b.diff);
  return { ...state, scores, lastList: list, phase: 'reveal', deadline: now + 4000 };
}

export const targetNumEngine: TeneffusGameEngine<TargetNumState, TargetNumAction, TargetNumConfig> = {
  meta: getTeneffusGame('target_num'),

  defaultConfig(): TargetNumConfig {
    return { maxRounds: 3, roundSec: 45 };
  },

  validateConfig(raw): TargetNumConfig {
    return {
      maxRounds: Math.min(6, Math.max(1, Number(raw?.['maxRounds']) || 3)),
      roundSec: Math.min(75, Math.max(25, Number(raw?.['roundSec']) || 45)),
    };
  },

  createInitialState(players, config, now): TargetNumState {
    const puz = makePuzzle();
    const scores: Record<string, number> = {};
    for (const p of players) scores[p.uid] = 0;
    return {
      phase: 'solving',
      round: 1,
      maxRounds: config.maxRounds,
      roundSec: config.roundSec,
      numbers: puz.numbers,
      target: puz.target,
      players,
      submissions: {},
      lastList: [],
      scores,
      deadline: now + config.roundSec * 1000,
    };
  },

  applyAction(state, uid, action, now) {
    if (state.phase !== 'solving') return { ok: false, state, error: 'Yeni tur hazırlanıyor.' };
    if (!state.players.some((p) => p.uid === uid)) return { ok: false, state, error: 'Oyuncu bulunamadı.' };
    if (action?.kind !== 'submit' || typeof action.expr !== 'string') return { ok: false, state, error: 'İşlem yaz.' };

    const ev = safeEvalExpr(action.expr.slice(0, 60), state.numbers);
    if (!ev.ok) return { ok: false, state, error: ev.error };

    const diff = Math.abs(state.target - ev.value);
    const submissions = { ...state.submissions, [uid]: { expr: action.expr.trim(), value: ev.value, diff } };
    const updated = { ...state, submissions };

    if (diff === 0) {
      const pName = state.players.find((p) => p.uid === uid)?.name ?? 'Oyuncu';
      return {
        ok: true,
        state: finishRound(updated, now),
        event: { kind: 'score', text: `🎯 ${pName} TAM İSABET yaptı (${ev.value})! +50 puan!`, byUid: uid },
      };
    }

    if (Object.keys(submissions).length >= state.players.length) {
      return { ok: true, state: finishRound(updated, now) };
    }
    return { ok: true, state: updated };
  },

  tick(state, now) {
    if (state.phase === 'done' || !state.deadline || now < state.deadline) return { state, changed: false };
    if (state.phase === 'solving') return { state: finishRound(state, now), changed: true };
    if (state.round >= state.maxRounds) return { state: { ...state, phase: 'done', deadline: null }, changed: true };
    const puz = makePuzzle();
    return {
      state: {
        ...state,
        phase: 'solving',
        round: state.round + 1,
        numbers: puz.numbers,
        target: puz.target,
        submissions: {},
        lastList: [],
        deadline: now + state.roundSec * 1000,
      },
      changed: true,
    };
  },

  skipTurn(state, now) {
    if (state.phase === 'solving') return { state: finishRound(state, now), changed: true };
    return this.tick(state, state.deadline ?? now, {} as any);
  },

  nextDeadline(state) {
    return state.phase === 'done' ? null : state.deadline;
  },

  projectState(state, viewerUid, role: ViewerRole): TargetNumView {
    return {
      phase: state.phase,
      round: state.round,
      maxRounds: state.maxRounds,
      numbers: state.numbers,
      target: state.target,
      myBest: role === 'player' ? state.submissions[viewerUid] ?? null : null,
      submittedCount: Object.keys(state.submissions).length,
      submissions: state.phase === 'solving' ? [] : state.lastList,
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
      summary: winnerUids.length === 1 ? `${rankings[0].name} Hedef Sayı'yı ${top} puanla kazandı!` : `Zirvede beraberlik (${top} puan)!`,
      rankings,
    };
  },
};
