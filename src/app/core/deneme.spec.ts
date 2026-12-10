import {
  PoolCategory,
  assemble,
  denemeNet,
  fullTemplate,
  questionTotal,
  remainingSec,
  scaleSessions,
  scoreDeneme,
  templatesFor,
} from './deneme';

function cat(id: string, subject: string, n: number, order = 0, seen: Record<string, { t: number; c: boolean }> = {}): PoolCategory {
  return { id, subject, topic: `Konu ${id}`, order, questions: Array.from({ length: n }, (_, i) => ({ id: `${id}_${i}` })), seen };
}

describe('deneme', () => {
  it('uses the real LGS and TYT layouts', () => {
    const lgs = fullTemplate(8);
    expect(questionTotal(lgs.sessions)).toBe(90);
    expect(lgs.sessions.map((s) => s.minutes)).toEqual([75, 80]);
    expect(lgs.wrongPerCorrect).toBe(3);
    const tyt = fullTemplate(11);
    expect(questionTotal(tyt.sessions)).toBe(120);
    expect(tyt.sessions[0].minutes).toBe(165);
    expect(tyt.wrongPerCorrect).toBe(4);
    expect(fullTemplate(3).wrongPerCorrect).toBe(0);
    expect(questionTotal(fullTemplate(0).sessions)).toBe(120);
  });

  it('offers mini, half and branş denemeleri', () => {
    const ids = templatesFor(8).map((t) => t.id);
    expect(ids).toContain('lgs-sozel');
    expect(ids).toContain('mini');
    expect(ids).toContain('brans-matematik');
    const mini = templatesFor(10).find((t) => t.id === 'mini')!;
    expect(questionTotal(mini.sessions)).toBe(20);
    expect(mini.sessions.length).toBe(1);
    expect(questionTotal(templatesFor(12).find((t) => t.id === 'tyt-yarim')!.sessions)).toBe(60);
  });

  it('scales a template keeping the ders dağılımı', () => {
    const s = scaleSessions(fullTemplate(8).sessions, 45);
    expect(questionTotal(s)).toBe(45);
    const tr = s[0].sections.find((x) => x.id === 'turkce')!.parts[0].count;
    const din = s[0].sections.find((x) => x.id === 'din')!.parts[0].count;
    expect(tr).toBe(10);
    expect(din).toBe(5);
    expect(questionTotal(scaleSessions(fullTemplate(8).sessions, 200))).toBe(90);
  });

  it('spreads questions over konular, unseen first, and fills shortages from the same test', () => {
    const t = fullTemplate(4);
    const pool = [
      cat('tr1', 'Türkçe', 10, 1, { tr1_0: { t: 1, c: true }, tr1_1: { t: 2, c: true } }),
      cat('tr2', 'Türkçe', 10, 2),
      cat('m1', 'Matematik', 3, 1),
      cat('f1', 'Fen Bilimleri', 20, 1),
    ];
    const a = assemble(t.sessions, pool, () => 0.5);
    const tr = a.sessions[0].sections.find((x) => x.id === 'turkce')!;
    expect(tr.questionIds.length).toBe(10);
    expect(tr.questionIds.filter((id) => id.startsWith('tr1')).length).toBe(5);
    expect(tr.questionIds).not.toContain('tr1_0');
    // Konu order inside the test.
    expect(tr.questionIds.slice(0, 5).every((id) => id.startsWith('tr1'))).toBeTrue();
    const mat = a.sessions[0].sections.find((x) => x.id === 'matematik')!;
    expect(mat.questionIds.length).toBe(3);
    expect(mat.expected).toBe(10);
    // Sosyal has no questions: the section is dropped.
    expect(a.sessions[0].sections.some((x) => x.id === 'sosyal')).toBeFalse();
    expect(a.total).toBe(23);
    expect(a.expected).toBe(40);
    expect(new Set(a.sessions.flatMap((s) => s.sections.flatMap((x) => x.questionIds))).size).toBe(23);
  });

  it('borrows from other dersler inside a test (TYT Sosyal)', () => {
    const t = fullTemplate(10);
    const a = assemble(t.sessions, [cat('t', 'Tarih', 30), cat('c', 'Coğrafya', 30)], () => 0.3);
    const sos = a.sessions[0].sections.find((x) => x.id === 'sosyal')!;
    expect(sos.questionIds.length).toBe(20);
  });

  it('scores nets, konular, kazanımlar and the LGS estimate', () => {
    const sessions = fullTemplate(8).sessions;
    const pool = [
      cat('tr', 'Türkçe', 20),
      cat('ink', 'T.C. İnkılap Tarihi ve Atatürkçülük', 10),
      cat('din', 'Din Kültürü ve Ahlak Bilgisi', 10),
      cat('en', 'İngilizce', 10),
      cat('mat', 'Matematik', 20),
      cat('fen', 'Fen Bilimleri', 20),
    ];
    const a = assemble(sessions, pool);
    const questions = new Map(pool.flatMap((c) => c.questions.map((q) => [q.id, { correctOptionId: 'a', categoryId: c.id, outcomeCode: `${c.id}.1` }] as const)));
    const answers: Record<string, string> = {};
    for (const id of a.sessions.flatMap((s) => s.sections.flatMap((x) => x.questionIds))) answers[id] = 'a';
    const perfect = scoreDeneme({ sessions: a.sessions, wrongPerCorrect: 3, scoreKind: 'lgs', topicNames: a.topicNames, usedSec: [100, 200] }, answers, questions);
    expect(perfect.net).toBe(90);
    expect(perfect.score!).toBeGreaterThan(499);
    expect(perfect.durationSec).toBe(300);
    // 3 wrong in Türkçe.
    const tr = a.sessions[0].sections[0].questionIds;
    answers[tr[0]] = 'b';
    answers[tr[1]] = 'b';
    answers[tr[2]] = 'b';
    delete answers[tr[3]];
    const r = scoreDeneme({ sessions: a.sessions, wrongPerCorrect: 3, scoreKind: 'lgs', topicNames: a.topicNames, usedSec: [] }, answers, questions);
    expect(r.sections[0].net).toBe(15);
    expect(r.sections[0].empty).toBe(1);
    expect(r.topics[0].categoryId).toBe('tr');
    expect(r.outcomes[0].code).toBe('tr.1');
    expect(r.score!).toBeLessThan(500);
    expect(r.percentile).not.toBeNull();
  });

  it('nets and the running clock', () => {
    expect(denemeNet(10, 3, 3)).toBe(9);
    expect(denemeNet(10, 3, 0)).toBe(10);
    expect(denemeNet(10, 1, 4)).toBe(9.75);
    const d = { sessions: [{ id: 's', name: 'S', minutes: 10, sections: [] }], current: 0, startedAt: 1_000 };
    expect(remainingSec(d, 1_000 + 60_000)).toBe(540);
    expect(remainingSec(d, 1_000 + 999_000)).toBe(0);
    expect(remainingSec({ ...d, startedAt: null }, 0)).toBe(600);
  });
});
