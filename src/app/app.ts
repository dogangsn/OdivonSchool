import { isEmbeddedApp } from './core/native-shell';
import { environment } from '../environments/environment';
import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from './core/services/auth';
import { GuestQuotaService } from './core/services/guest-quota';
import { UpdateModal } from './features/shared/update-modal/update-modal';
import { GradePromotionModal } from './features/shared/grade-promotion/grade-promotion-modal';
import { ConsentBanner } from './features/shared/consent-banner/consent-banner';
import { InstallBanner } from './features/shared/install-banner/install-banner';
import { OdiChat } from './features/shared/odi-chat/odi-chat';
import { SupportChat } from './features/shared/support-chat/support-chat';
import { DuelInviteToast } from './features/duel-live/duel-invite-toast/duel-invite-toast';
import { SiteHeader } from './features/shared/site-header/site-header';
import { AppVersionService } from './core/services/app-version';
import { OfflineCacheService } from './core/services/offline-cache';
import { ReferralService } from './core/services/referral';
import { captureInviteFromUrl } from './core/referral';
import { ReferralRewardModal } from './features/referral/referral-reward-modal';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, SiteHeader, UpdateModal, GradePromotionModal, ConsentBanner, InstallBanner, OdiChat, SupportChat, DuelInviteToast, ReferralRewardModal],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private auth = inject(AuthService);
  private router = inject(Router);
  guestQuota = inject(GuestQuotaService);
  offline = inject(OfflineCacheService);
  appVersion = inject(AppVersionService).version;

  appUser = toSignal(this.auth.appUser$, { initialValue: null });

  constructor() {
    // Davet linki (?davet=KOD) hangi sayfaya gelirse gelsin hatırlanır.
    captureInviteFromUrl(globalThis.location?.search ?? '');
    // Mobil uygulamanın içinde sitenin kendi başlığı/alt bilgisi gizlenir (styles.scss html.in-app).
    if (typeof document !== 'undefined' && isEmbeddedApp()) document.documentElement.classList.add('in-app');
    // Davetle gelen kişinin ödülünü e-postası doğrulanınca ister.
    inject(ReferralService);
  }
  readonly aiEnabled = environment.aiEnabled;

  /** An admin can suspend an account from the admin console; admins themselves are never locked out. */
  suspended = computed(() => {
    const u = this.appUser();
    return !!u?.suspended && u.role !== 'admin';
  });

  async logout() {
    await this.auth.logout();
    this.router.navigate(['/giris']);
  }
}
