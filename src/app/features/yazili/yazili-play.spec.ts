import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { YaziliPlay } from './yazili-play';
import { AuthService } from '../../core/services/auth';
import { YaziliService } from '../../core/services/yazili';
import { LearningService } from '../../core/services/learning';
import { GameProgressService } from '../../core/services/game-progress';
import { YaziliDoc } from '../../core/yazili';

const question = (id: string, prompt: string, correct: string) => ({
  id,
  categoryId: 'u1',
  subject: 'Matematik',
  prompt,
  options: [
    { id: 'a', text: correct },
    { id: 'b', text: 'yanlış 1' },
    { id: 'c', text: 'yanlış 2' },
    { id: 'd', text: 'yanlış 3' },
  ],
  correctOptionId: 'a',
  explanation: 'Çünkü böyle.',
});

describe('YaziliPlay (okul yazılısı akışı)', () => {
  let stored: YaziliDoc;
  const update = jasmine.createSpy('update');
  const record = jasmine.createSpy('record').and.resolveTo();
  const recordStudy = jasmine.createSpy('recordStudy').and.resolveTo(null);

  beforeEach(() => {
    stored = {
      title: 'Matematik Yazılısı',
      term: '2026-2027 Eğitim-Öğretim Yılı 1. Dönem 1. Yazılı Sınavı',
      school: 'Atatürk Ortaokulu',
      grade: 6,
      subject: 'Matematik',
      units: [{ id: 'u1', name: 'Kesirler' }],
      minutes: 40,
      items: [
        { id: 't1', type: 'test', points: 25, categoryId: 'u1' },
        { id: 't2', type: 'test', points: 25, categoryId: 'u1' },
        { id: 'k1', type: 'klasik', points: 25, categoryId: 'u1' },
        { id: 'k2', type: 'klasik', points: 25, categoryId: 'u1' },
      ],
      status: 'ready',
      startedAt: null,
      answers: {},
      marks: {},
      createdAt: 1,
      finishedAt: null,
      result: null,
    };
    update.calls.reset();
    update.and.callFake(async (_u: string, _id: string, patch: Partial<YaziliDoc>) => {
      stored = { ...stored, ...patch };
    });
    const svc = {
      get: async () => stored,
      update,
      questions: async () => [
        question('t1', 'Birinci test sorusu nedir?', 'A1'),
        question('t2', 'İkinci test sorusu nedir?', 'A2'),
        question('k1', 'Yarımın yarısı kesir olarak nasıl yazılır?', '1/4'),
        question('k2', 'Kesirleri neden ortak paydaya çeviririz?', 'Toplayabilmek için payları aynı birime getiririz.'),
      ],
    };
    const user = { uid: 'u', displayName: 'Ece Yılmaz' };
    TestBed.configureTestingModule({
      imports: [YaziliPlay],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'y1' }) } } },
        { provide: AuthService, useValue: { appUser$: new BehaviorSubject(user) } },
        { provide: YaziliService, useValue: svc },
        { provide: LearningService, useValue: { record } },
        { provide: GameProgressService, useValue: { recordStudy } },
      ],
    });
  });

  it('runs intro → paper → self grading → note', async () => {
    spyOn(window, 'confirm').and.returnValue(true);
    spyOn(window, 'scrollTo');
    const f = TestBed.createComponent(YaziliPlay);
    const c = f.componentInstance;
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    expect(c.mode()).toBe('intro');
    expect(f.nativeElement.textContent).toContain('2 test sorusu');

    await c.begin();
    f.detectChanges();
    expect(c.mode()).toBe('play');
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('.pp-title')!.textContent).toContain('Atatürk Ortaokulu');
    expect(el.querySelectorAll('textarea.lines').length).toBe(2);

    c.pick('t1', 'a'); // doğru
    c.pick('t2', 'c'); // yanlış
    c.write('k1', '1/4');
    c.write('k2', 'Paydalar eşit olunca toplanır');
    expect(c.answered()).toBe(4);

    await c.finish();
    f.detectChanges();
    expect(c.mode()).toBe('grade');
    expect(c.marks()).toEqual({ k1: 'tam' }); // birebir tutan otomatik
    expect(c.pending()).toEqual(['k2']);
    expect(el.textContent).toContain('Cevap anahtarı:');

    c.setMark('k2', 'yarim');
    expect(c.liveScore()).toBe(25 + 25 + 13);
    await c.finalize();
    f.detectChanges();
    expect(c.mode()).toBe('result');
    expect(stored.status).toBe('graded');
    expect(stored.result?.score).toBe(63);
    expect(el.querySelector('.result .score')!.textContent).toBe('63');
    expect(el.textContent).toContain('Orta (3)');
    // t1 + k1 doğru, t2 + k2 Akıllı Tekrar'a
    const sent = record.calls.mostRecent().args[1] as { questionId: string; correct: boolean }[];
    expect(sent.filter((x) => !x.correct).map((x) => x.questionId).sort()).toEqual(['k2', 't2']);
    expect(recordStudy).toHaveBeenCalledWith(jasmine.anything(), 4, 2);
    f.destroy();
  });
});
