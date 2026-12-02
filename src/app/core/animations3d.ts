/** 3B canlandırmalar: sahne listesi ve sahnelerin arkasındaki saf veri/hesaplar. */

export interface Anim3dInfo {
  slug: string;
  title: string;
  emoji: string;
  subject: 'Fen Bilimleri' | 'Matematik';
  grades: string;
  summary: string;
  /** Short tasks shown beside the scene. */
  tasks: string[];
}

export const ANIMATIONS_3D: Anim3dInfo[] = [
  {
    slug: 'gunes-sistemi',
    title: 'Güneş Sistemi',
    emoji: '🪐',
    subject: 'Fen Bilimleri',
    grades: '4-7',
    summary: 'Gezegenleri Güneş’in çevresinde döndür, hızlandır, birine dokunup özelliklerini incele.',
    tasks: ['Güneş’e en yakın gezegeni bul.', 'Halkalı gezegene dokun: adı ne?', 'Hızı artır: hangi gezegen turunu en önce tamamlıyor?'],
  },
  {
    slug: 'mevsimler',
    title: 'Dünya’nın hareketleri ve mevsimler',
    emoji: '🌍',
    subject: 'Fen Bilimleri',
    grades: '5-8',
    summary: 'Eksen eğikliğiyle Dünya’yı Güneş’in çevresinde dolaştır; gece-gündüz ve mevsimleri gör.',
    tasks: ['Kuzey yarım kürede yaz hangi konumda?', 'Eksen eğikliğini 0° yap: mevsimler ne olur?', 'Gece ile gündüzü ayıran çizgiyi izle.'],
  },
  {
    slug: 'hucre',
    title: 'Hayvan hücresi',
    emoji: '🧫',
    subject: 'Fen Bilimleri',
    grades: '6-7',
    summary: 'Hücreyi çevir, yakınlaş; organellere dokunarak görevlerini öğren.',
    tasks: ['Hücrenin enerji santralini bul.', 'Kalıtım bilgisi nerede saklanır?', 'Hücre zarını gizle ve içeriye bak.'],
  },
  {
    slug: 'geometrik-cisimler',
    title: 'Geometrik cisimler',
    emoji: '🧊',
    subject: 'Matematik',
    grades: '5-8',
    summary: 'Küp, prizma, piramit, silindir, koni ve küreyi çevir; köşe, ayrıt ve yüz say.',
    tasks: ['Kare prizmanın kaç ayrıtı var?', 'Hangi cisimlerin köşesi yok?', 'Köşe − ayrıt + yüz her çokyüzlüde kaç çıkıyor?'],
  },
  {
    slug: 'atom-modeli',
    title: 'Atom modeli',
    emoji: '⚛️',
    subject: 'Fen Bilimleri',
    grades: '7-8',
    summary: 'İlk 20 elementin çekirdeğini ve katmanlardaki elektronlarını 3B incele.',
    tasks: ['Karbonun kaç elektron katmanı var?', 'Son katmanında 8 elektron olan elementleri bul.', 'Proton sayısı artınca ne değişiyor?'],
  },
];

export function anim3d(slug: string): Anim3dInfo | undefined {
  return ANIMATIONS_3D.find((a) => a.slug === slug);
}

// ------------------------------------------------------------ Güneş Sistemi
export interface Planet {
  name: string;
  /** Average distance from the Sun, AU. */
  au: number;
  /** Orbital period in Earth days. */
  periodDays: number;
  /** Mean radius, km. */
  radiusKm: number;
  moons: number;
  color: number;
  rings?: boolean;
  fact: string;
  kind: 'karasal' | 'gazlı';
}

export const PLANETS: Planet[] = [
  { name: 'Merkür', au: 0.39, periodDays: 88, radiusKm: 2440, moons: 0, color: 0x9ca3af, kind: 'karasal', fact: 'Güneş’e en yakın ve en küçük gezegendir.' },
  { name: 'Venüs', au: 0.72, periodDays: 225, radiusKm: 6052, moons: 0, color: 0xe7c17a, kind: 'karasal', fact: 'Kalın atmosferi yüzünden en sıcak gezegendir.' },
  { name: 'Dünya', au: 1, periodDays: 365.25, radiusKm: 6371, moons: 1, color: 0x3b82f6, kind: 'karasal', fact: 'Yüzeyinde sıvı su ve yaşam olduğu bilinen tek gezegendir.' },
  { name: 'Mars', au: 1.52, periodDays: 687, radiusKm: 3390, moons: 2, color: 0xdc6b3c, kind: 'karasal', fact: 'Toprağındaki demir oksit nedeniyle kızıl görünür.' },
  { name: 'Jüpiter', au: 5.2, periodDays: 4333, radiusKm: 69911, moons: 95, color: 0xd6a77a, kind: 'gazlı', fact: 'Güneş Sistemi’nin en büyük gezegenidir.' },
  { name: 'Satürn', au: 9.58, periodDays: 10759, radiusKm: 58232, moons: 146, color: 0xe9d39b, rings: true, kind: 'gazlı', fact: 'Belirgin halkaları buz ve kaya parçalarından oluşur.' },
  { name: 'Uranüs', au: 19.2, periodDays: 30687, radiusKm: 25362, moons: 28, color: 0x93e0e3, kind: 'gazlı', fact: 'Ekseni çok eğik olduğu için yan yatmış gibi döner.' },
  { name: 'Neptün', au: 30.05, periodDays: 60190, radiusKm: 24622, moons: 16, color: 0x3f6fd8, kind: 'gazlı', fact: 'Güneş’e en uzak gezegendir; çok güçlü rüzgârları vardır.' },
];

/**
 * Real distances do not fit on a screen, so the scene uses a square-root scale
 * (order is kept, inner planets stay visible).
 */
export function sceneDistance(au: number): number {
  return 6 + Math.sqrt(au) * 9;
}

export function sceneRadius(radiusKm: number): number {
  return 0.35 + Math.cbrt(radiusKm / 6371) * 0.55;
}

/** Angle (radians) after `days` of simulated time. */
export function orbitAngle(periodDays: number, days: number): number {
  return ((days / periodDays) * Math.PI * 2) % (Math.PI * 2);
}

// ------------------------------------------------------------ Mevsimler
/**
 * Earth's position angle around the Sun (0 = 21 Haziran for the scene) → mevsim in
 * the northern hemisphere. With no tilt there are no seasons.
 */
export function northSeason(angleRad: number, tiltDeg: number): 'Yaz' | 'Sonbahar' | 'Kış' | 'İlkbahar' | 'Mevsim yok' {
  if (Math.abs(tiltDeg) < 1) return 'Mevsim yok';
  const a = ((angleRad % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const q = Math.floor(((a + Math.PI / 4) % (2 * Math.PI)) / (Math.PI / 2));
  return (['Yaz', 'Sonbahar', 'Kış', 'İlkbahar'] as const)[q];
}

/** Calendar label for the four key positions. */
export function keyDate(angleRad: number): string | null {
  const a = ((angleRad % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const near = (t: number) => Math.abs(a - t) < 0.06 || Math.abs(a - t - 2 * Math.PI) < 0.06;
  if (near(0)) return '21 Haziran: Kuzey yarım kürede en uzun gündüz';
  if (near(Math.PI / 2)) return '23 Eylül: Gece ve gündüz eşit';
  if (near(Math.PI)) return '21 Aralık: Kuzey yarım kürede en uzun gece';
  if (near((3 * Math.PI) / 2)) return '21 Mart: Gece ve gündüz eşit';
  return null;
}

// ------------------------------------------------------------ Hücre
export interface Organelle {
  id: string;
  name: string;
  job: string;
  color: number;
}

export const ORGANELLES: Organelle[] = [
  { id: 'zar', name: 'Hücre zarı', job: 'Hücreyi çevreler, madde giriş-çıkışını denetler.', color: 0x60a5fa },
  { id: 'sitoplazma', name: 'Sitoplazma', job: 'Organellerin içinde bulunduğu sıvı; birçok tepkime burada olur.', color: 0xbfdbfe },
  { id: 'cekirdek', name: 'Çekirdek', job: 'Kalıtım maddesini (DNA) taşır, hücrenin yönetim merkezidir.', color: 0x8b5cf6 },
  { id: 'mitokondri', name: 'Mitokondri', job: 'Besinlerden enerji üretir: hücrenin enerji santrali.', color: 0xf97316 },
  { id: 'ribozom', name: 'Ribozom', job: 'Protein üretir.', color: 0x1e293b },
  { id: 'golgi', name: 'Golgi cisimciği', job: 'Üretilen maddeleri paketler ve salgılar.', color: 0xfacc15 },
  { id: 'er', name: 'Endoplazmik retikulum', job: 'Hücre içinde madde taşıyan kanallar.', color: 0x22c55e },
  { id: 'lizozom', name: 'Lizozom', job: 'Sindirim enzimleri taşır, yıpranan parçaları sindirir.', color: 0xef4444 },
  { id: 'koful', name: 'Koful', job: 'Su ve maddeleri depolar; hayvan hücresinde küçüktür.', color: 0x67e8f9 },
  { id: 'sentrozom', name: 'Sentrozom', job: 'Hücre bölünmesinde görev alır (bitki hücresinde yoktur).', color: 0xa3a3a3 },
];

// ------------------------------------------------------------ Geometrik cisimler
export interface Solid {
  id: string;
  name: string;
  /** Köşe, ayrıt, yüz: shown only for polyhedra (curved solids are described in `note`). */
  vertices: number;
  edges: number;
  faces: number;
  polyhedron: boolean;
  volume: string;
  note: string;
}

export const SOLIDS: Solid[] = [
  { id: 'kup', name: 'Küp', vertices: 8, edges: 12, faces: 6, polyhedron: true, volume: 'V = a³', note: 'Bütün yüzleri eş karedir.' },
  { id: 'kare-prizma', name: 'Kare prizma', vertices: 8, edges: 12, faces: 6, polyhedron: true, volume: 'V = a² · h', note: 'Tabanları kare, yan yüzleri dikdörtgendir.' },
  { id: 'ucgen-prizma', name: 'Üçgen prizma', vertices: 6, edges: 9, faces: 5, polyhedron: true, volume: 'V = (taban alanı) · h', note: 'İki üçgen taban, üç dikdörtgen yan yüz.' },
  { id: 'kare-piramit', name: 'Kare piramit', vertices: 5, edges: 8, faces: 5, polyhedron: true, volume: 'V = (a² · h) / 3', note: 'Yan yüzleri tepe noktasında birleşen üçgenlerdir.' },
  { id: 'silindir', name: 'Silindir', vertices: 0, edges: 2, faces: 3, polyhedron: false, volume: 'V = π · r² · h', note: 'İki daire taban ve kıvrık bir yan yüzeyden oluşur; köşesi yoktur.' },
  { id: 'koni', name: 'Koni', vertices: 1, edges: 1, faces: 2, polyhedron: false, volume: 'V = (π · r² · h) / 3', note: 'Bir daire taban, kıvrık bir yan yüzey ve bir tepe noktasından oluşur.' },
  { id: 'kure', name: 'Küre', vertices: 0, edges: 0, faces: 1, polyhedron: false, volume: 'V = (4/3) · π · r³', note: 'Yüzeyindeki her nokta merkeze eşit uzaklıktadır; köşesi ve tabanı yoktur.' },
];

/** Euler: V − E + F = 2 for every convex polyhedron. */
export function eulerValue(s: Pick<Solid, 'vertices' | 'edges' | 'faces'>): number {
  return s.vertices - s.edges + s.faces;
}

// ------------------------------------------------------------ Atom modeli
export const ELEMENTS: { z: number; symbol: string; name: string }[] = [
  { z: 1, symbol: 'H', name: 'Hidrojen' },
  { z: 2, symbol: 'He', name: 'Helyum' },
  { z: 3, symbol: 'Li', name: 'Lityum' },
  { z: 4, symbol: 'Be', name: 'Berilyum' },
  { z: 5, symbol: 'B', name: 'Bor' },
  { z: 6, symbol: 'C', name: 'Karbon' },
  { z: 7, symbol: 'N', name: 'Azot' },
  { z: 8, symbol: 'O', name: 'Oksijen' },
  { z: 9, symbol: 'F', name: 'Flor' },
  { z: 10, symbol: 'Ne', name: 'Neon' },
  { z: 11, symbol: 'Na', name: 'Sodyum' },
  { z: 12, symbol: 'Mg', name: 'Magnezyum' },
  { z: 13, symbol: 'Al', name: 'Alüminyum' },
  { z: 14, symbol: 'Si', name: 'Silisyum' },
  { z: 15, symbol: 'P', name: 'Fosfor' },
  { z: 16, symbol: 'S', name: 'Kükürt' },
  { z: 17, symbol: 'Cl', name: 'Klor' },
  { z: 18, symbol: 'Ar', name: 'Argon' },
  { z: 19, symbol: 'K', name: 'Potasyum' },
  { z: 20, symbol: 'Ca', name: 'Kalsiyum' },
];

/** Electrons per shell for Z = 1…20 (2, 8, 8, 2 rule taught in ortaokul). */
export function shells(z: number): number[] {
  const caps = [2, 8, 8, 2];
  const out: number[] = [];
  let left = Math.max(0, Math.min(20, Math.floor(z)));
  for (const cap of caps) {
    if (left <= 0) break;
    const n = Math.min(cap, left);
    out.push(n);
    left -= n;
  }
  return out;
}

/** Most common isotope's neutron count for Z = 1…20 (for drawing the nucleus). */
export const NEUTRONS = [0, 2, 4, 5, 6, 6, 7, 8, 10, 10, 12, 12, 14, 14, 16, 16, 18, 22, 20, 20];

export function periodAndGroup(z: number): { period: number; group: number } {
  const s = shells(z);
  const last = s[s.length - 1] ?? 0;
  const period = s.length;
  // 1A-8A grup (He is 8A).
  const group = z === 2 ? 8 : last;
  return { period, group };
}
