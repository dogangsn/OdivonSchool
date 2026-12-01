import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOdiPrompt,
  buildPageSummaryPrompt,
  cleanPageSummary,
  buildTeacherPrompt,
  cleanOdiReply,
  extractJson,
  limitFor,
  parseAiQuestions,
  parsePhotoSolution,
  quotaDay,
  tierOf,
  buildAssistantPrompt,
  parseWrittenDraft,
  parseDeckDraft,
} from './aiLogic';

test('teacher prompt carries grade, topic, outcome and source text', () => {
  const p = buildTeacherPrompt({
    grade: 4, level: 'ilkokul', subject: 'Fen Bilimleri', topic: 'Besinlerimiz',
    outcome: { code: 'FB.4.2.1', text: 'Besin içeriklerini açıklar' }, count: 50, sourceText: 'Süt kalsiyum içerir.',
  });
  assert.match(p, /4\. sınıf/);
  assert.match(p, /10 adet/); // clamped
  assert.match(p, /FB\.4\.2\.1/);
  assert.match(p, /Süt kalsiyum içerir/);
});

test('parses and cleans generated questions, dropping broken ones', () => {
  const raw = extractJson('```json\n' + JSON.stringify([
    { prompt: 'Hangisi bir sıvıdır?', options: ['A) Su', 'B) Taş', 'C) Demir', 'D) Tahta'], correctIndex: 0, explanation: 'Su akışkandır, sıvıdır.', difficulty: 2 },
    { prompt: 'Kısa', options: ['a', 'b'], correctIndex: 0, explanation: 'x' },
    { prompt: 'Aynı seçenekli soru nedir?', options: ['x', 'x', 'y', 'z'], correctIndex: 1, explanation: 'Geçersiz bir soru.' },
    { prompt: 'Eski biçimli soru hangisi?', options: [{ id: 'a', text: 'Bir' }, { id: 'b', text: 'İki' }, { id: 'c', text: 'Üç' }, { id: 'd', text: 'Dört' }], correctOptionId: 'c', explanation: 'Üç doğru cevaptır.', difficulty: 9 },
  ]) + '\n```');
  const qs = parseAiQuestions(raw);
  assert.equal(qs.length, 2);
  assert.deepEqual(qs[0].options, ['Su', 'Taş', 'Demir', 'Tahta']);
  assert.equal(qs[1].correctIndex, 2);
  assert.equal(qs[1].difficulty, 3);
});

test('quota tiers and limits', () => {
  const now = Date.UTC(2026, 10, 29, 22, 30); // 01:30 next day in Istanbul
  assert.equal(quotaDay(now), '2026-11-30');
  assert.equal(tierOf({ role: 'teacher' }, now), 'teacher');
  assert.equal(tierOf({ role: 'student', subscriptionStatus: 'active', subscriptionPlan: 'vip', subscriptionExpiresAt: now + 1 }, now), 'premium');
  assert.equal(tierOf({ role: 'student', subscriptionStatus: 'active', subscriptionExpiresAt: now - 1 }, now), 'free');
  assert.equal(tierOf({ role: 'student', subscriptionStatus: 'none', schoolLicense: { expiresAt: now + 1 } }, now), 'premium');
  assert.equal(tierOf({ role: 'student', subscriptionStatus: 'none', schoolLicense: { expiresAt: now - 1 } }, now), 'free');
  assert.equal(limitFor('teacherQuestions', 'free'), 0);
  assert.ok(limitFor('odi', 'free') > 0);
});

test('Odi prompt hides the answer instruction and keeps history short', () => {
  const history = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? 'odi' : 'student', text: `m${i}` }) as const);
  const p = buildOdiPrompt(
    { grade: 3, subject: 'Matematik', question: { prompt: '3+4=?', options: ['6', '7', '8', '9'], correctIndex: 1 }, pickedIndex: 2 },
    history as any,
    'neden yanlış?'
  );
  assert.match(p, /Doğru cevap B/);
  assert.match(p, /Öğrencinin seçtiği: C/);
  assert.ok(!p.includes('m0\n'));
  assert.equal(cleanOdiReply('Odi: Merhaba!'), 'Merhaba!');
});

test('photo solution parsing', () => {
  const s = parsePhotoSolution({ readable: true, steps: ['a', 'b'], answer: '12' });
  assert.equal(s.readable, true);
  assert.equal(parsePhotoSolution({ readable: true, steps: [] }).readable, false);
});

test('page summary prompt uses page text when given, image otherwise', () => {
  const withText = buildPageSummaryPrompt({ grade: 6, subject: 'Fen Bilimleri', title: 'Fen Bilimleri 6', page: 12, pageText: 'Hücre canlının en küçük yapı birimidir.' });
  assert.match(withText, /6\. sınıf/);
  assert.match(withText, /12\. sayfa/);
  assert.match(withText, /Hücre canlının en küçük/);
  const withImage = buildPageSummaryPrompt({ grade: null, subject: '', title: '', page: 3 });
  assert.match(withImage, /görsel/);
  assert.doesNotMatch(withImage, /<<<SAYFA/);
});

test('cleans page summaries and detects empty pages', () => {
  assert.equal(cleanPageSummary('OZET_YOK'), null);
  assert.equal(cleanPageSummary('  '), null);
  const t = cleanPageSummary('```\n## Hücre\n* **Hücre** en küçük birimdir.\n\n\n- Zarı vardır.\n! Hücre canlıdır.\n```');
  assert.equal(t, '# Hücre\n- Hücre en küçük birimdir.\n\n- Zarı vardır.\n! Hücre canlıdır.');
});

test('assistant prompts carry the task and context', () => {
  const plan = buildAssistantPrompt({ task: 'plan', grade: 5, subject: 'Fen Bilimleri', topic: 'Kuvvet', details: 'deney olsun', minutes: 40 });
  assert.match(plan, /40 dakikalık/);
  assert.match(plan, /5\. sınıf/);
  assert.match(plan, /deney olsun/);
  const w = buildAssistantPrompt({ task: 'written', grade: 7, subject: 'Türkçe', topic: 'Fiilimsi', details: '', count: 50 });
  assert.match(w, /10 adet/);
  assert.match(buildAssistantPrompt({ task: 'parent', grade: 3, subject: '', topic: '', details: 'ödev yapmıyor' }), /Sayın Veli/);
});

test('written draft points always add up to 100', () => {
  const d = parseWrittenDraft([{ prompt: 'Fiilimsi nedir, açıklayınız.', points: 30 }, { prompt: 'Örnek veriniz.', points: 30 }, { prompt: 'x' }]);
  assert.equal(d.length, 2);
  assert.equal(d[0].points + d[1].points, 100);
  assert.deepEqual(parseWrittenDraft('bozuk'), []);
});

test('deck draft keeps valid slides and fixes broken quiz slides', () => {
  const d = parseDeckDraft({ title: 'Kuvvet', slides: [
    { type: 'text', title: 'Kuvvet nedir?', body: 'İtme ya da çekme.' },
    { type: 'quiz', title: 'Birimi?', options: ['Newton', 'Metre'], correctIndex: 5 },
    { type: 'poll', title: 'Tek seçenek', options: ['a'] },
    { type: 'weird', title: '' },
  ] });
  assert.equal(d.title, 'Kuvvet');
  assert.equal(d.slides.length, 3);
  assert.equal(d.slides[1].correctIndex, 0);
  assert.equal(d.slides[2].type, 'text');
});
