export interface Env {
  ASSETS: Fetcher;
  FIREBASE_PROJECT_ID: string;
  APP_URL: string;
  PAYTR_TEST_MODE?: string;
  PAYTR_MERCHANT_ID?: string;
  PAYTR_MERCHANT_KEY?: string;
  PAYTR_MERCHANT_SALT?: string;
  /** Google service account key JSON (Firestore writes that rules forbid to clients). */
  FIREBASE_SERVICE_ACCOUNT?: string;
  /** Yönetim paneli adresi (Telegram bildirimindeki bağlantı). */
  ADMIN_URL?: string;
  /** Canlı destek: Cloudflare Turnstile gizli anahtarı (yoksa robot kontrolü atlanır). */
  TURNSTILE_SECRET?: string;
  /** Canlı destek: yeni mesajları Telegram'a bildirmek için (ikisi de girilirse). */
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  /** Canlı destek: IP başına dakikada 6 mesaj (wrangler.jsonc ratelimits). */
  SUPPORT_LIMITER?: RateLimit;
  /** Doğrulama e-postası (info@odivon.com): SMTP bilgileri. Port 465 = TLS, 587 = STARTTLS. */
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  /** Görünen gönderen; yoksa "Odivon <SMTP_USER>". */
  MAIL_FROM?: string;
  /** Kullanıcı başına dakikada 3 doğrulama e-postası. */
  EMAIL_LIMITER?: RateLimit;
}
