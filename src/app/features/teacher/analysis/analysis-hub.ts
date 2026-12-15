import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { ClassroomService } from '../../../core/services/classroom';
import { AnalysisService } from '../../../core/services/analysis';
import {
  AnalysisKind,
  AnalysisRecord,
  AnalysisReport,
  AnalysisTemplate,
  KIND_ICON,
  KIND_LABEL,
  entryComplete,
  presetTemplates,
  recordFromTemplate,
  templateSummary,
} from '../../../core/analysis-report';
import { termId, termLabel } from '../../../core/report-comment';
import { ClassMember } from '../../../models/classroom';

const SECTION_TITLE: Record<AnalysisKind, string> = {
  dy: 'Sınıf İçi Haftalık Kazanım Değerlendirmeleri',
  deneme: 'Okul Geneli Denemeler',
  puan: 'Hikâye Kitabı Setleri',
};

/** /ogretmen/sinif/:classId/analiz: Bireysel Analiz Formu merkezi (şablon → sonuç girişi → rapor). */
@Component({
  selector: 'app-analysis-hub',
  imports: [FormsModule, RouterLink],
  templateUrl: './analysis-hub.html',
  styleUrls: ['./analysis-shared.scss', './analysis-hub.scss'],
})
export class AnalysisHub {
  private auth = inject(AuthService);
  private classroom = inject(ClassroomService);
  private svc = inject(AnalysisService);
  private router = inject(Router);

  readonly classId = inject(ActivatedRoute).snapshot.paramMap.get('classId') ?? '';
  readonly kindLabel = KIND_LABEL;
  readonly kindIcon = KIND_ICON;
  readonly kinds: AnalysisKind[] = ['dy', 'deneme', 'puan'];
  readonly summary = templateSummary;
  readonly termLabel = termLabel;

  private user = toSignal(this.auth.appUser$, { initialValue: null });
  cls = toSignal(this.classroom.classById(this.classId).pipe(catchError(() => of(undefined))));
  members = toSignal(this.classroom.members(this.classId).pipe(catchError(() => of([] as ClassMember[]))), { initialValue: [] });
  records = toSignal(this.svc.records(this.classId), { initialValue: [] as AnalysisRecord[] });
  reports = toSignal(this.svc.reports(this.classId), { initialValue: [] as AnalysisReport[] });
  own = toSignal(toObservable(this.user).pipe(switchMap((u) => (u ? this.svc.templates(u.uid) : of([])))), { initialValue: [] as AnalysisTemplate[] });
  readonly presets = presetTemplates();
  allTemplates = computed(() => [...this.own(), ...this.presets]);

  // Yeni sonuç girişi formu
  templateId = signal('');
  title = signal('');
  week = signal<number | null>(null);
  busy = signal(false);
  error = signal<string | null>(null);

  chosen = computed(() => this.allTemplates().find((t) => t.id === this.templateId()) ?? null);
  grouped = computed(() =>
    this.kinds.map((k) => ({ kind: k, list: this.records().filter((r) => r.kind === k) })).filter((g) => g.list.length)
  );

  filled(r: AnalysisRecord) {
    const n = this.members().filter((m) => entryComplete(r, r.results[m.uid])).length;
    const absent = this.members().filter((m) => r.results[m.uid] === null).length;
    return { n, absent };
  }

  pickTemplate(id: string) {
    this.templateId.set(id);
    const t = this.allTemplates().find((x) => x.id === id);
    if (!t) return;
    const same = this.records().filter((r) => r.templateId === id);
    if (t.kind === 'dy') {
      const nextWeek = same.reduce((m, r) => Math.max(m, r.week ?? 0), 0) + 1;
      this.week.set(same.length ? nextWeek : null);
      this.title.set(same.length ? `${nextWeek}. Hafta Değerlendirmesi` : '');
    } else if (t.kind === 'deneme') this.title.set(`${same.length + 1}. Deneme`);
    else this.title.set(`${same.length + 1}. Set`);
  }

  async createRecord() {
    const t = this.chosen();
    if (!t) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const id = this.svc.newRecordId(this.classId);
      const rec = recordFromTemplate(t, id, this.title() || t.name);
      rec.week = this.week() && this.week()! > 0 ? Math.round(this.week()!) : null;
      await this.svc.saveRecord(this.classId, rec);
      this.router.navigate(['/ogretmen/sinif', this.classId, 'analiz', 'kayit', id]);
    } catch {
      this.error.set('Kayıt oluşturulamadı, tekrar deneyin.');
    } finally {
      this.busy.set(false);
    }
  }

  async duplicate(r: AnalysisRecord) {
    const id = this.svc.newRecordId(this.classId);
    const copy: AnalysisRecord = { ...JSON.parse(JSON.stringify(r)), id, title: `${r.title} (kopya)`.slice(0, 80), results: {}, createdAt: Date.now() };
    await this.svc.saveRecord(this.classId, copy);
    this.router.navigate(['/ogretmen/sinif', this.classId, 'analiz', 'kayit', id]);
  }

  async removeRecord(r: AnalysisRecord) {
    if (!confirm(`“${r.title}” ve girilen tüm sonuçları silinsin mi? Bu geri alınamaz.`)) return;
    await this.svc.deleteRecord(this.classId, r.id);
  }

  /** Yeni rapor: her tür için bir bölüm ve sınıfın bütün kayıtları seçili gelir; öğretmen rapor ekranında daraltır. */
  async createReport() {
    this.busy.set(true);
    try {
      const id = this.svc.newReportId(this.classId);
      const c = this.cls();
      const u = this.user();
      const now = Date.now();
      const sections = this.kinds
        .map((k) => ({ k, recs: this.records().filter((r) => r.kind === k) }))
        .filter((x) => x.recs.length)
        .map((x, i) => ({
          id: `b${i + 1}`,
          title: SECTION_TITLE[x.k],
          kind: x.k,
          recordIds: (x.k === 'dy' ? x.recs.slice(-5) : x.recs.slice(-2)).map((r) => r.id),
        }));
      const report: AnalysisReport = {
        id,
        title: `${(c?.name ?? '').toLocaleUpperCase('tr')} SINIFI ÖĞRENCİ BİREYSEL ANALİZ FORMU`.trim().slice(0, 120),
        term: termId(),
        schoolName: (u?.school || u?.schoolLicense?.schoolName || '').slice(0, 120),
        teacherName: (c?.teacherName || u?.displayName || '').slice(0, 80),
        logo: '',
        sections,
        comments: {},
        nicknames: {},
        createdAt: now,
        updatedAt: now,
      };
      await this.svc.saveReport(this.classId, report);
      this.router.navigate(['/ogretmen/sinif', this.classId, 'analiz', 'rapor', id]);
    } catch {
      this.error.set('Rapor oluşturulamadı, tekrar deneyin.');
    } finally {
      this.busy.set(false);
    }
  }

  commentCount(r: AnalysisReport) {
    return Object.values(r.comments ?? {}).filter((v) => v.trim()).length;
  }

  async removeReport(r: AnalysisReport) {
    if (!confirm(`“${r.title}” raporu ve içindeki öğretmen görüşleri silinsin mi? Sonuçlar silinmez.`)) return;
    await this.svc.deleteReport(this.classId, r.id);
  }
}
