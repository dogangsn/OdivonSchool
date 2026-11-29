import { Component, computed, signal } from '@angular/core';
import { Pt, displayAngles, triangleAngles, triangleByAngles, triangleBySides } from '../../../core/simulations';
import { SIM_STYLES, svgPoint } from './svg-drag';
import { stickyTasks } from './sticky-tasks';

const COLORS = ['#ef4444', '#22c55e', '#3b82f6'];

@Component({
  selector: 'app-triangle-sim',
  template: `
    <div class="sim">
      <svg #svg viewBox="0 0 360 260" (pointermove)="move($event, $any(svg))" (pointerup)="dragging.set(-1)" (pointerleave)="dragging.set(-1)"
        role="img" [attr.aria-label]="'Üçgen, açılar ' + shown().join(', ')">
        <polygon [attr.points]="poly()" fill="rgba(99,102,241,0.12)" stroke="#4f46e5" stroke-width="3" stroke-linejoin="round" />
        @for (p of pts(); track $index) {
          <text [attr.x]="label(p, $index).x" [attr.y]="label(p, $index).y" font-size="14" font-weight="800" [attr.fill]="colors[$index]" text-anchor="middle">{{ names[$index] }} {{ shown()[$index] }}°</text>
          <circle class="handle" [attr.cx]="p.x" [attr.cy]="p.y" r="11" [attr.fill]="colors[$index]" (pointerdown)="dragging.set($index)" />
        }
      </svg>
      <div class="panel">
        <div class="readout">
          <span [style.color]="colors[0]">{{ shown()[0] }}°</span> + <span [style.color]="colors[1]">{{ shown()[1] }}°</span> +
          <span [style.color]="colors[2]">{{ shown()[2] }}°</span> = 180°
        </div>
        <p><b>{{ byAngles() }}</b>, <b>{{ bySides() }}</b> üçgen</p>
        <p class="hint">Köşeleri sürükle. Üçgen ne kadar değişirse değişsin iç açıların toplamı 180° kalır. Açıları kesip yan yana koysaydın bir doğru açı oluştururdu.</p>
        <ul class="tasks">
          @for (t of tasks; track t.text) { <li [class.done]="t.done()">{{ t.text }}</li> }
        </ul>
        <button type="button" class="btn sm outline" (click)="reset()">Başa dön</button>
      </div>
    </div>
  `,
  styles: SIM_STYLES,
})
export class TriangleSim {
  readonly colors = COLORS;
  readonly names = ['A', 'B', 'C'];
  pts = signal<Pt[]>([
    { x: 70, y: 210 },
    { x: 290, y: 210 },
    { x: 150, y: 60 },
  ]);
  dragging = signal(-1);
  angles = computed(() => {
    const [a, b, c] = this.pts();
    return triangleAngles(a, b, c);
  });
  shown = computed(() => displayAngles(this.angles()));
  byAngles = computed(() => triangleByAngles(this.shown()));
  bySides = computed(() => {
    const [a, b, c] = this.pts();
    return triangleBySides(a, b, c);
  });
  poly = computed(() => this.pts().map((p) => `${p.x},${p.y}`).join(' '));

  tasks = stickyTasks([
    { text: 'Dik açılı bir üçgen yap', test: () => this.byAngles() === 'dik açılı' },
    { text: 'Geniş açılı bir üçgen yap', test: () => this.byAngles() === 'geniş açılı' },
    { text: 'İkizkenar bir üçgen yap', test: () => this.bySides() !== 'çeşitkenar' },
    { text: 'Bir açıyı 120°den büyük yap: diğer ikisi ne oldu?', test: () => this.shown().some((x) => x > 120) },
  ]);

  label(p: Pt, i: number) {
    const all = this.pts();
    const cx = (all[0].x + all[1].x + all[2].x) / 3;
    const cy = (all[0].y + all[1].y + all[2].y) / 3;
    const dx = p.x - cx,
      dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / len) * 26, y: p.y + (dy / len) * 26 + 5 };
  }
  move(ev: PointerEvent, svg: SVGSVGElement) {
    const i = this.dragging();
    if (i < 0) return;
    const p = svgPoint(svg, ev);
    const x = Math.max(14, Math.min(346, Math.round(p.x)));
    const y = Math.max(14, Math.min(246, Math.round(p.y)));
    this.pts.update((list) => list.map((q, k) => (k === i ? { x, y } : q)));
  }
  reset() {
    this.pts.set([
      { x: 70, y: 210 },
      { x: 290, y: 210 },
      { x: 150, y: 60 },
    ]);
  }
}
