# OdivonSchool

Angular 20 + Firebase + Cloudflare Workers tabanlı; Okul Öncesi, İlkokul, Ortaokul, Lise, LGS, YKS ve KPSS kapsayan kapsamlı eğitim, test, oyunlaştırma ve öğretmen çalışma platformu.

- **Canlı Site:** https://school.odivon.com
- **Yönetim Paneli (ayrı repo — `OdivonSchoolAdmin`):** https://adminschool.odivon.com
- **Detaylı İşlemler & Operasyon Rehberi:** [md/proje_islemleri_rehberi.md](md/proje_islemleri_rehberi.md)
- **Kalan İşlemler & Yol Haritası:** [md/kalan_islemler_ve_yol_haritasi.md](md/kalan_islemler_ve_yol_haritasi.md)

## Mimari Genel Bakış

- **Frontend (`src/`):** Angular 20 standalone bileşenler, lazy-loaded rotalar (`src/app/app.routes.ts`), Signals, Three.js (3D oyun ve canlandırmalar), `pdfjs-dist` (Akıllı Kütüphane).
- **Cloudflare Worker (`cloudflare/`):**
  - Angular üretim çıktısını (`dist/odivon-school/browser`) SPA fallback ile sunar (`school.odivon.com`).
  - `/api/*` uç noktalarını çalıştırır: `paytrStart`/`paytrResult`, `kitapPdf` (MEB CORS proxy), `destekMesaj` (canlı destek), `dogrulamaMaili` (Hostinger Mail API), `duelCreate`/`duel/ws` (Düello 2.0 Durable Object + ELO), `misafirHak` (GuestQuota Durable Object), `mobilOturum`, `bildirimTetikle`, yapay zekâ uçları (`askOdi`, `solvePhoto`, `teacherAiQuestions`, `summarizeBookPage`, `teacherAssistant`) ve `health`.
- **Firebase (`firestore.rules`, `firestore.indexes.json`, `functions/`):**
  - Authentication (E-posta/Şifre + Custom Claims destekli rol kontrolü) ve Firestore veritabanı.
  - `functions/`: Zamanlanmış e-posta özetleri ve admin/rol yardımcı görevleri.
- **Mobil Kabuk (`mobile/`):** Capacitor 8 (`com.odivon.school`) Android ve iOS mağaza kabuğu; `native-shell` tespiti, dokunsal geri bildirim (`haptics.ts`) ve çevrimdışı Defter Notları önbelleği (`OfflineCacheService`).
- **Soru Bankası ve İçerik Pipeline (`scripts/`):**
  - `scripts/soru-bankasi/`: 50 dosya, 443 tema, **13.809 çözümlü soru** (`node scripts/soru-bankasi.js --check --gaps`).
  - `scripts/build-defter.js`, `scripts/build-sitemap.js`, `scripts/write-version.js`: Build öncesi otomatik çalışır.

## Başlıca Modüller

- **Öğrenci:** Dashboard (`/panel`), kategori & test çözme (`/kategoriler`, `/test/:categoryId`), Yanlış Tespit Radarı (`/radar`), Akıllı Tekrar (`/tekrar`), Deneme Merkezi & Haftalık Deneme (`/deneme`), Okul Yazılısı (`/yazili`), LGS/YKS/KPSS sınav simülasyonu (`/lgs`, `/yks`, `/kpss`), çalışma programı (`/program`), 1'e 1 düello (`/duello/yeni`).
- **Oyunlar & 3D:** Hız Turu, Bilgi Yarışması, Eşleştir, Doğru/Yanlış, Sınıflandır, Saat, Sayı Doğrusu, Kesir Pizzası, Dikkat Radarı, Dinle-Uygula, Kahraman Evi ve Macera Adası (`/oyunlar`), Okul Öncesi Minik (`/minik`), 3D Canlandırmalar (`/canlandirmalar`) ve Simülasyonlar (`/simulasyonlar`).
- **Okuma & İçerik:** Defter Notları (`/defter-notlari`), Akıllı Kütüphane (`/kutuphane`), Sesli Okuma Koçu (`/okuma`), Okuma Kurdu (`/okuma-kurdu`).
- **Akıllı Tahta Sınıf Araçları (`/araclar`):** Şans çarkı, geri sayım, grup oluşturucu, ses ölçer, beyaz tahta, oturma planı, grafik hesap makinesi, işlem kâğıdı vb. 17 araç.
- **Öğretmen & Okul (`/ogretmen`, `/okul`):** Sınıf ve ödev yönetimi, soru bankası, yazılı/sınav hazırlama, optik form okuma (OMR), cevap kartı tarama, sunum/canlı yarışma, karne görüşleri, rubrikler, ders programı, evrak paketi.
- **Veli (`/veli`):** Tek kullanımlık 6 haneli davet koduyla öğrenciye salt-okunur bağlanma ve ilerleme takibi.

## Yerel Kurulum ve Komutlar

```bash
# Kök (Angular) bağımlılıkları
npm ci
npm start        # Geliştirme sunucusu (http://localhost:4200)
npm run build    # Üretim derlemesi + sürüm/defter/sitemap/soru-bankası kontrolleri
npx ng test --watch=false --browsers=ChromeHeadless

# Cloudflare Worker
cd cloudflare
npm ci
npx tsc --noEmit
npm test

# Firebase Cloud Functions
cd functions
npm ci
npx tsc --noEmit
```

## CI/CD

Her `master` push'unda [.github/workflows/ci.yml](.github/workflows/ci.yml) sırasıyla:
1. Web build + birim testleri, Functions `tsc`, Worker `tsc` + testlerini çalıştırır.
2. Başarılı olursa site + `/api/*` Worker'ını Cloudflare'e (`wrangler deploy`), `firestore.rules` ve `firestore.indexes.json` dosyalarını GitHub OIDC ile Firebase'e yayınlar.
