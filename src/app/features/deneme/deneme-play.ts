import { Component, HostListener, OnDestroy, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom, take } from 'rxjs';
import { SpeakButton } from '../shared/a11y/speak-button';
import { AuthService } from '../../core/services/auth';
import { DenemeService } from '../../core/services/deneme';
import { LearningService, answeredPool } from '../../core/services/learning';
import { GameProgressService } from '../../core/services/game-progress';
import { RankPlacePicker } from './rank-place';
import {
  DenemeDoc,
  DenemeResult,
  RankRow,
  TimedQuestion,
  isRanked,
  rankPlaceOf,
  secLabel,
  telafiTemplate,
  MIN_FILL,
  remainingSec,
  denemeQuestionIds,
  scoreDeneme,
  sessionQuestionIds,
  successPct,
} from '../../core/deneme';
import { Question } from '../../models/question';

type Mode = 'loading' | 'missing' | 'intro' | 'play' | 'break' | 'saving' | 'result';
type ReviewFilter = 'wrong' | 'empty' | 'flag' | 'all';

const SAVE_DELAY_MS = 1200;

/** /deneme/:id — kişisel deneme: kitapçık + optik form, oturumlar, sonuç ve analiz. */
@Component({
  selector: 'app-deneme-play',
  imports: [RouterLink, SpeakButton, RankPlacePicker],
  templateUrl: './deneme-play.html',
  styleUrl: './deneme-play.scss',
})
export class DenemePlay implements OnDestroy {
  private route = inject(ActivatedRoute);
  private auth = inject(AuthService);
  private svc = inject(DenemeService);
  private learning = inject(LearningService);
  private progress = inject(GameProgressService);
  private router = inject(Router);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  id = this.route.snapshot.paramMap.get('id') ?? '';
  mode = signal<Mode>('loading');
  error = signal<string | null>(null);
  deneme = signal<DenemeDoc | null>(null);
  questions = signal<Map<string, Question>>(new Map());
  answers = signal<Record<string, string>>({});
  flags = signal<ReadonlySet<string>>(new Set());
  /** Seconds on each question (counted while it is on screen and the tab is visible). */
  times = signal<Record<string, number>>({});
  ranks = signal<RankRow[] | null>(null);
  planInfo = signal<string | null>(null);
  planBusy = signal(false);
  telafiBusy = signal(false);
  telafiError = signal<string | null>(null);
  /** Question to scroll to in the review list (from the süre analizi). */
  focusId = signal<string | null>(null);
  /** Position inside the current oturum. */
  sectionIndex = signal(0);
  qIndex = signal(0);
  remaining = signal(0);
  reviewFilter = signal<ReviewFilter>('wrong');
  reviewSection = signal<string>('');
  optikOpen = signal(false);

  readonly letters = ['A', 'B', 'C', 'D', 'E'];
  private timer: ReturnType<typeof setInterval> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;

  session = computed(() => {
    const d = this.deneme();
    return d ? d.sessions[d.current] ?? null : null;
  });
  section = computed(() => this.session()?.sections[this.sectionIndex()] ?? null);
  currentId = computed(() => this.section()?.questionIds[this.qIndex()] ?? null);
  current = computed(() => {
    const id = this.currentId();
    return id ? this.questions().get(id) ?? null : null;
  });
  sessionIds = computed(() => {
    const s = this.session();
    return s ? sessionQuestionIds(s) : [];
  });
  sessionAnswered = computed(() => this.sessionIds().filter((id) => !!this.answers()[id]).length);
  totalQuestions = computed(() => {
    const d = this.deneme();
    return d ? denemeQuestionIds(d).length : 0;
  });
  isLastSession = computed(() => {
    const d = this.deneme();
    return !!d && d.current >= d.sessions.length - 1;
  });
  isLastQuestion = computed(() => {
    const s = this.session();
    return !!s && this.sectionIndex() === s.sections.length - 1 && this.qIndex() === (this.section()?.questionIds.length ?? 1) - 1;
  });
  clock = computed(() => {
    const s = this.remaining();
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  });
  shortfalls = computed(() =>
    (this.deneme()?.sessions ?? []).flatMap((s) => s.sections).filter((x) => x.questionIds.length < x.expected)
  );
  penaltyText = computed(() => {
    const p = this.deneme()?.wrongPerCorrect ?? 0;
    return p ? `${p} yanlış 1 doğruyu götürür.` : 'Yanlışlar doğruyu götürmez.';
  });
  result = computed(() => this.deneme()?.result ?? null);

  /** Review list for the result page. */
  review = computed(() => {
    const d = this.deneme();
    if (!d) return [];
    const f = this.reviewFilter();
    const sec = this.reviewSection();
    const out: { q: Question; given: string | null; section: string; no: number; flagged: boolean; sec: number }[] = [];
    for (const s of d.sessions) {
      for (const x of s.sections) {
        if (sec && x.id !== sec) continue;
        x.questionIds.forEach((id, i) => {
          const q = this.questions().get(id);
          if (!q) return;
          const given = d.answers[id] ?? null;
          const flagged = d.flags.includes(id);
          const ok =
            f === 'all' ||
            (f === 'wrong' && !!given && given !== q.correctOptionId) ||
            (f === 'empty' && !given) ||
            (f === 'flag' && flagged);
          if (ok) out.push({ q, given, section: x.name, no: i + 1, flagged, sec: Math.round(d.times?.[id] ?? 0) });
        });
      }
    }
    return out;
  });
  reviewSections = computed(() => (this.deneme()?.sessions ?? []).flatMap((s) => s.sections.map((x) => ({ id: x.id, name: x.name }))));

  constructor() {
    void this.load();
  }

  ngOnDestroy() {
    this.stopTimer();
    void this.flush();
  }

  @HostListener('window:beforeunload')
  onUnload() {
    void this.flush();
  }

  private async load() {
    const user = await firstValueFrom(this.auth.appUser$.pipe(filter((u) => u !== undefined), take(1)));
    if (!user) return;
    try {
      const d = await this.svc.get(user.uid, this.id);
      if (!d) {
        this.mode.set('missing');
        return;
      }
      this.deneme.set(d);
      this.answers.set({ ...(d.answers ?? {}) });
      this.flags.set(new Set(d.flags ?? []));
      this.times.set({ ...(d.times ?? {}) });
      if (d.status === 'done') {
        this.mode.set('result');
        await this.loadQuestions();
        void this.loadRanks(d);
        return;
      }
      if (d.status === 'active') {
        await this.loadQuestions();
        if (remainingSec(d, Date.now()) <= 0) {
          // Süre sayfa kapalıyken doldu: oturum teslim edilir.
          await this.endSession(true);
          return;
        }
        this.enterPlay();
        return;
      }
      this.mode.set(d.status === 'break' ? 'break' : 'intro');
    } catch (err) {
      console.error('[Deneme] load failed:', err);
      this.error.set('Deneme yüklenemedi. İnternet bağlantını kontrol et.');
      this.mode.set('missing');
    }
  }

  private async loadQuestions() {
    const d = this.deneme();
    if (!d || this.questions().size) return;
    const list = await this.svc.questions(denemeQuestionIds(d));
    for (const q of list) q.options = [...q.options].sort((a, b) => a.id.localeCompare(b.id));
    this.questions.set(new Map(list.map((q) => [q.id, q])));
  }

  /** Starts (or, after a break, continues with) the current oturum. */
  async startSession() {
    const user = this.user();
    const d = this.deneme();
    if (!user || !d) return;
    this.mode.set('loading');
    try {
      await this.loadQuestions();
      const patch: Partial<DenemeDoc> = { status: 'active', startedAt: Date.now() };
      await this.svc.update(user.uid, this.id, patch);
      this.deneme.set({ ...d, ...patch });
      this.enterPlay();
    } catch (err) {
      console.error('[Deneme] start failed:', err);
      this.error.set('Oturum başlatılamadı. Tekrar dene.');
      this.mode.set(d.status === 'break' ? 'break' : 'intro');
    }
  }

  private enterPlay() {
    this.sectionIndex.set(0);
    this.qIndex.set(0);
    this.tick();
    this.stopTimer();
    this.timer = setInterval(() => this.tick(), 1000);
    this.mode.set('play');
    window.scrollTo({ top: 0 });
  }

  private tick() {
    const d = this.deneme();
    if (!d) return;
    const left = remainingSec(d, Date.now());
    this.remaining.set(left);
    const id = this.currentId();
    if (id && this.mode() === 'play' && left > 0 && (typeof document === 'undefined' || document.visibilityState === 'visible')) {
      this.times.update((t) => ({ ...t, [id]: (t[id] ?? 0) + 1 }));
      // Persist the clock now and then even without an answer change.
      if ((this.times()[id] ?? 0) % 15 === 0) this.scheduleSave();
    }
    if (left <= 0 && this.mode() === 'play') void this.endSession(true);
  }

  // --- answering ---
  pick(questionId: string, optionId: string) {
    if (this.mode() !== 'play') return;
    this.answers.update((a) => {
      const next = { ...a };
      if (next[questionId] === optionId) delete next[questionId];
      else next[questionId] = optionId;
      return next;
    });
    this.scheduleSave();
  }

  toggleFlag(questionId: string) {
    const next = new Set(this.flags());
    if (next.has(questionId)) next.delete(questionId);
    else next.add(questionId);
    this.flags.set(next);
    this.scheduleSave();
  }

  go(sectionIndex: number, qIndex: number) {
    this.sectionIndex.set(sectionIndex);
    this.qIndex.set(qIndex);
    this.optikOpen.set(false);
  }

  next() {
    const s = this.session();
    const x = this.section();
    if (!s || !x) return;
    if (this.qIndex() < x.questionIds.length - 1) this.qIndex.update((i) => i + 1);
    else if (this.sectionIndex() < s.sections.length - 1) this.go(this.sectionIndex() + 1, 0);
  }

  prev() {
    const s = this.session();
    if (!s) return;
    if (this.qIndex() > 0) this.qIndex.update((i) => i - 1);
    else if (this.sectionIndex() > 0) {
      const si = this.sectionIndex() - 1;
      this.go(si, s.sections[si].questionIds.length - 1);
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent) {
    if (this.mode() !== 'play' || (e.target as HTMLElement)?.closest?.('input, textarea, select')) return;
    const q = this.current();
    if (e.key === 'ArrowRight') this.next();
    else if (e.key === 'ArrowLeft') this.prev();
    else if (q) {
      const k = this.letters.indexOf(e.key.toUpperCase());
      if (k >= 0 && k < q.options.length) this.pick(q.id, q.options[k].id);
    }
  }

  private scheduleSave() {
    this.dirty = true;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }

  private async flush() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const user = this.user();
    if (!this.dirty || !user) return;
    this.dirty = false;
    try {
      await this.svc.update(user.uid, this.id, { answers: this.answers(), flags: [...this.flags()], times: this.times() });
    } catch (err) {
      this.dirty = true;
      console.warn('[Deneme] autosave failed:', err);
    }
  }

  // --- finishing ---
  async finishSession() {
    const left = this.sessionIds().length - this.sessionAnswered();
    const what = this.isLastSession() ? 'Denemeyi' : 'Bu oturumu';
    const msg = left ? `${left} soru boş. ${what} bitirmek istiyor musun?` : `${what} bitirmek istiyor musun?`;
    if (!confirm(msg)) return;
    await this.endSession(false);
  }

  private async endSession(timeUp: boolean) {
    const user = this.user();
    const d = this.deneme();
    if (!user || !d || this.mode() === 'saving') return;
    this.stopTimer();
    this.mode.set('saving');
    const s = d.sessions[d.current];
    const used = d.startedAt ? Math.min(s.minutes * 60, Math.round((Date.now() - d.startedAt) / 1000)) : 0;
    const usedSec = [...(d.usedSec ?? []), used];
    const base = { answers: this.answers(), flags: [...this.flags()], times: this.times(), usedSec };
    if (timeUp) this.error.set(`${s.name} için süre doldu; cevapların teslim edildi.`);
    if (d.current < d.sessions.length - 1) {
      const patch: Partial<DenemeDoc> = { ...base, status: 'break', current: d.current + 1, startedAt: null };
      await this.svc.update(user.uid, this.id, patch).catch((err) => console.warn('[Deneme] save failed:', err));
      this.dirty = false;
      this.deneme.set({ ...d, ...patch });
      this.mode.set('break');
      window.scrollTo({ top: 0 });
      return;
    }
    await this.loadQuestions();
    const qs = this.questions();
    const result = scoreDeneme({ ...d, usedSec }, this.answers(), qs, this.times());
    const patch: Partial<DenemeDoc> = { ...base, status: 'done', startedAt: null, finishedAt: Date.now(), result };
    try {
      await this.svc.update(user.uid, this.id, patch);
      this.dirty = false;
    } catch (err) {
      console.error('[Deneme] result save failed:', err);
      this.error.set('Sonuç kaydedilemedi ama netini aşağıda görebilirsin.');
    }
    this.deneme.set({ ...d, ...patch });
    // Yanlışlar Akıllı Tekrar'a gider, çözülen sorular rotasyonda işaretlenir, günlük hedef ilerler.
    const answered = denemeQuestionIds(d).filter((id) => this.answers()[id] && qs.get(id));
    void this.learning.record(user, answered.map((id) => answeredPool(qs.get(id)!, this.answers()[id] === qs.get(id)!.correctOptionId, this.answers()[id])), 'deneme');
    void this.progress.recordStudy(user, answered.length, result.correct);
    if (isRanked(d)) {
      const done = { ...d, ...patch } as DenemeDoc;
      const place = rankPlaceOf(user);
      void this.svc
        .publishScore({
          uid: user.uid,
          templateId: d.templateId,
          grade: d.grade,
          net: result.net,
          score: result.score,
          total: result.total,
          createdAt: Date.now(),
          ...place,
        })
        .then(() => this.loadRanks(done))
        .catch((err) => console.warn('[Deneme] score publish failed:', err));
    }
    this.mode.set('result');
    window.scrollTo({ top: 0 });
  }

  /** Sıralama: aynı deneme türünde öğrencilerin son sonuçları arasında. */
  private async loadRanks(d: DenemeDoc) {
    const user = this.user();
    if (!user || !d.result || !isRanked(d)) return;
    try {
      this.ranks.set(await this.svc.ranks(d.templateId, d.result.net, rankPlaceOf(user)));
    } catch (err) {
      console.warn('[Deneme] ranks failed:', err);
    }
  }

  async placeChanged() {
    const d = this.deneme();
    const user = this.user();
    if (!d?.result || !user || !isRanked(d)) return;
    // Re-publish the latest score with the new il/ilçe, then refresh the ranks.
    await new Promise((r) => setTimeout(r, 600));
    const u = this.user() ?? user;
    await this.svc
      .publishScore({ uid: u.uid, templateId: d.templateId, grade: d.grade, net: d.result.net, score: d.result.score, total: d.result.total, createdAt: d.finishedAt ?? Date.now(), ...rankPlaceOf(u) })
      .catch(() => undefined);
    void this.loadRanks(d);
  }

  // --- after the deneme ---
  async addToPlan() {
    const user = this.user();
    const d = this.deneme();
    if (!user || !d || this.planBusy()) return;
    this.planBusy.set(true);
    this.planInfo.set(null);
    try {
      const n = await this.svc.addToPlan(user, this.id, d);
      this.planInfo.set(n ? `${n} konu testi çalışma programına eklendi.` : 'Bu konular programında zaten var.');
    } catch (err) {
      console.warn('[Deneme] plan failed:', err);
      this.planInfo.set('Programa eklenemedi. Tekrar dene.');
    } finally {
      this.planBusy.set(false);
    }
  }

  async startTelafi() {
    const user = this.user();
    const d = this.deneme();
    const r = d?.result;
    if (!user || !d || !r || this.telafiBusy()) return;
    const t = telafiTemplate(d, r);
    if (!t) return;
    this.telafiBusy.set(true);
    this.telafiError.set(null);
    try {
      const a = await this.svc.build(t, user.uid);
      if (a.total < Math.max(3, Math.ceil(a.expected * MIN_FILL))) {
        this.telafiError.set('Bu konularda havuzda yeterli soru yok. Konu testlerini çözebilirsin.');
        return;
      }
      const id = await this.svc.create(user.uid, t, a);
      await this.router.navigate(['/deneme', id]);
    } catch (err) {
      console.error('[Deneme] telafi failed:', err);
      this.telafiError.set('Telafi denemesi hazırlanamadı.');
    } finally {
      this.telafiBusy.set(false);
    }
  }

  showQuestion(t: TimedQuestion) {
    this.reviewFilter.set('all');
    this.reviewSection.set('');
    this.focusId.set(t.id);
    setTimeout(() => document.getElementById(`rv-${t.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  }

  sec = secLabel;
  stateText(t: TimedQuestion): string {
    return t.state === 'c' ? 'doğru' : t.state === 'w' ? 'yanlış' : 'boş';
  }

  // --- helpers for the template ---
  letterOf(q: Question, id: string | null): string {
    if (!id) return '—';
    return this.letters[q.options.findIndex((o) => o.id === id)] ?? '?';
  }

  optionText(q: Question, id: string | null): string {
    return id ? q.options.find((o) => o.id === id)?.text ?? '' : 'Boş';
  }

  answerLetter(questionId: string): string | null {
    const q = this.questions().get(questionId);
    const a = this.answers()[questionId];
    return q && a ? this.letterOf(q, a) : null;
  }

  optionIds(questionId: string): string[] {
    return this.questions().get(questionId)?.options.map((o) => o.id) ?? ['a', 'b', 'c', 'd'];
  }

  pct = successPct;
  sumMinutes = (n: number, s: { minutes: number }) => n + s.minutes;

  duration(sec: number): string {
    const m = Math.round(sec / 60);
    return m >= 60 ? `${Math.floor(m / 60)} sa ${m % 60} dk` : `${m} dk`;
  }

  scoreLabel(r: DenemeResult): string {
    const k = this.deneme()?.scoreKind;
    return k === 'lgs' ? 'LGS puanı (tahmini)' : k === 'kpss' ? 'KPSS P3 puanı (tahmini)' : 'TYT puanı (tahmini)';
  }

  weakTopics = computed(() => (this.result()?.topics ?? []).filter((t) => t.correct < t.total).slice(0, 8));
  strongTopics = computed(() =>
    (this.result()?.topics ?? []).filter((t) => t.total >= 2 && t.correct === t.total).slice(0, 6)
  );
  weakOutcomes = computed(() => (this.result()?.outcomes ?? []).filter((o) => o.correct < o.total).slice(0, 8));

  private stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
