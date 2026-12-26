import { Component, inject, computed, signal, effect } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { StudentClasses } from '../student-classes/student-classes';
import { MyBehavior } from '../my-behavior/my-behavior';
import { DailyProgress } from '../../shared/daily-progress/daily-progress';
import { DailyQuests } from '../../shared/daily-quests/daily-quests';
import { StudyPlanPage } from '../../study-plan/study-plan-page';
import { DuelPromo } from '../../duel-live/duel-promo/duel-promo';
import { toSignal } from '@angular/core/rxjs-interop';
import { switchMap, of } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { FirestoreService } from '../../../core/services/firestore';
import { canPlayGames, isMinik, isStudent } from '../../../models/user';
import { SIGNUP_GRADES, levelForGrade } from '../../../models/test-category';
import { levelForXp, levelProgress } from '../../../games/scoring';
import { LearningService } from '../../../core/services/learning';
import { dueCards } from '../../../core/learning';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, DatePipe, DuelPromo, StudentClasses, MyBehavior, DailyProgress, DailyQuests, StudyPlanPage],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  private auth = inject(AuthService);
  private router = inject(Router);
  private firestoreSvc = inject(FirestoreService);
  private learning = inject(LearningService);

  appUser = toSignal(this.auth.appUser$, { initialValue: null });
  readonly aiEnabled = environment.aiEnabled;

  attempts = toSignal(
    this.auth.appUser$.pipe(
      switchMap((appUser) => (appUser ? this.firestoreSvc.attemptsForUser(appUser.uid) : of([])))
    ),
    { initialValue: [] }
  );

  totalAttempts = computed(() => this.attempts().length);

  totalQuestions = computed(() =>
    this.attempts().reduce((sum, a) => sum + (a.totalCount || 0), 0)
  );

  totalCorrect = computed(() =>
    this.attempts().reduce((sum, a) => sum + (a.correctCount || 0), 0)
  );

  overallSuccessRate = computed(() => {
    const totalQ = this.totalQuestions();
    const totalC = this.totalCorrect();
    return totalQ ? Math.round((totalC / totalQ) * 100) : 0;
  });

  recentAttempts = computed(() => this.attempts().slice(0, 5));

  // --- Akıllı tekrar ---
  reviewCards = toSignal(
    this.auth.appUser$.pipe(
      switchMap((u) => (u && isStudent(u) ? this.learning.cards(u.uid) : of([])))
    ),
    { initialValue: [] }
  );
  dueReviews = computed(() => dueCards(this.reviewCards(), Date.now()).length);

  // --- Games progress ---
  showGames = computed(() => canPlayGames(this.appUser()));
  xp = computed(() => this.appUser()?.xp ?? 0);
  level = computed(() => levelForXp(this.xp()));
  levelProgress = computed(() => levelProgress(this.xp()));
  streakDays = computed(() => this.appUser()?.streakDays ?? 0);
  badgeCount = computed(() => this.appUser()?.badges?.length ?? 0);

  // Minik (okul öncesi) has its own child-friendly home.
  private minikRedirect = effect(() => {
    if (isMinik(this.appUser())) this.router.navigateByUrl('/minik', { replaceUrl: true });
  });

  // --- "Kaçıncı sınıftasın?" for accounts created without a sınıf ---
  readonly gradeChoices = SIGNUP_GRADES.filter((g) => g.value >= 0);
  needsGrade = computed(() => {
    const u = this.appUser();
    return isStudent(u) && !u!.grade && u!.gradeLevel !== 'kpss' && u!.gradeLevel !== 'okuloncesi';
  });
  savingGrade = signal(false);
  isStudent = computed(() => isStudent(this.appUser()));

  async chooseGrade(grade: number) {
    const u = this.appUser();
    if (!u || this.savingGrade()) return;
    this.savingGrade.set(true);
    try {
      await this.firestoreSvc.updateUserProfile(u.uid, {
        grade: grade === 0 ? null : grade,
        gradeLevel: grade === 0 ? 'kpss' : levelForGrade(grade),
      });
    } catch (err) {
      console.error('[Dashboard] saving grade failed:', err);
    } finally {
      this.savingGrade.set(false);
    }
  }
}
