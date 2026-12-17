# OdivonSchool → Cloudflare Workers

Tek bir Worker (`odivon-school`) hem siteyi hem küçük API'yi sunar:

| Yol | Ne yapar | Eskiden |
| --- | --- | --- |
| `/*` | Angular build'i (`dist/odivon-school/browser`), SPA yönlendirmesi, `public/_headers` | Firebase Hosting |
| `POST /api/paytrStart` | PayTR iframe token'ı (callable protokolü) | Cloud Function `paytrStart` |
| `POST /api/paytrResult` | MainApi'nin ilettiği PayTR sonucu | Cloud Function `paytrCallback` |
| `GET /api/kitapPdf?url=` | MEB PDF CORS vekili | Cloud Function `kitapPdf` |
| `GET /api/health` | `ok` döner | – |

Firebase Auth ve Firestore Spark planda kalır. Worker, kullanıcının ID token'ını
Google anahtarlarıyla doğrular; Firestore'a servis hesabıyla REST üzerinden yazar.
Statik dosya istekleri Worker kodunu çalıştırmaz (ücretsiz ve sınırsız).

## Bir kerelik kurulum

1. **Cloudflare API token**: dash.cloudflare.com → sağ üst profil → API Tokens →
   Create Token → "Edit Cloudflare Workers" şablonu → hesap ve `odivon.com` bölgesi.
2. **Account ID**: Workers & Pages sayfasının sağ tarafında.
3. **GitHub secret'ları** (OdivonSchool ve OdivonSchoolAdmin, Settings → Secrets and
   variables → Actions): `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
   Sonraki master push'u siteyi `odivon-school.<hesap>.workers.dev` adresine yayınlar.
4. **Alan adı**: `odivon.com` Cloudflare'de olmalı (nameserver'lar Cloudflare'e
   yönlendirilir; MX/TXT kayıtları içe aktarılırken korunur). Sonra Worker →
   Settings → Domains & Routes → Add Custom Domain → `school.odivon.com`
   (admin paneli: `adminschool.odivon.com`). İkisi de artık `wrangler.jsonc` `routes` ile bağlı.
5. **Firebase Auth yetkili alanlar**: Firebase konsolu → Authentication → Settings →
   Authorized domains → `school.odivon.com` zaten var; workers.dev adresiyle
   denemek için onu da ekleyin.
6. Firebase Hosting artık kullanılmıyor (2026-12-05); yalnızca kütüphane sayfa
   resimleri sitesi `odivon-kitap` orada duruyor.

## Ödeme (PayTR): mağaza OdivonMainApi'de

PayTR anahtarları ve TEST/CANLI modu yalnızca OdivonMainApi'de (mainapi.odivon.com) durur.
`/api/paytrStart` fiyatı ve `payments/{oid}` kaydını burada yapar, iframe token'ını
MainApi'den (`POST /api/v1/school-payments/paytr-token`) alır. PayTR bildirimi MainApi'ye
gelir (`/api/v1/payments/callback/paytr`); MainApi hash'i doğrular ve School siparişlerini
(`OS…` merchant_oid) `https://school.odivon.com/api/paytrResult` adresine iletir.

Worker → Settings → Variables and Secrets (veya `npx wrangler secret put AD`):

- `MAINAPI_SCHOOL_KEY`: MainApi'deki `SCHOOL_PAYMENT_KEY` secret'ı ile aynı, en az 32 karakter.
- `FIREBASE_SERVICE_ACCOUNT`: Google Cloud konsolu → IAM → Service Accounts →
  odivonschool projesinde "Cloud Datastore User" rolü olan bir hesap → Keys → JSON
  anahtarı; dosyanın tamamı secret değeri olur.

Canlıya geçiş MainApi `wrangler.jsonc` içinde `SCHOOL_PAYTR_MODE: "live"`.

## Canlı destek (sohbet balonu)

`/api/destekMesaj` sitedeki balondan gelen mesajları `supportChats` koleksiyonuna yazar
(`src/support.ts`); yönetim paneli (OdivonSchoolAdmin → Canlı Destek) canlı dinleyip cevaplar.
`FIREBASE_SERVICE_ACCOUNT` yeterlidir; aşağıdakiler isteğe bağlıdır:

- **Robot kontrolü (Turnstile):** Cloudflare panel → Turnstile → Add widget (alan adı
  `school.odivon.com`, mod "Managed"). Site anahtarını `src/environments/environment*.ts`
  içindeki `turnstileSiteKey`'e yazın, gizli anahtarı secret olarak ekleyin:
  `npx wrangler secret put TURNSTILE_SECRET`. İkisi birlikte girilmeli; ikisi de boşsa kontrol atlanır.
- **Telegram bildirimi (panel kapalıyken):** @BotFather ile bot açın, bota bir mesaj yazın,
  `https://api.telegram.org/bot<TOKEN>/getUpdates` adresinden `chat.id` değerini alın, sonra
  `npx wrangler secret put TELEGRAM_BOT_TOKEN` ve `npx wrangler secret put TELEGRAM_CHAT_ID`.
- **Hız sınırı:** `wrangler.jsonc` → `ratelimits` (IP başına dakikada 6 mesaj).

## Doğrulama e-postası (info@odivon.com, Odivon tasarımı)

`/api/dogrulamaMaili` Türkçe, markalı HTML doğrulama e-postasını **Hostinger Mail API**
ile yollar; bağlantı `https://school.odivon.com/hesap-islem` sayfasına gelir.
SMTP kullanılamaz: `smtp.hostinger.com` Cloudflare adresine çözülür ve Workers
Cloudflare IP'lerine TCP soketi açamaz ("Stream was cancelled"). OdivonMainApi de bu API'yi kullanır.

Secret'lar (Worker → Settings → Variables and Secrets, tür **Secret**):

- `HOSTINGER_MAIL_API_TOKEN`: Hostinger → Agentic Mail → API, "Selected mailboxes: info@odivon.com"
- `HOSTINGER_MAILBOX_RESOURCE_ID` (isteğe bağlı): yoksa Worker token ile `GET /api/v1/me` çağırıp info@odivon.com kutusunu kendisi bulur

MainApi'deki değerlerin aynısı kullanılabilir. Görünen ad `MAIL_FROM_NAME` (wrangler.jsonc, "Odivon").
Secret'lar yoksa uygulama Firebase'in kendi (Türkçe) e-postasına geri düşer.
Bağlantı `FIREBASE_SERVICE_ACCOUNT` ile Identity Toolkit'ten üretilir. Kullanıcı başına dakikada 3 e-posta (`EMAIL_LIMITER`).

## Geliştirme

```
npm ci
npm test            # ID token + PayTR akışı (fetch taklitli)
npx wrangler dev    # önce kökte npm run build
```

Kapsam dışı (Firebase'e bağlı, Blaze ister): push bildirimleri, Trigger Email,
yapay zekâ fonksiyonları (sonraki adım: aynı callable protokolüyle Worker'a taşınabilir),
kütüphane sayfa resimleri sitesi (`odivon-kitap`, Firebase Hosting'de kalıyor).
