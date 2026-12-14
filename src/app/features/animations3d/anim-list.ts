import { Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ANIMATIONS_3D } from '../../core/animations3d';

/** /canlandirmalar — 3B canlandırmalar galerisi. */
@Component({
  selector: 'app-anim-list',
  imports: [RouterLink],
  template: `
    <div class="container anims">
      <header class="hero-3d">
        <span class="badge">✨ Etkileşimli 3B Stüdyo</span>
        <h1>Çevir, Yakınlaş, Bilimi 3 Boyutta Keşfet</h1>
        <p>Fen ve matematik konularını gerçek zamanlı 3B modellerle incele. Sürükleyerek döndür, parametrelere dokun, canlı değişimi izle.</p>
        <div class="filters">
          <button type="button" [class.active]="filter() === 'all'" (click)="filter.set('all')">Tümü ({{ anims.length }})</button>
          <button type="button" [class.active]="filter() === 'Fen Bilimleri'" (click)="filter.set('Fen Bilimleri')">Fen Bilimleri</button>
          <button type="button" [class.active]="filter() === 'Matematik'" (click)="filter.set('Matematik')">Matematik</button>
        </div>
      </header>

      <div class="grid">
        @for (a of filtered(); track a.slug) {
          <a class="anim-card" [routerLink]="['/canlandirma', a.slug]">
            <div class="card-top">
              <span class="emo">{{ a.emoji }}</span>
              <span class="sub-tag">{{ a.subject }} · {{ a.grades }}. sınıf</span>
            </div>
            <h2>{{ a.title }}</h2>
            <p>{{ a.summary }}</p>
            <span class="cta">3B Sahneyi Aç →</span>
          </a>
        }
      </div>
      <p class="more">2B etkileşimli deneyler için <a routerLink="/simulasyonlar">simülasyonlara</a> göz at.</p>
    </div>
  `,
  styles: `
    .anims { padding: 24px 16px 56px; max-width: 1120px; margin: 0 auto; }
    .hero-3d {
      background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 55%, #312e81 100%);
      color: #f8fafc;
      border-radius: 24px;
      padding: 32px 24px;
      margin-bottom: 24px;
      box-shadow: 0 12px 32px rgba(30, 27, 75, 0.22);
    }
    .badge {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 999px;
      background: rgba(129, 140, 248, 0.22);
      border: 1px solid rgba(165, 180, 252, 0.35);
      color: #c7d2fe;
      font-size: 0.8rem;
      font-weight: 700;
    }
    .hero-3d h1 { margin: 10px 0 8px; font-size: clamp(24px, 4vw, 34px); color: #fff; }
    .hero-3d p { color: #cbd5e1; margin: 0 0 18px; max-width: 680px; line-height: 1.55; }
    .filters { display: flex; gap: 8px; flex-wrap: wrap; }
    .filters button {
      border: 1px solid rgba(255,255,255,0.2);
      background: rgba(255,255,255,0.08);
      color: #e2e8f0;
      padding: 7px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    .filters button.active { background: #fff; color: #1e1b4b; border-color: #fff; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }
    .anim-card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 20px;
      border-radius: 18px;
      background: #fff;
      border: 1px solid #e2e8f0;
      text-decoration: none;
      color: inherit;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .anim-card:hover {
      transform: translateY(-4px);
      border-color: #818cf8;
      box-shadow: 0 12px 24px rgba(79, 70, 229, 0.14);
    }
    .card-top { display: flex; justify-content: space-between; align-items: center; }
    .emo { font-size: 2.1rem; }
    .sub-tag { font-size: 11.5px; font-weight: 700; color: #4338ca; background: #eef2ff; padding: 3px 10px; border-radius: 999px; }
    h2 { margin: 4px 0 0; font-size: 1.1rem; color: #0f172a; }
    .anim-card p { margin: 0; font-size: 0.9rem; color: #64748b; line-height: 1.5; flex: 1; }
    .cta { margin-top: 6px; font-size: 13px; font-weight: 700; color: #4f46e5; }
    .more { margin-top: 22px; text-align: center; color: #64748b; }
  `,
})
export class AnimList {
  readonly anims = ANIMATIONS_3D;
  filter = signal<'all' | 'Fen Bilimleri' | 'Matematik'>('all');
  filtered = computed(() => {
    const f = this.filter();
    return f === 'all' ? this.anims : this.anims.filter((a) => a.subject === f);
  });
}
