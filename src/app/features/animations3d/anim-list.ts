import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ANIMATIONS_3D } from '../../core/animations3d';

/** /canlandirmalar — 3B canlandırmalar. */
@Component({
  selector: 'app-anim-list',
  imports: [RouterLink],
  template: `
    <div class="container anims">
      <header>
        <span class="badge">🧊 3B canlandırmalar</span>
        <h1>Çevir, yakınlaş, keşfet</h1>
        <p>Fen ve matematik konularını üç boyutlu modellerle incele. Fareyle ya da parmağınla sahneyi döndürebilir, nesnelere dokunarak bilgi alabilirsin.</p>
      </header>
      <div class="grid">
        @for (a of anims; track a.slug) {
          <a class="card anim-card" [routerLink]="['/canlandirma', a.slug]">
            <span class="emo">{{ a.emoji }}</span>
            <div>
              <h2>{{ a.title }}</h2>
              <small>{{ a.subject }} · {{ a.grades }}. sınıf</small>
              <p>{{ a.summary }}</p>
            </div>
          </a>
        }
      </div>
      <p class="more">2B etkileşimli deneyler için <a routerLink="/simulasyonlar">simülasyonlara</a> göz at.</p>
    </div>
  `,
  styles: `
    .anims { padding: 24px 16px 48px; }
    header h1 { margin: 6px 0; }
    header p { color: var(--text-muted, #64748b); margin: 0 0 20px; max-width: 720px; }
    .badge { font-size: 0.8rem; font-weight: 700; color: #4f46e5; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }
    .anim-card { display: flex; gap: 14px; padding: 16px; text-decoration: none; color: inherit; transition: transform 0.15s; }
    .anim-card:hover { transform: translateY(-2px); }
    .emo { font-size: 2.2rem; }
    h2 { margin: 0; font-size: 1.05rem; }
    small { color: #6366f1; font-weight: 700; }
    p { margin: 6px 0 0; font-size: 0.9rem; color: var(--text-muted, #64748b); }
    .more { margin-top: 18px; }
  `,
})
export class AnimList {
  readonly anims = ANIMATIONS_3D;
}
