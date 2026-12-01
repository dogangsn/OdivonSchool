import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { Observable, catchError, map, of } from 'rxjs';
import { ClassroomService } from '../../../core/services/classroom';
import { WrittenService } from '../../../core/services/written';
import { Assignment, WrittenAnswer } from '../../../models/classroom';
import { WRITTEN_FEEDBACK_MAX, clampMarks, totalPoints } from '../../../core/written';

/** /ogretmen/sinif/:classId/yazili/:assignmentId — read and mark written answers. */
@Component({
  selector: 'app-written-review',
  imports: [RouterLink, FormsModule, DatePipe],
  templateUrl: './written-review.html',
  styleUrl: './written-review.scss',
})
export class WrittenReview {
  private route = inject(ActivatedRoute);
  private classroomSvc = inject(ClassroomService);
  private written = inject(WrittenService);

  readonly classId = this.route.snapshot.paramMap.get('classId') ?? '';
  readonly assignmentId = this.route.snapshot.paramMap.get('assignmentId') ?? '';
  readonly feedbackMax = WRITTEN_FEEDBACK_MAX;

  classroom = toSignal(this.classroomSvc.classById(this.classId).pipe(catchError(() => of(undefined))));
  assignment = toSignal(
    this.classroomSvc.assignment({ classId: this.classId, assignmentId: this.assignmentId }).pipe(
      map((a) => a ?? null),
      catchError(() => of(null))
    ) as Observable<Assignment | null | undefined>,
    { initialValue: undefined }
  );
  members = toSignal(this.classroomSvc.members(this.classId).pipe(catchError(() => of([]))), { initialValue: [] });
  answers = toSignal(this.written.answers(this.classId, this.assignmentId), { initialValue: [] as WrittenAnswer[] });

  prompts = computed(() => this.assignment()?.writtenPrompts ?? []);
  total = computed(() => totalPoints(this.prompts()));
  filter = signal<'bekleyen' | 'hepsi'>('bekleyen');
  sorted = computed(() => {
    const order = { submitted: 0, returned: 1, graded: 2 } as const;
    return [...this.answers()]
      .filter((a) => this.filter() === 'hepsi' || a.status === 'submitted')
      .sort((a, b) => order[a.status] - order[b.status] || a.displayName.localeCompare(b.displayName, 'tr'));
  });
  waiting = computed(() => this.answers().filter((a) => a.status === 'submitted').length);
  notStarted = computed(() => {
    const done = new Set(this.answers().map((a) => a.uid));
    return this.members().filter((m) => !done.has(m.uid));
  });

  notStartedNames = computed(() => this.notStarted().map((m) => m.displayName).join(', '));
  readonly sum = (a: number, b: number) => a + b;

  openUid = signal<string | null>(null);
  draftScores = signal<number[]>([]);
  draftFeedback = '';
  busy = signal(false);
  error = signal<string | null>(null);
  draftSum = computed(() => clampMarks(this.prompts(), this.draftScores()).reduce((a, b) => a + b, 0));

  open(a: WrittenAnswer) {
    if (this.openUid() === a.uid) {
      this.openUid.set(null);
      return;
    }
    this.openUid.set(a.uid);
    this.draftScores.set(this.prompts().map((_, i) => a.scores?.[i] ?? 0));
    this.draftFeedback = a.feedback ?? '';
    this.error.set(null);
  }

  setScore(i: number, v: number) {
    this.draftScores.update((s) => s.map((x, j) => (j === i ? v : x)));
  }

  full(i: number) {
    this.setScore(i, this.prompts()[i].points);
  }

  async grade(a: WrittenAnswer) {
    const asg = this.assignment();
    if (!asg || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.written.grade(this.classId, asg, a, this.draftScores(), this.draftFeedback);
      this.openNext(a.uid);
    } catch (err: any) {
      this.error.set(`Puan kaydedilemedi: ${err?.message ?? err}`);
    } finally {
      this.busy.set(false);
    }
  }

  async sendBack(a: WrittenAnswer) {
    if (!this.draftFeedback.trim()) {
      this.error.set('Geri göndermeden önce öğrenciye ne düzeltmesi gerektiğini yazın.');
      return;
    }
    this.busy.set(true);
    try {
      await this.written.sendBack(this.classId, this.assignmentId, a.uid, this.draftFeedback);
      this.openNext(a.uid);
    } catch (err: any) {
      this.error.set(`Gönderilemedi: ${err?.message ?? err}`);
    } finally {
      this.busy.set(false);
    }
  }

  /** After marking, jump to the next answer that is still waiting. */
  private openNext(doneUid: string) {
    const next = this.answers().find((x) => x.status === 'submitted' && x.uid !== doneUid);
    if (next) this.open(next);
    else this.openUid.set(null);
  }
}
