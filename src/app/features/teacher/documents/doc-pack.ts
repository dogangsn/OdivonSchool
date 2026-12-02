import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { ClassroomService } from '../../../core/services/classroom';
import { GradebookService } from '../../../core/services/gradebook';
import { AttendanceService } from '../../../core/services/attendance';
import { attendanceSummary } from '../../../core/attendance';
import {
  DOC_TEMPLATES, DocContext, DocField, DocTemplate, DocValues, attendanceText, currentYear, docHtml, successText,
} from '../../../core/doc-templates';

const PROFILE_KEY = 'odv-doc-profile';
const draftKey = (id: string) => `odv-doc-${id}`;

/** /ogretmen/evrak-paketi: tutanaklar, rehberlik planı, BEP; Word ve yazdırma. Taslaklar bu tarayıcıda kalır. */
@Component({
  selector: 'app-doc-pack',
  imports: [FormsModule, RouterLink],
  templateUrl: './doc-pack.html',
  styleUrl: './doc-pack.scss',
})
export class DocPack {
  private auth = inject(AuthService);
  private classroom = inject(ClassroomService);
  private gradebook = inject(GradebookService);
  private attendance = inject(AttendanceService);
  private sanitizer = inject(DomSanitizer);

  readonly templates = DOC_TEMPLATES;
  user = toSignal(this.auth.appUser$, { initialValue: null });
  classes = toSignal(this.auth.appUser$.pipe(switchMap((u) => (u ? this.classroom.myClasses(u.uid) : of([])))), { initialValue: [] });

  tpl = signal<DocTemplate>(
    DOC_TEMPLATES.find((t) => t.id === inject(ActivatedRoute).snapshot.queryParamMap.get('evrak')) ?? DOC_TEMPLATES[0]
  );
  values = signal<DocValues>({});
  classId = signal('');
  school = signal('');
  subject = signal('');
  loadingClass = signal(false);
  saved = signal(false);
  private ctxExtra = signal<Partial<DocContext>>({});

  ctx = computed<DocContext>(() => ({
    school: this.school(),
    teacher: this.user()?.displayName ?? '',
    year: currentYear(),
    className: '',
    grade: null,
    subject: this.subject(),
    students: [],
    successSummary: '',
    attendanceSummary: '',
    ...this.ctxExtra(),
  }));
  html = computed(() => docHtml(this.tpl(), this.values(), this.ctx()));
  preview = computed<SafeHtml>(() => this.sanitizer.bypassSecurityTrustHtml(this.html()));

  constructor() {
    try {
      const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}');
      this.school.set(p.school ?? '');
      this.subject.set(p.subject ?? '');
    } catch {
      /* ignore */
    }
    // load the draft (or defaults) whenever the template changes
    effect(() => {
      const t = this.tpl();
      this.user();
      this.values.set(this.loadDraft(t) ?? untracked(() => t.defaults(this.ctx())));
      this.saved.set(false);
    });
  }

  private loadDraft(t: DocTemplate): DocValues | null {
    try {
      const d = JSON.parse(localStorage.getItem(draftKey(t.id)) || 'null');
      return d && typeof d === 'object' ? d : null;
    } catch {
      return null;
    }
  }

  private persist() {
    try {
      localStorage.setItem(draftKey(this.tpl().id), JSON.stringify(this.values()));
      localStorage.setItem(PROFILE_KEY, JSON.stringify({ school: this.school(), subject: this.subject() }));
      this.saved.set(true);
    } catch {
      /* private mode */
    }
  }

  choose(t: DocTemplate) {
    this.tpl.set(t);
  }

  str(f: DocField): string {
    const v = this.values()[f.key];
    return typeof v === 'string' ? v : Array.isArray(v) && f.kind === 'lines' ? (v as string[]).join('\n') : '';
  }

  table(f: DocField): string[][] {
    const v = this.values()[f.key];
    return Array.isArray(v) ? (v as string[][]) : [];
  }

  set(f: DocField, v: string) {
    this.values.update((x) => ({ ...x, [f.key]: f.kind === 'lines' ? v.split('\n') : v }));
    this.persist();
  }

  setCell(f: DocField, r: number, c: number, v: string) {
    const t = this.table(f).map((row) => [...row]);
    t[r][c] = v;
    this.values.update((x) => ({ ...x, [f.key]: t }));
    this.persist();
  }

  addRow(f: DocField) {
    this.values.update((x) => ({ ...x, [f.key]: [...this.table(f), (f.columns ?? []).map(() => '')] }));
    this.persist();
  }

  removeRow(f: DocField, r: number) {
    this.values.update((x) => ({ ...x, [f.key]: this.table(f).filter((_, i) => i !== r) }));
    this.persist();
  }

  profileChanged() {
    this.persist();
  }

  /** Fills class name, student list, and success/attendance sentences from the class's data. */
  async pickClass(id: string) {
    this.classId.set(id);
    if (!id) {
      this.ctxExtra.set({});
      return;
    }
    this.loadingClass.set(true);
    try {
      const c = this.classes().find((x) => x.id === id);
      const [members, cols, days] = await Promise.all([
        firstValueFrom(this.classroom.members(id)),
        firstValueFrom(this.gradebook.columns(id)),
        firstValueFrom(this.attendance.days(id)),
      ]);
      const avgs = members.map((m) => {
        const v = cols.map((col) => col.scores[m.uid]).filter((x): x is number => typeof x === 'number');
        return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
      });
      this.ctxExtra.set({
        className: c?.name ?? '',
        grade: c?.grade ?? null,
        students: members.map((m) => m.displayName),
        successSummary: successText(c?.name ?? '', members.length, avgs),
        attendanceSummary: attendanceText(attendanceSummary(members, days)),
      });
    } finally {
      this.loadingClass.set(false);
    }
  }

  /** Starts the form again from the template, filled with the chosen class. */
  reset() {
    if (!confirm('Bu evraktaki yazdıklarınız silinip şablon yeniden doldurulsun mu?')) return;
    this.values.set(this.tpl().defaults(this.ctx()));
    this.persist();
  }

  download() {
    const blob = new Blob(['﻿', this.html()], { type: 'application/msword' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const cls = (this.ctx().className || '').replace(/[^\p{L}\p{N}]+/gu, '-');
    a.download = `${this.tpl().id}${cls ? '-' + cls : ''}.doc`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  print(frame: HTMLIFrameElement) {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
  }
}
