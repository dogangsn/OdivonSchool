import { CARD_MAX, assignCards, cardPattern, codebook, decode, detectCards, rotate, tally } from './answer-cards';
import { toGray } from './omr';

/** Draws card n turned `deg` degrees clockwise at (cx, cy), `size` px wide. */
function drawCard(ctx: CanvasRenderingContext2D, n: number, cx: number, cy: number, size: number, deg: number) {
  const p = cardPattern(n);
  const cell = size / 7;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.fillStyle = '#fff';
  ctx.fillRect(-size * 0.7, -size * 0.7, size * 1.4, size * 1.4);
  ctx.fillStyle = '#111';
  p.forEach((row, r) => row.forEach((v, k) => v && ctx.fillRect(-size / 2 + k * cell, -size / 2 + r * cell, cell + 0.5, cell + 0.5)));
  ctx.restore();
}

describe('answer cards', () => {
  it('has a stable codebook of distinct, rotation-safe codes', () => {
    const book = codebook();
    expect(book.length).toBe(CARD_MAX);
    expect(book[0].join('')).toBe(codebook()[0].join(''));
    book.forEach((c, i) => {
      const d = decode(c)!;
      expect(d.card).toBe(i + 1);
      expect(d.answer).toBe('A');
      expect(decode(rotate(c))!.answer).toBe('D');
      expect(decode(rotate(rotate(c)))!.answer).toBe('C');
      expect(decode(rotate(rotate(rotate(c))))!.answer).toBe('B');
    });
    // two flipped cells are still read
    const c = [...book[4]];
    c[0] ^= 1;
    c[12] ^= 1;
    expect(decode(c)!.card).toBe(5);
    expect(decode(new Array(25).fill(0))).toBeNull();
  });

  it('reads several cards in a frame, at angles, with uneven light', () => {
    const W = 960, H = 540;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, '#9aa');
    grad.addColorStop(1, '#dde');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    const cards: [number, number, number, number, number, string][] = [
      [1, 140, 140, 90, 0, 'A'],
      [7, 420, 150, 70, 90, 'D'],
      [12, 720, 160, 80, 180, 'C'],
      [33, 200, 390, 60, 270, 'B'],
      [60, 520, 400, 75, 12, 'A'],
      [21, 800, 400, 64, -100, 'B'],
    ];
    for (const [n, x, y, s, d] of cards) drawCard(ctx, n, x, y, s, d);
    const img = ctx.getImageData(0, 0, W, H);
    const got = detectCards(toGray(img.data, W, H));
    const byCard = Object.fromEntries(got.map((g) => [g.card, g.answer]));
    for (const [n, , , , , a] of cards) expect(byCard[n]).withContext(`kart ${n}`).toBe(a);
    expect(got.length).toBe(cards.length);
  });

  it('copes with blur, skew and small cards', () => {
    const W = 1280, H = 720;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    // drawn at 60% and scaled up: a soft, camera-like blur
    const small = document.createElement('canvas');
    small.width = W * 0.6;
    small.height = H * 0.6;
    const ctx = small.getContext('2d')!;
    ctx.fillStyle = '#b8b0a0';
    ctx.fillRect(0, 0, W, H);
    ctx.setTransform(0.6, 0.05, -0.09, 0.54, 24, 0); // camera looking at an angle
    const cards: [number, number, number, number, number][] = [];
    let n = 1;
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 8; c++) {
        const deg = [0, 90, 180, 270][(r + c) % 4] + ((c * 7) % 15) - 7;
        cards.push([n, 90 + c * 145, 90 + r * 160, 42 + r * 6, deg]);
        n++;
      }
    for (const [k, x, y, s, d] of cards) drawCard(ctx, k, x, y, s, d);
    const big = cv.getContext('2d')!;
    big.imageSmoothingEnabled = true;
    big.drawImage(small, 0, 0, W, H);
    const img = big.getImageData(0, 0, W, H);
    const got = detectCards(toGray(img.data, W, H));
    const want = ['A', 'D', 'C', 'B'];
    const byCard = Object.fromEntries(got.map((g) => [g.card, g.answer]));
    let ok = 0;
    for (const [k, , , , d] of cards) if (byCard[k] === want[Math.round(((d % 360) + 360) % 360 / 90) % 4]) ok++;
    expect(ok).toBeGreaterThanOrEqual(30);
    expect(got.every((g) => g.card >= 1 && g.card <= 32)).toBeTrue();
  });

  it('keeps card numbers stable and tallies answers', () => {
    const a = assignCards({ u2: 1, gone: 2 }, ['u1', 'u2', 'u3']);
    expect(a).toEqual({ u2: 1, u1: 2, u3: 3 });
    expect(tally({ x: 'A', y: 'A', z: 'C' })).toEqual({ A: 2, B: 0, C: 1, D: 0 });
  });
});
