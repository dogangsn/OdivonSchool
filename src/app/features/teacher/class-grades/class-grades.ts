import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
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
  imports: [FormsModule],
  templateUrl: './class-grades.html',
  styleUrl: './class-grades.scss',
})
export class ClassGrades {
  private classroomSvc = inject(ClassroomService);
  private grades = inject(GradebookService);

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
      await this.grades.addColumn(this.classroom().id, t, this.newKind);
      this.newTitle = '';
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
