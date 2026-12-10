import { cakeRounds } from '../games/adventure3d';
import { HERO_LESSONS, LESSON_PHASES, gradedCount, heroLessonBySlug, heroLessonsForGrade, lessonText, sceneAt } from './hero-lessons';

describe('hero-lessons', () => {
  it('every lesson walks through the six phases in order', () => {
    const order = LESSON_PHASES.map((p) => p.id);
    for (const l of HERO_LESSONS) {
      const seen: string[] = [];
      for (const b of l.beats) if (seen.at(-1) !== b.phase) seen.push(b.phase);
      expect(seen).withContext(l.slug).toEqual(order);
    }
  });

  it('questions are well formed', () => {
    for (const l of HERO_LESSONS) {
      for (const b of l.beats) {
        if (b.kind !== 'ask') continue;
        expect(b.options.length).toBeGreaterThanOrEqual(2);
        expect(b.correct).toBeGreaterThanOrEqual(0);
        expect(b.correct).toBeLessThan(b.options.length);
        expect(new Set(b.options).size).toBe(b.options.length);
        expect(b.hint.length).toBeGreaterThan(10);
        expect(b.explain.length).toBeGreaterThan(10);
        if (b.pickScene) {
          const s = sceneAt(l, l.beats.indexOf(b));
          expect(s.kind).withContext('tap targets need a compare scene').toBe('compare');
          expect(b.options.length).toBe(2);
        }
      }
    }
  });

  it('every lesson has exactly one deliberate hero mistake to correct', () => {
    for (const l of HERO_LESSONS) {
      expect(l.beats.filter((b) => b.kind === 'ask' && b.heroMistake).length).withContext(l.slug).toBe(1);
    }
  });

  it('cake scenes are whole cakes', () => {
    for (const l of HERO_LESSONS) {
      l.beats.forEach((_, i) => {
        const s = sceneAt(l, i);
        const cakes = s.kind === 'cake' ? [s.shares] : s.kind === 'compare' ? [s.left.shares, s.right.shares] : [];
        for (const sh of cakes) expect(sh.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
      });
    }
  });

  it('practice beats have enough rounds from their generator', () => {
    for (const l of HERO_LESSONS) {
      for (const b of l.beats) {
        if (b.kind !== 'practice') continue;
        expect(cakeRounds(b.presetId, b.count).length).withContext(b.presetId).toBe(b.count);
      }
    }
  });

  it('finds lessons and fills in the hero name', () => {
    const l = heroLessonBySlug('kesir-yarim-ceyrek')!;
    expect(l).toBeTruthy();
    expect(heroLessonsForGrade(3)).toContain(l);
    expect(heroLessonsForGrade(7)).not.toContain(l);
    expect(gradedCount(l)).toBe(6);
    expect(lessonText('Ben {ad}, {ad} gibi', 'Odi')).toBe('Ben Odi, Odi gibi');
  });
});
