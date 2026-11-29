import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { moonIllumination, moonLitPath, moonPhaseName } from '../../../core/simulations';
import { SIM_STYLES, svgPoint } from './svg-drag';
import { stickyTasks } from './sticky-tasks';

@Component({
  selector: 'app-moon-sim',
  template: `
    <div class="sim">
      <div class="views">
        <svg #svg viewBox="0 0 300 260" (pointermove)="move($event, $any(svg))" (pointerup)="drag = false" (pointerleave)="drag = false"
          role="img" aria-label="Üstten görünüm: Güneş ışığı soldan geliyor, Ay Dünya'nın çevresinde">
          <defs>
            <linearGradient id="sunlight" x1="0" x2="1"><stop offset="0" stop-color="#fde68a" /><stop offset="1" stop-color="#fde68a" stop-opacity="0" /></linearGradient>
          </defs>
          <rect x="0" y="0" width="300" height="260" fill="#0f172a" rx="14" />
          <rect x="0" y="0" width="60" height="260" fill="url(#sunlight)" opacity="0.6" />
          @for (y of [40, 90, 140, 190, 230]; track y) { <line x1="8" [attr.y1]="y" x2="44" [attr.y2]="y" stroke="#fde68a" stroke-width="2" marker-end="" /> }
          <text x="10" y="20" fill="#fde68a" font-size="11" font-weight="700">☀ Güneş ışığı</text>
          <circle [attr.cx]="ex" [attr.cy]="ey" [attr.r]="R" fill="none" stroke="#334155" stroke-dasharray="4 5" />
          <circle [attr.cx]="ex" [attr.cy]="ey" r="22" fill="#2563eb" />
          <path [attr.d]="'M ' + ex + ' ' + (ey - 22) + ' A 22 22 0 0 1 ' + ex + ' ' + (ey + 22) + ' Z'" fill="#0f172a" opacity="0.55" />
          <text [attr.x]="ex" [attr.y]="ey + 40" fill="#94a3b8" font-size="11" text-anchor="middle">Dünya</text>
          <g class="handle" (pointerdown)="drag = true; $any($event.target).setPointerCapture?.($event.pointerId)">
            <circle [attr.cx]="mx()" [attr.cy]="my()" r="13" fill="#475569" />
            <path [attr.d]="'M ' + mx() + ' ' + (my() - 13) + ' A 13 13 0 0 0 ' + mx() + ' ' + (my() + 13) + ' Z'" fill="#f8fafc" />
          </g>
        </svg>
        <svg viewBox="0 0 160 160" role="img" [attr.aria-label]="'Dünyadan görünüş: ' + phase()">
          <rect x="0" y="0" width="160" height="160" fill="#0f172a" rx="14" />
          <circle cx="80" cy="80" r="56" fill="#1e293b" />
          <path [attr.d]="lit()" fill="#f8fafc" />
          <text x="80" y="152" fill="#94a3b8" font-size="10" text-anchor="middle">Dünya'dan görünüş</text>
        </svg>
      </div>
      <div class="panel">
        <div class="readout">{{ phase() }}</div>
        <p>Görünen aydınlık kısım: <b>%{{ pct() }}</b> · Yeni Ay'dan bu yana yaklaşık <b>{{ day() }}</b> gün</p>
        <label class="ctl">Ay'ın yeri
          <input type="range" min="0" max="359" [value]="theta()" (input)="theta.set(+$any($event.target).value)" aria-label="Ayın yörüngedeki açısı" />
        </label>
        <div class="row">
          <button type="button" class="btn sm primary" (click)="toggle()">{{ playing() ? '⏸ Durdur' : '▶ Bir ay boyunca izle' }}</button>
        </div>
        <p class="hint">Ay'ın her zaman yarısı Güneş'ten aydınlanır. Evreler, bu aydınlık yarının Dünya'dan ne kadarını gördüğümüze göre değişir. Bir tur yaklaşık 29,5 gün sürer.</p>
        <ul class="tasks">
          @for (t of tasks; track t.text) { <li [class.done]="t.done()">{{ t.text }}</li> }
        </ul>
      </div>
    </div>
  `,
  styles: SIM_STYLES + `.views { display: grid; grid-template-columns: 3fr 2fr; gap: 10px; align-items: center; } svg { background: transparent; }`,
})
export class MoonSim {
  readonly ex = 170;
  readonly ey = 130;
  readonly R = 90;
  theta = signal(45);
  playing = signal(false);
  drag = false;
  private timer: ReturnType<typeof setInterval> | null = null;

  // θ = 0 → Ay Güneş tarafında (solda); saat yönünün tersine döner.
  mx = computed(() => this.ex - this.R * Math.cos((this.theta() * Math.PI) / 180));
  my = computed(() => this.ey + this.R * Math.sin((this.theta() * Math.PI) / 180));
  phase = computed(() => moonPhaseName(this.theta()));
  pct = computed(() => Math.round(moonIllumination(this.theta()) * 100));
  day = computed(() => Math.round((this.theta() / 360) * 29.5));
  lit = computed(() => moonLitPath(this.theta(), 80, 80, 56));

  tasks = stickyTasks([
    { text: 'Dolunay yap', test: () => this.phase() === 'Dolunay' },
    { text: 'İlk Dördün yap', test: () => this.phase() === 'İlk Dördün' },
    { text: 'Yeni Ay yap: neden hiç görünmüyor?', test: () => this.phase() === 'Yeni Ay' },
    { text: 'Son Dördün yap', test: () => this.phase() === 'Son Dördün' },
  ]);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  move(ev: PointerEvent, svg: SVGSVGElement) {
    if (!this.drag) return;
    const p = svgPoint(svg, ev);
    let a = (Math.atan2(p.y - this.ey, this.ex - p.x) * 180) / Math.PI;
    if (a < 0) a += 360;
    this.theta.set(Math.round(a) % 360);
  }
  toggle() {
    if (this.playing()) return this.stop();
    this.playing.set(true);
    this.timer = setInterval(() => this.theta.update((t) => (t + 2) % 360), 60);
  }
  private stop() {
    this.playing.set(false);
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
