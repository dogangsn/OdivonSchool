import { parsePrefs, speechText } from './services/a11y';

describe('a11y', () => {
  it('parses stored prefs safely', () => {
    expect(parsePrefs(null).tts).toBeTrue();
    expect(parsePrefs('{"readFont":true,"size":2,"tts":false}')).toEqual(jasmine.objectContaining({ readFont: true, size: 2, tts: false }));
    expect(parsePrefs('nope').size).toBe(0);
    expect(parsePrefs('{"size":7}').size).toBe(0);
  });

  it('reads math symbols as words', () => {
    expect(speechText('3 × 4 = ?')).toBe('3 çarpı 4 eşittir ?');
    expect(speechText('%25 indirim')).toBe('yüzde 25 indirim');
    expect(speechText('Ali ___ gitti')).toBe('Ali boşluk gitti');
  });
});
