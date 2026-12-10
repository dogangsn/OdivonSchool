import { SpeakButton } from '../shared/a11y/speak-button';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, take } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { SeenQuestionsService } from '../../core/services/seen-questions';
import { NotebookService, NoteDetail } from '../../core/services/notebook';
import { GameProgressService } from '../../core/services/game-progress';
import { LearningService, answeredPool } from '../../core/services/learning';
import { LessonStep, buildLesson } from '../../core/mini-lesson';
import { Question } from '../../models/question';
import { sfx } from '../../games/sound';

type QuizStep = { kind: 'quiz'; q: Question };
type Step = LessonStep | QuizStep | { kind: 'done' };

/** /ders/:slug — Defter Notu'ndan adım adım mini ders. */
@Component({
  selector: 'app-mini-lesson',
  imports: [RouterLink, SpeakButton],
  templateUrl: './mini-lesson-page.html',
  styleUrl: './mini-lesson-page.scss',
})
export class MiniLessonPage {
  private route = inject(ActivatedRoute);
  private auth = inject(AuthService);
  private seen = inject(SeenQuestionsService);
  private notebook = inject(NotebookService);
  private progress = inject(GameProgressService);
  private learning = inject(LearningService);

  readonly slug = this.route.snapshot.paramMap.get('slug') ?? '';
  readonly letters = ['A', 'B', 'C', 'D', 'E'];
  user = toSignal(this.auth.appUser$, { initialValue: null });
  note = signal<NoteDetail | null>(null);
  steps = signal<Step[]>([]);
  index = signal(0);
  loading = signal(true);
  picked = signal<number | null>(null);
  revealed = signal(false);
  checksRight = signal(0);
  quizRight = signal(0);
  quizTotal = signal(0);
  saved = signal<{ xp: number } | null>(null);
  private answered: { q: Question; correct: boolean; chosen: string | null }[] = [];

  step = computed(() => this.steps()[this.index()] ?? null);
  pct = computed(() => Math.round((this.index() / Math.max(1, this.steps().length - 1)) * 100));
  /** Next is allowed after reading, after answering a check/quiz, after revealing the example. */
  canNext = computed(() => {
    const s = this.step();
    if (!s) return false;
    if (s.kind === 'check' || s.kind === 'quiz') return this.picked() !== null;
    if (s.kind === 'example') return this.revealed();
    return s.kind !== 'done';
  });

  constructor() {
    void this.load();
  }

  private async load() {
    try {
      const note = await this.notebook.note(this.slug);
      this.note.set(note);
      if (!note?.note) return;
      let quiz: QuizStep[] = [];
      if (note.categoryId) {
        const uid = (await firstValueFrom(this.auth.authState$.pipe(take(1))))?.uid ?? null;
        const qs = await this.seen.pick(uid, note.categoryId, 3).then((p) => p.questions).catch(() => []);
        quiz = qs.map((q) => ({ kind: 'quiz', q }));
      }
      this.steps.set([...buildLesson(note), ...quiz, { kind: 'done' }]);
    } finally {
      this.loading.set(false);
    }
  }

  choose(i: number) {
    const s = this.step();
    if (this.picked() !== null || !s) return;
    this.picked.set(i);
    if (s.kind === 'check') {
      if (i === s.correct) {
        this.checksRight.update((n) => n + 1);
        sfx.correct();
      } else sfx.wrong();
    } else if (s.kind === 'quiz') {
      const right = s.q.options[i]?.id === s.q.correctOptionId;
      this.quizTotal.update((n) => n + 1);
      if (right) {
        this.quizRight.update((n) => n + 1);
        sfx.correct();
      } else sfx.wrong();
      this.answered.push({ q: s.q, correct: right, chosen: s.q.options[i]?.id ?? null });
    }
  }

  isRight(i: number): boolean {
    const s = this.step();
    if (!s) return false;
    if (s.kind === 'check') return i === s.correct;
    if (s.kind === 'quiz') return s.q.options[i]?.id === s.q.correctOptionId;
    return false;
  }

  async next() {
    if (!this.canNext()) return;
    this.picked.set(null);
    this.revealed.set(false);
    this.index.update((i) => i + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (this.step()?.kind === 'done') await this.finish();
  }

  private async finish() {
    sfx.finish();
    const user = this.user();
    if (!user) return;
    const checks = this.steps().filter((s) => s.kind === 'check').length;
    const res = await this.progress.recordStudy(user, checks + this.quizTotal(), this.checksRight() + this.quizRight());
    if (res) this.saved.set({ xp: res.xpGained });
    if (this.answered.length) void this.learning.record(user, this.answered.map((a) => answeredPool(a.q, a.correct, a.chosen)), 'ders');
  }

  restart() {
    this.index.set(0);
    this.picked.set(null);
    this.revealed.set(false);
    this.checksRight.set(0);
    this.quizRight.set(0);
    this.quizTotal.set(0);
    this.saved.set(null);
    this.answered = [];
  }
}
