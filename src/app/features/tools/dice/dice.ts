import { Component, ElementRef, computed, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toggleFullscreen } from '../tool-fullscreen';
import { sfx } from '../../../games/sound';

type Tab = 'zar' | 'para' | 'sayi';

/** Pip positions on a 3×3 grid (0..8) for each face. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/** Zar, yazı-tura ve rastgele sayı: oyunlar ve sıra belirleme için. */
@Component({
  selector: 'app-dice',
  imports: [RouterLink],
  template: `
    <div class="tool-page container wide animate-fade-in">
      <div class="tool-topbar">
        <a routerLink="/araclar" class="tool-back">← Araçlar</a>
        <h1>🎲 Zar, Yazı-Tura ve Sayı</h1>
        <button type="button" class="btn sm outline" (click)="fullscreen()">⛶ Tam ekran</button>
      </div>

      <div class="tool-tabs">
        <button type="button" [class.active]="tab() === 'zar'" (click)="tab.set('zar')">🎲 Zar</button>
        <button type="button" [class.active]="tab() === 'para'" (click)="tab.set('para')">🪙 Yazı-Tura</button>
        <button type="button" [class.active]="tab() === 'sayi'" (click)="tab.set('sayi')">🔢 Rastgele sayı</button>
      </div>

      <div class="tool-stage dc-stage" #stage>
        @switch (tab()) {
          @case ('zar') {
            <div class="dc-dice" [class.rolling]="rolling()">
              @for (d of dice(); track $index) {
                <div class="dc-die" [attr.aria-label]="d">
                  @for (cell of cells; track cell) { <i [class.on]="pips(d).includes(cell)"></i> }
                </div>
              }
            </div>
            @if (dice().length > 1 && !rolling()) { <div class="dc-sum">Toplam: <b>{{ sum() }}</b></div> }
            <button type="button" class="btn primary lg" (click)="rollDice()" [disabled]="rolling()">🎲 Zar at</button>
            <div class="dc-row">
              <span class="tool-muted">Zar sayısı:</span>
              @for (n of [1, 2, 3, 4, 5, 6]; track n) {
                <button type="button" class="chip" [class.active]="dice().length === n" (click)="setDiceCount(n)">{{ n }}</button>
              }
            </div>
          }
          @case ('para') {
            <div class="dc-coin" [class.flip]="rolling()" [class.tura]="coin() === 'Tura'">
              <span>{{ coin() === 'Tura' ? '🦅' : '1' }}</span>
            </div>
            <div class="dc-result">{{ rolling() ? '…' : coin() || 'Yazı mı, tura mı?' }}</div>
            <button type="button" class="btn primary lg" (click)="flipCoin()" [disabled]="rolling()">🪙 Para at</button>
            <small class="tool-muted">Yazı: <b>{{ tally().yazi }}</b> · Tura: <b>{{ tally().tura }}</b>
              @if (tally().yazi + tally().tura) { · <button type="button" class="link-btn" (click)="tally.set({ yazi: 0, tura: 0 })">sıfırla</button> }
            </small>
          }
          @case ('sayi') {
            <div class="dc-number" [class.rolling]="rolling()">{{ number() ?? '?' }}</div>
            <button type="button" class="btn primary lg" (click)="pickNumber()" [disabled]="rolling() || (noRepeat() && left() === 0)">🔢 Sayı çek</button>
            <div class="dc-row">
              <label>En küçük <input type="number" [value]="min()" (change)="setRange($any($event.target).value, max())" /></label>
              <label>En büyük <input type="number" [value]="max()" (change)="setRange(min(), $any($event.target).value)" /></label>
              <label class="tool-check"><input type="checkbox" [checked]="noRepeat()" (change)="noRepeat.set(!noRepeat()); drawn.set([])" /> Tekrar etmesin (tombala)</label>
            </div>
            @if (noRepeat()) {
              <small class="tool-muted">Kalan: <b>{{ left() }}</b> · <button type="button" class="link-btn" (click)="drawn.set([]); number.set(null)">baştan başla</button></small>
            }
            @if (drawn().length) {
              <div class="dc-drawn">@for (n of drawn(); track $index) { <span>{{ n }}</span> }</div>
            }
          }
        }
      </div>
    </div>
  `,
  styles: `
    .dc-stage { gap: 22px; }
    .dc-dice { display: flex; flex-wrap: wrap; gap: 22px; justify-content: center; }
    .dc-die { width: clamp(90px, 14vw, 150px); aspect-ratio: 1; background: #fff; border: 3px solid #1e293b; border-radius: 22%; display: grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); padding: 14%; gap: 6%; box-shadow: 0 10px 0 #cbd5e1; }
    .dc-die i { border-radius: 50%; }
    .dc-die i.on { background: #1e293b; }
    .dc-dice.rolling .dc-die { animation: dc-shake 0.18s infinite; }
    @keyframes dc-shake { 0% { transform: rotate(-12deg) translateY(-4px); } 50% { transform: rotate(10deg) translateY(4px); } 100% { transform: rotate(-12deg); } }
    .dc-sum { font-size: 1.6rem; font-weight: 700; }
    .dc-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: center; }
    .dc-row label { display: flex; align-items: center; gap: 6px; font-weight: 600; }
    .dc-row input[type='number'] { width: 90px; }
    .dc-coin { width: clamp(150px, 22vw, 230px); aspect-ratio: 1; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fde68a, #f59e0b 70%, #b45309); border: 6px solid #d97706; display: grid; place-items: center; font-size: clamp(3rem, 8vw, 5.5rem); font-weight: 900; color: #78350f; box-shadow: 0 12px 30px rgba(180, 83, 9, 0.35); }
    .dc-coin.flip { animation: dc-flip 0.25s linear infinite; }
    @keyframes dc-flip { from { transform: rotateY(0); } to { transform: rotateY(360deg); } }
    .dc-result { font-size: clamp(1.8rem, 5vw, 3.4rem); font-weight: 900; }
    .dc-number { font-size: clamp(5rem, 18vw, 12rem); font-weight: 900; line-height: 1; color: var(--primary); }
    .dc-number.rolling { opacity: 0.6; }
    .dc-drawn { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; max-width: 720px; }
    .dc-drawn span { min-width: 42px; padding: 6px 8px; border-radius: 10px; background: var(--primary-light); color: var(--primary); font-weight: 800; text-align: center; }
    .dc-drawn span:first-child { background: var(--primary); color: #fff; }
    .link-btn { background: none; border: 0; color: var(--primary); font: inherit; font-weight: 700; cursor: pointer; padding: 0; }
    .tool-stage:fullscreen .dc-die { width: min(22vh, 18vw); }
  `,
})
export class Dice {
  stage = viewChild<ElementRef<HTMLElement>>('stage');
  readonly cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];

  tab = signal<Tab>('zar');
  rolling = signal(false);

  dice = signal<number[]>([1, 1]);
  sum = computed(() => this.dice().reduce((a, b) => a + b, 0));

  coin = signal<'Yazı' | 'Tura' | ''>('');
  tally = signal({ yazi: 0, tura: 0 });

  min = signal(1);
  max = signal(90);
  noRepeat = signal(true);
  number = signal<number | null>(null);
  drawn = signal<number[]>([]);
  left = computed(() => this.max() - this.min() + 1 - this.drawn().length);

  pips(face: number) {
    return PIPS[face] ?? [];
  }

  setDiceCount(n: number) {
    this.dice.set(Array.from({ length: n }, () => 1));
  }

  private animate(steps: number, onStep: () => void, onEnd: () => void) {
    this.rolling.set(true);
    let i = 0;
    const tick = () => {
      if (i++ < steps) {
        onStep();
        sfx.flip();
        setTimeout(tick, 45 + i * 10);
        return;
      }
      onEnd();
      this.rolling.set(false);
      sfx.correct();
    };
    tick();
  }

  rollDice() {
    const face = () => 1 + Math.floor(Math.random() * 6);
    const n = this.dice().length;
    this.animate(10, () => this.dice.set(Array.from({ length: n }, face)), () => this.dice.set(Array.from({ length: n }, face)));
  }

  flipCoin() {
    const result = Math.random() < 0.5 ? 'Yazı' : 'Tura';
    this.animate(
      8,
      () => this.coin.set(this.coin() === 'Tura' ? 'Yazı' : 'Tura'),
      () => {
        this.coin.set(result);
        this.tally.update((t) => (result === 'Yazı' ? { ...t, yazi: t.yazi + 1 } : { ...t, tura: t.tura + 1 }));
      },
    );
  }

  setRange(a: unknown, b: unknown) {
    let lo = Math.round(Number(a));
    let hi = Math.round(Number(b));
    if (!Number.isFinite(lo)) lo = 1;
    if (!Number.isFinite(hi)) hi = lo;
    if (hi < lo) [lo, hi] = [hi, lo];
    hi = Math.min(hi, lo + 9999);
    this.min.set(lo);
    this.max.set(hi);
    this.drawn.set([]);
    this.number.set(null);
  }

  pickNumber() {
    const lo = this.min();
    const hi = this.max();
    let pool: number[] | null = null;
    if (this.noRepeat()) {
      const used = new Set(this.drawn());
      pool = [];
      for (let n = lo; n <= hi; n++) if (!used.has(n)) pool.push(n);
      if (!pool.length) return;
    }
    const any = () => lo + Math.floor(Math.random() * (hi - lo + 1));
    const result = pool ? pool[Math.floor(Math.random() * pool.length)] : any();
    this.animate(
      10,
      () => this.number.set(any()),
      () => {
        this.number.set(result);
        this.drawn.update((d) => [result, ...d].slice(0, 200));
      },
    );
  }

  fullscreen() {
    toggleFullscreen(this.stage()?.nativeElement);
  }
}
