import { Component, ElementRef, afterNextRender, computed, input, output, signal, viewChild } from '@angular/core';
import { SKETCH_COLORS, SKETCH_MAX, SKETCH_SIZES, SketchStroke, encodeSketch, paintSketch } from '../../core/sketch';

/** Öğrencinin çizim alanı (4:3). Çizimi kısa bir metin olarak verir. */
@Component({
  selector: 'app-sketch-pad',
  template: `
    <div class="sp-bar">
      @for (c of colors; track $index; let i = $index) {
        <button type="button" class="sp-c" [style.background]="c" [class.on]="color() === i" (click)="color.set(i)" [attr.aria-label]="'Renk ' + (i + 1)"></button>
      }
      <span class="sep"></span>
      @for (s of sizes; track $index; let i = $index) {
        <button type="button" class="sp-s" [class.on]="size() === i" (click)="size.set(i)" [attr.aria-label]="'Kalınlık ' + (i + 1)"><i [style.width.px]="s + 2" [style.height.px]="s + 2"></i></button>
      }
      <span class="sep"></span>
      <button type="button" class="sp-b" (click)="undo()" [disabled]="!strokes().length || disabled()" title="Geri al">↶</button>
      <button type="button" class="sp-b" (click)="clear()" [disabled]="!strokes().length || disabled()" title="Temizle">🗑️</button>
    </div>
    <div class="sp-board" [style.background-image]="bg()">
      <canvas #cv (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up()" (pointercancel)="up()" (lostpointercapture)="up()"></canvas>
    </div>
    @if (tooBig()) { <small class="sp-warn">Çizim çok ayrıntılı oldu; birkaç çizgiyi geri al.</small> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 6px; }
    .sp-bar { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
    .sp-c { width: 28px; height: 28px; border-radius: 50%; border: 2px solid #cbd5e1; cursor: pointer; }
    .sp-c.on { outline: 3px solid var(--primary); outline-offset: 2px; }
    .sp-s, .sp-b { min-width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--border); background: transparent; color: inherit; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .sp-s i { display: block; border-radius: 50%; background: currentColor; }
    .sp-s.on { border-color: var(--primary); background: var(--primary-light); }
    .sp-b:disabled { opacity: 0.4; }
    .sep { width: 1px; height: 22px; background: var(--border); }
    .sp-board { position: relative; width: 100%; aspect-ratio: 4 / 3; background: #fff center / contain no-repeat; border: 2px solid var(--border); border-radius: 12px; overflow: hidden; }
    .sp-board canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: crosshair; }
    .sp-warn { color: var(--danger-text, #b91c1c); }
  `,
})
export class SketchPad {
  readonly colors = SKETCH_COLORS;
  readonly sizes = SKETCH_SIZES;
  background = input('');
  disabled = input(false);
  changed = output<string>();

  private cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  color = signal(0);
  size = signal(1);
  strokes = signal<SketchStroke[]>([]);
  private current: SketchStroke | null = null;
  bg = computed(() => (this.background() ? `url("${this.background().replace(/"/g, '%22')}")` : 'none'));
  tooBig = computed(() => encodeSketch(this.strokes()).length > SKETCH_MAX);

  constructor() {
    afterNextRender(() => {
      const c = this.cv()!.nativeElement;
      new ResizeObserver(() => this.fit()).observe(c);
      this.fit();
    });
  }

  private fit() {
    const c = this.cv()?.nativeElement;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * dpr);
    c.height = Math.round(r.height * dpr);
    this.redraw();
  }

  private redraw(extra?: SketchStroke) {
    const c = this.cv()?.nativeElement;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    paintSketch(ctx, extra ? [...this.strokes(), extra] : this.strokes(), c.width, c.height);
  }

  private at(e: PointerEvent): [number, number] {
    const r = this.cv()!.nativeElement.getBoundingClientRect();
    return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))];
  }

  down(e: PointerEvent) {
    if (this.disabled() || e.button > 0) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    this.current = { color: this.color(), size: this.size(), pts: this.at(e) };
    this.redraw(this.current);
  }

  move(e: PointerEvent) {
    if (!this.current) return;
    for (const ev of e.getCoalescedEvents?.() ?? [e]) this.current.pts.push(...this.at(ev));
    this.redraw(this.current);
  }

  up() {
    if (!this.current) return;
    this.strokes.update((s) => [...s, this.current!]);
    this.current = null;
    this.redraw();
    this.emit();
  }

  undo() {
    this.strokes.update((s) => s.slice(0, -1));
    this.redraw();
    this.emit();
  }

  clear() {
    this.strokes.set([]);
    this.redraw();
    this.emit();
  }

  private emit() {
    this.changed.emit(encodeSketch(this.strokes()));
  }
}
