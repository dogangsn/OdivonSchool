# Bildirimler: canlıya alma rehberi

Bu klasördeki iki zamanlanmış fonksiyon ve web uygulamasındaki bildirim
ayarları **hazır**, ama Firebase projesi Blaze (kullandıkça öde) planına
geçmeden çalışmaz. O güne kadar site normal çalışır; Profil sayfasındaki
"Tarayıcı bildirimleri" anahtarı gizlidir ve "henüz hazırlanıyor" notu görünür.

## Ne yapıyorlar?

| Fonksiyon | Ne zaman | Ne yapar |
|---|---|---|
| `dailyDigest` | Her gün 18:00 (Türkiye saati) | Bildirimi açık her kullanıcıya **günde en fazla bir** anlık bildirim gönderir. Öğrenci: bugün/yarın teslim edilecek ve henüz yapmadığı ödevler, sınıflarındaki yeni ödevler, kendi kademe/sınıfına havuza eklenen yeni sorular. Öğretmen: süresi dolan ödevlerin teslim durumu, sınıfa katılan yeni öğrenciler. Söylenecek bir şey yoksa bildirim gönderilmez. |
| `teacherWeeklyEmail` | Her pazar 19:00 (Türkiye saati) | Gerçek e-posta adresi olan her öğretmene sınıf başına haftalık özet: bu hafta aktif öğrenci sayısı, 7+ gündür girmeyenler, süresi geçmiş ödevler (son 30 gün), zayıf konular. E-postayı `mail` koleksiyonuna yazar; asıl gönderimi "Trigger Email from Firestore" eklentisi yapar. |

Kullanıcı tercihleri: `users/{uid}.notifyPush === false` olan kişiye bildirim,
`users/{uid}.notifyEmail === false` olan öğretmene e-posta gönderilmez
(Profil → Bildirim ayarları). Öğretmenin açtığı kullanıcı adlı öğrenci
hesaplarına hiçbir zaman e-posta gönderilmez.

## Canlıya alma adımları (proje sahibi)

1. **Blaze planına geçin.**
   Firebase konsolu → sol alttaki plan adı (Spark) → *Upgrade* → *Blaze*.
   Bir faturalama hesabı bağlamanız gerekir. İsterseniz Google Cloud konsolunda
   *Billing → Budgets & alerts* ile aylık bütçe uyarısı (ör. 5 USD) kurun.
   Bu iki fonksiyon günde/haftada bir çalıştığı için maliyet normalde
   ücretsiz kotanın içinde kalır.

2. **Web Push sertifikası (VAPID anahtarı) oluşturun.**
   Firebase konsolu → ⚙️ *Project settings* → *Cloud Messaging* sekmesi →
   *Web configuration* → *Web Push certificates* → **Generate key pair**.
   Oluşan uzun "Key pair" değerini (genel anahtar) kopyalayın ve şu iki
   dosyada `vapidKey: ''` satırına yapıştırın:
   - `src/environments/environment.ts`
   - `src/environments/environment.production.ts`

   ```ts
   vapidKey: 'BOrn...uzun-anahtar...',
   ```
   Bu anahtar herkese açık bir anahtardır, depoya eklenmesinde sakınca yoktur.
   (Aynı sayfada *Firebase Cloud Messaging API (V1)*'in "Enabled" olduğunu
   kontrol edin; kapalıysa yanındaki menüden açın.)

3. **"Trigger Email from Firestore" eklentisini kurun.**
   Firebase konsolu → *Extensions* → **Trigger Email from Firestore**
   (firebase/firestore-send-email) → *Install*. Kurulumda:
   - *Email documents collection*: `mail`
   - *SMTP connection URI*: SMTP sağlayıcınızın adresi, ör.
     `smtps://kullanici@alanadi.com@smtp.gmail.com:465` (Gmail için bir
     "uygulama şifresi" gerekir) veya SendGrid / Brevo / Mailgun SMTP bilgileri.
   - *SMTP password*: SMTP şifreniz (Secret Manager'da saklanır).
   - *Default FROM address*: ör. `Odivon School <bildirim@alanadiniz.com>`
   - Diğer alanlar varsayılan kalabilir.

   Eklenti `mail` koleksiyonuna eklenen `{ to, message: { subject, html, text } }`
   belgelerini gönderir ve sonucu aynı belgenin `delivery` alanına yazar.
   Gönderim hatalarını oradan görebilirsiniz.

4. **Yayınlayın.** Proje kökünde:
   ```bash
   cd functions && npm install && npm test && cd ..
   npx ng build
   firebase deploy --only functions
   ```
   İlk dağıtımda Firebase, Cloud Scheduler ve ilgili API'leri açmak için onay
   isteyebilir; "y" ile onaylayın.

5. **Deneyin.**
   - Siteye girin → *Profil* → *Bildirim ayarları* → "Tarayıcı bildirimleri"ni
     açın, tarayıcının izin penceresinde *İzin ver*'i seçin.
   - Google Cloud konsolu → *Cloud Scheduler* → `firebase-schedule-dailyDigest-…`
     satırında **Force run** ile özeti hemen çalıştırabilirsiniz (o gün söylenecek
     bir şey yoksa bildirim gelmez; yarın teslim edilecek bir ödev oluşturmak
     kolay bir deneme yoludur).
   - Haftalık e-posta için `firebase-schedule-teacherWeeklyEmail-…` satırında
     *Force run*; ardından Firestore'da `mail` koleksiyonuna bakın.
     Aynı hafta içinde ikinci kez çalıştırmak aynı öğretmene ikinci e-posta
     göndermez.

## Teknik notlar

- Bölge: diğer fonksiyonlar gibi varsayılan bölge (`us-central1`).
- Site adresi: e-posta ve bildirim bağlantıları `https://<proje-id>.web.app`
  adresini kullanır. Özel alan adınız varsa fonksiyonlara `APP_URL` ortam
  değişkeni verin (`functions/.env` dosyasına `APP_URL=https://alanadiniz.com`).
- Bildirim belirteçleri `users/{uid}/fcmTokens/{id}` altında durur; artık
  geçersiz olanlar (FCM `registration-token-not-registered`) gönderim
  sırasında otomatik silinir.
- Aynı gün iki kez bildirim gitmemesi için `notifyState/{uid}` belgesi
  (yalnızca sunucu okur/yazar) son gönderim gününü tutar.
- Bir çalıştırmada en fazla 20.000 belirteç ve 2.000 sınıf işlenir.
- Testler: `cd functions && npm test` (Node'un yerleşik test çalıştırıcısı;
  `src/notifyLogic.ts` içindeki saf fonksiyonları dener).
- Servis çalışanı: `src/firebase-messaging-sw.js` (derlemede sitenin köküne
  kopyalanır). Firebase sürümünü yükseltirseniz dosyanın başındaki
  `firebasejs/11.10.0` adreslerini de güncelleyin.

## kitapPdf (Akıllı Kütüphane)

Akıllı Kütüphane kitapları önce doğrudan MEB'in bağlantısından açmayı dener. MEB'in sunucusu tarayıcının PDF'i başka siteden okumasına izin vermezse okuyucu "PDF'i MEB'de aç / indirdiğim PDF'i aç" seçeneklerini gösterir. Kitapların uygulama içinde her zaman açılması için:

1. Fonksiyonları deploy et (Blaze gerekir): `firebase deploy --only functions:kitapPdf`
2. `src/environments/environment*.ts` içindeki `libraryProxyUrl` alanına fonksiyon adresini yaz (ör. `https://us-central1-odivonschool.cloudfunctions.net/kitapPdf`).

Fonksiyon yalnızca MEB adreslerini (tymm.meb.gov.tr, meb.ai) açar; PDF'leri saklamaz, akış olarak iletir.

## PayTR ödeme (paytrStart + paytrCallback)

> **2026-12-05:** PayTR artık Cloudflare Worker'da çalışıyor (`cloudflare/src/paytr.ts`,
> kurulum `cloudflare/README.md`). Aşağıdaki Cloud Functions sürümü yalnızca Blaze'e geçilirse kullanılır.

Fiyatlandırma sayfasındaki Pro/VIP butonları PayTR iFrame API ile çalışır.
Kart bilgisi sitemize hiç girmez; PayTR'nin kendi sayfası modalın içinde açılır.
Ödemeler tek seferliktir (aylık/yıllık süre), otomatik yenileme yoktur.

Akış: `paytrStart` (giriş yapmış kullanıcı, fiyat sunucudaki tablodan,
`functions/src/paytrLogic.ts` → `PRICES`) `payments/{merchantOid}` belgesini
yazar ve PayTR'den iframe token alır. PayTR sonucu `paytrCallback` adresine
gönderir; hash doğrulanır, başarılıysa `users/{uid}` abonelik alanları
(`subscriptionSource: 'paytr'`) güncellenir ve `subscriptionEvents`'e kayıt
düşer. Aynı bildirim birden çok gelse de üyelik bir kez uzatılır.

Fiyatı değiştirirken üç yeri birlikte güncelle: `paytrLogic.ts` PRICES,
`src/app/models/subscription.ts` PLANS ve `src/app/features/pricing/pricing.ts`.

Canlıya alma (proje sahibi):

1. Blaze planı (yukarıdaki 1. adım).
2. PayTR Mağaza Paneli → *Bilgi* sayfasından Mağaza No, Mağaza Parola
   (merchant_key) ve Mağaza Gizli Anahtar (merchant_salt) değerlerini al ve
   gizli anahtar olarak kaydet (depoya asla yazma):
   ```bash
   firebase functions:secrets:set PAYTR_MERCHANT_ID
   firebase functions:secrets:set PAYTR_MERCHANT_KEY
   firebase functions:secrets:set PAYTR_MERCHANT_SALT
   ```
3. PayTR Mağaza Paneli → *Destek & Kurulum → Ayarlar → Bildirim URL*:
   `https://us-central1-odivonschool.cloudfunctions.net/paytrCallback`
4. Deploy: `firebase deploy --only functions:paytrStart,functions:paytrCallback,firestore:rules`
   (veya GitHub'da `DEPLOY_FUNCTIONS=true` değişkeniyle CI. Gizli anahtarlar
   girilmeden fonksiyon deploy'u hata verir.)
5. Test modu varsayılan açıktır (`PAYTR_TEST_MODE=1`). PayTR test kartıyla
   (ör. 4355 0843 5508 4358, 12/30, 000) deneyip Yönetim → Aboneler'de
   üyeliğin açıldığını gör. Canlıya geçmek için `functions/.env` dosyasına
   `PAYTR_TEST_MODE=0` yaz ve fonksiyonları yeniden deploy et; PayTR
   panelinde de mağazanın canlı modda olması gerekir.

Başarılı/başarısız dönüş sayfası: `/odeme/sonuc?durum=basarili|basarisiz`
(özel alan adı varsa `APP_URL` ortam değişkenini ver).

## Kütüphane: sayfa özeti (`summarizeBookPage`)

Kitap okuyucusundaki **✨ Özet** paneli, açık sayfanın özetini Gemini ile
çıkarır. Sayfa görseli sunucuda `https://odivon-kitap.web.app/<kitap>/<sayfa>`
adresinden alınır (kitap yalnızca PDF olarak açılabiliyorsa tarayıcı pdf.js ile
sayfa metnini gönderir). Anahtar yalnızca sunucudadır. Günlük hak
`aiLogic.ts` → `AI_LIMITS.pageSummary` (ücretsiz 3, Pro 40, öğretmen 40).
Özetler `users/{uid}/bookSummaries/{kitapId}` içinde (girişsizse cihazda) tutulur;
yapay zekâ kapalıyken öğrenci özetini elle yazabilir.

Açmak için: Blaze planı + `firebase functions:secrets:set GEMINI_API_KEY`,
`firebase deploy --only functions:summarizeBookPage,firestore:rules`
(veya `DEPLOY_FUNCTIONS=true` ile CI), sonra iki environment dosyasında
`aiEnabled: true`.
