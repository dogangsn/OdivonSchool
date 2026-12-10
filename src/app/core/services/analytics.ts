import { Injectable, signal } from '@angular/core';

/** GA4 web stream "Odivon School" (school.odivon.com). The tag itself loads in index.html. */
export const GA_MEASUREMENT_ID = 'G-8H58NKW84Y';

/** Kept across "yeni sürüm" resets (app-version.ts PRESERVED_KEYS). */
export const CONSENT_STORAGE_KEY = 'odivon_cookie_consent_v1';

export type ConsentChoice = 'granted' | 'denied';

type Gtag = (...args: unknown[]) => void;

/**
 * Google Analytics with Consent Mode v2. index.html sets every storage to
 * "denied" before the tag loads, so until the visitor accepts the banner GA
 * only gets cookieless pings (no _ga cookie, KVKK: analitik çerez açık rıza
 * ister). Accepting grants analytics_storage only; ad storage stays denied.
 *
 * page_view is sent here on every route change (send_page_view is off in
 * index.html), after SeoService has set the page title.
 */
@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  /** null = the visitor has not answered the banner yet. */
  readonly consent = signal<ConsentChoice | null>(readConsent());

  private get gtag(): Gtag | null {
    const g = (window as unknown as { gtag?: Gtag }).gtag;
    return typeof g === 'function' ? g : null;
  }

  pageView(title: string) {
    this.gtag?.('event', 'page_view', {
      page_title: title,
      page_location: location.origin + location.pathname + safeSearch(location.search),
      page_path: location.pathname,
    });
  }

  event(name: string, params: Record<string, unknown> = {}) {
    this.gtag?.('event', name, params);
  }

  setConsent(choice: ConsentChoice) {
    this.consent.set(choice);
    try {
      localStorage.setItem(CONSENT_STORAGE_KEY, choice);
    } catch {}
    this.gtag?.('consent', 'update', { analytics_storage: choice });
  }
}

function readConsent(): ConsentChoice | null {
  try {
    const v = localStorage.getItem(CONSENT_STORAGE_KEY);
    return v === 'granted' || v === 'denied' ? v : null;
  } catch {
    return null;
  }
}

/** E-posta doğrulama / şifre sıfırlama kodları (oobCode) GA'ya gitmesin. */
const SECRET_PARAMS = ['oobCode', 'apiKey', 'token'];
function safeSearch(search: string): string {
  if (!search) return '';
  const params = new URLSearchParams(search);
  for (const key of SECRET_PARAMS) params.delete(key);
  const out = params.toString();
  return out ? `?${out}` : '';
}
