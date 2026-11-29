import { Component, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { SIMULATIONS } from '../../core/simulations';
import { AngleSim } from './sims/angle-sim';
import { TriangleSim } from './sims/triangle-sim';
import { AreaSim } from './sims/area-sim';
import { MoonSim } from './sims/moon-sim';
import { CircuitSim } from './sims/circuit-sim';
import { DensitySim } from './sims/density-sim';

/** /simulasyon/:slug */
@Component({
  selector: 'app-sim-page',
  imports: [RouterLink, AngleSim, TriangleSim, AreaSim, MoonSim, CircuitSim, DensitySim],
  template: `
    <div class="container sim-page">
      <a routerLink="/simulasyonlar" class="back">← Tüm simülasyonlar</a>
      @if (sim(); as s) {
        <h1>{{ s.emoji }} {{ s.title }}</h1>
        <p class="meta">{{ s.subject }} · {{ s.grades }}. sınıf · <i>{{ s.outcome }}</i></p>
        <section class="card body">
          @switch (s.slug) {
            @case ('acilar') { <app-angle-sim /> }
            @case ('ucgen') { <app-triangle-sim /> }
            @case ('alan-cevre') { <app-area-sim /> }
            @case ('ayin-evreleri') { <app-moon-sim /> }
            @case ('elektrik-devresi') { <app-circuit-sim /> }
            @case ('yogunluk') { <app-density-sim /> }
          }
        </section>
        <div class="others">
          @for (o of others(); track o.slug) {
            <a class="btn sm outline" [routerLink]="['/simulasyon', o.slug]">{{ o.emoji }} {{ o.title }}</a>
          }
        </div>
      } @else {
        <p>Simülasyon bulunamadı.</p>
      }
    </div>
  `,
  styles: `
    .sim-page { padding: 20px 16px 48px; }
    .back { font-size: 0.9rem; }
    h1 { margin: 8px 0 4px; }
    .meta { color: var(--text-muted, #64748b); margin: 0 0 14px; }
    .body { padding: 16px; }
    .others { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
  `,
})
export class SimPage {
  private slug = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('slug') ?? '')), { initialValue: '' });
  sim = computed(() => SIMULATIONS.find((s) => s.slug === this.slug()) ?? null);
  others = computed(() => SIMULATIONS.filter((s) => s.slug !== this.slug()));
}
