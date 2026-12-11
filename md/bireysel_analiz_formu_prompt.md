# Prompt — Öğrenci Bireysel Analiz Formu (Gelişim Portfolyosu) Modülü

> Bu dosya, OdivonSchool üzerinde çalışacak bir yapay zekâ geliştirici asistanına (Claude Code vb.) olduğu gibi verilmek üzere yazıldı.
> Aşağıdaki "PROMPT" bölümünü kopyalayıp yeni bir oturuma yapıştırın. Önce plan üretmesini, onayınızdan sonra faz faz kodlamasını isteyin.

---

## PROMPT

Sen OdivonSchool (Angular 20 standalone + signals, @angular/fire, Firestore, Cloud Functions v2, Gemini) projesinde çalışan bir geliştiricisin. Öğretmen panelinde (`/ogretmen`) **"Öğrenci Bireysel Analiz Formu"** adlı yeni bir modül kuracağız. Kodlamaya başlamadan önce bu belgeyi oku, mevcut koddaki ilgili dosyaları incele ve bana **faz faz bir uygulama planı** sun; ben onaylamadan kod yazma.

### 1. Bu modül neden var? (Gerçek senaryo)

Bir 3. sınıf öğretmeni, dönem içinde her öğrenci için tek sayfalık (A4) bir "Gelişim Portfolyosu" hazırlıyor ve veliye çıktı olarak veriyor. Bugün bunu şöyle yapıyor:

1. Kâğıt üzerinde **haftalık kazanım değerlendirmeleri** yapıyor (ör. 3., 4., 7., 8. hafta; 32 soru: Türkçe 10, Matematik 8, Fen Bilimleri 8, Hayat Bilgisi 6). Sonuçları el yazısıyla bir "Deneme Sınavı Analiz Çizelgesi"ne öğrenci başına ders ders **Doğru/Yanlış** olarak yazıyor.
2. Okul geneli **yayınevi denemeleri** (ör. "3. Sınıf 1. Uygulama", "Süreç Değerlendirmesi-2") yapılıyor; yayınevi basılı bir **"Sınıf Net Listesi"** veriyor: ders bazında D/Y/Net, toplam, puan, Sınıf/Okul/İlçe/İl/Genel derece ve yüzdelik dilim, ayrıca katılım sayıları.
3. Sınıfta **hikâye kitabı setleri** okunuyor (ör. 10 kitaplık 1. set; 10 kitaplık "Fen Kutusu" setinin şimdilik 5'i okundu). Her kitap 100 puan üzerinden değerlendiriliyor (12 test sorusu × 5 + 5 açık uçlu × 8), sonuçlar elle bir tabloya yazılıyor. Okunmayan kitap "X" ya da "–" ile işaretleniyor.
4. Bütün bunları her öğrenci için tek tek bir HTML/Canva şablonuna elle taşıyor, öğretmen görüşünü yazıyor ve yazdırıyor.

Bu iş 17 kişilik bir sınıf için saatler sürüyor ve elle aktarırken çok hata oluyor. Örnek şablonda gerçekte şu hatalar çıktı: bir öğrencinin haftalık sonucuna başka bir öğrencinin satırı yazılmış; yayınevi listesindeki "İl" derecesi "Genel" diye girilmiş; net yanlış aktarılmış. **Hedefimiz:** öğretmen verileri panele bir kez, kolayca (ızgara, Excel ya da fotoğraf ile) girsin; sistem hesaplasın, doğrulasın, görüş taslağını yazsın ve tüm sınıfı tek tıkla, her öğrenci tek A4 sayfa olacak şekilde yazdırsın / PDF alsın.

### 2. Önce mevcut altyapıyı incele ve yeniden kullan

Yeni bir şey yazmadan önce aşağıdakilere bak; aynı kalıpları ve yardımcıları kullan:

| Konu | Dosya(lar) | Nasıl kullanılacak |
|---|---|---|
| Sınıf, üyeler (öğrenci = `members/{uid}`) | `src/app/models/classroom.ts`, `src/app/core/services/classroom.ts` | Tüm sonuçlar **üye uid'si** ile anahtarlanır. Küçük öğrencilerin hesaplarını öğretmen açıyor (`core/student-accounts.ts`), yani sınıf listesi zaten `members`. |
| Elle not sütunları | `src/app/core/gradebook.ts`, `core/services/gradebook.ts` (`classes/{classId}/grades`) | Servis/kural kalıbı örnek alınacak. İsteğe bağlı olarak haftalık yüzde, not defterine sütun olarak da yansıtılabilir. |
| Karne görüşü taslağı | `src/app/core/report-comment.ts` (`draftComment`, `firstName`, `COMMENT_MAX`, `pickVariant`), `core/services/report-comments.ts`, `features/teacher/report-comments` | Otomatik görüş üretimi bu dosyanın tarzında, saf fonksiyon + spec olarak yazılacak. |
| Veliye A4 rapor yazdırma | `features/teacher/print/parent-report` (`/ogretmen/sinif/:classId/rapor?ogrenci=uid`), `src/print.scss` (`.print-sheet`, `.print-toolbar`) | Yeni rapor sayfası bu yapıyı örnek alacak (tek öğrenci / tüm sınıf). |
| MEB tarzı sınav analizi | `core/item-analysis.ts`, `features/teacher/print/exam-analysis` | Renk/bant eşikleri ve yazdırma yaklaşımı için referans. |
| Excel/CSV/yapıştırma okuma | `core/xlsx-reader.ts` (`readSpreadsheet`, `parseDelimited`), `core/school-roster.ts` (başlık satırını kendi bulma, Türkçe normalize) | Izgaraya Excel'den ya da panodan yapıştırma ile toplu veri alma. |
| Fotoğraftan AI ile okuma | `functions/src/aiTools.ts` → `solvePhoto` (Gemini `inlineData`, `PHOTO_TYPES`, `MAX_PHOTO_BASE64`), `functions/src/aiProvider.ts`, `core/ai-errors.ts`, `core/image-resize.ts` | El yazısı çizelge ve basılı net listesi fotoğraflarını JSON'a çevirecek yeni callable fonksiyon aynı kalıpla yazılacak. |
| PDF metni okuma | `pdfjs-dist` (zaten bağımlılık) | Yayınevi net listesi PDF olarak gelirse metin çıkarma (opsiyonel). |
| Kurallar | `firestore.rules` (`isClassTeacher`, `isValid*` doğrulayıcıları) | Yeni koleksiyonlar yalnız sınıf öğretmeni tarafından okunur/yazılır; şema doğrulayıcı fonksiyonlar eklenir. |
| Sınıf detay ekranı | `features/teacher/class-detail` | Modüle giriş kartı / sekmesi buraya eklenecek. |

Proje kurallarına uy: standalone bileşen + signals (`toSignal`, `computed`), iş mantığı `src/app/core/*.ts` içinde **saf fonksiyon** ve yanında `*.spec.ts`, Firestore erişimi `core/services/*`, arayüz metinleri Türkçe, rotalar `app.routes.ts` içinde `teacherGuard` ile. **Bu projede Tailwind yok**; stil SCSS ile yazılacak (örnek şablon Tailwind CDN kullanıyordu, ona bağımlı olunmayacak).

### 3. Veri modeli (öneri — planda gerekirse düzelt)

Tüm koleksiyonlar `classes/{classId}/…` altında, **yalnızca sınıf öğretmeni** erişir. Sonuç haritaları `uid` anahtarlı.

```ts
// Ders tanımı: soru sayısı sınava göre değişir.
interface SubjectDef { key: string; name: string; questions: number }   // ör. {key:'tr', name:'Türkçe', questions:10}
interface DY { d: number; y: number }                                    // boş = questions - d - y

// 1) Sınıf içi haftalık kazanım değerlendirmesi
// classes/{classId}/weeklyChecks/{id}
interface WeeklyCheck {
  id: string; title: string;            // "3. Hafta Değerlendirmesi"
  week: number | null; date: string | null; // yyyy-mm-dd, isteğe bağlı
  subjects: SubjectDef[];               // varsayılan: Tr 10, Mat 8, Fen 8, Hayat 6
  results: Record<string, Record<string, DY> | null>; // uid → ders → D/Y ; null = girmedi
  notes?: string;                       // ör. "Olumlu-olumsuz cümleler karıştırılıyor (6. soru)"
  createdAt: number; updatedAt: number;
}

// 2) Okul geneli / yayınevi denemesi
// classes/{classId}/externalExams/{id}
interface ExternalExam {
  id: string; title: string; publisher?: string; date?: string;
  subjects: SubjectDef[];               // ör. Tr 15, Mat 15, Fen 10, Hayat 10, İng 5
  netRule: 'none' | '4y1d' | '3y1d';    // ilkokulda yanlış doğruyu götürmez → 'none'
  participation: { class: number; school: number; district: number; province: number; general: number };
  results: Record<string, ExternalResult | null>;    // null = sınava katılmadı
  createdAt: number; updatedAt: number;
}
interface ExternalResult {
  subjects: Record<string, DY & { net?: number }>;
  score: number | null;                 // ör. 464.446 (yayınevi puanı)
  ranks: { class?: number; school?: number; district?: number; province?: number; general?: number };
  percentile?: number;                  // genel yüzdelik dilim, ör. 25
}

// 3) Hikâye kitabı seti
// classes/{classId}/readingSets/{id}
interface ReadingSet {
  id: string; title: string;            // "1. Hikâye Seti", "Fen Kutusu"
  books: { title: string; status: 'okundu' | 'sirada' }[];   // 'sirada' = henüz dağıtılmadı
  maxScore: number;                     // 100
  scoringNote?: string;                 // "12 test × 5 + 5 açık uçlu × 8"
  results: Record<string, (number | null)[]>;  // uid → kitap sırasına göre puan; null = okumadı
  createdAt: number; updatedAt: number;
}

// 4) Rapor ayarları ve kaydedilen öğretmen görüşleri
// classes/{classId}/analysisReports/{id}   (id ör. "2026-2027-1")
interface AnalysisReport {
  id: string; title: string;            // "3-A SINIFI ÖĞRENCİ BİREYSEL ANALİZ FORMU"
  schoolYear: string;                   // core/paper-exam.ts → schoolYear()
  weeklyIds: string[];                  // rapora girecek haftalıklar (en fazla 4–5 satır sığar)
  examIds: string[];                    // en fazla 2 deneme kartı
  readingSetIds: string[];              // en fazla 2 set
  comments: Record<string, string>;     // uid → öğretmenin düzenlediği görüş (≤ COMMENT_MAX)
  logoUrl?: string;                     // okul logosu (Storage) ya da user.school bilgisinden
  updatedAt: number;
}
```

Gerekirse sınav şablonları (ör. "İlkokul 3 haftalık 32 soru", "Yayınevi 55 soru") öğretmen düzeyinde saklanıp yeniden kullanılsın: `users/{uid}/analysisTemplates`.

### 4. Hesaplamalar — `src/app/core/analysis-report.ts` (+ `analysis-report.spec.ts`)

Hepsi saf fonksiyon olacak ve testlenecek:

- `weeklyTotal(result, subjects)` → `{ d, y, empty, pct }`, `pct = Σd / Σquestions × 100`.
- `weeklyAverage(checks, uid)` → yalnızca sonucu olan haftaların ortalaması (girmeyen hafta ortalamaya **girmez**, raporda "Sonuç girilmedi" yazılır).
- `subjectSuccess(checks, uid)` → ders bazında yüzde; en güçlü ve en zayıf ders.
- `trend(checks, uid)` → ilk ve son geçerli hafta farkı (±8 puan eşiği).
- `examTotals(result, exam)` → toplam D/Y/net (`netRule`'a göre).
- `readingAverage(set, uid)` → yalnız okunan kitapların ortalaması; okunmayan sayısı.
- `level(pct)` → renk bandı: ≥90 turkuaz, ≥75 yeşil, ≥60 sarı, altı kırmızı (kitap puanında ≥85 yeşil, <50 kırmızı vurgu).
- `validateDY(dy, questions)` → `d + y ≤ questions`, negatif yok.
- `crossCheck(row, writtenTotal)` → ders toplamları ile kâğıttaki "Genel Toplam" çelişiyorsa uyarı döndür (içe aktarmada kullanılacak).
- `draftAnalysisComment(input)` → `report-comment.ts` tarzında 3–5 cümlelik taslak:
  - Seviye cümlesi: "{Ad}, haftalık kazanım değerlendirmelerinde %X ortalama ile {çok yüksek ve istikrarlı / yüksek / iyi düzeyde / orta düzeyde / desteklenmesi gereken} …"
  - Trend: belirgin yükseliş / düşüşün takip edileceği.
  - Güçlü ders + (varsa <%80) tekrar önerilen ders tek cümlede; hepsi ≥%90 ise "tüm derslerde dengeli".
  - Deneme: net artışı (ör. "47 → 49") ve genel yüzdelik dilim (ilk %25 / ilk yarı / potansiyel vurgusu).
  - Okuma: ≥85 güçlü, ≥70 iyi, altı öneri; eksik kitap varsa tamamlanması önerisi.
  - İsimden sonra Türkçe ek kullanma ("Özgür'ün" gibi ek üretmek hataya açık); cümleyi "{Ad}, …" ile kur. `firstName` yerine öğretmenin düzenleyebileceği bir "hitap adı" (ör. "Deniz Miray", "Ege Bora") desteklensin.
  - Olumlu ve yapıcı dil; düşük başarıda bile suçlayıcı ifade yok. Uzunluk ≤ `COMMENT_MAX` ve yazdırmada en fazla ~5 satır.

### 5. Öğretmenin veri girişi (asıl önemli kısım: kolay olmalı)

Üç giriş yolu da aynı **önizleme + doğrulama** ekranında birleşir; öğretmen onaylamadan hiçbir şey kaydedilmez.

1. **Izgara ile elle giriş** (varsayılan): satırlar = sınıf üyeleri (alfabetik, `localeCompare('tr')`), sütunlar = ders D/Y. Tab/Enter ile hücre gezme, D yazınca Y'ye geç, toplam ve yüzde anında hesaplanır, `d+y>soru` olan hücre kırmızı. "Girmedi" düğmesi satırı `null` yapar. Kitap setinde hücreye `x` ya da `-` yazmak "okumadı" demek.
2. **Excel / yapıştır**: `readSpreadsheet` / `parseDelimited` ile; başlık satırını kendisi bulur (`school-roster.ts` gibi). Ders sütunlarının sırası **dosyadan okunur**; sabit varsayma (gerçek örnekte bir yayınevi Tr-Hayat-İng-Mat-Fen, diğeri Tr-Mat-Fen-Hayat-İng sırası kullandı).
3. **Fotoğraftan okuma (AI)**: yeni callable `readScoreSheet` (`functions/src/aiTools.ts` içinde `solvePhoto` kalıbıyla, Gemini vision, JSON çıktı, düşük temperature). Girdi: fotoğraf + beklenen şema (sınav türü, dersler ve soru sayıları, sınıf listesi adları). Çıktı: satır satır `{ nameAsWritten, cells, writtenTotal, confidence, issues[] }`.
   - Fotoğraflar 90° ya da 180° dönük gelebilir; modele bunu söyle, istemcide `image-resize.ts` ile küçült.
   - El yazısında 7 ve 9, 1 ve 7 karışıyor; üzeri çizilmiş rakamlar var. Satır toplamıyla çelişen hücreleri `issues` ile işaretlet; **otomatik düzeltme yapma, öğretmene göster**.
   - Basılı net listesinde "Dereceler" sütunları Sınıf / Okul / İlçe / İl / Genel'dir ve altında yüzdelik dilim vardır: İl ile Genel'i karıştırmamaya özellikle dikkat et. Katılım sayıları (Okul / İlçe / İl / Genel) başlıkta yazar.
   - KVKK: fotoğraf öğrenci adları içerir. Fotoğrafı saklama (işle ve at) ya da kısa ömürlü Storage yolu kullan; öğretmene ilk kullanımda bilgilendirme ve onay kutusu göster; kullanım kotası (mevcut AI kotası kalıbı) uygula.

**İsim eşleştirme** (Excel ve fotoğraf için ortak, `core/name-match.ts` + spec): Türkçe normalize (ç/ğ/ı/ö/ş/ü, büyük-küçük harf), baş harf ve kısaltma desteği ("Alireza K." → Alireza Khanalizadeh, "D.Miray" → Deniz Miray Ciger, "Ada P." → Ada Pehlivanoğlu), yazım farkları ("ÖMER CEYCAM" / "Ömer Ceylan", "KARTALEKİN" / "Kartal Eşkin", "BADEÜNLÜKUMAŞ"). Aynı ilk isimli öğrenciler var (üç farklı "Deniz"), bu yüzden soyad da kullanılmalı. Eşleşmeyen ya da birden fazla adaya uyan satırlar önizlemede açılır listeyle öğretmene sorulur; listede olmayan öğrenci "sınava katılmadı" sayılır.

### 6. Ekranlar ve rotalar

- `ogretmen/sinif/:classId/analiz`: **merkez sayfa**. Haftalık değerlendirmeler, denemeler ve kitap setleri listesi; her biri için "Yeni", "Düzenle", "İçe aktar (Excel / Fotoğraf)". Altta "Bireysel Analiz Formlarını Oluştur" düğmesi.
- `ogretmen/sinif/:classId/analiz/haftalik/:id`, `…/deneme/:id`, `…/kitap/:id`: ızgara + içe aktarma önizlemesi.
- `ogretmen/sinif/:classId/analiz/rapor[?ogrenci=uid]`: **yazdırma sayfası**.
  - Hangi haftalıkların, denemelerin ve setlerin rapora gireceğini seçme (sayfa bütçesine göre sınır: en fazla 4–5 haftalık satır, 2 deneme kartı, 2 kitap seti).
  - Her öğrencinin görüş kutusu düzenlenebilir; "Taslağı yeniden oluştur" ve "Kaydet" (`analysisReports.comments`).
  - Okul logosu yükleme (bir kez, tüm sayfalara), okul adı `user.school`'dan.
  - "Tümünü yazdır / PDF" ve "Bu öğrenciyi yazdır"; öğrenciye atlama listesi.
- `class-detail` ekranına modüle giden bir kart / sekme ekle.

### 7. Rapor sayfa tasarımı (tek A4, yukarıdan aşağıya)

1. **Başlık**: logo kutusu, eğitim-öğretim yılı rozeti, form başlığı; künye: Öğrenci Adı Soyadı, Sınıf/Şube, Okul, Sınıf Öğretmeni.
2. **Sınıf İçi Haftalık Kazanım Değerlendirmeleri** (yeşil kart): her hafta bir satır; ders başına "8D / 2Y", toplam, ilerleme çubuğu ve yüzde; sağ üstte "Ortalama Başarı: %X". Sonucu olmayan haftada "—" ve "Sonuç girilmedi".
3. **Okul Geneli Denemeler**: iki kart yan yana (pembe, sarı). Her kartta sınav puanı, Doğru / Yanlış / Net şeridi, 5 dersin neti ile D-Y'si, derece şeridi (Sınıf, Okul, İlçe, İl, Genel; altında "/ katılım") ve Dilim rozeti. Öğrenci katılmadıysa "Öğrenci bu sınava katılmamıştır."
4. **Hikâye Kitabı Setleri**: iki kart yan yana (mor, turuncu); 10 kutu; puan, "Okunmadı" ya da "Sırada" (dağıtılmamış kitap); set ortalaması rozeti. Kitap adları uzunsa kısaltılır, tam adı `title` ipucunda.
5. **Öğretmen Görüşü + İmza** (mavi kart): görüş metni ve "Sınıf Öğretmeni / ad / imza çizgisi".

### 8. Yazdırma: kâğıt üzerinde öğrendiklerimiz (mutlaka uygula)

- `@page { size: A4 portrait; margin: 5mm; }`; her öğrenci sayfası `break-after: page`, sonuncusu `auto`. Tek öğrenci yazdırmada diğer sayfalar `display:none`.
- **Yazdırma genişliği yaklaşık 756px'tir.** Ekran için yazılmış duyarlı (responsive) kırılımlar yazdırmada "küçük ekran" gibi davranır. Örnek şablonda iki sütunlu kartlar yazdırmada alt alta düştü ve her öğrenci 2 sayfa tuttu. Yazdırmada iki sütunlu ızgaralar **sabit** olmalı (`@media print` içinde açıkça).
- Sayfa yüksekliği bütçesi yaklaşık 1085px (287mm). En kötü durumda (iki satırlık uzun isim, 5 satırlık görüş, iki satıra kayan kart başlığı) bile içerik ~1030px'i geçmemeli. Kart başlıkları kısa tutulmalı ("3. Sınıf Süreç Değerlendirmesi - 2" değil "Süreç Değerlendirmesi - 2"); tablo ilk sütunu `nowrap`, ama başlık hücrelerini `nowrap` yapma (tablo sağdan taşar).
- `print-color-adjust: exact` ver ve araç çubuğunda "Yazdırırken 'Arka plan grafikleri' seçeneğini açın" uyarısı göster.
- Sayfalar alfabetik sırada. Yazı tipi ve emoji ikonlar yazdırmada bozulmamalı; mümkünse SVG ikon kullan.
- Kabul testi: 17 öğrencilik örnek veriyle "Tümünü yazdır" **tam 17 sayfa** üretmeli. Elle kontrol: Chrome/Edge "PDF olarak kaydet", sayfa sayısı = öğrenci sayısı, hiçbir kart kesilmemiş.

### 9. Kenar durumları (gerçek veride hepsi yaşandı)

- Öğrenci o sınava hiç girmemiş (bir denemenin listesinde 16 öğrenci var, sınıf 17 kişi) → kart "katılmadı".
- Çizelgedeki satır eksik ya da tutarsız (ders D+Y soru sayısını aşıyor, toplam boş) → "Sonuç girilmedi", ortalama dışı, içe aktarmada uyarı.
- Ders toplamları kâğıttaki genel toplamla tutmuyor → içe aktarmada sarı uyarı, öğretmen seçer.
- Okunmayan kitap (`x`, `-`, `→`) → `null`; ortalama okunanlardan.
- Setin henüz dağıtılmamış kitapları → "Sırada" (okunmadı değil).
- Tarihler yanlış yazılmış olabilir (8. haftanın tarihi 7. haftadan önce) → tarih opsiyonel, sıralama hafta numarasına göre.
- Sınıf mevcudu sınavdan sınava değişebilir → katılım sayısı sınav bazında saklanır.
- Haftalık değerlendirmede soru sayıları değişebilir (kâğıtta "(10)8", "(10)6" diye düzeltilmiş başlıklar) → `SubjectDef.questions` sınav başına.

### 10. Güvenlik, gizlilik ve kurallar

- `firestore.rules`: `weeklyChecks`, `externalExams`, `readingSets`, `analysisReports` için `allow read, write: if isClassTeacher(classId)` ve şema doğrulayıcıları (`isValidWeeklyCheck` vb.: alan listesi `hasOnly`, sayı aralıkları, harita boyut sınırları). Öğrenci ve veli şimdilik okuyamaz.
- Gerçek öğrenci adlarını **repoya, fixture'a ya da test verisine koyma**. Testlerde takma isimler kullan.
- AI çağrısında öğrenci adları yalnızca eşleştirme için gönderilir; yanıt saklanmaz. Fonksiyon öğretmen rolünü ve sınıf sahipliğini kontrol eder.

### 11. Fazlar ve kabul kriterleri

- **Faz 1 — Temel**: modeller, `core/analysis-report.ts` ve `core/name-match.ts` + spec'ler, servis (`core/services/analysis.ts`), Firestore kuralları ve indeksler.
  *Kabul:* hesap ve eşleştirme fonksiyonları birim testlerinden geçer; kurallar öğretmen dışı erişimi reddeder.
- **Faz 2 — Elle giriş**: merkez sayfa ve üç ızgara (haftalık, deneme, kitap seti), Excel/yapıştır içe aktarma, isim eşleştirme önizlemesi.
  *Kabul:* 17 öğrencilik bir haftalık sınav 3 dakikada girilebilir; hatalı hücre kaydedilemez.
- **Faz 3 — Rapor**: yazdırma sayfası, veri seçimi, otomatik görüş taslağı, görüşlerin kaydı, logo, tek/tüm yazdırma.
  *Kabul:* örnek veride 17 sayfa, her öğrenci tek A4; görüşler yeniden açıldığında korunur.
- **Faz 4 — Fotoğraftan okuma**: `readScoreSheet` Cloud Function, istemci tarafı küçültme, önizlemede güven/uyarı gösterimi, kota.
  *Kabul:* el yazısı haftalık çizelge ve basılı net listesi fotoğrafları önizlemeye gelir; çelişkili satırlar işaretlidir; onaysız kayıt yok.
- **Faz 5 — Opsiyonel**: veli paneline (`/veli`) yayınlama, dönemler arası karşılaştırma, sınıf geneli özet sayfası, not defterine (`grades`) haftalık yüzde sütunu aktarma.

### 12. Benden beklenen ilk çıktı

1. İncelediğin dosyaların kısa özeti ve yeniden kullanacağın parçalar.
2. Veri modeli ve kurallar için son önerin (yukarıdakinden sapıyorsan nedeni).
3. Faz 1–3 için dosya dosya görev listesi (yeni / değişecek dosyalar).
4. Açık sorular. Örneğin: haftalık sonuçlar not defterine de yazılsın mı? Logo okul düzeyinde mi saklansın, öğretmen düzeyinde mi? Veli görsün mü?

Onayımdan sonra Faz 1'den başla. Her fazın sonunda `ng test` çalıştır ve ne yaptığını özetle.

---

## Ek: Referans

- Görsel referans: bu prompt'la birlikte verilen örnek çıktı `3A_Ogrenci_Analiz_Raporlari.html` / `.pdf` (17 sayfa). **Gerçek öğrenci verisi içerdiği için repoya eklenmemeli**; yalnızca tasarım ve veri yapısı referansıdır.
- Örnek şablondaki bölüm renkleri: başlık lavanta-gökyüzü geçişi, haftalık yeşil (#ecfdf5 / #a7f3d0), Deneme 1 pembe (#fdf2f8 / #fbcfe8), Deneme 2 amber (#fffbeb / #fde68a), Set 1 mor (#f5f3ff / #ddd6fe), Set 2 turuncu (#fff7ed / #fed7aa), görüş mavi (#f0f9ff / #bae6fd). Yazı tipleri Nunito (başlık) ve Inter (metin).
