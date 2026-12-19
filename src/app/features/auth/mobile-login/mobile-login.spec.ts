import { safeReturnPath } from './mobile-login';

describe('mobile login', () => {
  it('keeps internal return paths only', () => {
    expect(safeReturnPath('/deneme?x=1')).toBe('/deneme?x=1');
    expect(safeReturnPath('//evil.com')).toBe('/panel/anasayfa');
    expect(safeReturnPath('/\\evil.com')).toBe('/panel/anasayfa');
    expect(safeReturnPath('https://evil.com')).toBe('/panel/anasayfa');
    expect(safeReturnPath(null)).toBe('/panel/anasayfa');
  });
});
