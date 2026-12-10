import {
  ADVENTURES,
  COSTUMES,
  POOL_ADVENTURES,
  costumeById,
  heroUnlocksAt,
  poolRounds,
  HEROES,
  adventurePoints,
  adventureSet,
  adventureSetsFor,
  adventureStars,
  heroById,
  islandRounds,
  roundsFor,
  runnerRounds,
  towerRounds,
} from './adventure3d';
import { ALL_BADGES } from './scoring';

function seeded(seed = 7): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

describe('3B Macera', () => {
  it('has three adventures and four heroes', () => {
    expect(ADVENTURES.map((a) => a.id)).toEqual(['kosu', 'kule', 'ada', 'labirent']);
    expect(HEROES.length).toBe(8);
    expect(HEROES.filter((h) => h.level === 1).length).toBe(4);
    expect(heroById('yok').id).toBe('odi');
    expect(heroById('kurbi').name).toBe('Kurbi');
  });

  it('offers sets for every adventure in every sınıf 1-4', () => {
    for (let g = 1; g <= 4; g++) {
      for (const a of ADVENTURES.filter((x) => !POOL_ADVENTURES.includes(x.id))) expect(adventureSetsFor(a.id, g).length).withContext(`${a.id} ${g}`).toBeGreaterThan(0);
    }
  });

  it('finds a set by id', () => {
    expect(adventureSet('kosu', 'g3-carpim-tablosu')?.grade).toBe(3);
    expect(adventureSet('kosu', 'yok')).toBeUndefined();
  });

  it('builds valid rounds for every set', () => {
    for (let g = 1; g <= 4; g++) {
      for (const a of ADVENTURES.filter((x) => !POOL_ADVENTURES.includes(x.id))) {
        for (const s of adventureSetsFor(a.id, g)) {
          const rounds = roundsFor(a.id, s.setId, seeded(g * 31 + s.setId.length));
          expect(rounds.length).withContext(`${a.id}/${s.setId}`).toBeGreaterThanOrEqual(3);
          for (const r of rounds) {
            expect(r.options.length).toBe(a.id === 'kule' ? 2 : 3);
            expect(new Set(r.options).size).withContext(`${a.id}/${s.setId}: ${r.options}`).toBe(r.options.length);
            expect(r.correct).toBeGreaterThanOrEqual(0);
            expect(r.correct).toBeLessThan(r.options.length);
            expect(r.prompt.length).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('runner rounds do not repeat a question', () => {
    const r = runnerRounds('g3-carpim-tablosu', 10, seeded(3));
    expect(r.length).toBe(10);
    expect(new Set(r.map((x) => x.prompt)).size).toBe(10);
  });

  it('tower rounds are Doğru / Yanlış with both answers present', () => {
    const r = towerRounds('saglikli-yasam', 10, seeded(5));
    expect(r.every((x) => x.options[0] === 'Doğru' && x.options[1] === 'Yanlış')).toBeTrue();
    expect(r.some((x) => x.correct === 0)).toBeTrue();
    expect(r.some((x) => x.correct === 1)).toBeTrue();
  });

  it('island rounds put the real pair among the choices', () => {
    const r = islandRounds('es-anlamli', 8, seeded(9));
    const siyah = r.find((x) => x.prompt === 'siyah');
    if (siyah) expect(siyah.options[siyah.correct]).toBe('kara');
    expect(r.length).toBe(8);
  });

  it('turns pool questions into three-door rounds', () => {
    const q = (id: string, n: number) => ({
      id,
      prompt: `Soru ${id}`,
      options: Array.from({ length: n }, (_, i) => ({ id: 'abcde'[i], text: `Şık ${i}` })),
      correctOptionId: 'b',
      explanation: 'Çünkü',
    });
    const r = poolRounds([q('1', 4), q('2', 2), { ...q('3', 4), correctOptionId: 'z' }], seeded(2));
    expect(r.length).toBe(2);
    expect(r[0].options.length).toBe(3);
    expect(r[0].options[r[0].correct]).toBe('Şık 1');
    expect(r[1].options.length).toBe(2);
    expect(r[0].questionId).toBe('1');
  });

  it('opens costumes and heroes with levels', () => {
    expect(costumeById('yok').level).toBe(1);
    expect(costumeById('bilinmeyen').id).toBe('yok');
    expect(COSTUMES.some((c) => c.premium)).toBeTrue();
    expect(heroUnlocksAt(3)).toContain('Tospi (3B kahraman)');
    expect(heroUnlocksAt(2)).toContain('Parti şapkası (kostüm)');
    expect(heroUnlocksAt(1)).toEqual([]);
  });

  it('scores and stars', () => {
    expect(adventurePoints(0)).toBe(100);
    expect(adventurePoints(10)).toBe(150);
    expect(adventureStars(10, 10)).toBe(3);
    expect(adventureStars(7, 10)).toBe(2);
    expect(adventureStars(2, 10)).toBe(1);
    expect(adventureStars(0, 10)).toBe(0);
  });

  it('has a badge for a flawless adventure', () => {
    expect(ALL_BADGES.some((b) => b.id === 'macera-kahramani')).toBeTrue();
  });
});
