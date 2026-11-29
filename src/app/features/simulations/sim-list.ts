import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SIMULATIONS } from '../../core/simulations';

/** /simulasyonlar — etkileşimli fen ve geometri simülasyonları. */
@Component({
  selector: 'app-sim-list',
  imports: [RouterLink],
  template: `
    <div class="container sims">
      <header>
        <span class="badge">🧪 Etkileşimli simülasyonlar</span>
        <h1>Dokun, sürükle, keşfet</h1>
        <p>5-8. sınıf matematik ve fen konularını deneyerek öğren. Her simülasyonda küçük görevler var.</p>
      </header>
      <div class="grid">
        @for (s of sims; track s.slug) {
          <a class="card sim-card" [routerLink]="['/simulasyon', s.slug]">
            <span class="emo">{{ s.emoji }}</span>
            <div>
              <h2>{{ s.title }}</h2>
              <small>{{ s.subject }} · {{ s.grades }}. sınıf</small>
              <p>{{ s.summary }}</p>
            </div>
          </a>
        }
      </div>
    </div>
  `,
  styles: `
    .sims { padding: 24px 16px 48px; }
    header h1 { margin: 6px 0; }
    header p { color: var(--text-muted, #64748b); margin: 0 0 20px; }
    .badge { font-size: 0.8rem; font-weight: 700; color: #4f46e5; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }
    .sim-card { display: flex; gap: 14px; padding: 16px; text-decoration: none; color: inherit; transition: transform 0.15s; }
    .sim-card:hover { transform: translateY(-2px); }
    .emo { font-size: 2.2rem; }
    h2 { margin: 0; font-size: 1.05rem; }
    small { color: #6366f1; font-weight: 700; }
    p { margin: 6px 0 0; font-size: 0.9rem; color: var(--text-muted, #64748b); }
  `,
})
export class SimList {
  readonly sims = SIMULATIONS;
}
