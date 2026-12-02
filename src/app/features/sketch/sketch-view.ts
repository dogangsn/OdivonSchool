import { Component, ElementRef, afterNextRender, computed, effect, input, viewChild } from '@angular/core';
import { decodeSketch, paintSketch } from '../../core/sketch';

/** Shows a stored drawing (thumbnail on the board, or large). */
@Component({
  selector: 'app-sketch-view',
  template: `<div class="sv" [style.background-image]="bg()"><canvas #cv></canvas></div>`,
  styles: `
    :host { display: block; }
    .sv { position: relative; width: 100%; aspect-ratio: 4 / 3; background: #fff center / contain no-repeat; border-radius: 8px; overflow: hidden; }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  `,
})
export class SketchView {
  data = input<string | null>('');
  background = input('');
  private cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  bg = computed(() => (this.background() ? `url("${this.background().replace(/"/g, '%22')}")` : 'none'));
  private ready = false;

  constructor() {
    afterNextRender(() => {
      this.ready = true;
      new ResizeObserver(() => this.draw()).observe(this.cv()!.nativeElement);
      this.draw();
    });
    effect(() => {
      this.data();
      if (this.ready) this.draw();
    });
  }

  private draw() {
    const c = this.cv()?.nativeElement;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.max(1, Math.round(r.width * dpr));
    c.height = Math.max(1, Math.round(r.height * dpr));
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    paintSketch(ctx, decodeSketch(this.data()), c.width, c.height);
  }
}
