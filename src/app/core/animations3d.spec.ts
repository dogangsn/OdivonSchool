import { ANIMATIONS_3D, NEUTRONS, PLANETS, SOLIDS, ELEMENTS, eulerValue, keyDate, northSeason, orbitAngle, periodAndGroup, sceneDistance, shells } from './animations3d';

describe('animations3d', () => {
  it('her sahnenin benzersiz adı ve görevleri var', () => {
    const slugs = ANIMATIONS_3D.map((a) => a.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    ANIMATIONS_3D.forEach((a) => expect(a.tasks.length).toBeGreaterThan(0));
  });

  it('gezegenler Güneş’ten uzaklığa göre sıralı, sahnede de sıra korunuyor', () => {
    for (let i = 1; i < PLANETS.length; i++) {
      expect(PLANETS[i].au).toBeGreaterThan(PLANETS[i - 1].au);
      expect(sceneDistance(PLANETS[i].au)).toBeGreaterThan(sceneDistance(PLANETS[i - 1].au));
    }
    expect(orbitAngle(365.25, 365.25)).toBeCloseTo(0, 5);
  });

  it('eğiklik yoksa mevsim yok; 21 Haziran’da kuzeyde yaz', () => {
    expect(northSeason(0, 23.5)).toBe('Yaz');
    expect(northSeason(Math.PI, 23.5)).toBe('Kış');
    expect(northSeason(Math.PI / 2, 23.5)).toBe('Sonbahar');
    expect(northSeason((3 * Math.PI) / 2, 23.5)).toBe('İlkbahar');
    expect(northSeason(1, 0)).toBe('Mevsim yok');
    expect(keyDate(0)).toContain('21 Haziran');
    expect(keyDate(1)).toBeNull();
  });

  it('çokyüzlülerde Euler bağıntısı 2', () => {
    SOLIDS.filter((s) => s.polyhedron).forEach((s) => expect(eulerValue(s)).toBe(2));
  });

  it('elektron dizilimi 2-8-8-2', () => {
    expect(shells(1)).toEqual([1]);
    expect(shells(6)).toEqual([2, 4]);
    expect(shells(11)).toEqual([2, 8, 1]);
    expect(shells(18)).toEqual([2, 8, 8]);
    expect(shells(20)).toEqual([2, 8, 8, 2]);
    expect(ELEMENTS.length).toBe(20);
    expect(NEUTRONS.length).toBe(20);
    expect(periodAndGroup(17)).toEqual({ period: 3, group: 7 });
    expect(periodAndGroup(2)).toEqual({ period: 1, group: 8 });
  });
});
