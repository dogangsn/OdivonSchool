import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { combineLatest, firstValueFrom, map, of, switchMap } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { FirestoreService } from '../../core/services/firestore';
import { LearningService, answeredPool } from '../../core/services/learning';
import { OdiService } from '../../core/services/odi';
import { SpeakButton } from '../shared/a11y/speak-button';
import {
  REASONS,
  REASON_LABELS,
  RadarFilter,
  SOURCE_LABELS,
  StepResult,
  TRACE_QUESTIONS_PER_STEP,
  TraceStep,
  filterCards,
  prerequisiteSteps,
  radarCounts,
  radarPoints,
  shouldGoDeeper,
  subjectLoads,
  traceRoot,
} from '../../core/radar';
import { outcomeTexts } from '../../core/learning';
import { RadarStatus, ReviewCard, WrongReason } from '../../models/learning';
import { Question } from '../../models/question';
import { EducationLevel, TestCategory, levelForGrade } from '../../models/test-category';
import { shuffled } from '../../games/math-generator';
import { sfx } from '../../games/sound';

const PAGE = 15;
const REMEDY_SIZE = 5;

type Mode = 'home' | 'trace' | 'traceDone' | 'remedy' | 'remedyDone';

interface TraceRun {
  card: ReviewCard;
  targetText: string;
  steps: TraceStep[];
  results: StepResult[];
  stepIndex: number;
  questions: Question[];
  qIndex: number;
  picked: string | null;
  root: TraceStep | null;
}

/** Levels whose categories the ters iz sürme needs: the student's own and one sınıf lower. */
export function radarLevels(grade: number): EducationLevel[] {
  if (grade === 0) return ['kpss'];
  if (grade < 1) return [];
  const own = levelForGrade(grade);
  const lower = grade > 1 ? levelForGrade(grade - 1) : own;
  return own === lower ? [own] : [own, lower];
}

/** /radar — Yanlış Tespit Radarı. */
@Component({
  selector: 'app-radar-page',
  imports: [RouterLink, SpeakButton],
  templateUrl: './radar-page.html',
  styleUrl: './radar-page.scss',
})
export class RadarPage {
  private auth = inject(AuthService);
  private fs = inject(FirestoreService);
  private learning = inject(LearningService);
  private odi = inject(OdiService);
  readonly odiEnabled = this.odi.enabled;

  readonly reasons = REASONS;
  readonly reasonLabels = REASON_LABELS;
  readonly sourceLabels = SOURCE_LABELS;

  printSheet() {
    window.print();
  }

  user = toSignal(this.auth.appUser$, { initialValue: null });
  cards = toSignal<ReviewCard[] | null, null>(
    this.auth.appUser$.pipe(switchMap((u) => (u ? this.learning.cards(u.uid) : of([] as ReviewCard[])))),
    { initialValue: null }
  );
  private categories = toSignal(
    toObservable(computed(() => this.user()?.grade ?? -1)).pipe(
      switchMap((g) => {
        const levels = radarLevels(g);
        if (!levels.length) return of([] as TestCategory[]);
        return combineLatest(levels.map((l) => this.fs.categoriesByLevel(l))).pipe(map((ls) => ls.flat()));
      })
    ),
    { initialValue: [] as TestCategory[] }
  );
  private outcomeText = computed(() => outcomeTexts(this.categories()));
  private catById = computed(() => new Map(this.categories().map((c) => [c.id, c])));

  counts = computed(() => radarCounts(this.cards() ?? []));
  loads = computed(() => subjectLoads(this.cards() ?? []));
  subjects = computed(() => this.loads().map((l) => l.subject));
  filter = signal<RadarFilter>('all');
  subject = signal<string | null>(null);
  limit = signal(PAGE);
  shown = computed(() => {
    const s = this.subject();
    const all = filterCards(this.cards() ?? [], this.filter()).filter(
      (c) => !s || (c.subject || 'Diğer').split(' - ')[0].trim() === s
    );
    return all;
  });
  visible = computed(() => this.shown().slice(0, this.limit()));
  roots = computed(() => {
    const m = new Map<string, { root: string; text: string; categoryId: string; count: number }>();
    for (const c of this.cards() ?? []) {
      if (!c.root || c.status === 'understood') continue;
      const e = m.get(c.root) ?? { root: c.root, text: c.rootText ?? '', categoryId: c.categoryId, count: 0 };
      e.count++;
      m.set(c.root, e);
    }
    return [...m.values()].sort((a, b) => b.count - a.count);
  });

  // Radar chart
  readonly size = 260;
  chart = computed(() => {
    const loads = this.loads().slice(0, 8);
    if (loads.length < 3) return null;
    const c = this.size / 2;
    const r = c - 42;
    const pts = radarPoints(loads.map((l) => l.load), c, c, r);
    const axes = radarPoints(loads.map(() => 1), c, c, r);
    const labels = radarPoints(loads.map(() => 1), c, c, r + 22);
    const ring = (f: number) => radarPoints(loads.map(() => f), c, c, r).map((p) => `${p.x},${p.y}`).join(' ');
    return {
      polygon: pts.map((p) => `${p.x},${p.y}`).join(' '),
      rings: [0.25, 0.5, 0.75, 1].map(ring),
      axes: axes.map((a, i) => ({ ...a, label: labels[i], name: loads[i].subject, open: loads[i].open })),
      dots: pts,
      center: c,
    };
  });

  /** Pool questions of the visible cards (cards keep only the id). */
  private qs = signal<Map<string, Question>>(new Map());
  private loading = new Set<string>();
  missing = signal<Set<string>>(new Set());
  expanded = signal<string | null>(null);
  error = signal<string | null>(null);
  busy = signal(false);

  // Sessions
  mode = signal<Mode>('home');
  run = signal<TraceRun | null>(null);
  remedyTitle = signal('');
  remedyQs = signal<Question[]>([]);
  remedyIndex = signal(0);
  remedyPicked = signal<string | null>(null);
  remedyCorrect = signal(0);
  private remedyLog: { q: Question; correct: boolean; chosen: string }[] = [];

  constructor() {
    effect(() => {
      const ids = this.visible()
        .map((c) => c.questionId)
        .filter((id) => !this.qs().has(id) && !this.loading.has(id));
      if (ids.length) void this.loadQuestions(ids);
    });
  }

  private async loadQuestions(ids: string[]) {
    ids.forEach((id) => this.loading.add(id));
    const found = await this.learning.questions(ids);
    const next = new Map(this.qs());
    for (const q of found) next.set(q.id, q);
    this.qs.set(next);
    const gone = ids.filter((id) => !next.has(id));
    if (gone.length) this.missing.update((s) => new Set([...s, ...gone]));
  }

  question(id: string): Question | undefined {
    return this.qs().get(id);
  }

  optionText(q: Question, id: string | null | undefined): string {
    if (!id) return 'Boş bıraktın';
    return q.options.find((o) => o.id === id)?.text ?? '—';
  }

  label(c: ReviewCard): string {
    const cat = this.catById().get(c.categoryId);
    const text = c.outcomeCode ? this.outcomeText().get(c.outcomeCode) : null;
    if (c.outcomeCode) return `${c.outcomeCode}${text ? ' · ' + text : ''}`;
    return cat?.topic ?? c.subject;
  }

  setFilter(f: RadarFilter) {
    this.filter.set(f);
    this.limit.set(PAGE);
  }

  setSubject(s: string | null) {
    this.subject.set(this.subject() === s ? null : s);
    this.limit.set(PAGE);
  }

  more() {
    this.limit.update((n) => n + PAGE);
  }

  toggle(id: string) {
    this.expanded.set(this.expanded() === id ? null : id);
  }

  async mark(c: ReviewCard, patch: { status?: RadarStatus; reason?: WrongReason }) {
    const u = this.user();
    if (!u) return;
    try {
      await this.learning.mark(u.uid, c.questionId, patch);
    } catch {
      this.error.set('Kaydedilemedi. İnternet bağlantını kontrol et.');
    }
  }

  askOdi(q: Question, chosen: string | null | undefined) {
    const ids = q.options.map((o) => o.id);
    this.odi.open({
      subject: q.subject,
      question: {
        prompt: q.prompt,
        options: q.options.map((o) => o.text),
        correctIndex: ids.indexOf(q.correctOptionId),
        explanation: q.explanation ?? null,
      },
      pickedIndex: chosen ? ids.indexOf(chosen) : null,
    });
  }

  canTrace(c: ReviewCard): boolean {
    return prerequisiteSteps(c, this.categories()).length > 0;
  }

  // ------------------------------------------------------------------ Ters iz sürme

  async startTrace(c: ReviewCard) {
    const steps = prerequisiteSteps(c, this.categories());
    if (!steps.length) {
      this.error.set('Bu soru için geriye gidecek önkoşul bulunamadı. Telafi sorularıyla devam edebilirsin.');
      return;
    }
    this.error.set(null);
    this.run.set({
      card: c,
      targetText: this.label(c),
      steps,
      results: [],
      stepIndex: 0,
      questions: [],
      qIndex: 0,
      picked: null,
      root: null,
    });
    this.mode.set('trace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await this.loadStep();
  }

  private async poolFor(categoryId: string, code: string | null, exclude: string[], n: number): Promise<Question[]> {
    const pool = await firstValueFrom(this.fs.questionsForCategory(categoryId, 300));
    const fresh = pool.filter((q) => !exclude.includes(q.id));
    const exact = code ? fresh.filter((q) => q.outcomeCode?.trim() === code) : fresh;
    return exact.slice(0, n).map((q) => ({ ...q, options: shuffled(Math.random, q.options) }));
  }

  private async loadStep() {
    const r = this.run();
    if (!r) return;
    this.busy.set(true);
    let questions: Question[] = [];
    let i = r.stepIndex;
    // Steps with no questions in the pool are skipped (recorded as 0/0).
    const results = [...r.results];
    while (i < r.steps.length) {
      try {
        questions = await this.poolFor(r.steps[i].categoryId, r.steps[i].code, [r.card.questionId], TRACE_QUESTIONS_PER_STEP);
      } catch {
        questions = [];
      }
      if (questions.length) break;
      results.push({ step: r.steps[i], correct: 0, total: 0 });
      i++;
    }
    this.busy.set(false);
    if (i >= r.steps.length) {
      this.run.set({ ...r, results, stepIndex: i });
      await this.finishTrace();
      return;
    }
    this.run.set({ ...r, results, stepIndex: i, questions, qIndex: 0, picked: null });
  }

  traceCurrent = computed(() => {
    const r = this.run();
    return r ? (r.questions[r.qIndex] ?? null) : null;
  });

  tracePick(optionId: string) {
    const r = this.run();
    const q = this.traceCurrent();
    if (!r || !q || r.picked) return;
    if (optionId === q.correctOptionId) sfx.correct();
    else sfx.wrong();
    this.run.set({ ...r, picked: optionId });
  }

  private stepLog: { q: Question; correct: boolean; chosen: string }[] = [];

  async traceNext() {
    const r = this.run();
    const q = this.traceCurrent();
    if (!r || !q || !r.picked) return;
    this.stepLog.push({ q, correct: r.picked === q.correctOptionId, chosen: r.picked });
    if (r.qIndex < r.questions.length - 1) {
      this.run.set({ ...r, qIndex: r.qIndex + 1, picked: null });
      return;
    }
    const stepAnswers = this.stepLog.slice(-r.questions.length);
    const result: StepResult = {
      step: r.steps[r.stepIndex],
      correct: stepAnswers.filter((a) => a.correct).length,
      total: stepAnswers.length,
    };
    const results = [...r.results, result];
    const deeper = shouldGoDeeper(result) && r.stepIndex + 1 < r.steps.length;
    this.run.set({ ...r, results, stepIndex: r.stepIndex + 1, questions: [], qIndex: 0, picked: null });
    if (deeper) await this.loadStep();
    else await this.finishTrace();
  }

  private async finishTrace() {
    const r = this.run();
    const u = this.user();
    if (!r) return;
    const { root } = traceRoot(r.results);
    this.run.set({ ...r, root });
    this.mode.set('traceDone');
    sfx.finish();
    if (!u) return;
    // Diagnostic answers count for the kazanım map and feed Akıllı Tekrar like any other answer.
    if (this.stepLog.length) void this.learning.record(u, this.stepLog.map((a) => answeredPool(a.q, a.correct, a.chosen)), 'tekrar');
    this.stepLog = [];
    const rootKey = root ? (root.code ?? root.categoryId) : (r.card.outcomeCode ?? r.card.categoryId);
    const rootText = root ? (root.code ? `${root.code} · ${root.text}` : root.text) : r.targetText;
    try {
      await this.learning.mark(u.uid, r.card.questionId, { root: rootKey, rootText: rootText.slice(0, 200), status: 'notYet' });
    } catch {
      /* the result is still on screen */
    }
  }

  stepState(i: number): 'pass' | 'fail' | 'skip' | 'now' | 'todo' {
    const r = this.run();
    if (!r) return 'todo';
    const res = r.results[i];
    if (res) return res.total === 0 ? 'skip' : res.correct === res.total ? 'pass' : 'fail';
    return i === r.stepIndex && this.mode() === 'trace' ? 'now' : 'todo';
  }

  readonly kindLabels: Record<TraceStep['kind'], string> = {
    onceki: 'Önceki kazanım',
    'alt-sinif': 'Bir alt sınıf',
    'onceki-konu': 'Önceki konu',
  };

  // ------------------------------------------------------------------ Telafi

  /** 5 questions on a kazanım code (or a konu id when there is none). */
  async startRemedy(key: string, categoryId: string, title: string) {
    this.busy.set(true);
    this.error.set(null);
    try {
      const code = this.catById().has(key) ? null : key;
      const catId = this.catById().has(key) ? key : (this.findCategoryFor(key) ?? categoryId);
      let qs = await this.poolFor(catId, code, [], REMEDY_SIZE);
      if (qs.length < 2 && code) qs = await this.poolFor(catId, null, [], REMEDY_SIZE);
      if (!qs.length) {
        this.error.set('Bu konu için havuzda henüz soru yok.');
        return;
      }
      this.remedyQs.set(qs);
      this.remedyTitle.set(title);
      this.remedyIndex.set(0);
      this.remedyPicked.set(null);
      this.remedyCorrect.set(0);
      this.remedyLog = [];
      this.mode.set('remedy');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      this.error.set('Sorular yüklenemedi. İnternet bağlantını kontrol et.');
    } finally {
      this.busy.set(false);
    }
  }

  private findCategoryFor(code: string): string | null {
    for (const c of this.categories()) if (c.outcomes?.some((o) => o.code === code)) return c.id;
    return null;
  }

  remedyCurrent = computed(() => this.remedyQs()[this.remedyIndex()] ?? null);

  remedyPick(id: string) {
    const q = this.remedyCurrent();
    if (!q || this.remedyPicked()) return;
    this.remedyPicked.set(id);
    const ok = id === q.correctOptionId;
    this.remedyLog.push({ q, correct: ok, chosen: id });
    if (ok) {
      this.remedyCorrect.update((n) => n + 1);
      sfx.correct();
    } else sfx.wrong();
  }

  remedyNext() {
    if (!this.remedyPicked()) return;
    if (this.remedyIndex() < this.remedyQs().length - 1) {
      this.remedyIndex.update((i) => i + 1);
      this.remedyPicked.set(null);
      return;
    }
    this.mode.set('remedyDone');
    sfx.finish();
    const u = this.user();
    if (u) void this.learning.record(u, this.remedyLog.map((a) => answeredPool(a.q, a.correct, a.chosen)), 'tekrar');
  }

  optClass(q: Question, picked: string | null, id: string): string {
    if (!picked) return '';
    if (id === q.correctOptionId) return 'right';
    return id === picked ? 'wrong' : 'dim';
  }

  correctText(q: Question): string {
    return q.options.find((o) => o.id === q.correctOptionId)?.text ?? '';
  }

  home() {
    this.mode.set('home');
    this.run.set(null);
  }
}
