#!/usr/bin/env node
/**
 * Odivon soru bankası: elle yazılmış (curated) MEB sorularını repodan Firestore'a eşitler.
 *
 * Dosyalar: scripts/soru-bankasi/<kademe>-<sınıf>-<ders>.json
 *   { "<categoryId>": [ { "o": "MAT.2.2.1", "d": 2, "q": "Soru kökü", "s": ["A", "B", "C", "D"], "a": 1, "e": "Açıklama" } ] }
 *   o = outcomeCode, d = difficulty (1-5), q = prompt, s = 4 seçenek, a = doğru seçeneğin sırası (0-3), e = explanation.
 *
 * Kullanım:
 *   node scripts/soru-bankasi.js --check          Sadece doğrula (CI'da build öncesi çalışır).
 *   node scripts/soru-bankasi.js --seed           Doğrula, MEB tema kategorilerini güncelle (emekli olanları sil),
 *                                                 soruları Firestore'a yaz (onaylı), dosyadan silinen banka sorularını kaldır.
 *   node scripts/soru-bankasi.js --seed --dry-run Ne yazılacağını göster, yazma.
 *   node scripts/soru-bankasi.js --seed --draft   Yeni soruları onaylı değil taslak olarak yaz (yönetim panelinden onaylanır).
 *   node scripts/soru-bankasi.js --seed --no-notify  Öğrencilere "yeni soru" bildirimi gönderme.
 *   node scripts/soru-bankasi.js --seed --full    Eşitleme kaydını yok say, tüm bankayı listele (~1 okuma/soru).
 *                                                 Panelden banka sorusu silindiyse geri getirmek için kullanılır.
 *
 * Okuma kotası: her başarılı seed `_meta/soruBankasi` belgesine kategori başına bir parmak izi yazar.
 * Sonraki çalıştırmalar yalnızca dosyası değişen kategorileri listeler (dry-run dahil), kategori
 * kataloğu değişmediyse kategorileri yeniden yazmaz.
 *
 * Belge kimliği soru kökünün özetinden türetilir (`<categoryId>_ob_<hash>`), bu yüzden betik
 * tekrar tekrar güvenle çalıştırılabilir. Yalnızca `bank == "odivon"` olan belgelere dokunur;
 * Gemini/öğretmen sorularına dokunmaz.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadMebCategories, RETIRED_CATEGORY_IDS } = require('./meb-categories');
const { LEGACY_CATEGORIES, CATEGORIES } = require('./categories');

const DIR = path.join(__dirname, 'soru-bankasi');
const BANK = 'odivon';
const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);

function normalize(text) {
  return text
    .toLocaleLowerCase('tr')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function docId(categoryId, prompt) {
  const hash = crypto.createHash('sha1').update(normalize(prompt)).digest('hex').slice(0, 10);
  return `${categoryId}_ob_${hash}`;
}

/** Legacy Firestore category stubs not listed in LEGACY_CATEGORIES (kept for existing Admin catalog). */
const EXTRA_LEGACY_CATEGORIES = [
  { id: 'ilkokul-turkce-yazim-kurallari', level: 'ilkokul', subject: 'Türkçe', topic: 'Yazım Kuralları', grades: [] },
  { id: 'kpss-genel-kultur-cografya', level: 'kpss', subject: 'Genel Kültür', topic: 'Türkiye Coğrafyası', grades: [] },
  { id: 'kpss-genel-kultur-vatandaslik', level: 'kpss', subject: 'Genel Kültür', topic: 'Vatandaşlık', grades: [] },
  { id: 'lise-fizik-elektrik', level: 'lise', subject: 'Fizik', topic: 'Elektrik', grades: [] },
  { id: 'lise-matematik-turev', level: 'lise', subject: 'Matematik', topic: 'Türev', grades: [] },
  { id: 'lise-tarih-osmanli', level: 'lise', subject: 'Tarih', topic: 'Osmanlı Tarihi', grades: [] },
  { id: 'ortaokul-fen-kuvvet-hareket', level: 'ortaokul', subject: 'Fen Bilimleri', topic: 'Kuvvet ve Hareket', grades: [] },
  { id: 'ortaokul-matematik-denklemler', level: 'ortaokul', subject: 'Matematik', topic: 'Denklemler', grades: [] },
  { id: 'ortaokul-matematik-kesirler', level: 'ortaokul', subject: 'Matematik', topic: 'Kesirler', grades: [] },
  { id: 'ortaokul-turkce-dil-bilgisi', level: 'ortaokul', subject: 'Türkçe', topic: 'Dil Bilgisi', grades: [] },
  { id: 'ortaokul-turkce-paragraf', level: 'ortaokul', subject: 'Türkçe', topic: 'Paragraf', grades: [] },
];

/** Reads and validates every bank file. Returns { questions, errors, stats }. */
function loadBank() {
  // MEB themes plus KPSS and legacy categories so every Firestore category can hold bank questions.
  const categories = new Map(
    // CATEGORIES = MEB themes + legacy topics with grades already narrowed to what MEB does not cover.
    [...CATEGORIES, ...EXTRA_LEGACY_CATEGORIES].map((c) => [c.id, c]),
  );
  const errors = [];
  const questions = [];
  const seen = new Map();
  const files = fs.existsSync(DIR)
    ? fs
        .readdirSync(DIR)
        .filter((f) => f.endsWith('.json'))
        .sort()
    : [];

  for (const file of files) {
    let data;
    try {
      data = JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'));
    } catch (err) {
      errors.push(`${file}: JSON okunamadı (${err.message})`);
      continue;
    }
    for (const [categoryId, list] of Object.entries(data)) {
      const cat = categories.get(categoryId);
      if (!cat) {
        errors.push(`${file}: bilinmeyen kategori ${categoryId}`);
        continue;
      }
      const codes = new Set((cat.outcomes || []).map((o) => o.code));
      (list || []).forEach((q, i) => {
        const where = `${file} ${categoryId} #${i + 1}`;
        const fail = (msg) => errors.push(`${where}: ${msg}`);
        if (typeof q.q !== 'string' || q.q.trim().length < 15 || q.q.length > 1000)
          fail('soru kökü 15-1000 karakter olmalı');
        if (!Array.isArray(q.s) || q.s.length !== 4) return fail('tam 4 seçenek olmalı');
        if (q.s.some((s) => typeof s !== 'string' || !s.trim() || s.length > 300))
          fail('boş/uzun seçenek');
        if (new Set(q.s.map((s) => s.trim())).size !== 4) fail('aynı seçenek iki kez');
        if (!Number.isInteger(q.a) || q.a < 0 || q.a > 3) fail('a 0-3 olmalı');
        if (!Number.isInteger(q.d) || q.d < 1 || q.d > 5) fail('d 1-5 olmalı');
        if (typeof q.e !== 'string' || q.e.trim().length < 20 || q.e.length > 1000)
          fail('açıklama 20-1000 karakter olmalı');
        if (codes.size ? !codes.has(q.o) : !/^(KPSS|LEGACY)\.[A-Z0-9.]+$/.test(q.o || ''))
          fail(`kazanım kodu bu temada yok: ${q.o}`);
        if (q.s.some((s) => /^(hepsi|hiçbiri|tümü)\b/i.test(s.trim()) && s.length <= 25))
          fail('"hepsi/hiçbiri" seçeneği kullanılmamalı');
        const id = docId(categoryId, q.q || '');
        if (seen.has(id)) fail(`aynı soru iki kez (${seen.get(id)})`);
        seen.set(id, where);
        questions.push({ id, categoryId, cat, q });
      });
    }
  }

  const perAnswer = { a: 0, b: 0, c: 0, d: 0 };
  questions.forEach((item) => {
    if (Number.isInteger(item.q.a) && Array.isArray(item.q.s))
      perAnswer[toDoc(item, 0).correctOptionId]++;
  });
  return { questions, errors, stats: { files: files.length, perAnswer } };
}

/**
 * Rotates the options by an amount derived from the question id, so the correct letter is
 * spread evenly over a-d however the file was written. Rotation keeps the options' order
 * (e.g. 1 - 2 - 3 - 4 stays cyclic), and explanations never name a letter.
 */
function rotation(id) {
  return parseInt(crypto.createHash('sha1').update(id).digest('hex').slice(0, 2), 16) % 4;
}

function toDoc({ id, categoryId, cat, q }, now) {
  const ids = ['a', 'b', 'c', 'd'];
  const r = rotation(id);
  const order = [0, 1, 2, 3].map((i) => (i + r) % 4);
  return {
    prompt: q.q.trim(),
    options: order.map((from, i) => ({ id: ids[i], text: q.s[from].trim() })),
    correctOptionId: ids[order.indexOf(q.a)],
    explanation: q.e.trim(),
    difficulty: q.d,
    outcomeCode: q.o,
    categoryId,
    level: cat.level,
    subject: cat.subject,
    grade: (cat.grades || [])[0] ?? null,
    source: 'manual',
    bank: BANK,
    reviewStatus: has('--draft') ? 'draft' : 'approved',
    createdAt: now,
    usageCount: 0,
    correctCount: 0,
  };
}

/**
 * Lists bank question ids. Every returned document is one billed read, so the full
 * listing (~5k reads) runs only on the first seed or with --full; later seeds list
 * only the categories whose fingerprint changed (see readSyncState).
 */
async function listBankDocs(rest, token, categoryId = null) {
  const ids = [];
  let cursor = null;
  const filter = categoryId
    ? { field: { fieldPath: 'categoryId' }, op: 'EQUAL', value: { stringValue: categoryId } }
    : { field: { fieldPath: 'bank' }, op: 'EQUAL', value: { stringValue: BANK } };
  for (;;) {
    const structuredQuery = {
      from: [{ collectionId: 'questions' }],
      where: { fieldFilter: filter },
      orderBy: [{ field: { fieldPath: '__name__' } }],
      select: { fields: [{ fieldPath: 'bank' }] },
      limit: 500,
    };
    if (cursor) structuredQuery.startAt = { values: [{ referenceValue: cursor }], before: false };
    const res = await rest.firestoreRequest(token, 'POST', ':runQuery', { structuredQuery });
    const docs = (res || []).filter((r) => r.document);
    for (const d of docs) {
      if (d.document.fields?.bank?.stringValue === BANK) ids.push(d.document.name.split('/').pop());
    }
    if (docs.length < 500) return ids;
    cursor = docs[docs.length - 1].document.name;
  }
}

/** Short, order-independent fingerprint of a list of strings. */
function fingerprint(values) {
  return crypto.createHash('sha1').update(values.slice().sort().join('\n')).digest('hex').slice(0, 16);
}

/**
 * Sync state written after every successful seed: one fingerprint per category's bank ids
 * plus one for the category catalog. Lives in `_meta/soruBankasi`, which no client rule
 * matches (only this privileged REST script reads it). Costs one read instead of ~5k.
 */
const STATE_PATH = '/_meta/soruBankasi';

async function readSyncState(rest, token) {
  try {
    const d = await rest.firestoreRequest(token, 'GET', STATE_PATH);
    const f = d.fields || {};
    const bank = {};
    for (const [k, v] of Object.entries(f.bank?.mapValue?.fields || {})) bank[k] = v.stringValue;
    return { catalog: f.catalog?.stringValue || null, snapshot: f.snapshot?.stringValue || null, bank };
  } catch (e) {
    if (String(e.message).includes('HTTP 404')) return null;
    throw e;
  }
}

async function writeSyncState(rest, token, state) {
  await rest.firestoreRequest(token, 'PATCH', STATE_PATH, {
    fields: rest.firestoreValue({ ...state, updatedAt: Date.now() }).mapValue.fields,
  });
}

/** Writes every MEB theme and KPSS category (names/descriptions/order change with the files) and deletes retired ones. */
async function syncCategories(rest, token, dryRun, state) {
  const kpss = LEGACY_CATEGORIES.filter((c) => c.level === 'kpss');
  const categories = [...loadMebCategories(), ...kpss];
  const catalog = fingerprint([...categories.map((c) => JSON.stringify(c)), ...RETIRED_CATEGORY_IDS.map((id) => `-${id}`)]);
  if (state?.catalog === catalog && !has('--full')) {
    console.log('Kategoriler değişmemiş, yazılmadı.');
    return catalog;
  }
  console.log(
    `Kategoriler: ${categories.length - kpss.length} MEB teması + ${kpss.length} KPSS konusu yazılacak, ${RETIRED_CATEGORY_IDS.length} emekli kategori silinecek.`,
  );
  if (dryRun) return catalog;
  const base = `projects/${rest.PROJECT_ID}/databases/(default)/documents/categories/`;
  const writes = [
    ...categories.map((c) => ({
      update: { name: base + c.id, fields: rest.firestoreValue(c).mapValue.fields },
    })),
    ...RETIRED_CATEGORY_IDS.map((id) => ({ delete: base + id })),
  ];
  for (let i = 0; i < writes.length; i += 400) {
    await rest.firestoreRequest(token, 'POST', ':commit', { writes: writes.slice(i, i + 400) });
  }
  console.log('Kategoriler güncellendi.');
  return catalog;
}

/**
 * The app reads the whole catalog as one document (`catalog/categories`, a JSON string):
 * 1 read per visitor instead of one per konu. Built from the live collection so legacy
 * stubs and anything not in the repo stay in step. ~1 read per category, only when the
 * catalog changed.
 */
async function writeCatalogSnapshot(rest, token) {
  const list = [];
  let pageToken = '';
  do {
    const res = await rest.firestoreRequest(token, 'GET', `/categories?pageSize=300${pageToken ? `&pageToken=${pageToken}` : ''}`);
    for (const d of res.documents || []) list.push({ ...fromFirestore({ mapValue: { fields: d.fields || {} } }), id: d.name.split('/').pop() });
    pageToken = res.nextPageToken ? encodeURIComponent(res.nextPageToken) : '';
  } while (pageToken);
  const json = JSON.stringify(list);
  await rest.firestoreRequest(token, 'PATCH', '/catalog/categories', {
    fields: rest.firestoreValue({ json, count: list.length, updatedAt: Date.now() }).mapValue.fields,
  });
  console.log(`Kategori özeti yazıldı (catalog/categories): ${list.length} konu, ${Math.round(json.length / 1024)} KB.`);
}

/** Firestore REST value → plain JS. */
function fromFirestore(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFirestore);
  if ('mapValue' in v) {
    const out = {};
    for (const [k, x] of Object.entries(v.mapValue.fields || {})) out[k] = fromFirestore(x);
    return out;
  }
  return null;
}

async function seed(questions) {
  const rest = require('./firebase-rest');
  const dryRun = has('--dry-run');
  const token = rest.readFirebaseToken();
  const state = has('--full') ? null : await readSyncState(rest, token);
  const catalog = await syncCategories(rest, token, dryRun, state);
  const snapshot = state?.snapshot === catalog ? catalog : null;
  if (!dryRun && !snapshot) await writeCatalogSnapshot(rest, token);

  const localByCat = new Map();
  for (const q of questions) {
    if (!localByCat.has(q.categoryId)) localByCat.set(q.categoryId, []);
    localByCat.get(q.categoryId).push(q.id);
  }
  const localPrints = {};
  for (const [cat, ids] of localByCat) localPrints[cat] = fingerprint(ids);

  let existing;
  let scope; // categories whose live ids were listed; null = all
  if (!state) {
    console.log('Eşitleme kaydı yok (ya da --full): tüm banka listeleniyor (~1 okuma/soru).');
    existing = new Set(await listBankDocs(rest, token));
    scope = null;
  } else {
    const changed = [...new Set([...Object.keys(localPrints), ...Object.keys(state.bank)])].filter(
      (cat) => localPrints[cat] !== state.bank[cat],
    );
    console.log(`Değişen kategori: ${changed.length} (diğerleri son eşitlemeyle aynı, okunmadı).`);
    existing = new Set();
    for (const cat of changed) for (const id of await listBankDocs(rest, token, cat)) existing.add(id);
    scope = new Set(changed);
  }
  const inScope = (q) => !scope || scope.has(q.categoryId);
  const wanted = new Set(questions.filter(inScope).map((q) => q.id));
  const toWrite = questions.filter((q) => inScope(q) && !existing.has(q.id));
  const toDelete = [...existing].filter((id) => !wanted.has(id));
  console.log(
    `Firestore'da incelenen ${existing.size} banka sorusu var. Yeni: ${toWrite.length}, kaldırılacak: ${toDelete.length}.`,
  );
  if (dryRun) return;
  const now = Date.now();
  const base = `projects/${rest.PROJECT_ID}/databases/(default)/documents/questions/`;
  const writes = [
    ...toWrite.map((q) => ({
      update: { name: base + q.id, fields: rest.firestoreValue(toDoc(q, now)).mapValue.fields },
    })),
    ...toDelete.map((id) => ({ delete: base + id })),
  ];
  // One commit is atomic and takes up to 500 writes.
  for (let i = 0; i < writes.length; i += 400) {
    await rest.firestoreRequest(token, 'POST', ':commit', { writes: writes.slice(i, i + 400) });
    console.log(`  ${Math.min(i + 400, writes.length)}/${writes.length} işlem tamam`);
  }
  console.log(`Bitti: ${toWrite.length} soru yazıldı, ${toDelete.length} soru kaldırıldı.`);
  const same =
    state &&
    state.catalog === catalog &&
    state.snapshot === catalog &&
    Object.keys(state.bank).length === Object.keys(localPrints).length &&
    Object.entries(localPrints).every(([cat, fp]) => state.bank[cat] === fp);
  if (!same) await writeSyncState(rest, token, { catalog, snapshot: catalog, bank: localPrints });
  if (!has('--draft') && !has('--no-notify')) await announceNewQuestions(rest, token, toWrite, now);
}

/**
 * Yeni onaylı sorular için konu başına bir "Havuza yeni soru eklendi" kaydı
 * (zil + tarayıcı bildirimi). Bildirimi Worker gönderir (cloudflare/src/push.ts);
 * öğrenci başına tek mesajda toplanır. --no-notify ile atlanır.
 */
async function announceNewQuestions(rest, token, written, now) {
  if (!written.length) return;
  const perCat = new Map();
  for (const q of written) {
    const e = perCat.get(q.categoryId) || { cat: q.cat, count: 0 };
    e.count++;
    perCat.set(q.categoryId, e);
  }
  const base = `projects/${rest.PROJECT_ID}/databases/(default)/documents/poolUpdates/`;
  const writes = [...perCat].map(([categoryId, { cat, count }]) => ({
    update: {
      name: base + crypto.randomBytes(10).toString('hex'),
      fields: rest.firestoreValue({
        level: cat.level,
        grades: cat.grades || [],
        categoryId,
        subject: cat.subject,
        topic: cat.topic,
        count,
        createdAt: now,
        pushStatus: 'pending',
      }).mapValue.fields,
    },
  }));
  for (let i = 0; i < writes.length; i += 400) {
    await rest.firestoreRequest(token, 'POST', ':commit', { writes: writes.slice(i, i + 400) });
  }
  console.log(`Bildirim: ${writes.length} konu için "yeni soru" kaydı yazıldı.`);
  try {
    const res = await fetch('https://school.odivon.com/api/bildirimTetikle', { method: 'POST' });
    console.log(res.ok ? 'Tarayıcı bildirimleri gönderiliyor.' : `Tetikleme ${res.status}; Worker 15 dk içinde gönderecek.`);
  } catch {
    console.log('Tetikleme yapılamadı; Worker 15 dk içinde gönderecek.');
  }
}

async function main() {
  const { questions, errors, stats } = loadBank();
  const perCategory = {};
  questions.forEach((q) => (perCategory[q.categoryId] = (perCategory[q.categoryId] || 0) + 1));
  console.log(
    `Soru bankası: ${stats.files} dosya, ${Object.keys(perCategory).length} tema, ${questions.length} soru. ` +
      `Doğru cevap dağılımı (karıştırma sonrası) a/b/c/d = ${Object.values(stats.perAnswer).join('/')}`,
  );
  if (errors.length) {
    errors.slice(0, 50).forEach((e) => console.error(`✗ ${e}`));
    console.error(`${errors.length} hata.`);
    process.exit(1);
  }
  if (has('--gaps')) {
    const lowThemes = Object.entries(perCategory)
      .filter(([, n]) => n < 15)
      .sort((a, b) => a[1] - b[1]);
    const diffDist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let duelFriendly = 0;
    for (const item of questions) {
      diffDist[item.q.d] = (diffDist[item.q.d] || 0) + 1;
      if (item.q.q.length <= 220) duelFriendly++;
    }
    console.log(`Zorluk dağılımı (1..5): ${Object.values(diffDist).join(' / ')}`);
    console.log(`Düello dostu kısa soru (<=220 krk): ${duelFriendly}/${questions.length} (%${Math.round((duelFriendly / questions.length) * 100)})`);
    console.log(`15 sorunun altındaki tema sayısı: ${lowThemes.length}`);
    lowThemes.slice(0, 15).forEach(([id, n]) => console.log(`  - ${id}: ${n} soru`));
  }
  if (has('--seed')) await seed(questions);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}

module.exports = { loadBank, docId, toDoc, seed };
