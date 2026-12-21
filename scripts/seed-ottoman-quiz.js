#!/usr/bin/env node
/**
 * Osmanlı Tarihi Bilgi Yarışması soru havuzunu doğrular ve Firestore'a (`ottomanQuizQuestions`) yazar.
 *
 * Kullanım:
 *   node scripts/seed-ottoman-quiz.js --check      JSON bankasını doğrula (yazmaz).
 *   node scripts/seed-ottoman-quiz.js --seed       Doğrula ve Firestore `ottomanQuizQuestions` koleksiyonuna yaz.
 *   node scripts/seed-ottoman-quiz.js --dry-run    Ne yazılacağını göster, yazma.
 *
 * Yeni soru eklemek için `scripts/ottoman-quiz-bank.json` dosyasına kayıt ekleyip
 * `node scripts/seed-ottoman-quiz.js --seed` çalıştırmak yeterlidir.
 * Belge kimliği soru kökünün SHA-1 özetinden türetilir (`ot_<hash>`), bu yüzden
 * betik her gün tekrar güvenle çalıştırılabilir (idempotent).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { readFirebaseToken, setDoc } = require('./firebase-rest');

const BANK_PATH = path.join(__dirname, 'ottoman-quiz-bank.json');
const COLLECTION = 'ottomanQuizQuestions';
const VALID_TOPICS = new Set(['padisahlar', 'savaslar', 'islahatlar', 'kultur']);

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);

function normalize(text) {
  return String(text)
    .toLocaleLowerCase('tr')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function docId(prompt) {
  const hash = crypto.createHash('sha1').update(normalize(prompt)).digest('hex').slice(0, 12);
  return `ot_${hash}`;
}

function loadAndValidate() {
  const raw = JSON.parse(fs.readFileSync(BANK_PATH, 'utf8'));
  if (!Array.isArray(raw)) {
    throw new Error('ottoman-quiz-bank.json bir dizi (array) olmalı.');
  }
  const errors = [];
  const seen = new Set();
  const docs = [];

  raw.forEach((item, idx) => {
    const where = `#${idx + 1}`;
    if (!VALID_TOPICS.has(item.topic)) errors.push(`${where}: geçersiz topic "${item.topic}"`);
    if (typeof item.prompt !== 'string' || item.prompt.trim().length < 10 || item.prompt.length > 600) {
      errors.push(`${where}: prompt 10-600 karakter olmalı`);
    }
    if (!Array.isArray(item.options) || item.options.length !== 4) {
      errors.push(`${where}: tam 4 seçenek olmalı`);
    } else if (new Set(item.options.map((o) => String(o).trim())).size !== 4) {
      errors.push(`${where}: seçenekler benzersiz olmalı`);
    }
    if (!Number.isInteger(item.correctIndex) || item.correctIndex < 0 || item.correctIndex > 3) {
      errors.push(`${where}: correctIndex 0-3 olmalı`);
    }
    if (typeof item.explanation !== 'string' || item.explanation.trim().length < 10 || item.explanation.length > 800) {
      errors.push(`${where}: explanation 10-800 karakter olmalı`);
    }

    const id = docId(item.prompt || '');
    if (seen.has(id)) errors.push(`${where}: aynı soru iki kez yazılmış (${item.prompt})`);
    seen.add(id);

    docs.push({
      id,
      data: {
        topic: item.topic,
        prompt: item.prompt.trim(),
        options: item.options.map((o) => String(o).trim()),
        correctIndex: item.correctIndex,
        explanation: item.explanation.trim(),
        active: true,
        source: 'seed',
        updatedAt: Date.now(),
      },
    });
  });

  return { docs, errors };
}

async function main() {
  const { docs, errors } = loadAndValidate();
  if (errors.length > 0) {
    console.error(`[ottoman-quiz] ${errors.length} doğrulama hatası:`);
    errors.forEach((e) => console.error('  -', e));
    process.exit(1);
  }

  const byTopic = docs.reduce((acc, d) => {
    acc[d.data.topic] = (acc[d.data.topic] || 0) + 1;
    return acc;
  }, {});
  console.log(`[ottoman-quiz] ${docs.length} soru doğrulandı:`, byTopic);

  if (has('--check') || !has('--seed')) {
    if (!has('--check')) {
      console.log('Firestore’a yazmak için: node scripts/seed-ottoman-quiz.js --seed');
    }
    return;
  }

  if (has('--dry-run')) {
    console.log(`[ottoman-quiz] --dry-run: ${docs.length} belge ${COLLECTION} koleksiyonuna yazılacaktı.`);
    return;
  }

  const token = readFirebaseToken();
  let written = 0;
  for (const item of docs) {
    await setDoc(token, COLLECTION, item.id, item.data);
    written++;
    if (written % 20 === 0 || written === docs.length) {
      console.log(`[ottoman-quiz] ${written}/${docs.length} yazıldı...`);
    }
  }
  console.log(`[ottoman-quiz] Tamamlandı! ${written} soru Firestore "${COLLECTION}" koleksiyonuna yazıldı.`);
}

main().catch((err) => {
  console.error('[ottoman-quiz] Hata:', err.message);
  process.exit(1);
});
