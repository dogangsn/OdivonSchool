import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth';
import { RubricService } from '../../../core/services/rubric';
import { PRINT_RUBRIC_KEY, RUBRIC_PRESETS, Rubric, RubricPrint, SavedRubric, cleanRubric, rubricScore } from '../../../core/rubric';
import { ClassroomService } from '../../../core/services/classroom';
import { GradebookService } from '../../../core/services/gradebook';
import {
  GradeColumn,
  MANUAL_KIND_LABEL,
  ManualColumn,
  ManualKind,
  buildGradebook,
  clampScore,
  columnCsv,
  gradebookCsv,
} from '../../../core/gradebook';
import { Assignment, ClassMember, Classroom, Submission } from '../../../models/classroom';

/** Öğretmen → sınıf detayı → "Not defteri": ödev/sınav yüzdeleri + elle not sütunları, Excel ve e-Okul dışa aktarma. */
@Component({
  selector: 'app-class-grades',
  imports: [FormsModule, RouterLink],
  templateUrl: './class-grades.html',
  styleUrl: './class-grades.scss',
})
export class ClassGrades {
  private classroomSvc = inject(ClassroomService);
  private grades = inject(GradebookService);
  private router = inject(Router);
  private rubricSvc = inject(RubricService);
  private auth = inject(AuthService);

  classroom = input.required<Classroom>();
  members = input<ClassMember[]>([]);
  assignments = input<Assignment[]>([]);

  readonly kinds = Object.entries(MANUAL_KIND_LABEL) as [ManualKind, string][];
  readonly kindLabel: Record<GradeColumn['kind'], string> = { ...MANUAL_KIND_LABEL, odev: 'Ödev', sinav: 'Sınav' };

  private cid$ = toObservable(computed(() => this.classroom().id));
  manual = toSignal(this.cid$.pipe(switchMap((id) => this.grades.columns(id))), { initialValue: [] as ManualColumn[] });
  private subs = toSignal(
    toObservable(computed(() => ({ id: this.classroom().id, list: this.assignments() }))).pipe(
      switchMap(({ id, list }) => (list.length ? this.classroomSvc.allSubmissions(id, list) : of({})))
    ),
    { initialValue: {} as Record<string, Submission[]> }
  );

  missingAsZero = signal(false);
  showAuto = signal(true);
  book = computed(() =>
    buildGradebook({
      members: this.members(),
      assignments: this.showAuto() ? this.assignments() : [],
      submissions: this.subs(),
      manual: this.manual(),
      missingAsZero: this.missingAsZero(),
    })
  );

  adding = signal(false);
  newTitle = '';
  newKind: ManualKind = 'yazili';
  /** '' = elle not, 'm:<id>' = one of my rubrics, 'p:<n>' = a preset */
  newRubric = '';
  readonly presets = RUBRIC_PRESETS;
  myRubrics = toSignal(this.auth.appUser$.pipe(switchMap((u) => (u ? this.rubricSvc.mine(u.uid) : of([])))), {
    initialValue: [] as SavedRubric[],
  });

  // Rubric grading drawer
  rubricCol = signal<ManualColumn | null>(null);
  rubricIdx = signal(0);
  rubricMarks = signal<number[]>([]);
  rubricStudent = computed<{ uid: string; name: string } | null>(() => this.book().rows[this.rubricIdx()] ?? null);
  rubricNow = computed(() => {
    const c = this.rubricCol();
    return c?.rubric ? rubricScore(c.rubric, this.rubricMarks()) : null;
  });

  private pickedRubric(): Rubric | null {
    const v = this.newRubric;
    if (v.startsWith('m:')) {
      const r = this.myRubrics().find((x) => x.id === v.slice(2));
      return r ? cleanRubric(r) : null;
    }
    if (v.startsWith('p:')) return cleanRubric(RUBRIC_PRESETS[+v.slice(2)]);
    return null;
  }

  manualOf(col: GradeColumn): ManualColumn | undefined {
    return this.manual().find((m) => `m:${m.id}` === col.key);
  }

  openRubric(col: GradeColumn, rowIdx: number) {
    const m = this.manualOf(col);
    if (!m?.rubric) return;
    this.rubricCol.set(m);
    this.goStudent(rowIdx);
  }

  goStudent(i: number) {
    const rows = this.book().rows;
    if (i < 0 || i >= rows.length) return;
    this.rubricIdx.set(i);
    const m = this.rubricCol();
    const fresh = m ? this.manual().find((x) => x.id === m.id) : null;
    if (fresh) this.rubricCol.set(fresh);
    this.rubricMarks.set([...(fresh?.rubricMarks?.[rows[i].uid] ?? [])]);
  }

  mark(ci: number, li: number) {
    this.rubricMarks.update((m) => {
      const out = [...m];
      while (out.length <= ci) out.push(-1);
      out[ci] = out[ci] === li ? -1 : li;
      return out;
    });
  }

  async saveRubric(next = false) {
    const col = this.rubricCol();
    const st = this.rubricStudent();
    if (!col?.rubric || !st) return;
    const fresh = this.manual().find((x) => x.id === col.id) ?? col;
    const marks = { ...(fresh.rubricMarks ?? {}) };
    const scores = { ...fresh.scores };
    const sc = rubricScore(col.rubric, this.rubricMarks());
    if (sc.pct === null) {
      delete marks[st.uid];
      delete scores[st.uid];
    } else {
      marks[st.uid] = col.rubric.criteria.map((_, i) => this.rubricMarks()[i] ?? -1);
      scores[st.uid] = sc.pct;
    }
    this.busy.set(true);
    try {
      await this.grades.saveRubricMarks(this.classroom().id, col.id, marks, scores);
      this.rubricCol.set({ ...fresh, rubricMarks: marks, scores });
      if (next) {
        if (this.rubricIdx() < this.book().rows.length - 1) this.goStudent(this.rubricIdx() + 1);
        else this.rubricCol.set(null);
      }
    } catch {
      this.error.set('Ölçek puanı kaydedilemedi. Bağlantınızı kontrol edin.');
    } finally {
      this.busy.set(false);
    }
  }

  printRubric(col: GradeColumn) {
    const m = this.manualOf(col);
    if (!m?.rubric) return;
    const data: RubricPrint = {
      rubric: m.rubric,
      className: this.classroom().name,
      columnTitle: m.title,
      students: this.book().rows.map((r) => ({ name: r.name, marks: m.rubricMarks?.[r.uid] ?? [] })),
    };
    sessionStorage.setItem(PRINT_RUBRIC_KEY, JSON.stringify(data));
    this.router.navigate(['/ogretmen/olcek-yazdir']);
  }
  busy = signal(false);
  savedKey = signal<string | null>(null);
  error = signal<string | null>(null);

  cellClass(v: number | null | undefined): string {
    if (v === null || v === undefined) return '';
    return v >= 85 ? 'hi' : v >= 50 ? 'mid' : 'lo';
  }

  async addColumn() {
    const t = this.newTitle.trim();
    if (!t || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.grades.addColumn(this.classroom().id, t, this.newKind, this.pickedRubric());
      this.newTitle = '';
      this.newRubric = '';
      this.adding.set(false);
    } catch {
      this.error.set('Sütun eklenemedi. Bağlantınızı kontrol edin.');
    } finally {
      this.busy.set(false);
    }
  }

  async setScore(col: GradeColumn, uid: string, raw: string, el: HTMLInputElement) {
    const column = this.manual().find((m) => `m:${m.id}` === col.key);
    if (!column) return;
    const v = clampScore(raw);
    if (raw.trim() !== '' && v === null) {
      el.value = column.scores[uid]?.toString() ?? '';
      return;
    }
    if ((column.scores[uid] ?? null) === v) {
      el.value = v?.toString() ?? '';
      return;
    }
    const scores = { ...column.scores };
    if (v === null) delete scores[uid];
    else scores[uid] = v;
    el.value = v?.toString() ?? '';
    try {
      await this.grades.saveScores(this.classroom().id, column.id, scores);
      this.savedKey.set(`${col.key}|${uid}`);
      setTimeout(() => this.savedKey() === `${col.key}|${uid}` && this.savedKey.set(null), 1200);
    } catch {
      this.error.set('Not kaydedilemedi. Bağlantınızı kontrol edin.');
    }
  }

  /** Enter → next student's cell in the same column, like a spreadsheet. */
  nextCell(ev: Event, colIdx: number, rowIdx: number) {
    ev.preventDefault();
    (ev.target as HTMLInputElement).blur();
    const next = document.querySelector<HTMLInputElement>(`input[data-cell="${colIdx}-${rowIdx + 1}"]`);
    next?.focus();
    next?.select();
  }

  async rename(col: GradeColumn) {
    const t = prompt('Sütun adı', col.title)?.trim();
    if (!t || t === col.title) return;
    await this.grades.renameColumn(this.classroom().id, col.key.slice(2), t).catch(() => this.error.set('Ad değiştirilemedi.'));
  }

  async remove(col: GradeColumn) {
    if (!confirm(`"${col.title}" sütunu ve içindeki notlar silinsin mi?`)) return;
    await this.grades.deleteColumn(this.classroom().id, col.key.slice(2)).catch(() => this.error.set('Sütun silinemedi.'));
  }

  private fileBase(): string {
    return this.classroom().name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'sinif';
  }

  private download(csv: string, name: string) {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  downloadAll() {
    const day = new Date().toISOString().slice(0, 10);
    this.download(gradebookCsv(this.book()), `${this.fileBase()}-not-defteri-${day}.csv`);
  }

  downloadColumn(col: GradeColumn) {
    const t = col.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'not';
    this.download(columnCsv(this.book(), col.key), `${this.fileBase()}-${t}-e-okul.csv`);
  }

  print() {
    window.print();
  }
}
