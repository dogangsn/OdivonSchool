import { SpeakButton } from '../shared/a11y/speak-button';
import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom, take } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { MockExamService } from '../../core/services/mock-exam';
import { LearningService, answeredPool } from '../../core/services/learning';
import { GameProgressService } from '../../core/services/game-progress';
import { MockExam, MockResult, penaltyFor, scoreSections, weekEndsAt } from '../../core/mock-exam';
import { hasVip } from '../../core/entitlements';
import { RankRow, rankPlaceOf } from '../../core/deneme';
import { RankPlacePicker } from '../deneme/rank-place';
import { Question } from '../../models/question';
import { AppUser } from '../../models/user';

type Mode = 'loading' | 'none' | 'intro' | 'play' | 'saving' | 'result';

/** "Ahmet Yılmaz" → "Ahmet Y." for the public leaderboard. */
function publicName(name: string): string {
  const parts = (name || 'Öğrenci').trim().split(/\s+/);
  const first = parts[0].slice(0, 20);
  return parts.length > 1 ? `${first} ${parts[parts.length - 1].charAt(0).toLocaleUpperCase('tr')}.` : first;
}

/** /deneme — haftalık deneme sınavı, net ve sıralama. */
@Component({
  selector: 'app-mock-exam-page',
  imports: [RouterLink, SpeakButton, RankPlacePicker],
  templateUrl: './mock-exam-page.html',
  styleUrl: './mock-exam-page.scss',
})
export class MockExamPage implements OnDestroy {
  private auth = inject(AuthService);
  private svc = inject(MockExamService);
  private learning = inject(LearningService);
  private progress = inject(GameProgressService);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  vip = computed(() => hasVip(this.user()));
  mode = signal<Mode>('loading');
  error = signal<string | null>(null);
  examId = signal('');
  exam = signal<MockExam | null>(null);
  questions = signal<Map<string, Question>>(new Map());
  answers = signal<Record<string, string | null>>({});
  sectionIndex = signal(0);
  qIndex = signal(0);
  remainingSec = signal(0);
  result = signal<MockResult | null>(null);
  rank = signal<{ rank: number; of: number } | null>(null);
  ranks = signal<RankRow[]>([]);
  board = signal<MockResult[]>([]);
  history = signal<MockResult[]>([]);
  reviewOpen = signal(false);
  /** Answers exist only for an exam finished in this visit (they are not stored). */
  playedNow = signal(false);

  readonly letters = ['A', 'B', 'C', 'D', 'E'];
  readonly weekEnds = new Date(weekEndsAt()).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });

  private timer: ReturnType<typeof setInterval> | null = null;
  private startedAt = 0;

  totalQuestions = computed(() => this.exam()?.sections.reduce((n, s) => n + s.questionIds.length, 0) ?? 0);
  section = computed(() => this.exam()?.sections[this.sectionIndex()] ?? null);
  currentId = computed(() => this.section()?.questionIds[this.qIndex()] ?? null);
  current = computed(() => {
    const id = this.currentId();
    return id ? this.questions().get(id) ?? null : null;
  });
  answeredCount = computed(() => Object.values(this.answers()).filter(Boolean).length);
  penaltyText = computed(() => {
    const p = penaltyFor(this.exam()?.grade ?? 0);
    return p ? `${p} yanlış 1 doğruyu götürür.` : 'Yanlışlar doğruyu götürmez.';
  });
  clock = computed(() => {
    const s = this.remainingSec();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });
  /** Wrong / empty questions after the exam, for the review list. */
  mistakes = computed(() => {
    const ex = this.exam();
    if (!ex) return [];
    const out: { q: Question; given: string | null; subject: string }[] = [];
    for (const s of ex.sections) {
      for (const id of s.questionIds) {
        const q = this.questions().get(id);
        const a = this.answers()[id] ?? null;
        if (q && a !== q.correctOptionId) out.push({ q, given: a, subject: s.subject });
      }
    }
    return out;
  });

  constructor() {
    void this.load();
  }

  ngOnDestroy() {
    this.stopTimer();
  }

  private async load() {
    const user = await firstValueFrom(this.auth.appUser$.pipe(filter((u) => u !== undefined), take(1)));
    if (!user) return;
    const grade = user.grade ?? 0;
    if (!grade) {
      this.mode.set('none');
      this.error.set('Deneme sınavları 1-12. sınıflar için. Profilinden sınıfını seç.');
      return;
    }
    try {
      const [found, history] = await Promise.all([this.svc.thisWeek(user, grade), this.svc.history(user.uid).catch(() => [])]);
      this.history.set(history);
      if (!found) {
        this.mode.set('none');
        this.error.set('Bu hafta senin sınıfın için yeterli soru yok. Havuz büyüdükçe deneme açılacak.');
        return;
      }
      this.examId.set(found.id);
      this.exam.set(found.exam);
      const mine = await this.svc.myResult(found.id, user.uid);
      if (mine) {
        this.result.set(mine);
        await this.loadRanking(mine);
        this.mode.set('result');
      } else {
        this.mode.set('intro');
      }
    } catch (err) {
      console.error('[MockExam] load failed:', err);
      this.mode.set('none');
      this.error.set('Deneme yüklenemedi. İnternet bağlantını kontrol et.');
    }
  }

  async start() {
    const ex = this.exam();
    if (!ex) return;
    this.mode.set('loading');
    try {
      this.questions.set(await this.svc.questions(ex));
    } catch {
      this.error.set('Sorular yüklenemedi.');
      this.mode.set('intro');
      return;
    }
    this.answers.set({});
    this.sectionIndex.set(0);
    this.qIndex.set(0);
    this.startedAt = Date.now();
    this.remainingSec.set(ex.durationMin * 60);
    this.stopTimer();
    this.timer = setInterval(() => {
      const left = ex.durationMin * 60 - Math.floor((Date.now() - this.startedAt) / 1000);
      this.remainingSec.set(Math.max(0, left));
      if (left <= 0) void this.finish(true);
    }, 1000);
    this.mode.set('play');
    window.scrollTo({ top: 0 });
  }

  pick(optionId: string) {
    const id = this.currentId();
    if (!id) return;
    this.answers.update((a) => ({ ...a, [id]: a[id] === optionId ? null : optionId }));
  }

  go(sectionIndex: number, qIndex: number) {
    this.sectionIndex.set(sectionIndex);
    this.qIndex.set(qIndex);
  }

  next() {
    const ex = this.exam();
    const s = this.section();
    if (!ex || !s) return;
    if (this.qIndex() < s.questionIds.length - 1) this.qIndex.update((i) => i + 1);
    else if (this.sectionIndex() < ex.sections.length - 1) this.go(this.sectionIndex() + 1, 0);
  }

  prev() {
    const ex = this.exam();
    if (!ex) return;
    if (this.qIndex() > 0) this.qIndex.update((i) => i - 1);
    else if (this.sectionIndex() > 0) {
      const si = this.sectionIndex() - 1;
      this.go(si, ex.sections[si].questionIds.length - 1);
    }
  }

  isLast = computed(() => {
    const ex = this.exam();
    return !!ex && this.sectionIndex() === ex.sections.length - 1 && this.qIndex() === (this.section()?.questionIds.length ?? 1) - 1;
  });

  async finish(timeUp = false) {
    const ex = this.exam();
    const user = this.user();
    if (!ex || !user || this.mode() !== 'play') return;
    if (!timeUp && this.answeredCount() < this.totalQuestions()) {
      const left = this.totalQuestions() - this.answeredCount();
      if (!confirm(`${left} soru boş. Denemeyi bitirmek istiyor musun?`)) return;
    }
    this.stopTimer();
    this.mode.set('saving');
    const qs = this.questions();
    const score = scoreSections(ex.sections, this.answers(), (id) => qs.get(id)?.correctOptionId, ex.grade);
    const result: MockResult = {
      examId: this.examId(),
      uid: user.uid,
      name: publicName(user.displayName),
      grade: ex.grade,
      week: ex.week,
      net: score.net,
      correct: score.correct,
      wrong: score.wrong,
      empty: score.empty,
      total: score.correct + score.wrong + score.empty,
      sections: score.sections,
      durationSec: Math.round((Date.now() - this.startedAt) / 1000),
      createdAt: Date.now(),
      ...rankPlaceOf(user),
    };
    try {
      await this.svc.save(result);
    } catch (err) {
      console.error('[MockExam] save failed:', err);
      this.error.set('Sonuç kaydedilemedi ama netini aşağıda görebilirsin.');
    }
    this.result.set(result);
    this.playedNow.set(true);
    // Wrong answers feed akıllı tekrar; answered questions count toward the daily goal.
    const answered = ex.sections.flatMap((s) => s.questionIds).filter((id) => this.answers()[id] && qs.get(id));
    void this.learning.record(user, answered.map((id) => answeredPool(qs.get(id)!, this.answers()[id] === qs.get(id)!.correctOptionId, this.answers()[id])), 'deneme');
    void this.progress.recordStudy(user as AppUser, answered.length, score.correct);
    await this.loadRanking(result);
    this.mode.set('result');
    window.scrollTo({ top: 0 });
  }

  private async loadRanking(r: MockResult) {
    try {
      // Old results have no place: use the student's current one.
      const place = r.city !== undefined ? { city: r.city ?? null, district: r.district ?? null, schoolId: r.schoolId ?? null, classId: r.classId ?? null } : rankPlaceOf(this.user() ?? {});
      const rows = await this.svc.ranks(r.examId, r.net, place);
      this.ranks.set(rows);
      const all = rows.find((x) => x.scope.id === 'all');
      if (all) this.rank.set({ rank: all.rank, of: all.of });
      if (this.vip()) this.board.set(await this.svc.leaderboard(r.examId));
    } catch (err) {
      console.warn('[MockExam] ranking failed:', err);
    }
  }

  async openReview() {
    if (!this.questions().size && this.exam()) this.questions.set(await this.svc.questions(this.exam()!));
    this.reviewOpen.set(true);
  }

  optionText(q: Question, id: string | null): string {
    return id ? q.options.find((o) => o.id === id)?.text ?? '' : 'Boş';
  }

  letterOf(q: Question, id: string): string {
    return this.letters[q.options.findIndex((o) => o.id === id)] ?? '';
  }

  private stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
