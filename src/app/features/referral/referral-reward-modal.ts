import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ReferralService } from '../../core/services/referral';

/** Davet linkiyle gelen yeni üyeye ödülünü bir kez gösterir. */
@Component({
  selector: 'app-referral-reward-modal',
  template: `
    @if (referral.reward(); as r) {
      <div class="rr-backdrop" role="dialog" aria-modal="true" aria-labelledby="rr-title">
        <div class="rr-card">
          <div class="rr-icon" aria-hidden="true">🎁</div>
          <h2 id="rr-title">Davet ödülün geldi!</h2>
          <p>
            {{ r.inviterName || 'Arkadaşın' }} seni Odivon'a davet etti. Hoş geldin hediyen hesabına eklendi:
          </p>
          <ul class="rr-list">
            <li><strong>+{{ r.xp }} XP</strong></li>
            @if (r.proDays) { <li><strong>{{ r.proDays }} gün Pro</strong> (sınırsız test ve tekrar)</li> }
          </ul>
          <p class="rr-muted">Sen de arkadaşlarını davet et, her yeni üye için XP ve Pro günleri kazan.</p>
          <div class="rr-actions">
            <button class="btn outline" type="button" (click)="go('/davet')">Ben de davet edeyim</button>
            <button class="btn primary" type="button" (click)="referral.reward.set(null)">Harika!</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .rr-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(15, 23, 42, 0.55); }
    .rr-card { width: 100%; max-width: 420px; background: #fff; color: #1e293b; border-radius: 18px; padding: 24px; text-align: center; box-shadow: 0 20px 50px rgba(15, 23, 42, 0.3); }
    .rr-icon { font-size: 2.8rem; }
    h2 { margin: 6px 0 8px; font-size: 1.3rem; }
    p { margin: 0 0 12px; color: #475569; line-height: 1.5; }
    .rr-list { list-style: none; padding: 0; margin: 0 0 12px; display: grid; gap: 6px; }
    .rr-list li { background: #f1f5f9; border-radius: 10px; padding: 8px; }
    .rr-muted { font-size: 0.88rem; }
    .rr-actions { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
  `,
})
export class ReferralRewardModal {
  referral = inject(ReferralService);
  private router = inject(Router);

  go(path: string) {
    this.referral.reward.set(null);
    this.router.navigateByUrl(path);
  }
}
