/**
 * Builds test categories from the MEB Türkiye Yüzyılı Maarif Modeli programs
 * extracted into scripts/mufredat/*.json (one file per level + subject, from
 * https://tymm.meb.gov.tr/ogretim-programlari).
 *
 * Each (level, grade, subject, tema) becomes one category, e.g.
 *   ilkokul-3-matematik-t3  ->  3. Sınıf Matematik, "İşlemlerden Cebirsel Düşünmeye"
 */
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'mufredat');

// Display order of subjects inside a level.
const SUBJECT_ORDER = [
  'Türkçe',
  'Türk Dili ve Edebiyatı',
  'Matematik',
  'Hayat Bilgisi',
  'Fen Bilimleri',
  'Fizik',
  'Kimya',
  'Biyoloji',
  'Sosyal Bilgiler',
  'T.C. İnkılap Tarihi ve Atatürkçülük',
  'Tarih',
  'Coğrafya',
  'İngilizce',
];

function slugify(text) {
  return text
    .toLocaleLowerCase('tr')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** "4. Tema: Sayılar Ve Nicelikler (1)" -> "Sayılar ve Nicelikler (1)" */
function tidyName(name) {
  return name
    .replace(/\s+/g, ' ')
    .replace(/^\s*\d+\.\s*(Tema|Ünite|Öğrenme Alanı)\s*:\s*/i, '')
    .replace(/^\s*Theme\s+\d+\s*:\s*/i, '')
    .replace(/ (Ve|İle|Ile) /g, (m) => m.toLocaleLowerCase('tr'))
    .trim();
}

/** English theme names arrive with Turkish casing ("Lıfe İn Nature"). */
function englishTitle(name) {
  const small = new Set(['in', 'the', 'and', 'of', 'at']);
  return tidyName(name)
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .split(' ')
    .map((w, i) => (i > 0 && small.has(w.toLowerCase()) ? w.toLowerCase() : w))
    .join(' ');
}

/** Display title of a theme: English names fixed, plus the grade-specific focus if any. */
function themeTitle(program, theme) {
  const title = program.subject === 'İngilizce' ? englishTitle(theme.name) : tidyName(theme.name);
  return theme.focus ? `${title}: ${theme.focus}` : title;
}

/**
 * Category id of a theme. Themes from a program that replaced an older one for the same
 * grade carry their own key (e.g. 8. sınıf İngilizce 2018 üniteleri "u1".."u10"), so their
 * questions never mix with the other program's "t<n>" categories.
 */
function themeCategoryId(program, grade, theme) {
  return `${program.level}-${grade}-${slugify(program.subject)}-${theme.key || `t${theme.order}`}`;
}

function describe(theme) {
  // Skill-based programs (İngilizce) repeat the same outcome texts in every theme, so the
  // key concepts are what tell the themes apart.
  if (theme.focus && (theme.keyConcepts || []).length) {
    // The program lists "food", "food types", "basic food types"...: keep the widest ones.
    const all = theme.keyConcepts.map((k) => k.trim());
    const wide = all.filter(
      (k, i) =>
        !all.some(
          (o, j) => j !== i && o.length > k.length && o.toLowerCase().includes(k.toLowerCase()),
        ),
    );
    const text = wide.join('; ');
    return text.length > 180 ? `${text.slice(0, 177).replace(/[,\s]+\S*$/, '')}...` : text;
  }
  const text = (theme.outcomes || [])
    .map((o, i) => {
      const t = o.text.replace(/\.$/, '');
      return i === 0 ? t : t.charAt(0).toLocaleLowerCase('tr') + t.slice(1);
    })
    .join('; ');
  return text.length > 180 ? `${text.slice(0, 177).replace(/[;,\s]+\S*$/, '')}...` : text;
}

function loadMebCategories() {
  if (!fs.existsSync(DIR)) return [];
  const categories = [];
  const files = fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();

  for (const file of files) {
    const program = JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'));
    const subjectRank = SUBJECT_ORDER.indexOf(program.subject);
    const subjectBase = (subjectRank === -1 ? SUBJECT_ORDER.length : subjectRank) * 1000;
    const subjectSlug = slugify(program.subject);

    for (const g of program.grades || []) {
      for (const theme of g.themes || []) {
        if (!(theme.outcomes || []).length) continue;
        categories.push({
          id: themeCategoryId(program, g.grade, theme),
          level: program.level,
          subject: program.subject,
          topic: themeTitle(program, theme),
          description: describe(theme),
          order: 100000 + subjectBase + g.grade * 50 + theme.order,
          grades: [g.grade],
          outcomes: theme.outcomes.map((o) => ({ code: o.code, text: o.text })),
          sourceUrl: theme.url || g.gradeUrl || program.programUrl,
        });
      }
    }
  }
  return categories;
}

/**
 * Category ids that existed in Firestore but no longer match the program taught today.
 * `soru-bankasi.js --seed` deletes these category documents so students stop seeing them.
 * - ortaokul-8-ingilizce-t1..t8: Maarif 8. sınıf temaları; 8. sınıf 2026-2027'de hâlâ
 *   2018 programında (LGS de), yerlerini ortaokul-8-ingilizce-u1..u10 aldı.
 */
const RETIRED_CATEGORY_IDS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `ortaokul-8-ingilizce-t${n}`);

module.exports = {
  RETIRED_CATEGORY_IDS,
  loadMebCategories,
  slugify,
  tidyName,
  englishTitle,
  themeTitle,
  themeCategoryId,
};
