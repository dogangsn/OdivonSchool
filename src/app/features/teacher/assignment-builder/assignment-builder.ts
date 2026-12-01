import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { ClassroomService } from '../../../core/services/classroom';
import { WRITTEN_DRAFT_KEY } from '../../../core/services/teacher-assistant';
import { QuizItem, SUBJECTS, WrittenPrompt } from '../../../models/classroom';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { VIDEO_MAX_QUESTIONS, cleanQuizItem, embedUrl, parseYouTube, validateVideoQuiz } from '../../../core/video';
import { WRITTEN_MAX_PROMPTS, WRITTEN_MAX_TOTAL, evenPoints, totalPoints, validatePrompts } from '../../../core/written';

type Tur = 'yazili' | 'video';

/** /ogretmen/odev/yeni?sinif=<classId>&tur=yazili — açık uçlu (yazılı cevaplı) ödev. */
@Component({
  selector: 'app-assignment-builder',
  imports: [FormsModule, RouterLink],
  templateUrl: './assignment-builder.html',
  styleUrl: './assignment-builder.scss',
})
export class AssignmentBuilder {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private auth = inject(AuthService);
  private classroomSvc = inject(ClassroomService);
  private sanitizer = inject(DomSanitizer);

  readonly subjects = SUBJECTS;
  readonly maxPrompts = WRITTEN_MAX_PROMPTS;
  readonly maxTotal = WRITTEN_MAX_TOTAL;
  readonly tur: Tur = this.route.snapshot.queryParamMap.get('tur') === 'video' ? 'video' : 'yazili';
  readonly letters = ['A', 'B', 'C', 'D'];
  readonly maxVideoQ = VIDEO_MAX_QUESTIONS;

  classes = toSignal(this.auth.appUser$.pipe(switchMap((u) => (u ? this.classroomSvc.myClasses(u.uid) : of([])))), {
    initialValue: [],
  });
  activeClasses = computed(() => this.classes().filter((c) => !c.archived));

  classId = this.route.snapshot.queryParamMap.get('sinif') ?? '';
  title = '';
  subject = 'Türkçe';
  dueDate = '';
  prompts = signal<WrittenPrompt[]>([{ prompt: '', points: 100 }]);
  total = computed(() => totalPoints(this.prompts()));
  errors = signal<string[]>([]);

  // --- video ---
  videoUrl = signal('');
  video = computed(() => parseYouTube(this.videoUrl()));
  /** Only a URL built from a validated 11-char id reaches the iframe. */
  embed = computed<SafeResourceUrl | null>(() => {
    const v = this.video();
    const url = v ? embedUrl(v) : '';
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });
  items = signal<QuizItem[]>([{ prompt: '', options: ['', '', '', ''], correctIndex: 0, explanation: '' }]);

  patchItem(i: number, p: Partial<QuizItem>) {
    this.items.update((l) => l.map((q, j) => (j === i ? { ...q, ...p } : q)));
  }
  setOpt(i: number, k: number, v: string) {
    this.patchItem(i, { options: this.items()[i].options.map((o, j) => (j === k ? v : o)) });
  }
  addItem() {
    if (this.items().length < VIDEO_MAX_QUESTIONS)
      this.items.update((l) => [...l, { prompt: '', options: ['', '', '', ''], correctIndex: 0, explanation: '' }]);
  }
  removeItem(i: number) {
    this.items.update((l) => l.filter((_, j) => j !== i));
  }
  saving = signal(false);

  constructor() {
    if (this.route.snapshot.queryParamMap.get('taslak')) {
      try {
        const d = JSON.parse(sessionStorage.getItem(WRITTEN_DRAFT_KEY) || 'null');
        if (d?.prompts?.length) {
          this.prompts.set(d.prompts.slice(0, WRITTEN_MAX_PROMPTS));
          this.title = d.title || '';
          if (d.subject) this.subject = d.subject;
        }
        sessionStorage.removeItem(WRITTEN_DRAFT_KEY);
      } catch {
        /* ignore */
      }
    }
  }

  update(i: number, patch: Partial<WrittenPrompt>) {
    this.prompts.update((list) => list.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  }

  add() {
    if (this.prompts().length >= WRITTEN_MAX_PROMPTS) return;
    const n = this.prompts().length + 1;
    const pts = evenPoints(n);
    this.prompts.update((list) => [...list, { prompt: '', points: 0 }].map((p, i) => ({ ...p, points: pts[i] })));
  }

  remove(i: number) {
    this.prompts.update((list) => list.filter((_, j) => j !== i));
  }

  move(i: number, d: -1 | 1) {
    const list = [...this.prompts()];
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    this.prompts.set(list);
  }

  async saveVideo() {
    const items = this.items();
    const errs = validateVideoQuiz(this.video(), items);
    if (!this.classId) errs.unshift('Bir sınıf seçin.');
    if (!this.title.trim()) errs.unshift('Ödeve bir başlık verin.');
    this.errors.set(errs);
    if (errs.length) return;
    this.saving.set(true);
    try {
      const v = this.video()!;
      await this.classroomSvc.createAssignment(this.classId, {
        kind: 'video',
        title: this.title.trim().slice(0, 120),
        subject: this.subject,
        dueAt: this.dueDate ? new Date(`${this.dueDate}T23:59:00`).getTime() : null,
        video: { id: v.id, start: v.start },
        quizItems: items.map(cleanQuizItem),
      });
      this.router.navigate(['/ogretmen/sinif', this.classId], { queryParams: { sekme: 'odevler' } });
    } catch (err: any) {
      this.errors.set([`Ödev kaydedilemedi: ${err?.message ?? err}`]);
    } finally {
      this.saving.set(false);
    }
  }

  spread() {
    const pts = evenPoints(this.prompts().length);
    this.prompts.update((list) => list.map((p, i) => ({ ...p, points: pts[i] })));
  }

  async save() {
    if (this.tur === 'video') return this.saveVideo();
    const prompts = this.prompts().map((p) => ({ prompt: p.prompt.trim(), points: Math.round(Number(p.points)) }));
    const errs = validatePrompts(prompts);
    if (!this.classId) errs.unshift('Bir sınıf seçin.');
    if (!this.title.trim()) errs.unshift('Ödeve bir başlık verin.');
    this.errors.set(errs);
    if (errs.length) return;
    this.saving.set(true);
    try {
      await this.classroomSvc.createAssignment(this.classId, {
        kind: 'written',
        title: this.title.trim().slice(0, 120),
        subject: this.subject,
        dueAt: this.dueDate ? new Date(`${this.dueDate}T23:59:00`).getTime() : null,
        writtenPrompts: prompts,
      });
      this.router.navigate(['/ogretmen/sinif', this.classId], { queryParams: { sekme: 'odevler' } });
    } catch (err: any) {
      this.errors.set([`Ödev kaydedilemedi: ${err?.message ?? err}`]);
    } finally {
      this.saving.set(false);
    }
  }
}
