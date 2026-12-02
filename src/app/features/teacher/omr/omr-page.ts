import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { ClassroomService } from '../../../core/services/classroom';
import { GradebookService } from '../../../core/services/gradebook';
import { PaperExamStore } from '../../../core/services/paper-exam';
import { buildGroup } from '../../../core/paper-exam';
import {
  BUBBLE_R,
  MARK,
  OMR_LETTERS,
  OMR_MAX_QUESTIONS,
  OmrRead,
  OmrScore,
  formLayout,
  keyText,
  parseKey,
  readSheet,
  scoreSheet,
  toGray,
} from '../../../core/omr';
import { ClassMember } from '../../../models/classroom';
import { ANALYSIS_KEY, AnalysisInput } from '../../../core/item-analysis';

interface Scan {
  id: number;
  file: string;
  preview: string;
  read: OmrRead;
  uid: string; // '' = not matched
  group: 'A' | 'B';
}

interface Setup {
  classId: string;
  title: string;
  questions: number;
  options: number;
  keyA: string;
  keyB: string;
}

const STORE = 'odv-optik-v1';

/** /ogretmen/optik — print optik forms, read them with the phone camera, send scores to the not defteri. */
@Component({
  selector: 'app-omr-page',
  imports: [FormsModule, RouterLink],
  templateUrl: './omr-page.html',
  styleUrl: './omr-page.scss',
})
export class OmrPage {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private auth = inject(AuthService);
  private classroomSvc = inject(ClassroomService);
  private grades = inject(GradebookService);
  private paper = inject(PaperExamStore);

  readonly letters = OMR_LETTERS;
  readonly maxQ = OMR_MAX_QUESTIONS;
  readonly R = BUBBLE_R;
  readonly M = MARK;
  readonly digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

  setup = signal<Setup>(this.load());
  step = signal<'hazirla' | 'oku'>('hazirla');
  printMode = signal<'bos' | 'adli'>('adli');

  classes = toSignal(this.auth.appUser$.pipe(switchMap((u) => (u ? this.classroomSvc.myClasses(u.uid) : of([])))), { initialValue: [] });
  activeClasses = computed(() => this.classes().filter((c) => !c.archived));
  className = computed(() => this.classes().find((c) => c.id === this.setup().classId)?.name ?? '');
  members = toSignal(
    toObservable(computed(() => this.setup().classId)).pipe(
      switchMap((id) => (id ? this.classroomSvc.members(id).pipe(catchError(() => of([] as ClassMember[]))) : of([] as ClassMember[])))
    ),
    { initialValue: [] as ClassMember[] }
  );
  /** Sıra numarası = alphabetical order (same as the not defteri). */
  roster = computed(() => [...this.members()].sort((a, b) => (a.displayName || '').localeCompare(b.displayName || '', 'tr')));

  layout = computed(() => formLayout(this.setup().questions, this.setup().options));
  keyA = computed(() => parseKey(this.setup().keyA, this.setup().options).slice(0, this.layout().questions));
  keyB = computed(() => parseKey(this.setup().keyB, this.setup().options).slice(0, this.layout().questions));
  keyProblems = computed(() => {
    const n = this.layout().questions;
    const out: string[] = [];
    const a = this.keyA();
    if (a.length < n || a.includes(-1)) out.push(`A grubu anahtarında ${n} geçerli harf olmalı (şu an ${a.filter((x) => x >= 0).length}).`);
    const b = this.keyB();
    if (this.setup().keyB.trim() && (b.length < n || b.includes(-1))) out.push(`B grubu anahtarı eksik ya da hatalı.`);
    return out;
  });
  hasPaper = computed(() => !!this.paper.draft()?.items?.length);

  /** Pages to print: one blank form, or one per student with the number pre-filled. */
  sheets = computed(() => {
    if (this.printMode() === 'bos' || !this.roster().length) return [{ name: '', no: null as number | null }];
    return this.roster().map((m, i) => ({ name: m.displayName, no: i + 1 }));
  });

  scans = signal<Scan[]>([]);
  reading = signal(false);
  error = signal<string | null>(null);
  notice = signal<string | null>(null);
  private nextId = 1;

  constructor() {
    const q = this.route.snapshot.queryParamMap.get('sinif');
    if (q) this.patch({ classId: q });
    effect(() => {
      try {
        localStorage.setItem(STORE, JSON.stringify(this.setup()));
      } catch {
        /* private mode */
      }
    });
  }

  private load(): Setup {
    const base: Setup = { classId: '', title: '1. Yazılı', questions: 20, options: 4, keyA: '', keyB: '' };
    try {
      return { ...base, ...JSON.parse(localStorage.getItem(STORE) || '{}') };
    } catch {
      return base;
    }
  }

  patch(p: Partial<Setup>) {
    this.setup.update((s) => ({ ...s, ...p }));
  }

  fromPaper() {
    const d = this.paper.draft();
    if (!d?.items.length) return;
    const seed = d.seed ?? 'odivon';
    const a = buildGroup(d.items, 'A', seed).map((q) => q.correct);
    const b = buildGroup(d.items, 'B', seed).map((q) => q.correct);
    const options = Math.min(5, Math.max(2, ...d.items.map((i) => i.options.length)));
    this.patch({
      title: d.title || this.setup().title,
      questions: Math.min(OMR_MAX_QUESTIONS, d.items.length),
      options,
      keyA: keyText(a),
      keyB: keyText(b),
    });
    this.notice.set('Cevap anahtarı son hazırladığınız yazılıdan alındı (A ve B grubu).');
  }

  print() {
    window.print();
  }

  // ------------------------------------------------------------------ reading
  async onFiles(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    this.reading.set(true);
    this.error.set(null);
    try {
      for (const f of files) await this.readFile(f);
    } finally {
      this.reading.set(false);
    }
  }

  private async readFile(f: File) {
    try {
      const bmp = await createImageBitmap(f);
      const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
      const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(bmp, 0, 0, w, h);
      bmp.close?.();
      const img = ctx.getImageData(0, 0, w, h);
      const read = readSheet(toGray(img.data, w, h), this.layout());
      const preview = canvas.toDataURL('image/jpeg', 0.5);
      const member = read.studentNo ? this.roster()[read.studentNo - 1] : undefined;
      this.scans.update((l) => [
        { id: this.nextId++, file: f.name, preview, read, uid: member?.uid ?? '', group: read.group ?? 'A' },
        ...l,
      ]);
    } catch (err) {
      console.error('[Optik]', err);
      this.error.set(`${f.name} okunamadı. Fotoğraf formatı desteklenmiyor olabilir.`);
    }
  }

  score(s: Scan): OmrScore {
    const key = s.group === 'B' && this.keyB().length ? this.keyB() : this.keyA();
    return scoreSheet(s.read.answers, key);
  }

  keyFor(s: Scan) {
    return s.group === 'B' && this.keyB().length ? this.keyB() : this.keyA();
  }

  nameOf(uid: string) {
    return this.members().find((m) => m.uid === uid)?.displayName ?? '';
  }

  setScan(id: number, p: Partial<Scan>) {
    this.scans.update((l) => l.map((s) => (s.id === id ? { ...s, ...p } : s)));
  }

  setAnswer(id: number, q: number, v: number | null) {
    this.scans.update((l) =>
      l.map((s) => (s.id === id ? { ...s, read: { ...s.read, answers: s.read.answers.map((a, i) => (i === q ? v : a)) } } : s))
    );
  }

  removeScan(id: number) {
    this.scans.update((l) => l.filter((s) => s.id !== id));
  }

  duplicates = computed(() => {
    const seen = new Map<string, number>();
    for (const s of this.scans()) if (s.uid) seen.set(s.uid, (seen.get(s.uid) ?? 0) + 1);
    return new Set([...seen.entries()].filter(([, n]) => n > 1).map(([u]) => u));
  });
  ready = computed(() => this.scans().filter((s) => s.read.ok && s.uid));
  average = computed(() => {
    const r = this.ready();
    return r.length ? Math.round(r.reduce((a, s) => a + this.score(s).points, 0) / r.length) : null;
  });

  openAnalysis() {
    const list = this.ready();
    if (!list.length) return;
    const n = this.layout().questions;
    const draft = this.paper.draft();
    const topics = draft?.items?.map((i) => i.topic ?? null) ?? [];
    const keyA = this.keyA();
    // Group B: map each answer back to A's question and option order using the printed paper exam.
    let mapB: ((answers: (number | null)[]) => (number | null)[]) | null = null;
    if (draft?.items?.length && this.keyB().length) {
      const seed = draft.seed ?? 'odivon';
      const a = buildGroup(draft.items, 'A', seed);
      const b = buildGroup(draft.items, 'B', seed);
      const qIndex = b.map((q) => a.findIndex((x) => x.prompt === q.prompt));
      const optMap = b.map((q, j) => q.options.map((o) => a[qIndex[j]]?.options.indexOf(o) ?? -1));
      mapB = (answers) => {
        const out: (number | null)[] = Array.from({ length: n }, () => null);
        answers.forEach((ans, j) => {
          const i = qIndex[j];
          if (i < 0 || i >= n) return;
          out[i] = ans === null || ans < 0 ? ans : (optMap[j][ans] ?? -1);
        });
        return out;
      };
    }
    const sheets = list.map((s) => {
      let answers = s.read.answers.slice(0, n);
      if (s.group === 'B' && this.keyB().length) {
        if (mapB) answers = mapB(answers);
        else {
          // No question order to map with: keep right/wrong only (wrong shows under "Boş/çift").
          const kb = this.keyB();
          answers = answers.map((x, i) => (x === null ? null : x === kb[i] ? keyA[i] : -1));
        }
      }
      return { name: this.nameOf(s.uid), answers };
    });
    const input: AnalysisInput = {
      title: this.setup().title,
      className: this.className(),
      subject: draft?.subject || '',
      options: this.setup().options,
      questions: Array.from({ length: n }, (_, i) => ({ label: String(i + 1), outcome: topics[i] ?? null, points: 1 })),
      key: keyA,
      sheets,
    };
    try {
      sessionStorage.setItem(ANALYSIS_KEY, JSON.stringify(input));
    } catch {
      /* ignore */
    }
    this.router.navigate(['/ogretmen/sinav-analizi']);
  }

  async exportToGradebook() {
    const classId = this.setup().classId;
    const list = this.ready();
    if (!classId || !list.length) return;
    if (this.duplicates().size) {
      this.error.set('Aynı öğrenci için birden fazla form var. Önce düzeltin.');
      return;
    }
    this.reading.set(true);
    try {
      const colId = await this.grades.addColumn(classId, this.setup().title || 'Optik sınav', 'yazili');
      const scores = Object.fromEntries(list.map((s) => [s.uid, this.score(s).points]));
      await this.grades.saveScores(classId, colId, scores);
      this.notice.set(`${list.length} öğrencinin puanı not defterine "${this.setup().title}" sütunu olarak eklendi.`);
      this.router.navigate(['/ogretmen/sinif', classId], { queryParams: { sekme: 'notlar' } });
    } catch (err: any) {
      this.error.set(`Not defterine aktarılamadı: ${err?.message ?? err}`);
    } finally {
      this.reading.set(false);
    }
  }
}
