import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AnalyticsService } from '../../../core/services/analytics';

/** KVKK: analitik çerezler yalnızca ziyaretçi "Kabul et" derse açılır. */
@Component({
  selector: 'app-consent-banner',
  imports: [RouterLink],
  template: `
    @if (analytics.consent() === null) {
      <div class="cb" role="region" aria-label="Çerez tercihi">
        <p>
          Siteyi geliştirmek için Google Analytics ile anonim kullanım istatistikleri toplamak
          istiyoruz. Bu çerezler yalnızca izin verirsen kullanılır; reklam çerezi kullanmıyoruz. <a routerLink="/cerez-politikasi">Çerez Politikası</a>
        </p>
        <div class="cb-actions">
          <button type="button" class="btn outline" (click)="analytics.setConsent('denied')">Reddet</button>
          <button type="button" class="btn primary" (click)="analytics.setConsent('granted')">Kabul et</button>
        </div>
      </div>
    }
  `,
  styles: `
    .cb {
      position: fixed; left: 16px; right: 16px; bottom: 16px; z-index: 900;
      max-width: 720px; margin: 0 auto; padding: 14px 16px;
      display: flex; gap: 14px; align-items: center; flex-wrap: wrap;
      background: #fff; color: #1e293b; border: 1px solid #e2e8f0; border-radius: 14px;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.18); font-size: 0.9rem; line-height: 1.45;
    }
    .cb p { margin: 0; flex: 1 1 320px; }
    .cb-actions { display: flex; gap: 8px; margin-left: auto; }
    .cb-actions .btn { white-space: nowrap; }
  `,
})
export class ConsentBanner {
  analytics = inject(AnalyticsService);
}
