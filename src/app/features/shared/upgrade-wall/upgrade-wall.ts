import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** "Bu özellik Pro/VIP'te" kartı: günlük sınır dolduğunda ya da ücretli özellikte. */
@Component({
  selector: 'app-upgrade-wall',
  imports: [RouterLink],
  template: `
    <div class="upgrade-wall card animate-fade-in" [class.compact]="compact()">
      <div class="icon">{{ icon() }}</div>
      <h2>{{ title() }}</h2>
      <p>{{ message() }}</p>
      <ul class="perks">
        @for (p of perks(); track p) {
          <li>✓ {{ p }}</li>
        }
      </ul>
      <div class="actions">
        <a routerLink="/fiyatlandirma" class="btn primary lg">{{ cta() }}</a>
        @if (backLink()) {
          <a [routerLink]="backLink()" class="btn outline lg">{{ backText() }}</a>
        }
      </div>
    </div>
  `,
  styles: `
    .upgrade-wall {
      max-width: 560px;
      margin: 48px auto;
      padding: 36px 28px;
      text-align: center;
      border: 2px solid var(--primary-light);
    }
    .upgrade-wall.compact { margin: 16px auto; padding: 24px 20px; }
    .icon { font-size: 44px; margin-bottom: 8px; }
    h2 { margin: 0 0 10px; font-size: 1.5rem; }
    p { color: var(--text-secondary, #64748b); line-height: 1.55; margin: 0 0 16px; }
    .perks { list-style: none; padding: 0; margin: 0 0 22px; display: grid; gap: 6px; text-align: left; justify-content: center; }
    .perks li { color: var(--text-primary, #0f172a); font-weight: 500; }
    .actions { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
  `,
})
export class UpgradeWall {
  title = input('Pro ile sınırsız çalış');
  message = input('');
  icon = input('🔒');
  cta = input("Paketleri İncele");
  perks = input<string[]>([
    'Sınırsız konu testi',
    'Sınırsız akıllı tekrar',
    'Veli paneli ve haftalık rapor',
  ]);
  backLink = input<string | null>('/panel');
  backText = input('Panele dön');
  compact = input(false);
}
