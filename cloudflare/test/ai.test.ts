import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOdiPrompt,
  buildPageSummaryPrompt,
  buildTeacherPrompt,
  cleanOdiReply,
  cleanPageSummary,
  extractJson,
  limitFor,
  parseAiQuestions,
  parseDeckDraft,
  parsePhotoSolution,
  parseWrittenDraft,
  quotaDay,
  tierOf,
} from '../src/aiLogic';
import { askOdi, solvePhoto, summarizeBookPage, teacherAiQuestions, teacherAssistant } from '../src/ai';
import { HttpsError } from '../src/callable';
import type { Env } from '../src/env';

const baseEnv = (extra: Partial<Env> = {}): Env =>
  ({
    FIREBASE_PROJECT_ID: 'odivonschool',
    APP_URL: 'https://school.odivon.com',
    ...extra,
  }) as Env;

describe('aiLogic (Worker)', () => {
  it('computes Istanbul quota day and tier limits', () => {
    // 2026-05-01T21:30:00Z -> 2026-05-02 00:30 in UTC+3
    assert.equal(quotaDay(Date.UTC(2026, 4, 1, 21, 30)), '2026-05-02');
    const now = Date.UTC(2026, 4, 2);
    assert.equal(tierOf(undefined, now), 'free');
    assert.equal(tierOf({ role: 'teacher' }, now), 'teacher');
    assert.equal(tierOf({ subscriptionStatus: 'active', subscriptionPlan: 'pro', subscriptionExpiresAt: now + 1000 }, now), 'premium');
    assert.equal(tierOf({ schoolLicense: { expiresAt: now + 1000 } }, now), 'premium');
    assert.equal(limitFor('odi', 'free'), 5);
    assert.equal(limitFor('odi', 'premium'), 60);
    assert.equal(limitFor('teacherQuestions', 'free'), 0);
    assert.equal(limitFor('teacherQuestions', 'teacher'), 60);
  });

  it('extracts JSON from fenced markdown and parses valid questions', () => {
    const raw = '```json\n[{"prompt":"Türkiye\'nin başkenti neresidir?","options":["A) Ankara","B) İstanbul","C) İzmir","D) Bursa"],"correctIndex":0,"explanation":"Ankara 13 Ekim 1923\'te başkent olmuştur.","difficulty":1}]\n```';
    const parsed = parseAiQuestions(extractJson(raw), 5);
    assert.equal(parsed.length, 1);
    assert.deepEqual(parsed[0].options, ['Ankara', 'İstanbul', 'İzmir', 'Bursa']);
    assert.equal(parsed[0].correctIndex, 0);
  });

  it('cleans Odi reply, page summary, photo solution, written and deck drafts', () => {
    assert.equal(cleanOdiReply('Odi: Harika bir başlangıç!'), 'Harika bir başlangıç!');
    assert.equal(cleanPageSummary('OZET_YOK'), null);
    assert.equal(cleanPageSummary('## Başlık\n* Madde bir'), '# Başlık\n- Madde bir');
    const photo = parsePhotoSolution({ readable: true, subject: 'Matematik', steps: ['2+2=4'], answer: '4' });
    assert.equal(photo.readable, true);
    assert.equal(photo.answer, '4');

    const written = parseWrittenDraft([
      { prompt: 'Birinci açık uçlu soru', points: 10, answer: 'Cevap 1' },
      { prompt: 'İkinci açık uçlu soru', points: 10, answer: 'Cevap 2' },
    ]);
    assert.equal(written.reduce((a, q) => a + q.points, 0), 100);

    const deck = parseDeckDraft({
      title: 'Kesirler',
      slides: [{ type: 'quiz', title: '1/2 nedir?', options: ['Yarım', 'Çeyrek'], correctIndex: 0 }],
    });
    assert.equal(deck.slides.length, 1);
    assert.equal(deck.slides[0].type, 'quiz');
  });

  it('builds prompts containing context', () => {
    assert.match(buildTeacherPrompt({ grade: 8, level: 'Ortaokul', subject: 'Fen', topic: 'DNA', count: 3 }), /8\. sınıf/);
    assert.match(buildOdiPrompt({ grade: 5, subject: 'Matematik' }, [], 'Kesir nedir?'), /Kesir nedir/);
    assert.match(buildPageSummaryPrompt({ grade: 4, subject: 'Türkçe', title: 'Türkçe 4', page: 12, pageText: 'Örnek metin' }), /12\. sayfa/);
  });
});

describe('ai callables guards', () => {
  const ctx = {} as ExecutionContext;
  const req = (data: any = {}, uid: string | null = 'u1') => ({
    data,
    auth: uid ? { uid, email: 'a@b.c', emailVerified: true } : null,
    request: new Request('https://school.odivon.com/api/askOdi', { method: 'POST' }),
  });

  it('rejects unauthenticated requests', async () => {
    for (const fn of [askOdi, solvePhoto, teacherAiQuestions, summarizeBookPage, teacherAssistant]) {
      await assert.rejects(
        () => fn(req({}, null), baseEnv({ GEMINI_API_KEY: 'test-key' }), ctx),
        (err: any) => err instanceof HttpsError && err.code === 'unauthenticated',
      );
    }
  });

  it('fails gracefully with failed-precondition when GEMINI_API_KEY is missing', async () => {
    for (const fn of [askOdi, solvePhoto, teacherAiQuestions, summarizeBookPage, teacherAssistant]) {
      await assert.rejects(
        () => fn(req({ message: 'merhaba' }), baseEnv(), ctx),
        (err: any) => err instanceof HttpsError && err.code === 'failed-precondition',
      );
    }
  });
});
