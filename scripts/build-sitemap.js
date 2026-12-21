// Her build öncesi çalışır (build-defter.js'ten sonra): public/sitemap.xml üretir.
// İçerik: herkese açık sabit sayfalar + her Defter Notu + Akıllı Kütüphane kitapları.
// Sabit sayfa listesi src/app/core/services/seo.ts içindeki PAGES ile aynı tutulmalı.
const fs = require('fs');
const path = require('path');

const SITE = 'https://school.odivon.com';
const PUBLIC = path.join(__dirname, '..', 'public');

const STATIC = [
  ['/', '1.0', 'weekly'],
  ['/kategoriler', '0.9', 'weekly'],
  ['/defter-notlari', '0.9', 'weekly'],
  ['/oyunlar', '0.8', 'weekly'],
  ['/kutuphane', '0.8', 'monthly'],
  ['/araclar', '0.8', 'monthly'],
  ['/simulasyonlar', '0.8', 'monthly'],
  ['/lgs', '0.9', 'monthly'],
  ['/minik', '0.9', 'monthly'],
  ['/yks', '0.9', 'monthly'],
  ['/kpss', '0.9', 'monthly'],
  ['/canlandirmalar', '0.8', 'monthly'],
  ['/osmanli-tarihi', '0.8', 'monthly'],
  ['/canlandirma/gunes-sistemi', '0.6', 'monthly'],
  ['/canlandirma/mevsimler', '0.6', 'monthly'],
  ['/canlandirma/hucre', '0.6', 'monthly'],
  ['/canlandirma/geometrik-cisimler', '0.6', 'monthly'],
  ['/canlandirma/atom-modeli', '0.6', 'monthly'],
  ['/kvkk', '0.3', 'yearly'],
  ['/gizlilik', '0.3', 'yearly'],
  ['/cerez-politikasi', '0.3', 'yearly'],
  ['/hesap-silme', '0.3', 'yearly'],
  ['/simulasyon/acilar', '0.6', 'monthly'],
  ['/simulasyon/ucgen', '0.6', 'monthly'],
  ['/simulasyon/alan-cevre', '0.6', 'monthly'],
  ['/simulasyon/ayin-evreleri', '0.6', 'monthly'],
  ['/simulasyon/elektrik-devresi', '0.6', 'monthly'],
  ['/simulasyon/yogunluk', '0.6', 'monthly'],
  ['/araclar/sans-carki', '0.6', 'monthly'],
  ['/araclar/geri-sayim', '0.6', 'monthly'],
  ['/araclar/kac-ders-kaldi', '0.6', 'monthly'],
  ['/araclar/grup', '0.6', 'monthly'],
  ['/araclar/rastgele-ogrenci', '0.6', 'monthly'],
  ['/araclar/ses-olcer', '0.6', 'monthly'],
  ['/araclar/trafik-isigi', '0.6', 'monthly'],
  ['/araclar/beyaz-tahta', '0.6', 'monthly'],
  ['/araclar/kelime-avi', '0.6', 'monthly'],
  ['/araclar/goz-jimnastigi', '0.6', 'monthly'],
  ['/araclar/oturma-plani', '0.6', 'monthly'],
  ['/araclar/puan-tablosu', '0.6', 'monthly'],
  ['/araclar/zar', '0.6', 'monthly'],
  ['/araclar/ders-akisi', '0.6', 'monthly'],
  ['/araclar/nefes-molasi', '0.6', 'monthly'],
  ['/araclar/islem-kagidi', '0.6', 'monthly'],
  ['/araclar/grafik-hesap-makinesi', '0.7', 'monthly'],
  ['/okuma', '0.7', 'weekly'],
  ['/okuma/gunun-okumasi', '0.6', 'daily'],
  ['/okuma-kurdu', '0.6', 'monthly'],
  ['/evraklar', '0.7', 'monthly'],
  ['/fiyatlandirma', '0.7', 'monthly'],
  ['/kayit', '0.5', 'yearly'],
];

function readJson(rel) {
  try {
    return JSON.parse(fs.readFileSync(path.join(PUBLIC, rel), 'utf8'));
  } catch {
    console.warn(`[sitemap] ${rel} okunamadı, atlandı`);
    return [];
  }
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const today = new Date().toISOString().slice(0, 10);
const urls = STATIC.map(([p, priority, changefreq]) => ({ loc: SITE + p, priority, changefreq }));

for (const n of readJson('defter/index.json')) {
  if (n.hasNote === false) continue;
  urls.push({ loc: `${SITE}/defter-notlari/${encodeURIComponent(n.slug)}`, priority: '0.7', changefreq: 'monthly' });
}
for (const b of readJson('kutuphane/kitaplar.json')) {
  urls.push({ loc: `${SITE}/kutuphane/${b.id}`, priority: '0.5', changefreq: 'yearly' });
}

// Osmanlı Tarihi — 36 padişah biyografi sayfası (/osmanli-tarihi/:slug)
try {
  const ottomanSrc = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'app', 'core', 'ottoman-history.ts'),
    'utf8',
  );
  const slugMatches = [...ottomanSrc.matchAll(/slug:\s*'([a-z0-9-]+)'/g)];
  for (const [, slug] of slugMatches) {
    urls.push({ loc: `${SITE}/osmanli-tarihi/${slug}`, priority: '0.7', changefreq: 'monthly' });
  }
} catch {
  console.warn('[sitemap] ottoman-history.ts okunamadı, padişah sayfaları atlandı');
}

const xml =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls
    .map(
      (u) =>
        `  <url><loc>${esc(u.loc)}</loc><lastmod>${today}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`,
    )
    .join('\n') +
  '\n</urlset>\n';

fs.writeFileSync(path.join(PUBLIC, 'sitemap.xml'), xml);
console.log(`[sitemap] ${urls.length} adres yazıldı → public/sitemap.xml`);
