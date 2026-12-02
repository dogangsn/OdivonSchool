import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ANALYSIS_KEY, AnalysisInput } from '../../../core/item-analysis';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';
import { ClassroomService } from '../../../core/services/classroom';
import { QuestionBankService } from '../../../core/services/question-bank';
import { ExamAnswerSheet, ExamKey, OPTION_LETTERS } from '../../../models/teacher-question';
import { ExamScore, scoreExam } from '../../../core/question-criteria';
import { FormsModule } from '@angular/forms';
import { REMEDIAL_MAX_ITEMS, WeakArea, pickRemedialItems, weakAreas } from '../../../core/remedial';
import { Question } from '../../../models/question';

interface StudentResult {
  sheet: ExamAnswerSheet;
  score: ExamScore;
}

interface QuestionStat {
  index: number;
  prompt: string;
  outcomeCode: string | null;
  correctPct: number | null;
  /** How many picked each option. */
  picks: number[];
  blank: number;
}

interface OutcomeStatRow {
  code: string;
  questions: number;
  pct: number;
}

/** /ogretmen/sinif/:classId/sinav/:assignmentId — results per student, question and kazanım. */
@Component({
  selector: 'app-exam-report',
  imports: [RouterLink, DatePipe, FormsModule],
  templateUrl: './exam-report.html',
  styleUrl: './exam-report.scss',
})
export class ExamReport {
  private route = inject(ActivatedRoute);
  private classroomSvc = inject(ClassroomService);
  private bank = inject(QuestionBankService);
  private router = inject(Router);

  readonly classId = this.route.snapshot.paramMap.get('classId') ?? '';
  readonly assignmentId = this.route.snapshot.paramMap.get('assignmentId') ?? '';
  readonly letters = OPTION_LETTERS;

  classroom = toSignal(this.classroomSvc.classById(this.classId).pipe(catchError(() => of(undefined))));
  assignment = toSignal(
    this.bank.assignmentById(this.classId, this.assignmentId).pipe(
      map((a) => a ?? null),
      catchError(() => of(null))
    ),
    { initialValue: undefined }
  );
  members = toSignal(this.classroomSvc.members(this.classId).pipe(catchError(() => of([]))), { initialValue: [] });
  sheets = toSignal(
    this.bank.answerSheets(this.classId, this.assignmentId).pipe(catchError(() => of([] as ExamAnswerSheet[]))),
    { initialValue: [] as ExamAnswerSheet[] }
  );
  key = signal<ExamKey | null>(null);
  view = signal<'ogrenci' | 'soru' | 'kazanim'>('ogrenci');

  constructor() {
    this.bank
      .examKey(this.classId, this.assignmentId)
      .then((k) => this.key.set(k))
      .catch(() => this.key.set(null));
  }

  questions = computed(() => this.assignment()?.examQuestions ?? []);

  results = computed<StudentResult[]>(() => {
    const key = this.key();
    if (!key) return [];
    return this.sheets()
      .map((sheet) => ({ sheet, score: scoreExam(sheet.answers, key) }))
      .sort((a, b) => b.score.points - a.score.points || a.sheet.displayName.localeCompare(b.sheet.displayName, 'tr'));
  });

  notTaken = computed(() => {
    const done = new Set(this.sheets().map((s) => s.uid));
    return this.members().filter((m) => !done.has(m.uid));
  });

  average = computed(() => {
    const list = this.results();
    if (!list.length) return null;
    return Math.round(list.reduce((s, r) => s + r.score.points, 0) / list.length);
  });

  questionStats = computed<QuestionStat[]>(() => {
    const key = this.key();
    const results = this.results();
    return this.questions().map((q, i) => {
      const picks = q.options.map(() => 0);
      let blank = 0;
      for (const r of results) {
        const a = r.sheet.answers[i];
        if (a >= 0 && a < picks.length) picks[a]++;
        else blank++;
      }
      const correct = key ? picks[key.correct[i]] ?? 0 : 0;
      return {
        index: i,
        prompt: q.prompt,
        outcomeCode: q.outcomeCode,
        correctPct: results.length ? Math.round((correct / results.length) * 100) : null,
        picks,
        blank,
      };
    });
  });

  outcomeStats = computed<OutcomeStatRow[]>(() => {
    const byCode = new Map<string, { questions: number; correct: number; total: number }>();
    const results = this.results();
    this.questions().forEach((q, i) => {
      if (!q.outcomeCode) return;
      const row = byCode.get(q.outcomeCode) ?? { questions: 0, correct: 0, total: 0 };
      row.questions++;
      for (const r of results) {
        row.total++;
        if (r.score.marks[i] === true) row.correct++;
      }
      byCode.set(q.outcomeCode, row);
    });
    return [...byCode.entries()]
      .map(([code, r]) => ({ code, questions: r.questions, pct: r.total ? Math.round((r.correct / r.total) * 100) : 0 }))
      .sort((a, b) => a.pct - b.pct);
  });

  // --- Telafi ödevi: weak kazanımlar → a practice test for the students who struggled ---
  readonly remedialMax = REMEDIAL_MAX_ITEMS;
  weak = computed<WeakArea[]>(() =>
    weakAreas(this.questions(), this.results().map((r) => ({ uid: r.sheet.uid, marks: r.score.marks })))
  );
  private picked = signal<Set<string> | null>(null); // null = every weak area
  chosen = computed(() => this.picked() ?? new Set(this.weak().map((w) => w.key)));
  onlyStrugglers = signal(true);
  remTitle = '';
  remDue = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  remBusy = signal(false);
  remError = signal<string | null>(null);
  remDone = signal<string | null>(null);

  chosenAreas = computed(() => this.weak().filter((w) => this.chosen().has(w.key)));
  audience = computed(() => {
    const ids = new Set(this.chosenAreas().flatMap((w) => w.strugglers));
    return this.members().filter((m) => ids.has(m.uid));
  });
  nameOf = computed(() => new Map(this.members().map((m) => [m.uid, m.displayName || 'Öğrenci'])));

  toggleArea(key: string) {
    const next = new Set(this.chosen());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.picked.set(next);
  }

  async createRemedial() {
    const exam = this.assignment();
    const areas = this.chosenAreas().filter((a) => a.categoryId);
    if (!exam || !areas.length || this.remBusy()) return;
    const audience = this.onlyStrugglers() ? this.audience().map((m) => m.uid) : [];
    if (this.onlyStrugglers() && !audience.length) {
      this.remError.set('Seçili kazanımlarda zorlanan öğrenci yok. "Tüm sınıf" seçeneğini kullanabilirsiniz.');
      return;
    }
    this.remBusy.set(true);
    this.remError.set(null);
    try {
      const cats = [...new Set(areas.map((a) => a.categoryId!))];
      const pools = await Promise.all(cats.map((c) => this.bank.approvedForCategory(c).catch(() => [] as Question[])));
      const poolByCategory = Object.fromEntries(cats.map((c, i) => [c, pools[i]]));
      const used = this.questions().map((q) => q.poolId).filter((x): x is string => !!x);
      const quizItems = pickRemedialItems(areas, poolByCategory, used);
      if (quizItems.length < 3) {
        this.remError.set('Soru havuzunda bu konular için yeterli soru yok (en az 3 gerekli). Soru bankanızdan yeni bir sınav verebilirsiniz.');
        return;
      }
      const title = (this.remTitle.trim() || `Telafi: ${exam.title}`).slice(0, 120);
      await this.classroomSvc.createAssignment(this.classId, {
        kind: 'custom-quiz',
        title,
        subject: areas[0].subject,
        dueAt: this.remDue ? new Date(`${this.remDue}T23:59:00`).getTime() : null,
        quizItems,
        audience: audience.length ? audience : undefined,
        remedialOf: exam.id,
      });
      this.remDone.set(
        `"${title}" verildi: ${quizItems.length} soru, ${audience.length ? audience.length + ' öğrenci' : 'tüm sınıf'}.`
      );
    } catch (err: any) {
      this.remError.set(`Telafi ödevi verilemedi: ${err?.message ?? err}`);
    } finally {
      this.remBusy.set(false);
    }
  }

  tone(pct: number | null): string {
    if (pct === null) return '';
    if (pct >= 70) return 'good';
    if (pct >= 50) return 'mid';
    return 'low';
  }

  minutes(ms: number): string {
    const m = Math.round(ms / 60000);
    return m < 1 ? '<1 dk' : `${m} dk`;
  }

  print() {
    window.print();
  }

  openAnalysis() {
    const key = this.key();
    const a = this.assignment();
    if (!key || !a) return;
    const qs = this.questions();
    const input: AnalysisInput = {
      title: a.title,
      className: this.classroom()?.name ?? '',
      subject: a.subject,
      options: Math.max(2, ...qs.map((q) => q.options.length)),
      questions: qs.map((q, i) => ({ label: String(i + 1), outcome: q.outcomeCode ?? q.topic ?? null, points: 1 })),
      key: key.correct,
      sheets: this.results().map((r) => ({ name: r.sheet.displayName, answers: r.sheet.answers.map((x) => (x >= 0 ? x : null)) })),
    };
    try {
      sessionStorage.setItem(ANALYSIS_KEY, JSON.stringify(input));
    } catch {
      /* ignore */
    }
    this.router.navigate(['/ogretmen/sinav-analizi']);
  }
}
