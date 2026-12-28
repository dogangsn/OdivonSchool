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
  ['/teneffus', '0.8', 'monthly'],
  ['/kutuphane', '0.8', 'monthly'],
  ['/araclar', '0.8', 'monthly'],
  ['/simulasyonlar', '0.8', 'monthly'],
  ['/lgs', '0.9', 'monthly'],
  ['/minik', '0.9', 'monthly'],
  ['/yks', '0.9', 'monthly'],
  ['/kpss', '0.9', 'monthly'],
  ['/puan-hesaplama', '0.9', 'monthly'],
  ['/canlandirmalar', '0.8', 'monthly'],
  ['/osmanli-tarihi', '0.8', 'monthly'],
  ['/bilim-insanlari', '0.8', 'monthly'],
  ['/canlandirma/gunes-sistemi', '0.7', 'monthly'],
  ['/canlandirma/mevsimler', '0.7', 'monthly'],
  ['/canlandirma/hucre', '0.7', 'monthly'],
  ['/canlandirma/geometrik-cisimler', '0.7', 'monthly'],
  ['/canlandirma/atom-modeli', '0.7', 'monthly'],
  ['/simulasyon/acilar', '0.7', 'monthly'],
  ['/simulasyon/ucgen', '0.7', 'monthly'],
  ['/simulasyon/alan-cevre', '0.7', 'monthly'],
  ['/simulasyon/ayin-evreleri', '0.7', 'monthly'],
  ['/simulasyon/elektrik-devresi', '0.7', 'monthly'],
  ['/simulasyon/yogunluk', '0.7', 'monthly'],
  ['/araclar/sans-carki', '0.7', 'monthly'],
  ['/araclar/geri-sayim', '0.7', 'monthly'],
  ['/araclar/kac-ders-kaldi', '0.7', 'monthly'],
  ['/araclar/grup', '0.7', 'monthly'],
  ['/araclar/rastgele-ogrenci', '0.7', 'monthly'],
  ['/araclar/ses-olcer', '0.7', 'monthly'],
  ['/araclar/trafik-isigi', '0.7', 'monthly'],
  ['/araclar/beyaz-tahta', '0.7', 'monthly'],
  ['/araclar/kelime-avi', '0.8', 'monthly'],
  ['/araclar/goz-jimnastigi', '0.7', 'monthly'],
  ['/araclar/oturma-plani', '0.7', 'monthly'],
  ['/araclar/puan-tablosu', '0.7', 'monthly'],
  ['/araclar/zar', '0.7', 'monthly'],
  ['/araclar/ders-akisi', '0.7', 'monthly'],
  ['/araclar/nefes-molasi', '0.7', 'monthly'],
  ['/araclar/islem-kagidi', '0.8', 'monthly'],
  ['/araclar/grafik-hesap-makinesi', '0.8', 'monthly'],
  ['/araclar/takdir-tesekkur', '0.9', 'monthly'],
  ['/araclar/periyodik-tablo', '0.8', 'monthly'],
  ['/araclar/pomodoro', '0.8', 'monthly'],
  ['/araclar/birim-cevirici', '0.8', 'monthly'],
  ['/araclar/kelime-bulutu', '0.7', 'monthly'],
  ['/okuma', '0.7', 'weekly'],
  ['/okuma/gunun-okumasi', '0.6', 'daily'],
  ['/okuma-kurdu', '0.6', 'monthly'],
  ['/evraklar', '0.8', 'monthly'],
  ['/fiyatlandirma', '0.7', 'monthly'],
];

function readJson(rel) {
  try {
    return JSON.parse(fs.readFileSync(path.join(PUBLIC, rel), 'utf8'));
  } catch {
    console.warn(`[sitemap] ${rel} okunamadı, atlandı`);
    return [];
  }
}

function fileDate(absPath) {
  try {
    return fs.statSync(absPath).mtime.toISOString().slice(0, 10);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const staticDate = fileDate(path.join(__dirname, '..', 'src', 'app', 'core', 'services', 'seo.ts'));
const defterDate = fileDate(path.join(PUBLIC, 'defter', 'index.json'));
const booksDate = fileDate(path.join(PUBLIC, 'kutuphane', 'kitaplar.json'));
const ottomanPath = path.join(__dirname, '..', 'src', 'app', 'core', 'ottoman-history.ts');
const ottomanDate = fileDate(ottomanPath);
const heroPath = path.join(__dirname, '..', 'src', 'app', 'core', 'hero-lessons.ts');
const heroDate = fileDate(heroPath);

const urls = STATIC.map(([p, priority, changefreq]) => ({
  loc: SITE + p,
  priority,
  changefreq,
  lastmod: staticDate,
}));

for (const n of readJson('defter/index.json')) {
  if (n.hasNote === false) continue;
  urls.push({
    loc: `${SITE}/defter-notlari/${encodeURIComponent(n.slug)}`,
    priority: '0.8',
    changefreq: 'monthly',
    lastmod: defterDate,
  });
}
for (const b of readJson('kutuphane/kitaplar.json')) {
  urls.push({
    loc: `${SITE}/kutuphane/${b.id}`,
    priority: '0.5',
    changefreq: 'yearly',
    lastmod: booksDate,
  });
}

// Osmanlı Tarihi — 36 padişah biyografi sayfası (/osmanli-tarihi/:slug)
try {
  const ottomanSrc = fs.readFileSync(ottomanPath, 'utf8');
  const slugMatches = [...ottomanSrc.matchAll(/slug:\s*'([a-z0-9-]+)'/g)];
  for (const [, slug] of slugMatches) {
    urls.push({
      loc: `${SITE}/osmanli-tarihi/${slug}`,
      priority: '0.7',
      changefreq: 'monthly',
      lastmod: ottomanDate,
    });
  }
} catch {
  console.warn('[sitemap] ottoman-history.ts okunamadı, padişah sayfaları atlandı');
}

// Bilim İnsanları — tüm biyografi sayfaları (/bilim-insanlari/:slug)
try {
  const scientistFiles = [
    path.join(__dirname, '..', 'src', 'app', 'core', 'scientists-data-ancient.ts'),
    path.join(__dirname, '..', 'src', 'app', 'core', 'scientists-data-modern.ts'),
    path.join(__dirname, '..', 'src', 'app', 'core', 'scientists-data-contemporary.ts'),
    path.join(__dirname, '..', 'src', 'app', 'core', 'scientists-data-expanded.ts'),
  ];
  for (const filePath of scientistFiles) {
    const src = fs.readFileSync(filePath, 'utf8');
    const modDate = fileDate(filePath);
    for (const [, slug] of src.matchAll(/slug:\s*'([a-z0-9-]+)'/g)) {
      urls.push({
        loc: `${SITE}/bilim-insanlari/${slug}`,
        priority: '0.7',
        changefreq: 'monthly',
        lastmod: modDate,
      });
    }
  }
} catch {
  console.warn('[sitemap] scientists data okunamadı, bilim insanı sayfaları atlandı');
}

// Kahramanla Ders — etkileşimli 3B konu anlatımları (/konu/:slug)
try {
  const heroSrc = fs.readFileSync(heroPath, 'utf8');
  const slugMatches = [...heroSrc.matchAll(/slug:\s*'([a-z0-9-]+)'/g)];
  for (const [, slug] of slugMatches) {
    urls.push({
      loc: `${SITE}/konu/${slug}`,
      priority: '0.7',
      changefreq: 'monthly',
      lastmod: heroDate,
    });
  }
} catch {
  console.warn('[sitemap] hero-lessons.ts okunamadı, konu sayfaları atlandı');
}

const xml =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls
    .map(
      (u) =>
        `  <url><loc>${esc(u.loc)}</loc><lastmod>${u.lastmod}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`,
    )
    .join('\n') +
  '\n</urlset>\n';

fs.writeFileSync(path.join(PUBLIC, 'sitemap.xml'), xml);
console.log(`[sitemap] ${urls.length} adres yazıldı → public/sitemap.xml`);
