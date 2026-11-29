import { buildLesson } from './mini-lesson';
import type { NoteDetail } from './services/notebook';

describe('mini lesson', () => {
  const note = {
    slug: 's', level: 'ilkokul', grade: 1, subject: 'Matematik', order: 1, title: 'Toplama ve Çıkarma',
    hours: null, sourceUrl: null, categoryId: 'c', keyConcepts: [], outcomes: [],
    note: {
      intro: 'Giriş',
      sections: [
        { title: 'Toplama', text: 'Toplama grupları birleştirmektir.', points: ['+'] },
        { title: 'Çıkarma', text: 'Çıkarma ayırmaktır. Sonuca fark denir.', points: [] },
      ],
      keyTerms: [
        { term: 'Toplama', meaning: 'Birleştirme işlemi.' },
        { term: 'Çıkarma', meaning: 'Ayırma işlemi.' },
        { term: 'Fark', meaning: 'Çıkarmanın sonucu.' },
      ],
      example: { question: '8-3?', solution: '5' },
      remember: ['Toplamada artar.'],
    },
  } as unknown as NoteDetail;

  it('interleaves reading cards with checks and ends with example and summary', () => {
    const steps = buildLesson(note, () => 0.3);
    expect(steps.map((s) => s.kind)).toEqual(['intro', 'read', 'check', 'read', 'check', 'example', 'remember']);
    const check = steps[2] as Extract<(typeof steps)[number], { kind: 'check' }>;
    expect(check.options[check.correct]).toBe('Toplama');
    expect(new Set(check.options).size).toBe(check.options.length);
  });

  it('returns nothing without a note body', () => {
    expect(buildLesson({ ...note, note: null })).toEqual([]);
  });
});
