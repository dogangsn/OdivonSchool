export interface Env {
  ASSETS: Fetcher;
  /** Düello 2.0: oda kodu başına bir Durable Object (src/duel/room.ts). */
  DUEL_ROOM: DurableObjectNamespace;
  /** Misafir test hakkı: IP (önek) başına bir sayaç (src/guestQuota.ts). */
  GUEST_QUOTA: DurableObjectNamespace;
  /** Teneffüs Oyunları: genel eşleştirme lobisi ve oda motoru. */
  TENEFFUS_LOBBY: DurableObjectNamespace;
  TENEFFUS_ROOM: DurableObjectNamespace;
  /** "true" yapıldığında misafir girişi kapanır, yalnızca Firebase üyeleri oynayabilir. */
  TENEFFUS_REQUIRE_AUTH?: string;
  /** Teneffüs Oyunları hız sınırı. */
  TENEFFUS_LIMITER?: RateLimit;
  FIREBASE_PROJECT_ID: string;
  APP_URL: string;
  /** OdivonMainApi (PayTR mağazası orada); varsayılan https://mainapi.odivon.com. */
  MAINAPI_URL?: string;
  /** MainApi'nin SCHOOL_PAYMENT_KEY secret'ı ile aynı (32+ karakter). */
  MAINAPI_SCHOOL_KEY?: string;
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
  /** Doğrulama e-postası (info@odivon.com): Hostinger Mail API (Workers SMTP'ye bağlanamaz). */
  HOSTINGER_MAIL_API_TOKEN?: string;
  /** İsteğe bağlı: yoksa token'dan bulunur. */
  HOSTINGER_MAILBOX_RESOURCE_ID?: string;
  /** Gönderen kutu; varsayılan info@odivon.com. */
  MAIL_FROM_ADDRESS?: string;
  /** Gelen kutusunda görünen ad; varsayılan "Odivon". */
  MAIL_FROM_NAME?: string;
  /** Kullanıcı başına dakikada 3 doğrulama e-postası. */
  EMAIL_LIMITER?: RateLimit;
  /** Öğretmen başına dakikada 30 şifre sıfırlama / veli e-postası. */
  TEACHER_LIMITER?: RateLimit;
  /** /api/bildirimTetikle: dakikada 10 (herkese açık uç; yalnız bekleyenleri işler). */
  PUSH_LIMITER?: RateLimit;
  /** Yapay zekâ uçları (/api/askOdi, solvePhoto, vb.): kullanıcı başına dakikada 20. */
  AI_LIMITER?: RateLimit;
  /** Google Gemini API anahtarı (wrangler secret put GEMINI_API_KEY). */
  GEMINI_API_KEY?: string;
  /** İsteğe bağlı Gemini model adı; varsayılan gemini-2.5-flash. */
  GEMINI_MODEL?: string;
}
