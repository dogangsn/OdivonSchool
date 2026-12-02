import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap } from 'rxjs';
import { ClassroomService } from '../../../core/services/classroom';
import { GradebookService } from '../../../core/services/gradebook';
import { AttendanceService } from '../../../core/services/attendance';
import { FamilyService } from '../../../core/services/family';
import { ReportCommentService } from '../../../core/services/report-comments';
import { buildGradebook } from '../../../core/gradebook';
import { attendanceSummary } from '../../../core/attendance';
import { csvCell } from '../../../core/tracking';
import { COMMENT_MAX, draftComment, termId, termLabel } from '../../../core/report-comment';
import { Assignment, ClassMember, Submission } from '../../../models/classroom';
import { BehaviorEvent } from '../../../models/family';

interface Row {
  uid: string;
  name: string;
  average: number | null;
  absences: number;
  plus: number;
  minus: number;
  skills: Record<string, number>;
}

/** /ogretmen/sinif/:classId/karne-gorusu: her öğrenciye not, devam ve davranıştan öğretmen görüşü taslağı. */
@Component({
  selector: 'app-report-comments',
  imports: [FormsModule, RouterLink],
  templateUrl: './report-comments.html',
  styleUrl: './report-comments.scss',
})
export class ReportCommentsPage {
  private classroom = inject(ClassroomService);
  private gradebook = inject(GradebookService);
  private attendance = inject(AttendanceService);
  private family = inject(FamilyService);
  private svc = inject(ReportCommentService);

  readonly classId = inject(ActivatedRoute).snapshot.paramMap.get('classId') ?? '';
  readonly max = COMMENT_MAX;
  readonly terms = (() => {
    const t = termId();
    const [a, b, n] = t.split('-');
    return n === '2' ? [t, `${a}-${b}-1`] : [t, `${+a - 1}-${+b - 1}-2`];
  })();
  readonly termLabel = termLabel;
  term = signal(this.terms[0]);

  cls = toSignal(this.classroom.classById(this.classId).pipe(catchError(() => of(undefined))));
  members = toSignal(this.classroom.members(this.classId).pipe(catchError(() => of([] as ClassMember[]))), { initialValue: [] });
  private assignments = toSignal(this.classroom.assignments(this.classId).pipe(catchError(() => of([] as Assignment[]))), { initialValue: [] });
  private subs = toSignal(
    toObservable(this.assignments).pipe(switchMap((l) => (l.length ? this.classroom.allSubmissions(this.classId, l) : of({})))),
    { initialValue: {} as Record<string, Submission[]> }
  );
  private manual = toSignal(this.gradebook.columns(this.classId), { initialValue: [] });
  private days = toSignal(this.attendance.days(this.classId), { initialValue: [] });
  private behavior = toSignal(this.family.classBehavior(this.classId).pipe(catchError(() => of([] as BehaviorEvent[]))), { initialValue: [] });
  private saved = toSignal(toObservable(this.term).pipe(switchMap((t) => this.svc.get(this.classId, t))));

  drafts = signal<Record<string, string>>({});
  dirty = signal(false);
  busy = signal(false);
  notice = signal<string | null>(null);
  copied = signal<string | null>(null);

  rows = computed<Row[]>(() => {
    const book = buildGradebook({ members: this.members(), assignments: this.assignments(), submissions: this.subs(), manual: this.manual(), missingAsZero: false });
    const att = new Map(attendanceSummary(this.members(), this.days()).map((r) => [r.uid, r]));
    const beh = new Map<string, Row['skills']>();
    for (const e of this.behavior()) {
      const m = beh.get(e.studentUid) ?? {};
      m[e.skillId] = (m[e.skillId] ?? 0) + 1;
      beh.set(e.studentUid, m);
    }
    return book.rows.map((r) => {
      const skills = beh.get(r.uid) ?? {};
      const ev = this.behavior().filter((e) => e.studentUid === r.uid);
      return {
        uid: r.uid,
        name: r.name,
        average: r.average,
        absences: att.get(r.uid)?.yok ?? 0,
        plus: ev.filter((e) => e.points > 0).reduce((s, e) => s + e.points, 0),
        minus: ev.filter((e) => e.points < 0).reduce((s, e) => s - e.points, 0),
        skills,
      };
    });
  });
  filled = computed(() => this.rows().filter((r) => (this.drafts()[r.uid] ?? '').trim()).length);

  constructor() {
    effect(() => {
      const s = this.saved();
      if (s !== undefined && !this.dirty()) this.drafts.set({ ...s });
    });
  }

  setTerm(t: string) {
    if (this.dirty() && !confirm('Kaydedilmemiş değişiklikler var. Yine de dönemi değiştirelim mi?')) return;
    this.dirty.set(false);
    this.term.set(t);
  }

  edit(uid: string, v: string) {
    this.drafts.update((d) => ({ ...d, [uid]: v.slice(0, COMMENT_MAX) }));
    this.dirty.set(true);
    this.notice.set(null);
  }

  text(uid: string): string {
    return (this.drafts() as Record<string, string | undefined>)[uid] ?? '';
  }

  draftFor(r: Row) {
    return draftComment({ name: r.name, average: r.average, absences: r.absences, skillCounts: r.skills });
  }

  fillOne(r: Row) {
    this.edit(r.uid, this.draftFor(r));
  }

  /** Writes a draft for every student whose box is empty. */
  fillEmpty() {
    const d = { ...this.drafts() };
    for (const r of this.rows()) if (!(d[r.uid] ?? '').trim()) d[r.uid] = this.draftFor(r);
    this.drafts.set(d);
    this.dirty.set(true);
  }

  async save() {
    this.busy.set(true);
    try {
      await this.svc.save(this.classId, this.term(), this.drafts());
      this.dirty.set(false);
      this.notice.set('Görüşler kaydedildi.');
    } catch {
      this.notice.set('Kaydedilemedi, tekrar deneyin.');
    } finally {
      this.busy.set(false);
    }
  }

  async copy(r: Row) {
    try {
      await navigator.clipboard.writeText(this.drafts()[r.uid] ?? '');
      this.copied.set(r.uid);
      setTimeout(() => this.copied() === r.uid && this.copied.set(null), 1500);
    } catch {
      /* clipboard blocked */
    }
  }

  downloadCsv() {
    const lines = [['Sıra', 'Adı Soyadı', 'Öğretmen görüşü'], ...this.rows().map((r, i) => [i + 1, r.name, this.drafts()[r.uid] ?? ''])];
    const csv = '﻿' + lines.map((l) => l.map((c) => csvCell(c as string | number)).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `${(this.cls()?.name ?? 'sinif').replace(/[^\p{L}\p{N}]+/gu, '-')}-karne-gorusu-${this.term()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  print() {
    window.print();
  }
}
