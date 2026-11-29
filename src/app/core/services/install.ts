import { Injectable, signal } from '@angular/core';
import { BUILD_ID } from '../../../environments/build-version';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'odivon_install_dismissed_v1';
const DISMISS_DAYS = 14;

/** PWA: registers /sw.js and offers "Ana ekrana ekle". */
@Injectable({ providedIn: 'root' })
export class InstallService {
  private deferred: BeforeInstallPromptEvent | null = null;
  /** Chrome/Edge/Android: the browser's own install dialog is available. */
  readonly canPrompt = signal(false);
  readonly installed = signal(false);
  readonly isIos = signal(false);
  readonly dismissed = signal(false);

  init(): void {
    if (typeof window === 'undefined') return;
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;
    this.installed.set(!!standalone);
    this.isIos.set(/iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent));
    this.dismissed.set(this.wasDismissed());

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferred = e as BeforeInstallPromptEvent;
      this.canPrompt.set(true);
    });
    window.addEventListener('appinstalled', () => {
      this.installed.set(true);
      this.canPrompt.set(false);
    });

    // Dev builds skip the worker so `ng serve` never serves stale bundles.
    if ('serviceWorker' in navigator && BUILD_ID !== 'dev') {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => console.warn('[PWA] sw failed', err));
      });
    }
  }

  async prompt(): Promise<boolean> {
    if (!this.deferred) return false;
    await this.deferred.prompt();
    const choice = await this.deferred.userChoice;
    this.deferred = null;
    this.canPrompt.set(false);
    return choice.outcome === 'accepted';
  }

  dismiss(): void {
    this.dismissed.set(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* storage blocked */
    }
  }

  private wasDismissed(): boolean {
    try {
      const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
      return !!at && Date.now() - at < DISMISS_DAYS * 86_400_000;
    } catch {
      return false;
    }
  }
}
