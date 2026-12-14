# OdivonSchool — Mevcut Durum & Kalan İşlemler Yol Haritası

Bu belge; OdivonSchool projesinin güncel mimarisini, tamamlanan ana bileşenleri ve yayın öncesi / sonraki geliştirme adımlarını özetler.

---

## Mevcut Durum Özeti

- **Canlı Site:** https://school.odivon.com (Cloudflare Workers static assets + `/api/*` Worker)
- **Yönetim Paneli:** https://adminschool.odivon.com (ayrı repo: `OdivonSchoolAdmin`, aynı Firebase projesi)
- **Firebase Projesi:** `odivonschool` (Authentication, Firestore, `firestore.rules` 1.398 satır)
- **Soru Bankası:** 42 JSON dosyası, 343 tema, **3.554 çözümlü soru** (`node scripts/soru-bankasi.js --check` ile derleme öncesi doğrulanır)
- **Tamamlanan Ana Alanlar:**
  - Öğrenci paneli, test motoru, Yanlış Tespit Radarı (`/radar`), Akıllı Tekrar (`/tekrar`), Deneme Merkezi (`/deneme`), Okul Yazılısı (`/yazili`), LGS/YKS/KPSS sınavları, Düello.
  - 3D oyunlar & canlandırmalar (Three.js), Minik (okul öncesi), Sesli Okuma Koçu, Defter Notları, Akıllı Kütüphane (MEB PDF proxy + WebP sayfa sunumu).
  - 17 Akıllı Tahta sınıf aracı (`/araclar`), kapsamlı Öğretmen & Okul paneli (`/ogretmen`, `/okul`), Veli paneli (`/veli`).
  - PayTR iFrame ödeme akışı (`cloudflare/src/paytr.ts`), canlı destek (`cloudflare/src/support.ts`), Hostinger Mail API ile Odivon markalı doğrulama e-postası (`cloudflare/src/verifyEmail.ts`).
  - Capacitor 8 mobil kabuk (`mobile/`), mağaza kurallarına uygun `native-shell` tespiti.

---

## Yayın Öncesi & Öncelikli Kalan İşlemler

### 1. PayTR Canlı Moda Geçiş
- **Mevcut Durum:** `cloudflare/wrangler.jsonc` içinde `"PAYTR_TEST_MODE": "1"` ayarlı.
- **Yapılacak:** PayTR mağaza onayı ve test ödemeleri tamamlandığında `"PAYTR_TEST_MODE": "0"` yapılıp deploy edilmeli.

### 2. Canlı Destek Turnstile & Web Push (VAPID) Anahtarları
- **Mevcut Durum:** `src/environments/environment.production.ts` içinde `turnstileSiteKey` ve `vapidKey` boş.
- **Yapılacak:**
  - Misafir destek spam koruması için Cloudflare Turnstile site anahtarı (`environment.production.ts`) ve `TURNSTILE_SECRET` (Worker secret) tanımlanmalı.
  - Tarayıcı bildirimleri için Firebase Cloud Messaging VAPID anahtarı girilmeli.

### 3. Yapay Zekâ Özelliklerini Etkinleştirme (Blaze + Gemini)
- **Mevcut Durum:** `functions/src/aiTools.ts` hazır (`askOdi`, `solvePhoto`, `teacherAiQuestions`, `summarizeBookPage`, `teacherAssistant`), ancak `aiEnabled: false` ve `DEPLOY_FUNCTIONS` kapalı.
- **Yapılacak:** Firebase Blaze planı aktif edildiğinde `GEMINI_API_KEY` secret tanımlanmalı, GitHub repo variable `DEPLOY_FUNCTIONS=true` yapılmalı ve `environment.production.ts` içinde `aiEnabled: true` açılmalı.

### 4. Mobil Mağaza Yayın Hazırlığı (App Store / Google Play)
- **Mevcut Durum:** Capacitor 8 projesi (`mobile/`) hazır; uygulama içinde PayTR web ödemesi gizleniyor.
- **Yapılacak:** Mağaza içi abonelik satışı isteniyorsa Apple In-App Purchase / Google Play Billing entegrasyonu eklenmeli; uygulama ikonları, splash ekranları ve mağaza gizlilik formları tamamlanmalı.

### 5. Mimari & Performans İyileştirmeleri (Orta Vade)
- **Admin Custom Claims:** `firestore.rules` içindeki `isAdmin()` / `isTeacherOrAdmin()` kontrollerini `users/{uid}` okumasından çıkarıp Firebase Auth Custom Claims (`request.auth.token.admin`) yapısına taşımak (Firestore okuma maliyetini azaltır).
- **Büyük Dosyaların Modülerleştirilmesi:** `worlds3d.ts` (~2.085 satır), `graphing-calc.ts` (~1.289 satır) ve `lesson-world3d.ts` (~1.198 satır) dosyalarını alt modüllere ayırmak.
- **Çift Backend Temizliği:** Cloudflare Worker'a taşınan `paytr` ve `bookProxy` uçlarının `functions/src/index.ts` içindeki eski kopyalarını Blaze açılmadan önce kaldırmak veya tek kaynakta toplamak.
