import { Component, computed, signal } from '@angular/core';
import { LIQUIDS, density, floatState } from '../../../core/simulations';
import { SIM_STYLES } from './svg-drag';
import { stickyTasks } from './sticky-tasks';

@Component({
  selector: 'app-density-sim',
  template: `
    <div class="sim">
      <svg viewBox="0 0 300 260" role="img" [attr.aria-label]="'Cisim ' + liquid().label + ' içinde ' + fs().state">
        <rect x="60" y="60" width="180" height="180" rx="8" fill="none" stroke="#94a3b8" stroke-width="3" />
        <rect x="62" [attr.y]="surface" width="176" [attr.height]="238 - surface" [attr.fill]="liquid().color" opacity="0.55" />
        <rect [attr.x]="150 - side() / 2" [attr.y]="blockY()" [attr.width]="side()" [attr.height]="side()" rx="4" fill="#78350f" stroke="#451a03" stroke-width="2" style="transition: y 0.6s ease" />
        <text x="150" [attr.y]="blockY() + side() / 2 + 4" font-size="10" fill="#fff" text-anchor="middle" font-weight="700">{{ d() }}</text>
        <text x="245" [attr.y]="surface + 14" font-size="11" fill="#0f172a">{{ liquid().label }} {{ liquid().density }}</text>
      </svg>
      <div class="panel">
        <div class="readout">{{ fs().state === 'yüzer' ? 'Yüzer' : fs().state === 'batar' ? 'Batar' : 'Askıda kalır' }}
          @if (fs().state === 'yüzer') { <small>%{{ (fs().submerged * 100).toFixed(0) }}'i sıvının içinde</small> }
        </div>
        <p>Yoğunluk = kütle ÷ hacim = {{ mass() }} ÷ {{ volume() }} = <b>{{ d() }} g/cm³</b></p>
        <label class="ctl">Kütle: {{ mass() }} g
          <input type="range" min="10" max="600" step="5" [value]="mass()" (input)="mass.set(+$any($event.target).value)" />
        </label>
        <label class="ctl">Hacim: {{ volume() }} cm³
          <input type="range" min="50" max="500" step="5" [value]="volume()" (input)="volume.set(+$any($event.target).value)" />
        </label>
        <label class="ctl">Sıvı
          <select (change)="liquidId.set($any($event.target).value)">
            @for (l of liquids; track l.id) { <option [value]="l.id" [selected]="l.id === liquidId()">{{ l.label }} ({{ l.density }} g/cm³)</option> }
          </select>
        </label>
        <p class="hint">Cismin yoğunluğu sıvınınkinden küçükse yüzer, büyükse batar, eşitse askıda kalır.</p>
        <ul class="tasks">
          @for (t of tasks; track t.text) { <li [class.done]="t.done()">{{ t.text }}</li> }
        </ul>
      </div>
    </div>
  `,
  styles: SIM_STYLES,
})
export class DensitySim {
  readonly liquids = LIQUIDS;
  readonly surface = 100;
  mass = signal(150);
  volume = signal(200);
  liquidId = signal('su');
  liquid = computed(() => LIQUIDS.find((l) => l.id === this.liquidId()) ?? LIQUIDS[1]);
  d = computed(() => density(this.mass(), this.volume()));
  fs = computed(() => floatState(this.d(), this.liquid().density));
  side = computed(() => Math.round(30 + (this.volume() / 500) * 50));
  blockY = computed(() => {
    const s = this.side();
    const f = this.fs();
    if (f.state === 'batar') return 238 - s;
    if (f.state === 'askıda') return (this.surface + 238) / 2 - s / 2;
    return this.surface - s * (1 - f.submerged);
  });
  tasks = stickyTasks([
    { text: 'Suda batan bir cisim yap', test: () => this.liquidId() === 'su' && this.fs().state === 'batar' },
    { text: 'Suda batan cismi balda yüzdür', test: () => this.liquidId() === 'bal' && this.fs().state === 'yüzer' && this.d() > 1 },
    { text: 'Suda askıda kalan bir cisim yap', test: () => this.liquidId() === 'su' && this.fs().state === 'askıda' },
    { text: 'Yarısı suyun içinde yüzen bir cisim yap', test: () => this.liquidId() === 'su' && this.d() === 0.5 },
  ]);
}
