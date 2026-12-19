import { SpeakButton } from '../../shared/a11y/speak-button';
import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { FirestoreService } from '../../../core/services/firestore';
import { AuthService } from '../../../core/services/auth';
import { TestSessionService } from '../../../core/services/test-session';
import { GuestQuotaService } from '../../../core/services/guest-quota';
import { ClassroomService } from '../../../core/services/classroom';
import { categoryEntry } from '../../../core/tracking';
import { LearningService, answeredPool } from '../../../core/services/learning';
import { GameProgressService } from '../../../core/services/game-progress';
import { OdiService } from '../../../core/services/odi';
import { SeenQuestionsService } from '../../../core/services/seen-questions';
import { rotationNote } from '../../../core/question-rotation';
import { filter, firstValueFrom, take, timeout } from 'rxjs';
import { FREE_DAILY_TESTS, isUnlimited, startOfToday } from '../../../core/entitlements';
import { FormsModule } from '@angular/forms';
import { QuestionFeedbackService, QuestionReportReason, REPORT_REASONS } from '../../../core/services/question-feedback';
import { UpgradeWall } from '../../shared/upgrade-wall/upgrade-wall';

const QUESTIONS_PER_TEST = 10;
/** LGS sözel oturumu: 50 soru / 75 dk = soru başına 90 sn. "LGS modu" testi bu süreyle çözülür. */
export const LGS_SECONDS_PER_QUESTION = 90;

@Component({
  selector: 'app-solve',
  imports: [RouterLink, FormsModule, UpgradeWall, SpeakButton],
  providers: [TestSessionService], // fresh session state per attempt
  templateUrl: './solve.html',
  styleUrl: './solve.scss',
})
export class Solve implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private firestoreSvc = inject(FirestoreService);
  private auth = inject(AuthService);
  private classroom = inject(ClassroomService);
  private learning = inject(LearningService);
  private progress = inject(GameProgressService);
  private odi = inject(OdiService);
  private seen = inject(SeenQuestionsService);
  private feedback = inject(QuestionFeedbackService);
  readonly odiEnabled = this.odi.enabled;
  readonly reportReasons = REPORT_REASONS;
  bookmarkedIds = signal<Set<string>>(new Set());
  reportOpen = signal(false);
  reportReason = signal<QuestionReportReason>('wrong_answer');
  reportNote = signal('');
  reportSent = signal(false);
  reportBusy = signal(false);
  guestQuota = inject(GuestQuotaService);
  session = inject(TestSessionService);

  categoryId = this.route.snapshot.paramMap.get('categoryId')!;
  appUser = toSignal(this.auth.appUser$, { initialValue: null });
  category = toSignal(this.firestoreSvc.categoryById(this.categoryId), { initialValue: null });

  selectedOptionId = signal<string | null>(null);
  showExplanation = signal(false);
  isAnswerChecked = signal(false);
  lastAnswerCorrect = signal<boolean | null>(null);
  isLoading = signal(true);
  /** Havuzda yeni soru kalmadıysa öğrenciye kısa açıklama. */
  rotationInfo = signal<string | null>(null);
  isQuotaBlocked = signal(false);
  /** Signed-in free student who used today's tests. */
  isDailyLimit = signal(false);
  readonly freeDailyTests = FREE_DAILY_TESTS;
  private questionStartedAt = Date.now();

  /** /test/:id?mod=lgs — ünite sonu mini LGS: gerçek sınav süresiyle geri sayım, süre bitince test kapanır. */
  readonly lgsMode = this.route.snapshot.queryParamMap.get('mod') === 'lgs';
  remainingSeconds = signal(0);
  private timer: ReturnType<typeof setInterval> | null = null;
  private finishing = false;

  ngOnInit() {
    // Wait for Firebase to restore the session before applying the guest quota;
    // appUser() is still null at this point even for signed-in users.
    this.auth.authState$.pipe(take(1)).subscribe(async (fbUser) => {
      // Misafir: hak sunucuda da sayılır (çerez silmek sıfırlamasın).
      if (!fbUser) await this.guestQuota.sync();
      if (!fbUser && !this.guestQuota.canSolve()) {
        this.isQuotaBlocked.set(true);
        this.isLoading.set(false);
        return;
      }
      if (fbUser) {
        try {
          const user = await firstValueFrom(this.auth.appUser$.pipe(filter((u) => !!u), take(1), timeout(6000)));
          if (!isUnlimited(user)) {
            const used = await this.firestoreSvc.attemptsCountSince(fbUser.uid, startOfToday());
            if (used >= FREE_DAILY_TESTS) {
              this.isDailyLimit.set(true);
              this.isLoading.set(false);
              return;
            }
          }
        } catch (err) {
          // Counting failed (offline, missing index): let the student study.
          console.warn('[Solve] daily limit check failed:', err);
        }
      }

      // Önce çözülmemiş sorular; havuz bittiyse yanlışlar ve en eski görülenler.
      try {
        const pick = await this.seen.pick(fbUser?.uid ?? null, this.categoryId, QUESTIONS_PER_TEST);
        this.session.start(pick.questions);
        this.rotationInfo.set(rotationNote(pick));
      } catch (err) {
        console.warn('[Solve] questions not loaded:', err);
        this.session.start([]);
      }
      this.questionStartedAt = Date.now();
      this.isLoading.set(false);
      if (this.lgsMode && this.session.questions().length) this.startTimer();
    });
  }

  ngOnDestroy() {
    this.stopTimer();
  }

  remainingLabel(): string {
    const s = this.remainingSeconds();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  private startTimer() {
    this.remainingSeconds.set(this.session.questions().length * LGS_SECONDS_PER_QUESTION);
    this.timer = setInterval(() => {
      const left = this.remainingSeconds() - 1;
      this.remainingSeconds.set(Math.max(0, left));
      if (left <= 0) this.timeUp();
    }, 1000);
  }

  private stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Süre bitti: cevaplanmamış sorular boş sayılır, test sonuçlanır. */
  private timeUp() {
    this.stopTimer();
    if (this.finishing) return;
    const timeSpent = Math.round((Date.now() - this.questionStartedAt) / 1000);
    if (!this.isAnswerChecked()) this.session.answerCurrent(null, timeSpent);
    while (!this.session.isLastQuestion()) {
      this.session.next();
      this.session.answerCurrent(null, 0);
    }
    this.finishTest();
  }

  selectOption(optionId: string) {
    if (this.isAnswerChecked() || this.showExplanation()) return;
    this.selectedOptionId.set(optionId);
  }

  confirmAnswer() {
    const optionId = this.selectedOptionId();
    if (!optionId || this.isAnswerChecked()) return;

    const timeSpent = Math.round((Date.now() - this.questionStartedAt) / 1000);
    const isCorrect = this.session.answerCurrent(optionId, timeSpent);
    this.lastAnswerCorrect.set(isCorrect);
    this.isAnswerChecked.set(true);

    if (!isCorrect) {
      // Wrong answer: automatically show educational explanation
      this.showExplanation.set(true);
    }
  }

  skipQuestion() {
    if (this.isAnswerChecked()) return;
    const timeSpent = Math.round((Date.now() - this.questionStartedAt) / 1000);
    this.session.answerCurrent(null, timeSpent);
    this.goToNext();
  }

  /** Opens Odi with this question, the student's pick and the explanation. */
  askOdi() {
    const q = this.session.currentQuestion();
    if (!q) return;
    const cat = this.category();
    const ids = q.options.map((o) => o.id);
    const picked = this.selectedOptionId();
    this.odi.open({
      subject: cat?.subject ?? q.subject,
      topic: cat?.topic,
      question: {
        prompt: q.prompt,
        options: q.options.map((o) => o.text),
        correctIndex: ids.indexOf(q.correctOptionId),
        explanation: q.explanation ?? null,
      },
      pickedIndex: picked ? ids.indexOf(picked) : null,
    });
  }

  toggleExplanation() {
    this.showExplanation.update((v) => !v);
  }

  goToNext() {
    this.showExplanation.set(false);
    this.selectedOptionId.set(null);
    this.lastAnswerCorrect.set(null);
    this.isAnswerChecked.set(false);
    this.reportOpen.set(false);
    this.reportSent.set(false);
    this.reportNote.set('');
    this.questionStartedAt = Date.now();

    if (this.session.isLastQuestion()) {
      this.finishTest();
    } else {
      this.session.next();
    }
  }

  isBookmarked(qId: string): boolean {
    return this.bookmarkedIds().has(qId);
  }

  async toggleBookmark() {
    const user = this.appUser();
    const q = this.session.currentQuestion();
    if (!user || !q) return;
    const next = new Set(this.bookmarkedIds());
    if (next.has(q.id)) {
      next.delete(q.id);
      this.bookmarkedIds.set(next);
      await this.feedback.removeBookmark(user.uid, q.id).catch(() => {});
    } else {
      next.add(q.id);
      this.bookmarkedIds.set(next);
      await this.feedback.saveBookmark(user.uid, q).catch(() => {});
    }
  }

  async submitReport() {
    const user = this.appUser();
    const q = this.session.currentQuestion();
    if (!user || !q || this.reportBusy()) return;
    this.reportBusy.set(true);
    try {
      await this.feedback.reportQuestion(user.uid, q, this.reportReason(), this.reportNote());
      this.reportSent.set(true);
      this.reportOpen.set(false);
      this.reportNote.set('');
    } finally {
      this.reportBusy.set(false);
    }
  }

  private async finishTest() {
    if (this.finishing) return;
    this.finishing = true;
    this.stopTimer();
    const user = this.appUser();
    const cat = this.category();
    const q = this.session.currentQuestion();
    const level = cat?.level ?? q?.level ?? '';
    const subject = cat ? `${cat.subject} - ${cat.topic}` : (q?.subject ?? '');

    if (user) {
      const attempt = await this.session.finish(user.uid, this.categoryId, level, subject);
      const study = await this.progress.recordStudy(user, attempt.totalCount, attempt.correctCount);
      await this.classroom.recordProgress(
        user,
        categoryEntry(this.categoryId, cat?.topic ?? subject, cat?.subject ?? '', attempt.correctCount, attempt.totalCount),
        study?.daily.update.streakDays ?? user.streakDays ?? 0
      );
      // Akıllı tekrar: wrong answers become review cards (skipped ones too).
      const byId = new Map(this.session.questions().map((q) => [q.id, q]));
      void this.learning.record(
        user,
        attempt.answers
          .filter((a) => byId.has(a.questionId))
          .map((a) => answeredPool(byId.get(a.questionId)!, a.isCorrect, a.selectedOptionId ?? null)),
        'test'
      );
    } else {
      // Guest attempt - save into local storage quota
      const attempt = await this.session.finish('guest', this.categoryId, level, subject);
      this.guestQuota.recordGuestAttempt(attempt);
      void this.seen.record(
        null,
        attempt.answers.map((a) => ({ questionId: a.questionId, categoryId: this.categoryId, correct: a.isCorrect }))
      );
    }

    this.router.navigate(['/test', this.categoryId, 'sonuc']);
  }
}
