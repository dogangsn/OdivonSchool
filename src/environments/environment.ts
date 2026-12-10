export const environment = {
  production: false,
  firebase: {
    apiKey: 'AIzaSyBroZstYgFlpmg08UHQvnPCWLKAbPkv4qM',
    authDomain: 'odivonschool.firebaseapp.com',
    projectId: 'odivonschool',
    storageBucket: 'odivonschool.firebasestorage.app',
    messagingSenderId: '85105551551',
    appId: '1:85105551551:web:c2903923873dc75862be0a',
    measurementId: 'G-89SQT7XZDL',
  },
  /**
   * Web Push certificate (VAPID) public key: Firebase console → Project
   * settings → Cloud Messaging → Web Push certificates. Empty = browser
   * notifications are not configured (the profile page hides the switch).
   */
  vapidKey: '',
  /**
   * Yapay zekâ özellikleri (Odi, fotoğrafla çözüm, öğretmene soru üretme).
   * Cloud Functions (Blaze + GEMINI_API_KEY secret) deploy edilince true yapın.
   * false iken Odi düğmeleri gizlenir, sayfalar "yakında" der.
   */
  aiEnabled: false,
  /**
   * Akıllı Kütüphane: optional URL of the kitapPdf function
   * (functions/src/bookProxy.ts), used when MEB's server does not let the
   * browser read a PDF cross-site. Empty = only MEB's own links are tried.
   * Cloudflare Worker'da çalışır (cloudflare/src/bookProxy.ts).
   */
  libraryProxyUrl: '/api/kitapPdf',
  /**
   * Akıllı Kütüphane: MEB kitaplarının sayfa resimleri (WebP) bu sitede durur.
   * .github/workflows/kutuphane.yml PDF'leri MEB'den alıp buraya yükler.
   * Okuyucu kitabı önce buradan açar; yoksa MEB PDF'ine döner.
   */
  libraryPagesUrl: 'https://odivon-kitap.web.app',
  /**
   * Cloudflare Worker API'si (cloudflare/src): PayTR vb. eski Cloud Functions.
   * Göreli yol = sitenin kendi adresi (school.odivon.com/api/...).
   */
  apiUrl: '/api',
  /** Ayrı yönetim paneli (OdivonSchoolAdmin), yöneticilere üst menüde bağlantı olarak gösterilir. */
  /**
   * Canlı destek balonu: Cloudflare Turnstile site anahtarı (misafir robot kontrolü).
   * Boş = kontrol yok; Worker'da TURNSTILE_SECRET de boş bırakılmalı.
   */
  turnstileSiteKey: '',
  adminUrl: 'https://adminschool.odivon.com',
};
