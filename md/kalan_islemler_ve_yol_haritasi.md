# OdivonSchool — Mevcut Durum & Kalan İşlemler Yol Haritası

Bu belge; OdivonSchool projesinin güncel mimarisini, tamamlanan ana bileşenleri ve yayın öncesi / sonraki operasyonel adımları özetler.

---

## Mevcut Durum Özeti

- **Canlı Site:** https://school.odivon.com (Cloudflare Workers static assets + `/api/*` Worker)
- **Yönetim Paneli:** https://adminschool.odivon.com (ayrı repo: `OdivonSchoolAdmin`, aynı Firebase projesi)
- **Firebase Projesi:** `odivonschool` (Authentication + Custom Claims destekli `firestore.rules`)
- **Soru Bankası:** 50 JSON dosyası, 443 tema, **13.809 çözümlü soru** (`node scripts/soru-bankasi.js --check --gaps`)
- **Tamamlanan Ana Alanlar:**
  - Öğrenci paneli, Günlük Hedef & **Günlük Görevler** (`DailyQuests`), test motoru, Yanlış Tespit Radarı (`/radar`), Akıllı Tekrar (`/tekrar`), Deneme Merkezi (`/deneme`), Okul Yazılısı (`/yazili`), LGS/YKS/KPSS sınavları.
  - **Düello 2.0** (Cloudflare Durable Objects + WebSocket Hibernation, **ELO puanı/rütbe** ve otomatik lig XP entegrasyonu), Misafir Kota Durable Object (`GuestQuota`).
  - **Yapay Zekâ Uçları (Cloudflare Worker, Blaze gerektirmez):** `/api/askOdi`, `/api/solvePhoto`, `/api/teacherAiQuestions`, `/api/summarizeBookPage`, `/api/teacherAssistant` (`cloudflare/src/ai.ts`).
  - 3D oyunlar & canlandırmalar (Three.js), Minik (okul öncesi), Sesli Okuma Koçu, **Çevrimdışı Önbellekli Defter Notları** (`OfflineCacheService`), Akıllı Kütüphane, dokunsal geri bildirim (`haptics.ts`).
  - 17 Akıllı Tahta sınıf aracı (`/araclar`), Öğretmen & Okul paneli (`/ogretmen`, `/okul`), Veli paneli (`/veli`).
  - PayTR ödeme akışı (`OdivonMainApi` üzerinden), canlı destek, Hostinger Mail API doğrulama e-postası, Android/Web bildirimleri, Capacitor 8 mobil kabuk (`mobile/`).

---

## Yayın & Operasyon İçin Kalan Konfigürasyon Adımları

### 1. Yapay Zekâyı Canlıya Açma (Blaze Gerekmez)
- **Yapılacak:**
  1. `cd cloudflare && npx wrangler secret put GEMINI_API_KEY` ile Gemini API anahtarını ekleyin.
  2. [src/environments/environment.production.ts](file:///c:/Users/dogan/Documents/Private/Project/OdivonSchool/src/environments/environment.production.ts) içinde `aiEnabled: true` yapıp deploy edin.

### 2. Canlı Destek Turnstile & Web Push (VAPID) Anahtarları
- **Mevcut Durum:** `src/environments/environment.production.ts` içinde `turnstileSiteKey` ve `vapidKey` boş.
- **Yapılacak:** Cloudflare Turnstile site/secret anahtarları ile Firebase Cloud Messaging VAPID anahtarı tanımlanmalı.

### 3. PayTR Canlı Moda Geçiş
- **Mevcut Durum:** PayTR modu `OdivonMainApi` tarafında `SCHOOL_PAYTR_MODE` değişkeni ile yönetilir.
- **Yapılacak:** Mağaza onayı tamamlandığında `OdivonMainApi`'de canlı moda geçilmeli.

### 4. Mobil Mağaza Yayın Hazırlığı (App Store / Google Play)
- **Yapılacak:** Mağaza içi abonelik satışı için Google Play Billing / Apple IAP (ör. RevenueCat) eklenmeli; mağaza ekran görüntüleri ve gizlilik formları tamamlanmalı.

### 5. İleri Aşama İyileştirmeler
- İlkokul 1–4 ve Ortaokul 5–7'de 15 sorunun altındaki temaların (`node scripts/soru-bankasi.js --gaps`) genişletilmesi.
- `worlds3d.ts`, `graphing-calc.ts` ve `lesson-world3d.ts` gibi büyük bileşenlerin alt modüllere bölünmesi.
