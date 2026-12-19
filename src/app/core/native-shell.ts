/**
 * Whether the site runs inside the App Store / Google Play shell (mobile/,
 * Capacitor adds "OdivonApp" to the user agent) or a Play Store TWA
 * (first page opened with an android-app:// referrer). Store rules require
 * digital subscriptions bought inside an app to use the store's own billing,
 * so the shell hides web checkout.
 */
const KEY = 'odivon_native_shell';

export function detectNativeShell(ua: string, referrer: string, remembered: boolean): boolean {
  return remembered || /OdivonApp/i.test(ua) || referrer.startsWith('android-app://');
}

export function isNativeShell(): boolean {
  if (typeof window === 'undefined') return false;
  let remembered = false;
  try {
    remembered = sessionStorage.getItem(KEY) === '1';
  } catch {}
  const yes = detectNativeShell(navigator.userAgent, document.referrer || '', remembered);
  if (yes && !remembered) {
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {}
  }
  return yes;
}

/**
 * React Native uygulamasının WebView'ı ("OdivonMobile"): uygulamanın kendi
 * başlığı ve sekmeleri olduğu için sitenin başlığı ve alt bilgisi gizlenir.
 */
export function isEmbeddedApp(ua: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  return /OdivonMobile/i.test(ua);
}
