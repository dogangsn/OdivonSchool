import { Component, computed, signal } from '@angular/core';
import { angleKind } from '../../../core/simulations';
import { SIM_STYLES, svgPoint } from './svg-drag';
import { stickyTasks } from './sticky-tasks';

@Component({
  selector: 'app-angle-sim',
  template: `
    <div class="sim">
      <svg viewBox="0 0 320 240" (pointermove)="move($event)" (pointerup)="drag = false" (pointerleave)="drag = false" #svg
        role="img" [attr.aria-label]="deg() + ' derecelik ' + kind() + ' açı'">
        <circle [attr.cx]="cx" [attr.cy]="cy" r="90" fill="none" stroke="#e2e8f0" stroke-dasharray="3 4" />
        @for (t of ticks; track t) {
          <line [attr.x1]="cx + 86 * cos(t)" [attr.y1]="cy - 86 * sin(t)" [attr.x2]="cx + 94 * cos(t)" [attr.y2]="cy - 94 * sin(t)" stroke="#94a3b8" />
        }
        <path [attr.d]="arc()" fill="rgba(99,102,241,0.18)" stroke="#6366f1" stroke-width="2" />
        <line [attr.x1]="cx" [attr.y1]="cy" [attr.x2]="cx + 110" [attr.y2]="cy" stroke="#0f172a" stroke-width="3" stroke-linecap="round" />
        <line [attr.x1]="cx" [attr.y1]="cy" [attr.x2]="end().x" [attr.y2]="end().y" stroke="#0f172a" stroke-width="3" stroke-linecap="round" />
        @if (deg() === 90) { <rect [attr.x]="cx" [attr.y]="cy - 16" width="16" height="16" fill="none" stroke="#ef4444" stroke-width="2" /> }
        <circle [attr.cx]="cx" [attr.cy]="cy" r="4" fill="#0f172a" />
        <circle class="handle" [attr.cx]="end().x" [attr.cy]="end().y" r="12" fill="#6366f1" (pointerdown)="start($event, $any(svg))" />
        <text [attr.x]="cx + 30 * cos(deg() / 2)" [attr.y]="cy - 30 * sin(deg() / 2) + 5" font-size="14" font-weight="700" fill="#4f46e5" text-anchor="middle">{{ deg() }}°</text>
      </svg>
      <div class="panel">
        <div class="readout">{{ deg() }}° <small>{{ kind() }} açı</small></div>
        <label class="ctl">Açıyı değiştir
          <input type="range" min="0" max="360" [value]="deg()" (input)="deg.set(+$any($event.target).value)" aria-label="Açı ölçüsü" />
        </label>
        <p class="hint">Mor noktayı sürükle ya da kaydırıcıyı kullan. Dar açı 0°-90°, dik açı 90°, geniş açı 90°-180°, doğru açı 180°.</p>
        <ul class="tasks">
          @for (t of tasks; track t.text) { <li [class.done]="t.done()">{{ t.text }}</li> }
        </ul>
      </div>
    </div>
  `,
  styles: SIM_STYLES,
})
export class AngleSim {
  readonly cx = 160;
  readonly cy = 140;
  readonly ticks = Array.from({ length: 12 }, (_, i) => i * 30);
  deg = signal(40);
  kind = computed(() => angleKind(this.deg()));
  end = computed(() => ({ x: this.cx + 110 * this.cos(this.deg()), y: this.cy - 110 * this.sin(this.deg()) }));
  drag = false;

  tasks = stickyTasks([
    { text: '60° bir açı yap', test: () => this.deg() === 60 },
    { text: 'Dik açı yap', test: () => this.kind() === 'dik' },
    { text: 'Geniş açı yap', test: () => this.kind() === 'geniş' },
    { text: 'Doğru açı yap', test: () => this.kind() === 'doğru' },
  ]);

  cos(d: number) {
    return Math.cos((d * Math.PI) / 180);
  }
  sin(d: number) {
    return Math.sin((d * Math.PI) / 180);
  }
  arc() {
    const d = this.deg();
    if (d <= 0) return '';
    const r = 40;
    if (d >= 360) return `M ${this.cx + r} ${this.cy} A ${r} ${r} 0 1 0 ${this.cx - r} ${this.cy} A ${r} ${r} 0 1 0 ${this.cx + r} ${this.cy} Z`;
    const x = this.cx + r * this.cos(d);
    const y = this.cy - r * this.sin(d);
    return `M ${this.cx} ${this.cy} L ${this.cx + r} ${this.cy} A ${r} ${r} 0 ${d > 180 ? 1 : 0} 0 ${x} ${y} Z`;
  }
  private svgEl: SVGSVGElement | null = null;
  start(ev: PointerEvent, svg: SVGSVGElement) {
    this.drag = true;
    this.svgEl = svg;
    (ev.target as Element).setPointerCapture?.(ev.pointerId);
  }
  move(ev: PointerEvent) {
    if (!this.drag || !this.svgEl) return;
    const p = svgPoint(this.svgEl, ev);
    let a = (Math.atan2(this.cy - p.y, p.x - this.cx) * 180) / Math.PI;
    if (a < 0) a += 360;
    // Snap to whole degrees, and to 90/180 when close.
    let d = Math.round(a);
    for (const s of [0, 90, 180, 270, 360]) if (Math.abs(d - s) <= 2) d = s;
    this.deg.set(d === 360 && a < 180 ? 0 : d);
  }
}
