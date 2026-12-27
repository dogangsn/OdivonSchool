/**
 * Teneffüs Oyunları için yaş bandına uygun Türkçe kelime havuzları:
 * - İsim/Şehir/Hayvan alfabesi & kategorileri
 * - Tabu kart desteleri (yasaklı kelimelerle)
 * - Adam Asmaca kelimeleri
 * - Çiz ve Bil kelimeleri
 */
import type { GradeBand } from '../../../src/app/models/teneffus/catalog';

export const ISIM_SEHIR_LETTERS = [
  'A', 'B', 'C', 'Ç', 'D', 'E', 'F', 'G', 'H', 'I', 'İ',
  'K', 'L', 'M', 'N', 'O', 'Ö', 'P', 'R', 'S', 'Ş', 'T', 'U', 'Ü', 'V', 'Y', 'Z',
] as const;

export const DEFAULT_ISIM_SEHIR_CATEGORIES = ['İsim', 'Şehir', 'Hayvan', 'Bitki', 'Eşya'] as const;

export interface TabuCard {
  word: string;
  forbidden: [string, string, string, string, string];
  bands: GradeBand[];
}

export const TABU_CARDS: readonly TabuCard[] = [
  { word: 'OKUL', forbidden: ['Öğrenci', 'Öğretmen', 'Sınıf', 'Ders', 'Teneffüs'], bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'KÜTÜPHANE', forbidden: ['Kitap', 'Okumak', 'Sessiz', 'Raf', 'Ödünç'], bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'GÜNEŞ', forbidden: ['Sıcak', 'Sarı', 'Gökyüzü', 'Yaz', 'Işık'], bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'BİSİKLET', forbidden: ['Pedal', 'Tekerlek', 'Sürmek', 'İki', 'Kask'], bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'DONDURMA', forbidden: ['Soğuk', 'Yaz', 'Külah', 'Tatlı', 'Erimek'], bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'KALEM', forbidden: ['Yazmak', 'Defter', 'Silgi', 'Uç', 'Kurşun'], bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'FUTBOL', forbidden: ['Top', 'Gol', 'Kale', 'Maç', 'Takım'], bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'DENİZ', forbidden: ['Su', 'Yüzmek', 'Tuzlu', 'Dalga', 'Plaj'], bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'YAĞMUR', forbidden: ['Bulut', 'Islak', 'Şemsiye', 'Damla', 'Hava'], bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'ASTRONOT', forbidden: ['Uzay', 'Ay', 'Roket', 'Kıyafet', 'Gezegen'], bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'PUSULA', forbidden: ['Yön', 'Kuzey', 'İğne', 'Harita', 'Mıknatıs'], bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'FOTOSENTEZ', forbidden: ['Bitki', 'Güneş', 'Oksijen', 'Yaprak', 'Klorofil'], bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'TELEFON', forbidden: ['Aramak', 'Ekran', 'Mesaj', 'Akıllı', 'Konuşmak'], bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'PİZZA', forbidden: ['Hamur', 'Peynir', 'İtalya', 'Dilim', 'Fırın'], bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'MÜZE', forbidden: ['Tarih', 'Eser', 'Gezmek', 'Eski', 'Sergi'], bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'VOLKAN', forbidden: ['Lav', 'Dağ', 'Patlamak', 'Ateş', 'Yanardağ'], bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'KAHVALTI', forbidden: ['Sabah', 'Peynir', 'Çay', 'Yumurta', 'Ekmek'], bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'ŞEMSİYE', forbidden: ['Yağmur', 'Islanmak', 'Açmak', 'Güneş', 'Tutmak'], bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'MİKROSKOP', forbidden: ['Küçük', 'Hücre', 'Laboratuvar', 'Mercek', 'Büyütmek'], bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'ROBOT', forbidden: ['Makine', 'Yapay', 'Kod', 'Metal', 'İnsan'], bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'PİYANO', forbidden: ['Tuş', 'Müzik', 'Siyah', 'Beyaz', 'Çalmak'], bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'ÇÖL', forbidden: ['Kum', 'Sıcak', 'Deve', 'Susuz', 'Kaktüs'], bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'GÖKKUŞAĞI', forbidden: ['Renk', 'Yağmur', 'Güneş', 'Yedi', 'Gökyüzü'], bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'SATRANÇ', forbidden: ['Şah', 'Mat', 'Tahta', 'Piyon', 'Vezir'], bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'DEPREM', forbidden: ['Sallamak', 'Fay', 'Yer', 'Afet', 'Bina'], bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'TELESKOP', forbidden: ['Yıldız', 'Uzay', 'Bakmak', 'Gezegen', 'Mercek'], bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'PENGUEN', forbidden: ['Kutup', 'Kuş', 'Uçmak', 'Buz', 'Siyah'], bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'KÖPRÜ', forbidden: ['Nehir', 'Geçmek', 'Yol', 'Asma', 'Boğaz'], bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'ALGORİTMA', forbidden: ['Kod', 'Bilgisayar', 'Adım', 'Yazılım', 'Problem'], bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'YERÇEKİMİ', forbidden: ['Newton', 'Elma', 'Düşmek', 'Dünya', 'Kuvvet'], bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'ORMAN', forbidden: ['Ağaç', 'Yeşil', 'Doğa', 'Hayvan', 'Piknik'], bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'TİYATRO', forbidden: ['Sahne', 'Oyuncu', 'Perde', 'Alkış', 'İzlemek'], bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'KARNE', forbidden: ['Not', 'Tatil', 'Okul', 'Takdir', 'Dönem'], bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'SAAT', forbidden: ['Zaman', 'Akrep', 'Yelkovan', 'Kol', 'Dakika'], bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'UÇAK', forbidden: ['Hava', 'Kanat', 'Pilot', 'Yolcu', 'Havalimanı'], bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'KAMP', forbidden: ['Çadır', 'Ateş', 'Doğa', 'Orman', 'Uyku'], bands: ['ortaokul', 'lise', 'genel'] },
];

export interface HangmanEntry {
  word: string;
  category: string;
  bands: GradeBand[];
}

export const HANGMAN_WORDS: readonly HangmanEntry[] = [
  { word: 'KELEBEK', category: 'Hayvan', bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'KAPLUMBAĞA', category: 'Hayvan', bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'ZÜRAFA', category: 'Hayvan', bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'PENGUEN', category: 'Hayvan', bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'KÜTÜPHANE', category: 'Okul', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'MATEMATİK', category: 'Ders', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'COĞRAFYA', category: 'Ders', bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'GEZEGEN', category: 'Uzay', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'TELESKOP', category: 'Bilim', bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'BİLİMSEL', category: 'Bilim', bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'BİSİKLET', category: 'Ulaşım', bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'HELİKOPTER', category: 'Ulaşım', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'ÇİKOLATA', category: 'Yiyecek', bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'MANDALİNA', category: 'Meyve', bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'ÇİLEKLİ', category: 'Yiyecek', bands: ['ilkokul', 'genel'] },
  { word: 'İSTANBUL', category: 'Şehir', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'KAPADOKYA', category: 'Yer', bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'BASKETBOL', category: 'Spor', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'VOLEYBOL', category: 'Spor', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'GÖKKUŞAĞI', category: 'Doğa', bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'ŞELALE', category: 'Doğa', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'MİKROSKOP', category: 'Bilim', bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'ALGORİTMA', category: 'Teknoloji', bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'BİLGİSAYAR', category: 'Teknoloji', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'DENİZALTI', category: 'Ulaşım', bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'YANARDAĞ', category: 'Doğa', bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'CUMHURİYET', category: 'Tarih', bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'ELEKTRİK', category: 'Bilim', bands: ['ortaokul', 'lise', 'genel'] },
];

export const DRAW_WORDS: readonly { word: string; bands: GradeBand[] }[] = [
  { word: 'GÜNEŞ', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'EV', bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'KEDİ', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'ARABA', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'AĞAÇ', bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'BALIK', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'UÇAK', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'ROKET', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'ŞEMSİYE', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'DONDURMA', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'GÖZLÜK', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'SAAT', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'KİTAP', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'KALEM', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'BİSİKLET', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'KARDAN ADAM', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'GEMİ', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'KALE', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'GİTAR', bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'KAMERA', bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'ROBOT', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'PİZZA', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'KELEBEK', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'YILDIZ', bands: ['ilkokul', 'ortaokul', 'genel'] },
  { word: 'KÖPRÜ', bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'ÇADIR', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'AMPUL', bands: ['ortaokul', 'lise', 'genel'] },
  { word: 'TELEFON', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'TAÇ', bands: ['ilkokul', 'ortaokul', 'lise', 'genel'] },
  { word: 'ELMA', bands: ['ilkokul', 'ortaokul', 'genel'] },
];

export function filterByBand<T extends { bands: GradeBand[] }>(items: readonly T[], band: GradeBand): T[] {
  if (band === 'genel') return [...items];
  const matched = items.filter((i) => i.bands.includes(band));
  return matched.length >= 5 ? matched : [...items];
}
