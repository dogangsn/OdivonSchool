import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { ClassroomService } from '../../../../core/services/classroom';
import { AnalysisService } from '../../../../core/services/analysis';
import {
  ANALYSIS_COMMENT_MAX,
  AnalysisKind,
  AnalysisRecord,
  AnalysisReport,
  KIND_ICON,
  KIND_SHORT,
  LOGO_MAX_CHARS,
  PAGE_BUDGET,
  RANK_KEYS,
  RANK_LABEL,
  RankKey,
  ReportSection,
  byName,
  callName,
  commentInputFor,
  draftAnalysisComment,
  dySummary,
  dyTotal,
  entryComplete,
  estimateHeight,
  level,
  net,
  puanSummary,
  readingLevel,
  sortRecords,
} from '../../../../core/analysis-report';
import { termId, termLabel } from '../../../../core/report-comment';
import { resizeImage } from '../../../../core/image-resize';
import { ClassMember } from '../../../../models/classroom';

const SECTION_TITLE: Record<AnalysisKind, string> = {
  dy: 'Sınıf İçi Haftalık Kazanım Değerlendirmeleri',
  deneme: 'Okul Geneli Denemeler',
  puan: 'Hikâye Kitabı Setleri',
};

interface ResolvedSection {
  s: ReportSection;
  records: AnalysisRecord[];
  /** dy: tablo sütunları (kayıtlar arasında ders adlarının birleşimi). */
  subjects: string[];
  color: string;
}

interface DyRow {
  title: string;
  cells: ({ d: number; y: number } | null)[];
  total: string;
  pct: number | null;
}
interface ExamCard {
  rec: AnalysisRecord;
  absent: boolean;
  score: number | null;
  d: number;
  y: number;
  net: number;
  subjects: { name: string; d: number; y: number; net: number }[];
  ranks: { key: RankKey; label: string; value: number | null; of: number | null }[];
  percentile: number | null;
}
interface SetCard {
  rec: AnalysisRecord;
  boxes: { title: string; value: number | null; status: 'puan' | 'okunmadi' | 'sirada' }[];
  average: number | null;
}
interface StudentSheet {
  uid: string;
  name: string;
  nick: string;
  sections: {
    r: ResolvedSection;
    dy?: { rows: DyRow[]; average: number | null };
    exams?: ExamCard[];
    sets?: SetCard[];
  }[];
}

/** /ogretmen/sinif/:classId/analiz/rapor/:reportId[?ogrenci=uid]: Bireysel Analiz Formu, her öğrenci tek A4. */
@Component({
  selector: 'app-analysis-report',
  imports: [FormsModule, RouterLink],
  templateUrl: './analysis-report.html',
  styleUrls: ['../../analysis/analysis-shared.scss', './analysis-report.scss'],
})
export class AnalysisReportPage {
  private classroom = inject(ClassroomService);
  private svc = inject(AnalysisService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly classId = this.route.snapshot.paramMap.get('classId') ?? '';
  readonly reportId = this.route.snapshot.paramMap.get('reportId') ?? '';
  readonly rankLabel = RANK_LABEL;
  readonly kindIcon = KIND_ICON;
  readonly kindShort = KIND_SHORT;
  readonly level = level;
  readonly readingLevel = readingLevel;
  readonly commentMax = ANALYSIS_COMMENT_MAX;
  readonly budget = PAGE_BUDGET;
  readonly termLabel = termLabel;
  readonly terms = (() => {
    const t = termId();
    const [a, b, n] = t.split('-');
    return n === '2' ? [t, `${a}-${b}-1`] : [t, `${+a - 1}-${+b - 1}-2`, `${a}-${b}-2`];
  })();
  readonly kinds: AnalysisKind[] = ['dy', 'deneme', 'puan'];

  cls = toSignal(this.classroom.classById(this.classId).pipe(catchError(() => of(undefined))));
  private memberList = toSignal(this.classroom.members(this.classId).pipe(catchError(() => of([] as ClassMember[]))), { initialValue: [] });
  members = computed(() => byName(this.memberList()));
  records = toSignal(this.svc.records(this.classId), { initialValue: [] as AnalysisRecord[] });
  private saved = toSignal(this.svc.report(this.classId, this.reportId), { initialValue: undefined });

  report = signal<AnalysisReport | null>(null);
  only = signal<string>(this.route.snapshot.queryParamMap.get('ogrenci') ?? '');
  dirty = signal(false);
  busy = signal(false);
  showSettings = signal(true);
  notice = signal<{ type: 'success' | 'danger' | 'warn'; text: string } | null>(null);

  constructor() {
    effect(() => {
      const s = this.saved();
      if (s && !this.dirty()) this.report.set(JSON.parse(JSON.stringify(s)));
    });
  }

  // --- Çözümlenmiş bölümler ---------------------------------------------------
  resolved = computed<ResolvedSection[]>(() => {
    const r = this.report();
    if (!r) return [];
    const byId = new Map(this.records().map((x) => [x.id, x]));
    return r.sections.map((s) => {
      const records = sortRecords(s.recordIds.map((id) => byId.get(id)).filter((x): x is AnalysisRecord => !!x && x.kind === s.kind));
      const subjects: string[] = [];
      for (const rec of records) for (const sub of rec.subjects) if (!subjects.includes(sub.name)) subjects.push(sub.name);
      return { s, records, subjects, color: records[0]?.color ?? (s.kind === 'dy' ? 'yesil' : s.kind === 'deneme' ? 'pembe' : 'mor') };
    });
  });

  estimate = computed(() =>
    estimateHeight(
      this.resolved().map((r) => ({
        kind: r.s.kind,
        count: r.records.length,
        subjects: Math.max(r.subjects.length, ...r.records.map((x) => x.subjects.length), 0),
        items: Math.max(0, ...r.records.map((x) => x.items.length)),
      }))
    )
  );

  sheets = computed<StudentSheet[]>(() => {
    const r = this.report();
    if (!r) return [];
    const list = this.only() ? this.members().filter((m) => m.uid === this.only()) : this.members();
    return list.map((m) => ({
      uid: m.uid,
      name: m.displayName,
      nick: this.nick(m.uid, m.displayName),
      sections: this.resolved().map((rs) => {
        if (rs.s.kind === 'dy') return { r: rs, dy: this.dyBlock(rs, m.uid) };
        if (rs.s.kind === 'deneme') return { r: rs, exams: rs.records.map((rec) => this.examCard(rec, m.uid)) };
        return { r: rs, sets: rs.records.map((rec) => this.setCard(rec, m.uid)) };
      }),
    }));
  });

  private dyBlock(rs: ResolvedSection, uid: string) {
    const rows: DyRow[] = rs.records.map((rec) => {
      const e = rec.results[uid];
      const ok = entryComplete(rec, e);
      const t = ok ? dyTotal(rec, e) : null;
      return {
        title: rec.title,
        cells: rs.subjects.map((name) => {
          const sub = rec.subjects.find((s) => s.name === name);
          const v = ok && sub ? e!.dy![sub.key] : undefined;
          return v ? { d: v.d, y: v.y } : null;
        }),
        total: t ? `${t.d}D / ${t.y}Y` : '',
        pct: t ? t.pct : null,
      };
    });
    return { rows, average: dySummary(rs.records, uid).average };
  }

  private examCard(rec: AnalysisRecord, uid: string): ExamCard {
    const e = rec.results[uid];
    const t = dyTotal(rec, e);
    const absent = !t;
    return {
      rec,
      absent,
      score: e?.score ?? null,
      d: t?.d ?? 0,
      y: t?.y ?? 0,
      net: t?.net ?? 0,
      subjects: absent
        ? []
        : rec.subjects.map((s) => {
            const v = e!.dy![s.key];
            return { name: s.name, d: v.d, y: v.y, net: net(v.d, v.y, rec.netRule) };
          }),
      ranks: rec.ranks ? RANK_KEYS.map((k) => ({ key: k, label: RANK_LABEL[k], value: e?.ranks?.[k] ?? null, of: rec.participation[k] ?? null })) : [],
      percentile: e?.percentile ?? null,
    };
  }

  private setCard(rec: AnalysisRecord, uid: string): SetCard {
    const e = rec.results[uid];
    const vals = e?.items ?? [];
    return {
      rec,
      boxes: rec.items.map((it, i) => {
        if (it.status === 'sirada') return { title: it.title, value: null, status: 'sirada' as const };
        const v = vals[i];
        return v === null || v === undefined ? { title: it.title, value: null, status: 'okunmadi' as const } : { title: it.title, value: v, status: 'puan' as const };
      }),
      average: puanSummary(rec, e).average,
    };
  }

  nick(uid: string, full: string) {
    return (this.report()?.nicknames[uid] || '').trim() || callName(full);
  }

  // --- Düzenleme --------------------------------------------------------------
  patch(p: Partial<AnalysisReport>) {
    this.report.update((r) => (r ? { ...r, ...p } : r));
    this.dirty.set(true);
    this.notice.set(null);
  }

  patchSection(i: number, p: Partial<ReportSection>) {
    const r = this.report()!;
    this.patch({ sections: r.sections.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  }

  toggleRecord(i: number, id: string) {
    const s = this.report()!.sections[i];
    const ids = s.recordIds.includes(id) ? s.recordIds.filter((x) => x !== id) : [...s.recordIds, id];
    this.patchSection(i, { recordIds: ids });
  }

  moveSection(i: number, d: -1 | 1) {
    const list = [...this.report()!.sections];
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    this.patch({ sections: list });
  }

  removeSection(i: number) {
    this.patch({ sections: this.report()!.sections.filter((_, j) => j !== i) });
  }

  addSection(kind: AnalysisKind) {
    const r = this.report()!;
    if (r.sections.length >= 8) return;
    const id = `b${Date.now().toString(36)}`;
    this.patch({ sections: [...r.sections, { id, title: SECTION_TITLE[kind], kind, recordIds: [] }] });
  }

  recordsOf(kind: AnalysisKind) {
    return this.records().filter((r) => r.kind === kind);
  }

  async onLogo(ev: Event) {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      let out = await resizeImage(file, 220, 0.85);
      if (out.dataUrl.length > LOGO_MAX_CHARS) out = await resizeImage(file, 140, 0.7);
      if (out.dataUrl.length > LOGO_MAX_CHARS) throw new Error();
      this.patch({ logo: out.dataUrl });
    } catch {
      this.notice.set({ type: 'danger', text: 'Logo yüklenemedi. Daha küçük bir PNG/JPG deneyin.' });
    }
  }

  setOnly(uid: string) {
    this.only.set(uid);
    this.router.navigate([], { queryParams: { ogrenci: uid || null }, replaceUrl: true });
  }

  // --- Görüşler -----------------------------------------------------------------
  comment(uid: string) {
    return this.report()?.comments[uid] ?? '';
  }

  setComment(uid: string, v: string) {
    this.patch({ comments: { ...this.report()!.comments, [uid]: v.slice(0, ANALYSIS_COMMENT_MAX) } });
  }

  setNick(uid: string, v: string) {
    this.patch({ nicknames: { ...this.report()!.nicknames, [uid]: v.slice(0, 40) } });
  }

  private draftFor(uid: string, full: string) {
    return draftAnalysisComment(
      commentInputFor(
        uid,
        this.nick(uid, full),
        this.resolved().map((r) => ({ kind: r.s.kind, records: r.records }))
      )
    );
  }

  draftOne(uid: string, full: string) {
    this.setComment(uid, this.draftFor(uid, full));
  }

  fillEmpty(all = false) {
    if (all && !confirm('Tüm öğrencilerin görüşleri yeniden yazılsın mı? Elle yaptığınız düzeltmeler kaybolur.')) return;
    const c = { ...this.report()!.comments };
    let n = 0;
    for (const m of this.members())
      if (all || !(c[m.uid] ?? '').trim()) {
        c[m.uid] = this.draftFor(m.uid, m.displayName);
        n++;
      }
    this.patch({ comments: c });
    this.notice.set({ type: 'success', text: `${n} öğrenciye görüş taslağı yazıldı. Okuyup düzenleyin, sonra kaydedin.` });
  }

  async save() {
    const r = this.report();
    if (!r) return;
    this.busy.set(true);
    try {
      const comments = Object.fromEntries(Object.entries(r.comments).map(([k, v]) => [k, v.trim().slice(0, ANALYSIS_COMMENT_MAX)]).filter(([, v]) => v));
      const nicknames = Object.fromEntries(Object.entries(r.nicknames).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
      await this.svc.saveReport(this.classId, {
        ...r,
        title: r.title.trim().slice(0, 120) || 'ÖĞRENCİ BİREYSEL ANALİZ FORMU',
        schoolName: r.schoolName.trim().slice(0, 120),
        teacherName: r.teacherName.trim().slice(0, 80),
        comments,
        nicknames,
      });
      this.dirty.set(false);
      this.notice.set({ type: 'success', text: 'Rapor ve görüşler kaydedildi.' });
    } catch {
      this.notice.set({ type: 'danger', text: 'Kaydedilemedi, tekrar deneyin.' });
    } finally {
      this.busy.set(false);
    }
  }

  print() {
    window.print();
  }

  schoolYear() {
    const m = /^(\d{4})-(\d{4})/.exec(this.report()?.term ?? '');
    return m ? `${m[1]}-${m[2]}` : '';
  }

  termNo() {
    return (this.report()?.term ?? '').endsWith('-2') ? '2. Dönem' : '1. Dönem';
  }

  fmt(n: number | null | undefined) {
    if (n === null || n === undefined) return '—';
    return String(Math.round(n * 100) / 100).replace('.', ',');
  }
}
