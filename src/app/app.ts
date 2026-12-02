import { environment } from '../environments/environment';
import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { AuthService } from './core/services/auth';
import { GuestQuotaService } from './core/services/guest-quota';
import { NotificationBell } from './features/shared/notification-bell/notification-bell';
import { UpdateModal } from './features/shared/update-modal/update-modal';
import { GradePromotionModal } from './features/shared/grade-promotion/grade-promotion-modal';
import { ConsentBanner } from './features/shared/consent-banner/consent-banner';
import { InstallBanner } from './features/shared/install-banner/install-banner';
import { OdiChat } from './features/shared/odi-chat/odi-chat';
import { A11yMenu } from './features/shared/a11y/a11y-panel';
import { Avatar } from './features/shared/avatar/avatar';
import { AppVersionService } from './core/services/app-version';
import { isStudent, canPlayGames, roleLabel } from './models/user';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NotificationBell, UpdateModal, GradePromotionModal, ConsentBanner, InstallBanner, OdiChat, Avatar, A11yMenu],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private auth = inject(AuthService);
  private router = inject(Router);
  guestQuota = inject(GuestQuotaService);
  appVersion = inject(AppVersionService).version;

  appUser = toSignal(this.auth.appUser$, { initialValue: null });
  showBell = computed(() => isStudent(this.appUser()));
  showGames = computed(() => canPlayGames(this.appUser()));
  readonly roleLabel = roleLabel;
  readonly adminUrl = environment.adminUrl;
  readonly aiEnabled = environment.aiEnabled;

  /** An admin can suspend an account from the admin console; admins themselves are never locked out. */
  suspended = computed(() => {
    const u = this.appUser();
    return !!u?.suspended && u.role !== 'admin';
  });

  /** Phone/tablet menu (the nav collapses behind a button under 1200px). */
  menuOpen = signal(false);

  constructor() {
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.menuOpen.set(false));
  }

  toggleMenu() {
    this.menuOpen.update((v) => !v);
  }

  closeMenu() {
    this.menuOpen.set(false);
  }

  async logout() {
    await this.auth.logout();
    this.router.navigate(['/giris']);
  }
}
