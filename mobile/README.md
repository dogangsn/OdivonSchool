# OdivonSchool mağaza uygulaması (Capacitor)

Bu klasör App Store ve Google Play için uygulama kabuğudur. Uygulama açılınca
canlı siteyi (`https://school.odivon.com`) yükler; web'e yapılan her güncelleme
uygulamaya mağaza onayı beklemeden gelir. Site PWA olduğu için (service worker)
bağlantı koptuğunda son açılan sayfalar çalışır; hiç bağlantı yoksa `www/index.html`
uyarısı görünür.

- Paket kimliği: `com.odivon.school` (değiştirmek için `capacitor.config.json` → `appId`, sonra `npx cap sync`)
- Uygulama içinde tarayıcı kimliğine `OdivonApp` eklenir; site bunu görünce
  "Ana ekrana ekle" bandını ve **web üzerinden paket satın almayı gizler**
  (Apple ve Google, uygulama içinde dijital abonelik satışını kendi ödeme
  sistemleriyle şart koşar). Mevcut Pro/VIP/okul lisansı uygulamada da geçerlidir.

## Bir kez kurulum

```bash
cd mobile
npm install
npx cap sync
```

## Android (Google Play)

1. Android Studio'yu kurun, `npm run android` ile projeyi açın.
2. **Build → Generate Signed Bundle (AAB)** ile imzalı paket üretin. İmza anahtarını (keystore) güvenli bir yerde saklayın, kaybolursa güncelleme yapılamaz.
3. Google Play Console'da uygulama oluşturun (tek seferlik 25 $), AAB'yi yükleyin.
4. Mağaza kaydı: kısa/uzun açıklama, ekran görüntüleri, gizlilik politikası bağlantısı `https://school.odivon.com/gizlilik`, Google Play hesap silme bağlantısı `https://school.odivon.com/hesap-silme` (önce `src/app/core/legal.ts` içindeki unvan, adres ve e-postayı doldurun), içerik derecelendirmesi. Hedef kitlesi çocuk olduğu için **"Aileler" politikası** formunu doldurun; reklam yok, analitik (GA4) çerez onayıyla çalışır.

## iOS (App Store)

1. Mac + Xcode gerekir. `npm run ios` ile projeyi açın, Signing & Capabilities'te Apple Developer hesabını (yıllık 99 $) seçin.
2. **Product → Archive → Distribute App** ile App Store Connect'e yükleyin.
3. Dikkat: Apple, yalnızca bir web sitesini gösteren uygulamaları (kural 4.2) reddedebilir. Başvuruda uygulamaya özgü değerleri vurgulayın: çevrimdışı çalışma, sesli okuma, simülasyonlar, oyunlar, veli paneli. Gerekirse bir sonraki adımda yerel bildirim (Push) eklentisi eklenir.
4. Çocuklara yönelik kategori (Kids) seçilirse üçüncü taraf analitik ve dış bağlantılar için ek kurallar var; ilk sürümde "Eğitim" kategorisi önerilir.

## İkonlar ve açılış ekranı

`public/icon-512.png` ve `public/icon-maskable-512.png`'den üretildi (Android mipmap, iOS AppIcon, splash). Logo değişirse aynı betikle yeniden üretin ya da `npx @capacitor/assets generate` kullanın.
