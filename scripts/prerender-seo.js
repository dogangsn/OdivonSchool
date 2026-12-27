// Build sonrası çalışır (package.json "postbuild"):
// dist/odivon-school/browser/index.html şablonundan her herkese açık rota için
// statik <route>/index.html üretir.
//
// Neden? Saf SPA'da Googlebot ve sosyal medya paylaşım botları (WhatsApp, X, Telegram)
// tüm rotalarda boş <app-root> ve ana sayfa canonical'ını görüyordu. Bu script:
//  - Her sayfa için doğru <title>, <meta description>, <link rel="canonical">, OG/Twitter etiketleri
//  - Sayfa türüne uygun JSON-LD (LearningResource, Article, WebApplication, Book, BreadcrumbList, FAQPage)
//  - <app-root> içine tarayıcıda Angular yüklenince devralınan, botların anında okuduğu semantik HTML
// üretir. Cloudflare Workers Static Assets (html_handling: drop-trailing-slash) bu dosyaları
// doğrudan HTTP 200 ile kenar sunucudan (edge) sunar; sıfır Worker CPU maliyeti.

const fs = require('fs');
const path = require('path');

const SITE = 'https://school.odivon.com';
const SITE_NAME = 'OdivonSchool';
const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist', 'odivon-school', 'browser');
const PUBLIC = path.join(ROOT, 'public');
const TEMPLATE_PATH = path.join(DIST, 'index.html');

if (!fs.existsSync(TEMPLATE_PATH)) {
  console.error('[prerender] dist/odivon-school/browser/index.html bulunamadı. Önce ng build çalışmalı.');
  process.exit(1);
}

const template = fs.readFileSync(TEMPLATE_PATH, 'utf8');

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escJsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

function clip(s, max = 160) {
  const clean = String(s ?? '').replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : clean.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
}

function readJson(absPath) {
  try {
    return JSON.parse(fs.readFileSync(absPath, 'utf8'));
  } catch {
    return null;
  }
}

/** src/app/core/services/seo.ts içindeki PAGES sözlüğünü okur (tek kaynak). */
function loadStaticPagesFromSeoTs() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'app', 'core', 'services', 'seo.ts'), 'utf8');
  const start = src.indexOf('const PAGES:');
  const end = src.indexOf('const NOINDEX_PREFIXES');
  if (start === -1 || end === -1) return {};
  const block = src.slice(start, end);
  const pages = {};
  const entryRe = /'([^']+)':\s*\{\s*title:\s*'((?:\\'|[^'])*)'(?:,\s*description:\s*'((?:\\'|[^'])*)')?\s*,?\s*\}/g;
  let m;
  while ((m = entryRe.exec(block))) {
    const route = m[1];
    const title = m[2].replace(/\\'/g, "'");
    const description = (m[3] || '').replace(/\\'/g, "'");
    pages[route] = { title, description };
  }
  return pages;
}

/** src/app/core/ottoman-history.ts içinden 36 padişah bilgisini çıkarır. */
function loadOttomanSultans() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'app', 'core', 'ottoman-history.ts'), 'utf8');
  const sultansStart = src.indexOf('export const OTTOMAN_SULTANS');
  if (sultansStart === -1) return [];
  const slice = src.slice(sultansStart);
  const chunks = slice.split(/\n  \{\n    order:/).slice(1);
  const list = [];
  const pick = (chunk, key) => {
    const r = new RegExp(`${key}:\\s*(?:\\n\\s*)?'((?:\\\\'|[^'])*)'`);
    const m = chunk.match(r);
    return m ? m[1].replace(/\\'/g, "'") : '';
  };
  const pickNum = (chunk, key) => {
    const r = new RegExp(`${key}:\\s*(\\d+)`);
    const m = chunk.match(r);
    return m ? Number(m[1]) : 0;
  };
  for (const raw of chunks) {
    const chunk = 'order:' + raw;
    const slug = pick(chunk, 'slug');
    const name = pick(chunk, 'name');
    if (!slug || !name) continue;
    list.push({
      order: pickNum(chunk, 'order'),
      slug,
      name,
      epithet: pick(chunk, 'epithet'),
      reignLabel: pick(chunk, 'reignLabel'),
      summary: pick(chunk, 'summary'),
      lifeStory: pick(chunk, 'lifeStory'),
      legacy: pick(chunk, 'legacy'),
      examTip: pick(chunk, 'examTip'),
    });
  }
  return list;
}

/** src/app/core/scientists-data-*.ts içinden bilim insanlarını çıkarır. */
function loadScientists() {
  const files = [
    'scientists-data-ancient.ts',
    'scientists-data-modern.ts',
    'scientists-data-contemporary.ts',
    'scientists-data-expanded.ts',
  ];
  const list = [];
  const pick = (chunk, key) => {
    const r = new RegExp(`${key}:\\s*(?:\\n\\s*)?'((?:\\\\'|[^'])*)'`);
    const m = chunk.match(r);
    return m ? m[1].replace(/\\'/g, "'") : '';
  };
  for (const file of files) {
    const full = path.join(ROOT, 'src', 'app', 'core', file);
    if (!fs.existsSync(full)) continue;
    const src = fs.readFileSync(full, 'utf8');
    const chunks = src.split(/\n  \{\n    order:/).slice(1);
    for (const raw of chunks) {
      const chunk = 'order:' + raw;
      const slug = pick(chunk, 'slug');
      const name = pick(chunk, 'name');
      if (!slug || !name) continue;
      list.push({
        slug,
        name,
        title: pick(chunk, 'title'),
        lifespanLabel: pick(chunk, 'lifespanLabel'),
        summary: pick(chunk, 'summary'),
        biography: pick(chunk, 'biography'),
        impact: pick(chunk, 'impact'),
        examTip: pick(chunk, 'examTip'),
      });
    }
  }
  return list;
}

/** src/app/core/hero-lessons.ts içinden /konu/:slug derslerini çıkarır. */
function loadHeroLessons() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'app', 'core', 'hero-lessons.ts'), 'utf8');
  const start = src.indexOf('export const HERO_LESSONS');
  if (start === -1) return [];
  const slice = src.slice(start);
  const chunks = slice.split(/\n  \{\n    slug:/).slice(1);
  const pick = (chunk, key) => {
    const r = new RegExp(`${key}:\\s*'((?:\\\\'|[^'])*)'`);
    const m = chunk.match(r);
    return m ? m[1].replace(/\\'/g, "'") : '';
  };
  const list = [];
  for (const raw of chunks) {
    const chunk = 'slug:' + raw;
    const slug = pick(chunk, 'slug');
    const title = pick(chunk, 'title');
    if (!slug || !title) continue;
    list.push({
      slug,
      title,
      subject: pick(chunk, 'subject'),
      summary: pick(chunk, 'summary'),
    });
  }
  return list;
}

/** public/defter/*.json dosyalarından tüm tam defter notlarını yükler. */
function loadAllNotebookNotes() {
  const dir = path.join(PUBLIC, 'defter');
  const all = new Map();
  if (!fs.existsSync(dir)) return all;
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json') || file === 'index.json') continue;
    const data = readJson(path.join(dir, file));
    if (!data || typeof data !== 'object') continue;
    for (const [slug, note] of Object.entries(data)) {
      all.set(slug, note);
    }
  }
  return all;
}

/** src/app/core/minik.ts içinden okul öncesi etkinliklerini çıkarır (/minik sayfası gövdesi için). */
function loadMinikActivities() {
  try {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'app', 'core', 'minik.ts'), 'utf8');
    const start = src.indexOf('export const MINIK_ACTIVITIES');
    const end = src.indexOf('];', start);
    if (start === -1 || end === -1) return [];
    const block = src.slice(start, end);
    const pick = (line, key) => {
      const m = line.match(new RegExp(`${key}:\\s*'((?:\\\\'|[^'])*)'`));
      return m ? m[1].replace(/\\'/g, "'") : '';
    };
    return block
      .split('\n')
      .filter((l) => l.includes("id: '"))
      .map((l) => ({ id: pick(l, 'id'), title: pick(l, 'title'), area: pick(l, 'area'), goal: pick(l, 'goal'), home: pick(l, 'home') }))
      .filter((a) => a.id && a.title);
  } catch {
    return [];
  }
}

function breadcrumbLd(items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, route], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: SITE + route,
    })),
  };
}

/** Şablon HTML'i ilgili sayfanın meta, JSON-LD ve semantik gövdesiyle doldurur. */
function renderPage({ route, title, description, ldGraph, bodyHtml, canonicalRoute }) {
  const fullTitle = title.includes(SITE_NAME) ? title : `${title} | ${SITE_NAME}`;
  const canonical = SITE + (canonicalRoute || route);
  const desc = clip(description, 160);

  let html = template;
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${escHtml(fullTitle)}</title>`);
  html = html.replace(
    /<meta name="description" content="[^"]*">/,
    `<meta name="description" content="${escHtml(desc)}">`,
  );
  html = html.replace(
    /<link rel="canonical" href="[^"]*">/,
    `<link rel="canonical" href="${escHtml(canonical)}">`,
  );
  html = html.replace(
    /<meta property="og:title" content="[^"]*">/,
    `<meta property="og:title" content="${escHtml(fullTitle)}">`,
  );
  html = html.replace(
    /<meta property="og:description" content="[^"]*">/,
    `<meta property="og:description" content="${escHtml(desc)}">`,
  );
  html = html.replace(
    /<meta property="og:url" content="[^"]*">/,
    `<meta property="og:url" content="${escHtml(canonical)}">`,
  );
  html = html.replace(
    /<meta name="twitter:title" content="[^"]*">/,
    `<meta name="twitter:title" content="${escHtml(fullTitle)}">`,
  );
  html = html.replace(
    /<meta name="twitter:description" content="[^"]*">/,
    `<meta name="twitter:description" content="${escHtml(desc)}">`,
  );

  if (ldGraph && ldGraph.length) {
    const ldTag = `<script type="application/ld+json">${escJsonLd({
      '@context': 'https://schema.org',
      '@graph': ldGraph,
    })}</script>`;
    html = html.replace('</head>', `  ${ldTag}\n</head>`);
  }

  if (bodyHtml) {
    html = html.replace(
      '<app-root></app-root>',
      `<app-root><div style="max-width:860px;margin:0 auto;padding:24px 16px;font-family:system-ui,sans-serif;line-height:1.6;color:#0f172a">${bodyHtml}</div></app-root>`,
    );
  }

  return html;
}

function writeRoute(route, html) {
  const rel = route.replace(/^\/+/, '');
  if (!rel) return; // Ana sayfa (index.html) SPA fallback olarak korunur.
  const dir = path.join(DIST, ...rel.split('/'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
}

const TOOL_FAQS = {
  '/araclar/takdir-tesekkur': [
    {
      q: 'Takdir belgesi almak için ortalama kaç olmalı?',
      a: 'MEB yönetmeliğine göre dönem sonu ağırlıklı not ortalaması 85,00 ve üzeri olan, hiçbir dersten 50 puanın altında notu bulunmayan öğrenciler Takdir Belgesi almaya hak kazanır.',
    },
    {
      q: 'Teşekkür belgesi almak için ortalama kaç olmalı?',
      a: 'Ağırlıklı not ortalaması 70,00 ile 84,99 arasında olan ve zayıf dersi (50 altı) bulunmayan öğrenciler Teşekkür Belgesi alır.',
    },
    {
      q: 'Bir dersten 50 altı not alırsam takdir veya teşekkür alabilir miyim?',
      a: 'Hayır. Ortalamanız 70 veya 85 üzerinde olsa bile herhangi bir dersten 50 puanın altında notunuz varsa belge alamazsınız.',
    },
    {
      q: 'Ağırlıklı yıl sonu ortalaması nasıl hesaplanır?',
      a: 'Her dersin notu haftalık ders saatiyle çarpılır, tüm derslerin çarpımları toplanır ve toplam haftalık ders saatine bölünür.',
    },
  ],
  '/puan-hesaplama': [
    {
      q: 'LGS puanı nasıl hesaplanır? Kaç yanlış bir doğruyu götürür?',
      a: 'LGS’de 3 yanlış 1 doğruyu götürür. Türkçe, Matematik ve Fen Bilimleri katsayısı 4; T.C. İnkılap Tarihi, Din Kültürü ve Yabancı Dil katsayısı 1’dir. Toplam 90 soru üzerinden 100 ile 500 arasında puan hesaplanır.',
    },
    {
      q: 'YKS (TYT–AYT) puanında OBP nasıl eklenir?',
      a: 'Lise diploma notu 5 ile çarpılarak OBP (250–500) bulunur ve 0,12 katsayısıyla çarpılıp ham puana (en fazla +60 puan) eklenir. Önceki yıl bir programa yerleşen adaylarda kırık OBP nedeniyle katsayı 0,06 olarak uygulanır.',
    },
    {
      q: 'KPSS P3, P93 ve P94 puan türleri kimler içindir?',
      a: 'KPSS P3 lisans (4 yıllık üniversite), KPSS P93 ön lisans (2 yıllık MYO) ve KPSS P94 ortaöğretim (lise) mezunları için Genel Yetenek ve Genel Kültür testlerinden hesaplanan puan türleridir.',
    },
  ],
};

let written = 0;

// 1. Statik sayfalar (/ hariç)
const staticPages = loadStaticPagesFromSeoTs();
const SKIP_PRERENDER = new Set(['/', '/giris', '/kayit', '/kvkk', '/gizlilik', '/cerez-politikasi', '/hesap-silme']);
for (const [route, meta] of Object.entries(staticPages)) {
  if (SKIP_PRERENDER.has(route)) continue;
  const isTool = route.startsWith('/araclar/') || route === '/puan-hesaplama';
  const crumbs = [['Ana Sayfa', '/']];
  if (route.startsWith('/araclar/')) crumbs.push(['Sınıf Araçları', '/araclar']);
  else if (route.startsWith('/simulasyon/')) crumbs.push(['Simülasyonlar', '/simulasyonlar']);
  else if (route.startsWith('/canlandirma/')) crumbs.push(['3B Canlandırmalar', '/canlandirmalar']);
  crumbs.push([meta.title, route]);

  const ldGraph = [breadcrumbLd(crumbs)];
  if (isTool) {
    ldGraph.push({
      '@type': 'WebApplication',
      name: meta.title,
      url: SITE + route,
      description: meta.description,
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web',
      inLanguage: 'tr-TR',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'TRY' },
    });
  } else {
    ldGraph.push({
      '@type': 'WebPage',
      name: meta.title,
      url: SITE + route,
      description: meta.description,
      inLanguage: 'tr-TR',
    });
  }

  let faqHtml = '';
  const faqs = TOOL_FAQS[route];
  if (faqs && faqs.length) {
    ldGraph.push({
      '@type': 'FAQPage',
      mainEntity: faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    });
    faqHtml =
      '<section><h2>Sıkça Sorulan Sorular</h2>' +
      faqs.map((f) => `<h3>${escHtml(f.q)}</h3><p>${escHtml(f.a)}</p>`).join('') +
      '</section>';
  }

  let extraHtml = '';
  if (route === '/minik') {
    const acts = loadMinikActivities();
    if (acts.length) {
      extraHtml =
        '<section><h2>Oyunlar ve Kazanımlar</h2>' +
        acts
          .map(
            (a) =>
              `<h3><a href="/minik/${escHtml(a.id)}">${escHtml(a.title)}</a> (${escHtml(a.area)})</h3>` +
              `<p>${escHtml(a.goal)}</p><p><strong>Evde birlikte yapın:</strong> ${escHtml(a.home)}</p>`,
          )
          .join('') +
        '</section>' +
        '<section><h2>Veliler İçin</h2><p>Minik, 4-6 yaş arası çocuklar için reklamsız ve sesli yönergeli bir okul öncesi alanıdır. ' +
        'Veli köşesinden günlük oyun süresini ve yaş grubunu ayarlayabilir, her oyunun yanındaki “evde birlikte yapın” önerileriyle öğrenmeyi günlük hayata taşıyabilirsiniz.</p></section>';
    }
  }

  const bodyHtml =
    `<main><h1>${escHtml(meta.title)}</h1><p>${escHtml(meta.description)}</p>${extraHtml}${faqHtml}` +
    `<nav><a href="/">Ana Sayfa</a> · <a href="/defter-notlari">Defter Notları</a> · <a href="/araclar">Sınıf Araçları</a> · <a href="/kategoriler">Testler</a></nav></main>`;

  writeRoute(route, renderPage({ route, title: meta.title, description: meta.description, ldGraph, bodyHtml }));
  written++;
}

// 2. Defter Notları (/defter-notlari/:slug)
const indexList = readJson(path.join(PUBLIC, 'defter', 'index.json')) || [];
const allNotes = loadAllNotebookNotes();
const byGroup = new Map();
for (const item of indexList) {
  if (item.hasNote === false) continue;
  const k = `${item.grade}-${item.subject}`;
  if (!byGroup.has(k)) byGroup.set(k, []);
  byGroup.get(k).push(item);
}

for (const item of indexList) {
  if (item.hasNote === false) continue;
  const route = `/defter-notlari/${encodeURIComponent(item.slug)}`;
  const full = allNotes.get(item.slug);
  const title = `${item.grade}. Sınıf ${item.subject} ${item.title} Konu Anlatımı ve Defter Notu`;
  const description =
    full?.note?.intro ||
    item.intro ||
    `${item.grade}. sınıf ${item.subject} "${item.title}" MEB Maarif Modeli konu anlatımı, özet defter notu, kavramlar ve çözümlü örnekler.`;

  const ldGraph = [
    breadcrumbLd([
      ['Ana Sayfa', '/'],
      ['Defter Notları', '/defter-notlari'],
      [`${item.grade}. Sınıf ${item.subject}: ${item.title}`, route],
    ]),
    {
      '@type': 'LearningResource',
      name: title,
      headline: title,
      description: clip(description, 160),
      url: SITE + route,
      inLanguage: 'tr-TR',
      educationalLevel: `${item.grade}. Sınıf`,
      learningResourceType: 'Konu Anlatımı ve Defter Notu',
      about: item.subject,
      keywords: (full?.keyConcepts || []).join(', '),
      publisher: { '@id': `${SITE}/#org` },
    },
  ];

  const parts = [
    `<article><header><p>${escHtml(item.grade)}. Sınıf ${escHtml(item.subject)} · ${escHtml(item.order)}. Tema</p>`,
    `<h1>${escHtml(item.grade)}. Sınıf ${escHtml(item.subject)}: ${escHtml(item.title)} Konu Anlatımı</h1></header>`,
    `<p>${escHtml(description)}</p>`,
  ];
  if (full?.note) {
    for (const s of full.note.sections || []) {
      parts.push(`<section><h2>${escHtml(s.title)}</h2><p>${escHtml(s.text)}</p>`);
      if (s.points?.length) {
        parts.push('<ul>' + s.points.map((p) => `<li>${escHtml(p)}</li>`).join('') + '</ul>');
      }
      parts.push('</section>');
    }
    if (full.note.keyTerms?.length) {
      parts.push('<section><h2>Anahtar Kavramlar</h2><dl>');
      for (const t of full.note.keyTerms) {
        parts.push(`<dt>${escHtml(t.term)}</dt><dd>${escHtml(t.meaning)}</dd>`);
      }
      parts.push('</dl></section>');
    }
    if (full.note.example) {
      parts.push(
        `<section><h2>Çözümlü Örnek</h2><p>${escHtml(full.note.example.question)}</p><p>${escHtml(full.note.example.solution)}</p></section>`,
      );
    }
    if (full.note.remember?.length) {
      parts.push(
        '<aside><h2>Akılda Kalsın</h2><ul>' +
          full.note.remember.map((r) => `<li>${escHtml(r)}</li>`).join('') +
          '</ul></aside>',
      );
    }
  }
  if (full?.outcomes?.length) {
    parts.push(
      '<section><h2>MEB Kazanımları</h2><ul>' +
        full.outcomes.map((o) => `<li>${escHtml(o.code)}: ${escHtml(o.text)}</li>`).join('') +
        '</ul></section>',
    );
  }
  parts.push('</article>');

  const siblings = byGroup.get(`${item.grade}-${item.subject}`) || [];
  if (siblings.length > 1) {
    parts.push(
      `<nav><h2>${escHtml(item.grade)}. Sınıf ${escHtml(item.subject)} Diğer Konular</h2><ul>` +
        siblings
          .filter((s) => s.slug !== item.slug)
          .map((s) => `<li><a href="/defter-notlari/${encodeURIComponent(s.slug)}">${escHtml(s.title)}</a></li>`)
          .join('') +
        '</ul></nav>',
    );
  }

  writeRoute(route, renderPage({ route, title, description, ldGraph, bodyHtml: parts.join('') }));
  written++;
}

// 3. Osmanlı Tarihi Padişahları (/osmanli-tarihi/:slug)
for (const s of loadOttomanSultans()) {
  const route = `/osmanli-tarihi/${s.slug}`;
  const title = `${s.name} (${s.reignLabel}) Hayatı, Dönemi ve Önemli Olayları`;
  const description = `${s.order}. Osmanlı padişahı ${s.name} (${s.epithet}) hayatı, dönemi, önemli olayları, eserleri ve sınav ipuçları. ${s.summary}`;
  const ldGraph = [
    breadcrumbLd([
      ['Ana Sayfa', '/'],
      ['Osmanlı Tarihi', '/osmanli-tarihi'],
      [s.name, route],
    ]),
    {
      '@type': 'Article',
      headline: title,
      description: clip(description, 160),
      url: SITE + route,
      inLanguage: 'tr-TR',
      publisher: { '@id': `${SITE}/#org` },
    },
  ];
  const bodyHtml =
    `<article><h1>${escHtml(s.name)} (${escHtml(s.reignLabel)})</h1>` +
    `<p><strong>${escHtml(s.order)}. Osmanlı Padişahı · ${escHtml(s.epithet)}</strong></p>` +
    `<p>${escHtml(s.summary)}</p>` +
    (s.lifeStory ? `<h2>Hayatı ve Dönemi</h2><p>${escHtml(s.lifeStory)}</p>` : '') +
    (s.legacy ? `<h2>Tarihî Mirası ve Eserleri</h2><p>${escHtml(s.legacy)}</p>` : '') +
    (s.examTip ? `<h2>Sınav İpucu (LGS / YKS / KPSS)</h2><p>${escHtml(s.examTip)}</p>` : '') +
    `<nav><a href="/osmanli-tarihi">Tüm Osmanlı Padişahları</a></nav></article>`;

  writeRoute(route, renderPage({ route, title, description, ldGraph, bodyHtml }));
  written++;
}

// 3b. Bilim İnsanları (/bilim-insanlari/:slug)
for (const s of loadScientists()) {
  const route = `/bilim-insanlari/${s.slug}`;
  const title = `${s.name} (${s.lifespanLabel}) Biyografisi, Eserleri ve Buluşları`;
  const description = `${s.name} (${s.title}) biyografisi, eserleri, buluşları ve bilime katkısı. ${s.summary}`;
  const ldGraph = [
    breadcrumbLd([
      ['Ana Sayfa', '/'],
      ['Bilim İnsanları', '/bilim-insanlari'],
      [s.name, route],
    ]),
    {
      '@type': 'Article',
      headline: title,
      description: clip(description, 160),
      url: SITE + route,
      inLanguage: 'tr-TR',
      publisher: { '@id': `${SITE}/#org` },
    },
  ];
  const bodyHtml =
    `<article><h1>${escHtml(s.name)} (${escHtml(s.lifespanLabel)})</h1>` +
    `<p><strong>${escHtml(s.title)}</strong></p>` +
    `<p>${escHtml(s.summary)}</p>` +
    (s.biography ? `<h2>Biyografi</h2><p>${escHtml(s.biography)}</p>` : '') +
    (s.impact ? `<h2>Bilime Katkısı</h2><p>${escHtml(s.impact)}</p>` : '') +
    (s.examTip ? `<h2>Sınav İpucu (LGS / YKS / KPSS)</h2><p>${escHtml(s.examTip)}</p>` : '') +
    `<nav><a href="/bilim-insanlari">Tüm Bilim İnsanları</a></nav></article>`;

  writeRoute(route, renderPage({ route, title, description, ldGraph, bodyHtml }));
  written++;
}

// 4. Kahramanla Ders (/konu/:slug)
for (const l of loadHeroLessons()) {
  const route = `/konu/${l.slug}`;
  const title = `${l.title} — ${l.subject} İnteraktif Konu Anlatımı`;
  const description = l.summary || `${l.title} konusunu 3B sahne ve etkileşimli adımlarla keşfet.`;
  const ldGraph = [
    breadcrumbLd([
      ['Ana Sayfa', '/'],
      ['Konu Anlatımları', '/defter-notlari'],
      [l.title, route],
    ]),
    {
      '@type': 'LearningResource',
      name: title,
      description: clip(description, 160),
      url: SITE + route,
      inLanguage: 'tr-TR',
      about: l.subject,
    },
  ];
  const bodyHtml = `<main><h1>${escHtml(title)}</h1><p>${escHtml(description)}</p><nav><a href="/defter-notlari">Defter Notları</a> · <a href="/oyunlar">Eğitici Oyunlar</a></nav></main>`;
  writeRoute(route, renderPage({ route, title, description, ldGraph, bodyHtml }));
  written++;
}

// 5. Akıllı Kütüphane (/kutuphane/:id)
const books = readJson(path.join(PUBLIC, 'kutuphane', 'kitaplar.json')) || [];
for (const b of books) {
  const route = `/kutuphane/${b.id}`;
  const title = `${b.title} — MEB Ders Kitabı Oku`;
  const description = `${b.title}: MEB ders kitabını OdivonSchool Akıllı Kütüphane'de ücretsiz tarayıcıda oku.`;
  const ldGraph = [
    breadcrumbLd([
      ['Ana Sayfa', '/'],
      ['Akıllı Kütüphane', '/kutuphane'],
      [b.title, route],
    ]),
    {
      '@type': 'Book',
      name: b.title,
      url: SITE + route,
      inLanguage: 'tr-TR',
    },
  ];
  const levelName = { ilkokul: 'İlkokul', ortaokul: 'Ortaokul', lise: 'Lise' }[b.level] || '';
  const sameGrade = books.filter((x) => x.id !== b.id && x.grade === b.grade);
  const notes = indexList.filter((n) => n.hasNote !== false && n.grade === b.grade && n.subject === b.subject);
  const bodyHtml =
    `<main><h1>${escHtml(b.title)}</h1>` +
    `<p>${escHtml(b.grade)}. Sınıf ${escHtml(b.subject)} dersi için Millî Eğitim Bakanlığı'nın (MEB) Türkiye Yüzyılı Maarif Modeli ders kitabı` +
    `${b.volume ? `, ${escHtml(b.volume)}. kitap` : ''}. ${levelName ? `${levelName} ` : ''}öğrencileri bu kitabı indirmeden, sayfa çevirerek tarayıcıda okuyabilir; ` +
    `kaldığı sayfayı kaydedebilir, sayfalara not ekleyebilir ve kalemle çizebilir.</p>` +
    `<ul><li>Sınıf: ${escHtml(b.grade)}. Sınıf</li><li>Ders: ${escHtml(b.subject)}</li>` +
    `${b.volume ? `<li>Cilt: ${escHtml(b.volume)}. Kitap</li>` : ''}<li>Yayıncı: MEB</li></ul>` +
    (notes.length
      ? `<section><h2>${escHtml(b.grade)}. Sınıf ${escHtml(b.subject)} Konu Anlatımları</h2><ul>` +
        notes.map((n) => `<li><a href="/defter-notlari/${encodeURIComponent(n.slug)}">${escHtml(n.title)}</a></li>`).join('') +
        '</ul></section>'
      : '') +
    (sameGrade.length
      ? `<section><h2>${escHtml(b.grade)}. Sınıf Diğer Ders Kitapları</h2><ul>` +
        sameGrade.map((x) => `<li><a href="/kutuphane/${x.id}">${escHtml(x.title)}</a></li>`).join('') +
        '</ul></section>'
      : '') +
    `<nav><a href="/kutuphane">Tüm MEB Ders Kitapları</a></nav></main>`;
  writeRoute(route, renderPage({ route, title, description, ldGraph, bodyHtml }));
  written++;
}

// 6. İnteraktif Mini Ders (/ders/:slug) — içerik defter notuyla aynı konu; canonical defter notunu gösterir
// (aksi halde ham HTML'de ana sayfa canonical'ı kalıyor, Google bu sayfaları ana sayfanın kopyası sanıyordu).
for (const item of indexList) {
  if (item.hasNote === false) continue;
  const route = `/ders/${encodeURIComponent(item.slug)}`;
  const noteRoute = `/defter-notlari/${encodeURIComponent(item.slug)}`;
  const full = allNotes.get(item.slug);
  const title = `${item.grade}. Sınıf ${item.subject}: ${item.title} — İnteraktif Mini Ders`;
  const description = `${item.grade}. sınıf ${item.subject} "${item.title}" konusunu adım adım etkileşimli kartlar ve hızlı sorularla öğren.`;
  const ldGraph = [
    breadcrumbLd([
      ['Ana Sayfa', '/'],
      ['Defter Notları', '/defter-notlari'],
      [`${item.grade}. Sınıf ${item.subject}: ${item.title}`, noteRoute],
    ]),
  ];
  const intro = full?.note?.intro || item.intro || '';
  const bodyHtml =
    `<main><h1>${escHtml(title)}</h1><p>${escHtml(description)}</p>` +
    (intro ? `<p>${escHtml(intro)}</p>` : '') +
    `<p><a href="${noteRoute}">${escHtml(item.title)} konu anlatımı ve defter notu</a></p></main>`;
  writeRoute(route, renderPage({ route, title, description, ldGraph, bodyHtml, canonicalRoute: noteRoute }));
  written++;
}

console.log(`[prerender] ${written} statik SEO sayfası üretildi → dist/odivon-school/browser/`);
