import { Component, computed, signal } from '@angular/core';
import { rectArea, rectPerimeter } from '../../../core/simulations';
import { SIM_STYLES } from './svg-drag';
import { stickyTasks } from './sticky-tasks';

@Component({
  selector: 'app-area-sim',
  template: `
    <div class="sim">
      <svg viewBox="0 0 340 260" role="img" [attr.aria-label]="w() + ' çarpı ' + h() + ' dikdörtgen'">
        @for (i of cols; track i) { <line [attr.x1]="ox + i * u" [attr.y1]="oy" [attr.x2]="ox + i * u" [attr.y2]="oy + 12 * u" stroke="#e2e8f0" /> }
        @for (j of rows; track j) { <line [attr.x1]="ox" [attr.y1]="oy + j * u" [attr.x2]="ox + 12 * u" [attr.y2]="oy + j * u" stroke="#e2e8f0" /> }
        <rect [attr.x]="ox" [attr.y]="oy + (12 - h()) * u" [attr.width]="w() * u" [attr.height]="h() * u" fill="rgba(34,197,94,0.35)" stroke="#15803d" stroke-width="3" />
        <text [attr.x]="ox + (w() * u) / 2" [attr.y]="oy + 12 * u + 16" font-size="13" text-anchor="middle" font-weight="700">{{ w() }} birim</text>
        <text [attr.x]="ox + w() * u + 8" [attr.y]="oy + (12 - h() / 2) * u + 4" font-size="13" font-weight="700">{{ h() }} birim</text>
      </svg>
      <div class="panel">
        <div class="readout">Alan {{ area() }} <small>birimkare</small></div>
        <div class="readout">Çevre {{ perim() }} <small>birim</small></div>
        <label class="ctl">Genişlik: {{ w() }}
          <input type="range" min="1" max="12" [value]="w()" (input)="w.set(+$any($event.target).value)" />
        </label>
        <label class="ctl">Yükseklik: {{ h() }}
          <input type="range" min="1" max="12" [value]="h()" (input)="h.set(+$any($event.target).value)" />
        </label>
        <p class="hint">Alan = genişlik × yükseklik (içindeki kare sayısı). Çevre = 2 × (genişlik + yükseklik). Aynı alanlı dikdörtgenlerin çevresi farklı olabilir.</p>
        <ul class="tasks">
          @for (t of tasks; track t.text) { <li [class.done]="t.done()">{{ t.text }}</li> }
        </ul>
      </div>
    </div>
  `,
  styles: SIM_STYLES,
})
export class AreaSim {
  readonly u = 18;
  readonly ox = 20;
  readonly oy = 10;
  readonly cols = Array.from({ length: 13 }, (_, i) => i);
  readonly rows = this.cols;
  w = signal(4);
  h = signal(3);
  area = computed(() => rectArea(this.w(), this.h()));
  perim = computed(() => rectPerimeter(this.w(), this.h()));
  tasks = stickyTasks([
    { text: 'Alanı 24 birimkare olan bir dikdörtgen yap', test: () => this.area() === 24 },
    { text: 'Alanı 24 ama çevresi 20 olan dikdörtgeni bul', test: () => this.area() === 24 && this.perim() === 20 },
    { text: 'Çevresi 20 olan en büyük alanlı dikdörtgeni bul', test: () => this.perim() === 20 && this.area() === 25 },
    { text: 'Çevresi 20, alanı 9 olsun', test: () => this.perim() === 20 && this.area() === 9 },
  ]);
}
