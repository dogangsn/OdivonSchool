import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Observable, combineLatest, of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { WrittenService } from '../../../core/services/written';
import { Assignment, AssignmentRef, WrittenAnswer } from '../../../models/classroom';
import { WRITTEN_MAX_ANSWER, canEditAnswer, totalPoints } from '../../../core/written';

/** Öğrenci: yazılı cevaplı ödevi yazar, gönderir; öğretmen puanlayınca puanı ve notu görür. */
@Component({
  selector: 'app-written-play',
  imports: [FormsModule, RouterLink, DatePipe],
  templateUrl: './written-play.html',
  styleUrl: './written-play.scss',
})
export class WrittenPlay {
  private auth = inject(AuthService);
  private written = inject(WrittenService);

  assignment = input.required<Assignment>();
  ref = input.required<AssignmentRef>();

  readonly maxLen = WRITTEN_MAX_ANSWER;
  user = toSignal(this.auth.appUser$, { initialValue: null });
  /** undefined = loading */
  mine = toSignal(
    combineLatest([toObservable(this.ref), this.auth.appUser$]).pipe(
      switchMap(([ref, u]) => (u ? this.written.myAnswer(ref, u.uid) : of(null as WrittenAnswer | null)))
    ) as Observable<WrittenAnswer | null | undefined>,
    { initialValue: undefined as WrittenAnswer | null | undefined }
  );

  prompts = computed(() => this.assignment().writtenPrompts ?? []);
  total = computed(() => totalPoints(this.prompts()));
  editable = computed(() => {
    const m = this.mine();
    return m !== undefined && canEditAnswer(m) && (m === null || m.status === 'returned' || this.editing());
  });
  earned = computed(() => (this.mine()?.scores ?? []).reduce((a, b) => a + b, 0));
  editing = signal(false);
  drafts = signal<string[]>([]);
  busy = signal(false);
  error = signal<string | null>(null);
  saved = signal(false);

  private get draftKey() {
    return `odv-yazili-${this.ref().classId}-${this.ref().assignmentId}`;
  }

  constructor() {
    effect(() => {
      const m = this.mine();
      const n = this.prompts().length;
      if (m === undefined) return;
      untracked(() => {
        let local: string[] | null = null;
        try {
          local = JSON.parse(localStorage.getItem(this.draftKey) || 'null');
        } catch {
          local = null;
        }
        const base = m?.status === 'returned' || !m ? local ?? m?.answers : m.answers;
        this.drafts.set(Array.from({ length: n }, (_, i) => base?.[i] ?? ''));
      });
    });
  }

  setDraft(i: number, v: string) {
    this.drafts.update((d) => d.map((x, j) => (j === i ? v : x)));
    try {
      localStorage.setItem(this.draftKey, JSON.stringify(this.drafts()));
    } catch {
      /* private mode */
    }
  }

  filled = computed(() => this.drafts().filter((d) => d.trim()).length);

  async send() {
    const u = this.user();
    if (!u || this.busy()) return;
    if (!this.filled()) {
      this.error.set('En az bir soruyu cevapla.');
      return;
    }
    if (this.filled() < this.prompts().length && !confirm('Boş bıraktığın sorular var. Yine de gönderilsin mi?')) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.written.submit(this.ref(), u, this.drafts(), this.mine() ?? null);
      try {
        localStorage.removeItem(this.draftKey);
      } catch {
        /* ignore */
      }
      this.editing.set(false);
      this.saved.set(true);
    } catch (err: any) {
      this.error.set('Gönderilemedi. İnternet bağlantını kontrol edip tekrar dene.');
      console.error('[WrittenPlay]', err);
    } finally {
      this.busy.set(false);
    }
  }
}
