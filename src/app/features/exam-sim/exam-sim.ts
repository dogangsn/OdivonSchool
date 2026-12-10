import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  EXAMS,
  ExamDef,
  ExamId,
  ExamKey,
  ExamSession,
  ExamTest,
  ORIGINAL_PAPERS,
  OriginalPaper,
  PastPaper,
  ScoreType,
  ShownQuestion,
  TestResult,
  allTests,
  aytNets,
  formatClock,
  isExamId,
  keyOfPaper,
  keyedTests,
  lgsPercentile,
  lgsScore,
  loadPaper,
  nets,
  obpBonus,
  parseExamKey,
  pastPaper,
  prepareTest,
  roundNet,
  scoreExam,
  yksRank,
  kpssScores,
  KpssScoreType,
  KPSS_SCORE_LABELS,
  yksScores,
} from '../../core/central-exam';
import { AttemptState, CentralExamService, emptyAttempt } from '../../core/services/central-exam';
import { AuthService } from '../../core/services/auth';

type Phase = 'loading' | 'missing' | 'intro' | 'running' | 'break' | 'done';

const OBP_KEY = 'odivon.sinav.diploma';

/** Basit biçim: **kalın**, __altı çizili__; geri kalan her şey kaçışlanır. */
export function richText(s: string | undefined): string {
  if (!s) return '';
  const esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/__(.+?)__/g, '<u>$1</u>');
}

/** /sinav/:exam/:paper — LGS ve YKS’yi gerçek süre, oturum, kitapçık ve optik formla yaşatan simülasyon. */
@Component({
  selector: 'app-exam-sim',
  imports: [RouterLink, FormsModule, NgTemplateOutlet],
  templateUrl: './exam-sim.html',
  styleUrl: './exam-sim.scss',
})
export class ExamSim implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private svc = inject(CentralExamService);
  private auth = inject(AuthService);
  private sanitizer = inject(DomSanitizer);

  readonly rich = richText;
  readonly clock = formatClock;

  readonly examId = this.route.snapshot.paramMap.get('exam') ?? '';
  readonly paperId = this.route.snapshot.paramMap.get('paper') ?? '';
  readonly def: ExamDef | null = isExamId(this.examId) ? EXAMS[this.examId] : null;
  readonly year = /^\d{4}$/.test(this.paperId) ? Number(this.paperId) : null;
  readonly past: PastPaper | undefined = this.def && this.year ? pastPaper(this.def.id, this.year) : undefined;
  readonly meta = ORIGINAL_PAPERS.find((p) => p.exam === this.examId && p.id === this.paperId);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  isAdmin = computed(() => this.user()?.role === 'admin');

  paper = signal<OriginalPaper | null>(null);
  key = signal<ExamKey | null>(null);
  state = signal<AttemptState>(emptyAttempt());
  now = signal(Date.now());
  loaded = signal(false);
  /** Ekranda gösterilen test (oturum içinde). */
  activeTest = signal<string>('');
  /** Telefonda optik form çekmecesi. */
  sheetOpen = signal(false);
  showPdf = signal(true);
  ready = signal(false);
  reviewFilter = signal<'all' | 'wrong'>('wrong');
  diploma = signal<number | null>(this.loadDiploma());
  warned15 = signal(false);
  toast = signal<string | null>(null);

  private timer?: ReturnType<typeof setInterval>;

  title = computed(() => {
    if (!this.def) return 'Sınav';
    if (this.meta) return this.meta.title;
    return `${this.year} ${this.def.name}`;
  });

  /** Gösterime hazır sorular: test id → sorular (yalnızca kitapçıklı denemelerde). */
  shown = computed<Record<string, ShownQuestion[]>>(() => {
    const p = this.paper();
    if (!p || !this.def) return {};
    return Object.fromEntries(allTests(this.def).map((t) => [t.id, prepareTest(p.id, t.id, this.def!.letters, p.tests[t.id] ?? [])]));
  });

  phase = computed<Phase>(() => {
    if (!this.loaded()) return 'loading';
    if (!this.def || (!this.past && !this.paper())) return 'missing';
    const st = this.state();
    if (st.finished) return 'done';
    const idx = this.sessionIndex();
    if (idx < 0) return 'done';
    const s = this.def.sessions[idx];
    if (!st.startedAt[s.id]) return idx === 0 ? 'intro' : 'break';
    return 'running';
  });

  /** İlk bitmemiş oturum (-1: hepsi bitti). */
  sessionIndex = computed(() => {
    if (!this.def) return -1;
    const st = this.state();
    return this.def.sessions.findIndex((s) => !st.endedAt[s.id]);
  });

  session = computed<ExamSession | null>(() => {
    const i = this.sessionIndex();
    return this.def && i >= 0 ? this.def.sessions[i] : null;
  });

  remaining = computed(() => {
    const s = this.session();
    const st = this.state();
    if (!s || !st.startedAt[s.id]) return s ? s.minutes * 60 : 0;
    return Math.max(0, s.minutes * 60 - (this.now() - st.startedAt[s.id]) / 1000);
  });

  elapsedMin = computed(() => {
    const s = this.session();
    return s ? s.minutes - this.remaining() / 60 : 0;
  });

  lastMinutes = computed(() => this.phase() === 'running' && !!this.def && this.remaining() <= this.def.noExitLastMin * 60);

  breakLeft = computed(() => {
    const st = this.state();
    if (!this.def || !st.breakStartedAt) return 0;
    return Math.max(0, this.def.breakMin * 60 - (this.now() - st.breakStartedAt) / 1000);
  });

  sessionTests = computed<ExamTest[]>(() => this.session()?.tests ?? []);

  currentTest = computed<ExamTest | null>(() => {
    const tests = this.sessionTests();
    return tests.find((t) => t.id === this.activeTest()) ?? tests[0] ?? null;
  });

  pdfLink = computed(() => {
    const s = this.session();
    const links = this.past?.links.filter((l) => l.pdf) ?? [];
    return links.find((l) => !l.session || l.session === s?.id) ?? null;
  });

  pdfUrl = computed<SafeResourceUrl | null>(() => {
    const l = this.pdfLink();
    return l ? this.sanitizer.bypassSecurityTrustResourceUrl(l.url) : null;
  });

  answeredIn = (tests: ExamTest[]) => {
    const a = this.state().answers;
    return tests.reduce((n, t) => n + (a[t.id] ?? []).filter((x) => !!x).length, 0);
  };

  totalIn = (tests: ExamTest[]) => tests.reduce((n, t) => n + t.count, 0);

  /** Puanlama anahtarı: kitapçıklı denemede kendi anahtarı, çıkmış sınavda yöneticinin girdiği. */
  effectiveKey = computed<ExamKey | null>(() => {
    const p = this.paper();
    return p ? keyOfPaper(p) : this.key();
  });

  results = computed<TestResult[]>(() => (this.def ? scoreExam(this.def, this.effectiveKey(), this.state().answers) : []));

  keyedCount = computed(() => (this.def ? keyedTests(this.def, this.effectiveKey()).length : 0));

  totals = computed(() => {
    const r = this.results();
    const sum = (f: (x: TestResult) => number) => r.reduce((a, x) => a + f(x), 0);
    return { correct: sum((x) => x.correct), wrong: sum((x) => x.wrong), blank: sum((x) => x.blank), net: roundNet(sum((x) => x.net)) };
  });

  /** Puan ve sıralama tahmini. */
  estimate = computed(() => {
    const def = this.def;
    const r = this.results();
    if (!def || !r.length) return null;
    const bonus = obpBonus(this.diploma());
    if (def.id === 'lgs') {
      const complete = r.length === allTests(def).length;
      const score = lgsScore(nets(r));
      return { kind: 'lgs' as const, complete, score, percentile: lgsPercentile(score) };
    }
    if (def.id === 'kpss') {
      const complete = r.length === allTests(def).length;
      const n = nets(r);
      const s = kpssScores(n['gy'] ?? 0, n['gk'] ?? 0);
      const rows = (Object.keys(s) as KpssScoreType[]).map((t) => ({ type: t, label: KPSS_SCORE_LABELS[t], score: s[t] }));
      return { kind: 'kpss' as const, complete, rows };
    }
    let tyt: Record<string, number> | null = null;
    let ayt = null;
    let ydt: number | null = null;
    if (def.id === 'tyt') tyt = nets(r);
    else tyt = this.svc.history('tyt').find((h) => h.nets)?.nets ?? null;
    if (def.id === 'ayt') ayt = aytNets(r);
    if (def.id === 'ydt') ydt = r[0]?.net ?? 0;
    if (!tyt) return { kind: 'yks' as const, needTyt: true, rows: [] as { type: ScoreType; raw: number; withObp: number; rank: number }[] };
    const scores = yksScores(tyt, ayt, ydt);
    const types: ScoreType[] = def.id === 'tyt' ? ['TYT'] : def.id === 'ayt' ? ['SAY', 'EA', 'SÖZ'] : ['DİL'];
    const rows = types
      .filter((t) => scores[t] !== undefined)
      .map((t) => {
        const raw = scores[t]!;
        const withObp = Math.round((raw + bonus) * 100) / 100;
        return { type: t, raw, withObp, rank: yksRank(t, withObp) };
      });
    const tytLow = (scores.TYT ?? 0) < 150 && def.id !== 'tyt';
    return { kind: 'yks' as const, needTyt: false, tytLow, rows };
  });

  // Yönetici: çıkmış sınav cevap anahtarı
  editKey = signal(false);
  keyDraft = signal<Record<string, string>>({});
  keyMsg = signal<string | null>(null);

  async ngOnInit() {
    if (!this.def) {
      this.loaded.set(true);
      return;
    }
    try {
      if (this.meta) {
        this.paper.set(await loadPaper(this.def.id, this.paperId));
      } else if (this.past && this.year) {
        this.key.set(await this.svc.key(this.def.id, this.year).catch(() => null));
      }
      this.state.set(this.svc.load(this.def.id, this.paperId));
    } finally {
      this.loaded.set(true);
    }
    this.activeTest.set(this.sessionTests()[0]?.id ?? '');
    this.timer = setInterval(() => this.tick(), 1000);
    this.tick();
  }

  ngOnDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(e: BeforeUnloadEvent) {
    if (this.phase() === 'running') {
      e.preventDefault();
      e.returnValue = '';
    }
  }

  private tick() {
    this.now.set(Date.now());
    if (this.phase() !== 'running') return;
    const left = this.remaining();
    if (left <= 0) {
      this.endSession(true);
      return;
    }
    if (this.lastMinutes() && !this.warned15()) {
      this.warned15.set(true);
      this.flash(`Son ${this.def!.noExitLastMin} dakika! Cevaplarını optik forma işaretlediğinden emin ol.`);
    }
  }

  private flash(msg: string) {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(null), 6000);
  }

  private persist(next: AttemptState) {
    this.state.set(next);
    if (this.def) this.svc.save(this.def.id, this.paperId, next);
  }

  start() {
    const s = this.session();
    if (!s) return;
    const st = this.state();
    this.warned15.set(false);
    this.persist({ ...st, startedAt: { ...st.startedAt, [s.id]: Date.now() }, breakStartedAt: undefined });
    this.activeTest.set(s.tests[0]?.id ?? '');
    window.scrollTo({ top: 0 });
  }

  /** Oturumu bitirir; süre dolduğunda kendiliğinden çağrılır. */
  endSession(timeUp = false) {
    const s = this.session();
    const def = this.def;
    if (!s || !def) return;
    if (!timeUp) {
      const blanks = this.totalIn(s.tests) - this.answeredIn(s.tests);
      const early = this.elapsedMin() < def.noExitFirstMin;
      const msg = [
        `${s.name} bitirilsin mi?`,
        blanks ? `${blanks} soru boş.` : '',
        early ? `Gerçek sınavda ilk ${def.noExitFirstMin} dakika salondan çıkılamaz.` : '',
      ]
        .filter(Boolean)
        .join('\n');
      if (!confirm(msg)) return;
    }
    const st = this.state();
    const endedAt = { ...st.endedAt, [s.id]: Date.now() };
    const isLast = def.sessions.every((x) => endedAt[x.id]);
    const next: AttemptState = { ...st, endedAt, breakStartedAt: isLast ? undefined : Date.now(), finished: isLast ? Date.now() : undefined };
    this.persist(next);
    this.sheetOpen.set(false);
    if (timeUp) this.flash(`Süre doldu. ${s.name} sona erdi.`);
    if (isLast) this.recordHistory();
    window.scrollTo({ top: 0 });
  }

  private recordHistory() {
    const def = this.def;
    if (!def) return;
    const r = this.results();
    const est = this.estimate();
    let score: number | undefined;
    let scoreLabel: string | undefined;
    if (est?.kind === 'lgs') {
      score = est.score;
      scoreLabel = 'LGS puanı (tahmini)';
    } else if (est?.kind === 'kpss') {
      score = est.rows[0].score;
      scoreLabel = 'KPSS P3 puanı (tahmini)';
    } else if (est?.kind === 'yks' && est.rows.length) {
      score = est.rows[0].raw;
      scoreLabel = `${est.rows[0].type} puanı (tahmini)`;
    }
    this.svc.addHistory({
      exam: def.id,
      paper: this.paperId,
      title: this.title(),
      at: this.state().finished ?? Date.now(),
      totalNet: this.totals().net,
      score,
      scoreLabel,
      nets: r.length ? nets(r) : undefined,
    });
  }

  restart() {
    if (!this.def) return;
    if (!confirm('Bu deneme sıfırlansın mı? İşaretlerin ve süre silinir.')) return;
    this.svc.clear(this.def.id, this.paperId);
    this.state.set(emptyAttempt());
    this.ready.set(false);
    this.warned15.set(false);
    this.activeTest.set(this.def.sessions[0].tests[0].id);
  }

  // --- işaretleme ---
  marked(test: string, i: number): string {
    return this.state().answers[test]?.[i] ?? '';
  }

  mark(test: string, i: number, letter: string) {
    if (this.phase() !== 'running') return;
    if (!this.sessionTests().some((t) => t.id === test)) return;
    const st = this.state();
    const list = [...(st.answers[test] ?? [])];
    list[i] = list[i] === letter ? '' : letter;
    const struck = { ...st.struck };
    const k = `${test}:${i}`;
    if (list[i] && struck[k]?.includes(letter)) struck[k] = struck[k].replace(letter, '');
    this.persist({ ...st, answers: { ...st.answers, [test]: list }, struck });
  }

  isStruck(test: string, i: number, letter: string): boolean {
    return !!this.state().struck[`${test}:${i}`]?.includes(letter);
  }

  strike(test: string, i: number, letter: string, ev?: Event) {
    ev?.stopPropagation();
    ev?.preventDefault();
    if (this.phase() !== 'running') return;
    const st = this.state();
    const k = `${test}:${i}`;
    const cur = st.struck[k] ?? '';
    const struck = { ...st.struck, [k]: cur.includes(letter) ? cur.replace(letter, '') : cur + letter };
    this.persist({ ...st, struck });
  }

  flagged(test: string, i: number): boolean {
    return !!this.state().flags[`${test}:${i}`];
  }

  toggleFlag(test: string, i: number) {
    if (this.phase() !== 'running') return;
    const st = this.state();
    const flags = { ...st.flags };
    const k = `${test}:${i}`;
    if (flags[k]) delete flags[k];
    else flags[k] = true;
    this.persist({ ...st, flags });
  }

  goTo(test: string, i: number) {
    this.activeTest.set(test);
    this.sheetOpen.set(false);
    setTimeout(() => document.getElementById(`q-${test}-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  }

  scrollTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  upper(s: string): string {
    return s.toLocaleUpperCase('tr');
  }

  range(n: number): number[] {
    return Array.from({ length: n }, (_, i) => i);
  }

  letters(): string[] {
    return [...(this.def?.letters ?? 'ABCD')];
  }

  /** Optik formda sonuç sonrası doğru cevap. */
  right(test: string, i: number): string {
    const k = this.effectiveKey()?.[test];
    const t = this.def ? allTests(this.def).find((x) => x.id === test) : null;
    if (!k || !t || !this.def) return '';
    return parseExamKey(k, t.count, this.def.letters)?.[i] ?? '';
  }

  partLabel(test: ExamTest, i: number): string | null {
    let at = 0;
    for (const p of test.parts ?? []) {
      if (i === at) return p.name;
      at += p.count;
    }
    return null;
  }

  testName(id: string): string {
    return this.def ? allTests(this.def).find((t) => t.id === id)?.name ?? id : id;
  }

  reviewItems(test: ExamTest) {
    const qs = this.shown()[test.id] ?? [];
    return qs
      .map((q, i) => ({ q, i, given: this.marked(test.id, i) }))
      .filter((x) => this.reviewFilter() === 'all' || x.given !== x.q.answer);
  }

  allTestsOf(): ExamTest[] {
    return this.def ? allTests(this.def) : [];
  }

  setDiploma(v: string | number) {
    const n = Number(v);
    const d = Number.isFinite(n) && n >= 50 && n <= 100 ? n : null;
    this.diploma.set(d);
    try {
      if (d) localStorage.setItem(OBP_KEY, String(d));
      else localStorage.removeItem(OBP_KEY);
    } catch {
      /* yok say */
    }
  }

  private loadDiploma(): number | null {
    try {
      const n = Number(localStorage.getItem(OBP_KEY));
      return n >= 50 && n <= 100 ? n : null;
    } catch {
      return null;
    }
  }

  fmtRank(n: number): string {
    return n.toLocaleString('tr-TR');
  }

  backLink(): string {
    return this.def?.id === 'lgs' ? '/lgs' : this.def?.id === 'kpss' ? '/kpss' : '/yks';
  }

  // --- yönetici: anahtar girişi ---
  openKeyEditor() {
    const k = this.key() ?? {};
    this.keyDraft.set(Object.fromEntries(this.allTestsOf().map((t) => [t.id, k[t.id] ?? ''])));
    this.keyMsg.set(null);
    this.editKey.set(true);
  }

  setDraft(id: string, v: string) {
    this.keyDraft.update((d) => ({ ...d, [id]: v }));
  }

  draftOk(t: ExamTest): boolean | null {
    const v = this.keyDraft()[t.id] ?? '';
    if (!v.trim() || !this.def) return null;
    return parseExamKey(v, t.count, this.def.letters) !== null;
  }

  async saveKey() {
    const u = this.user();
    if (!u || !this.def || !this.year) return;
    const out: ExamKey = {};
    for (const t of this.allTestsOf()) {
      const raw = this.keyDraft()[t.id] ?? '';
      if (!raw.trim()) continue;
      const k = parseExamKey(raw, t.count, this.def.letters);
      if (!k) {
        this.keyMsg.set(`${t.name}: ${t.count} harf (${this.def.letters.split('').join(', ')}) olmalı.`);
        return;
      }
      out[t.id] = k;
    }
    try {
      await this.svc.saveKey(this.def.id, this.year, out, u.uid);
      this.key.set(out);
      this.editKey.set(false);
    } catch (err: any) {
      this.keyMsg.set(`Kaydedilemedi: ${err?.message ?? err}`);
    }
  }

  leave() {
    this.router.navigateByUrl(this.backLink());
  }
}
