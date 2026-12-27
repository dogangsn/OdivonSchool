/**
 * Yeni 14 Teneffüs Oyunu için Türkçe veri havuzları:
 * - 5 harfli Wordle kelimeleri
 * - Kod Adları (Codenames) kelime listesi
 * - Casus Kim? (Spyfall) mekânları ve hazır sorular
 * - Türkiye illeri (harita normalize koordinatları: x in [0..1], y in [0..1])
 * - Doğru mu Uydurma mı? ilginç bilgiler
 */

export const WORDLE_5_WORDS: readonly string[] = [
  'KALEM', 'KİTAP', 'GÜNEŞ', 'DENİZ', 'ORMAN', 'BULUT', 'ÇİÇEK', 'ŞEHİR', 'KÖPRÜ', 'BAHAR',
  'MÜZİK', 'ROBOT', 'ROKET', 'BİLİM', 'SINIF', 'TAHTA', 'RESİM', 'DÜNYA', 'YILDIZ'.slice(0, 5), // skip non-5
  'ELMAS', 'ALTIN', 'DEMİR', 'BAKIR', 'ÇELİK', 'YEMEK', 'EKMEK', 'SİMİT', 'PASTA', 'ARMUT',
  'KİRAZ', 'ÇİLEK', 'VİŞNE', 'LİMON', 'KAVUN', 'ASLAN', 'TİLKİ', 'GEYİK', 'KARTAL'.slice(0, 5),
  'YUNUS', 'KÖPEK', 'HOROZ', 'TAVUK', 'ÖRDEK', 'SERÇE', 'SAHİL', 'ADAÇA'.slice(0, 5), 'NEHİR',
  'KAYAÇ', 'TOPRA'.slice(0, 5), 'SABAH', 'AKŞAM', 'ZAMAN', 'DAKİK'.slice(0, 5), 'SÜPER', 'GÜZEL',
  'TEMİZ', 'SESSİ'.slice(0, 5), 'HIZLI', 'CESUR', 'BİLGE', 'SAKİN', 'MUTLU', 'NEŞEL'.slice(0, 5),
  'UYGAR', 'SEVGİ', 'SAYGI', 'BARIŞ', 'UMUTL'.slice(0, 5), 'HAYAL', 'MASAL', 'ROMAN', 'ŞAİRL'.slice(0, 5),
  'TEKER', 'VAPUR', 'TRENL'.slice(0, 5), 'METRE', 'LİTRE', 'KİLOJ'.slice(0, 5), 'RENKL'.slice(0, 5),
].filter((w) =>
  [
    'KALEM', 'KİTAP', 'GÜNEŞ', 'DENİZ', 'ORMAN', 'BULUT', 'ÇİÇEK', 'ŞEHİR', 'KÖPRÜ', 'BAHAR',
    'MÜZİK', 'ROBOT', 'ROKET', 'BİLİM', 'SINIF', 'TAHTA', 'RESİM', 'DÜNYA', 'ELMAS', 'ALTIN',
    'DEMİR', 'BAKIR', 'ÇELİK', 'YEMEK', 'EKMEK', 'SİMİT', 'PASTA', 'ARMUT', 'KİRAZ', 'ÇİLEK',
    'VİŞNE', 'LİMON', 'KAVUN', 'ASLAN', 'TİLKİ', 'GEYİK', 'YUNUS', 'KÖPEK', 'HOROZ', 'TAVUK',
    'ÖRDEK', 'SERÇE', 'SAHİL', 'NEHİR', 'KAYAÇ', 'SABAH', 'AKŞAM', 'ZAMAN', 'SÜPER', 'GÜZEL',
    'TEMİZ', 'HIZLI', 'CESUR', 'BİLGE', 'SAKİN', 'MUTLU', 'UYGAR', 'SEVGİ', 'SAYGI', 'BARIŞ',
    'HAYAL', 'MASAL', 'ROMAN', 'TEKER', 'VAPUR', 'METRE', 'LİTRE',
  ].includes(w),
);

export const CODENAMES_WORDS: readonly string[] = [
  'GÜNEŞ', 'AY', 'YILDIZ', 'ROKET', 'DENİZ', 'ADA', 'ORMAN', 'DAĞ', 'NEHİR', 'KAR',
  'KEDİ', 'ASLAN', 'KARTAL', 'BALIK', 'PENGUEN', 'OKUL', 'KİTAP', 'KALEM', 'TAHTA', 'ZİL',
  'SAAT', 'PUSULA', 'HARİTA', 'KÖPRÜ', 'KALE', 'GEMİ', 'UÇAK', 'TREN', 'BİSİKLET', 'ARABA',
  'ELMA', 'PİZZA', 'DONDURMA', 'ÇAY', 'KAHVE', 'PİYANO', 'GİTAR', 'RESİM', 'TİYATRO', 'FİLM',
  'FUTBOL', 'SATRANÇ', 'ROBOT', 'KOD', 'MİKROSKOP', 'VOLKAN', 'ÇÖL', 'YAĞMUR', 'ŞEMSİYE', 'TAÇ',
  'ALTIN', 'ELMAS', 'ANAHTAR', 'KAPI', 'PENCERE', 'ÇADIR', 'ATEŞ', 'BULUT', 'RÜZGAR', 'MÜZE',
];

export const SPYFALL_LOCATIONS: readonly string[] = [
  'Okul Kantini',
  'Kütüphane',
  'Uzay İstasyonu',
  'Havalimanı',
  'Müze',
  'Lunapark',
  'Tren İstasyonu',
  'Bilim Laboratuvarı',
  'Stadyum',
  'Kamp Alanı',
  'Tiyatro Salonu',
  'Akvaryum',
];

export const SPYFALL_PROMPTS: readonly string[] = [
  'Burada en çok hangi sesi duyarsın?',
  'Buraya genelde kiminle gelirsin?',
  'Burada yanına mutlaka alman gereken bir eşya nedir?',
  'Burada koşmak serbest mi?',
  'Burada hava nasıl olur (sıcak/soğuk/kapalı)?',
  'Burada çalışan biri ne giyer?',
  'Burada ne kadar süre kalırsın?',
  'Burada en sevdiğin köşe neresi olurdu?',
];

/**
 * Türkiye haritası normalize koordinatları (x: 26°E..45°E -> 0.04..0.96, y: 42.1°N..35.8°N -> 0.08..0.90).
 */
export interface TurkeyCity {
  name: string;
  hint: string;
  x: number;
  y: number;
}

export const TURKEY_CITIES: readonly TurkeyCity[] = [
  { name: 'İstanbul', hint: 'İki kıtayı birbirine bağlayan boğaz şehri', x: 0.19, y: 0.22 },
  { name: 'Ankara', hint: 'Türkiye Cumhuriyeti’nin başkenti', x: 0.39, y: 0.38 },
  { name: 'İzmir', hint: 'Ege’nin incisi, Saat Kulesi ile ünlü', x: 0.11, y: 0.56 },
  { name: 'Antalya', hint: 'Akdeniz’in turizm başkenti', x: 0.28, y: 0.78 },
  { name: 'Bursa', hint: 'Uludağ ve Yeşil Türbe ile tanınır', x: 0.20, y: 0.33 },
  { name: 'Konya', hint: 'Mevlana ve geniş ovalarıyla ünlü', x: 0.38, y: 0.62 },
  { name: 'Adana', hint: 'Çukurova ve Taşköprü', x: 0.52, y: 0.76 },
  { name: 'Gaziantep', hint: 'Zeugma ve baklavasıyla meşhur', x: 0.63, y: 0.76 },
  { name: 'Trabzon', hint: 'Sümela Manastırı ve Karadeniz kıyısı', x: 0.72, y: 0.23 },
  { name: 'Samsun', hint: '19 Mayıs 1919’da kurtuluş meşalesinin yakıldığı şehir', x: 0.55, y: 0.20 },
  { name: 'Erzurum', hint: 'Palandöken ve Çifte Minareli Medrese', x: 0.79, y: 0.38 },
  { name: 'Van', hint: 'Türkiye’nin en büyük gölünün kıyısında', x: 0.90, y: 0.54 },
  { name: 'Diyarbakır', hint: 'Tarihî surları ve Dicle Nehri', x: 0.75, y: 0.62 },
  { name: 'Eskişehir', hint: 'Porsuk Çayı ve lületaşı', x: 0.29, y: 0.41 },
  { name: 'Kayseri', hint: 'Erciyes Dağı’nın eteğindeki şehir', x: 0.53, y: 0.54 },
  { name: 'Çanakkale', hint: 'Truva ve 18 Mart Deniz Zaferi', x: 0.08, y: 0.34 },
  { name: 'Muğla', hint: 'Bodrum, Fethiye ve Marmaris’in ili', x: 0.17, y: 0.75 },
  { name: 'Nevşehir', hint: 'Peri bacaları ve Kapadokya', x: 0.48, y: 0.55 },
  { name: 'Şanlıurfa', hint: 'Göbeklitepe ve Balıklıgöl', x: 0.69, y: 0.74 },
  { name: 'Kars', hint: 'Ani Harabeleri ve Doğu Ekspresi’nin son durağı', x: 0.88, y: 0.28 },
];

export interface TriviaStatement {
  statement: string;
  correct: boolean;
  fact: string;
}

export const TRIVIA_TF_BANK: readonly TriviaStatement[] = [
  { statement: 'Ahtapotların üç tane kalbi vardır.', correct: true, fact: 'Ahtapotların ikisi solungaçlara, biri vücuda kan pompalayan 3 kalbi vardır.' },
  { statement: 'Muz aslında bir ağaçta değil, dev bir otsu bitkide yetişir.', correct: true, fact: 'Muz bitkisinin odunsu gövdesi yoktur; dünyanın en büyük otsu bitkilerindendir.' },
  { statement: 'Venüs gezegeni kendi ekseni etrafında Güneş etrafındaki dönüşünden daha hızlı döner.', correct: false, fact: 'Venüs’te 1 gün (243 Dünya günü), 1 yıldan (225 Dünya günü) daha uzundur!' },
  { statement: 'Bal, uygun koşullarda saklandığında binlerce yıl bozulmadan kalabilir.', correct: true, fact: 'Antik Mısır mezarlarında bulunan 3000 yıllık balın hâlâ yenilebilir olduğu görülmüştür.' },
  { statement: 'Penguenler Kuzey Kutbu’nda doğal olarak yaşar.', correct: false, fact: 'Penguenler Güney Yarımküre’de yaşar; Kuzey Kutbu’nda kutup ayıları vardır.' },
  { statement: 'İnsan burnu yalnızca 100 farklı kokuyu ayırt edebilir.', correct: false, fact: 'Araştırmalar insan burnunun milyarlarca hatta trilyonlarca kokuyu ayırt edebildiğini gösterir.' },
  { statement: 'Zürafaların boynunda insanlardakiyle aynı sayıda (7) boyun omuru vardır.', correct: true, fact: 'Sayı aynıdır ama zürafaların her bir boyun omuru yaklaşık 25 cm uzunluğundadır.' },
  { statement: 'Çin Seddi çıplak gözle Ay’dan kolayca görülebilir.', correct: false, fact: 'Astronotlar Çin Seddi’nin Ay’dan çıplak gözle görülemediğini doğrulamıştır.' },
  { statement: 'Köpekbalıklarının vücudunda hiç kemik yoktur.', correct: true, fact: 'Köpekbalıklarının iskeleti tamamen kıkırdaktan oluşur.' },
  { statement: 'Yıldırım aynı yere asla iki kez düşmez.', correct: false, fact: 'Yüksek binalara (ör. Empire State) her yıl onlarca kez yıldırım düşer.' },
  { statement: 'Dünya’daki oksijenin büyük kısmı okyanuslardaki fitoplanktonlar tarafından üretilir.', correct: true, fact: 'Oksijenin yaklaşık %50–70’i denizlerdeki mikroskobik bitkilerden gelir.' },
  { statement: 'Kelebekler tat alma duyularını ayaklarıyla kullanır.', correct: true, fact: 'Kelebekler kondukları yaprağın tadını ayaklarındaki sensörlerle anlar.' },
];
