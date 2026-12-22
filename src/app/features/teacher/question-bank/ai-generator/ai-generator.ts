import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { Functions, httpsCallableFromURL } from '@angular/fire/functions';
import { FirestoreService } from '../../../../core/services/firestore';
import { QuestionBankService } from '../../../../core/services/question-bank';
import { TestCategory, levelForGrade } from '../../../../models/test-category';
import { OPTION_LETTERS } from '../../../../models/teacher-question';
import { categoriesForGrade, subjectsOf } from '../../../../core/question-criteria';
import { aiErrorMessage } from '../../../../core/ai-errors';
import { apiUrl } from '../../../../core/utils/api-url';
import { environment } from '../../../../../environments/environment';

interface AiQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
}

interface Draft extends AiQuestion {
  selected: boolean;
}

/** /ogretmen/sorular/uret — yapay zekâ ile soru taslakları; seçilenler soru bankasına. */
@Component({
  selector: 'app-ai-question-generator',
  imports: [FormsModule, RouterLink],
  templateUrl: './ai-generator.html',
  styleUrl: './ai-generator.scss',
})
export class AiQuestionGenerator {
  private functions = inject(Functions);
  private firestoreSvc = inject(FirestoreService);
  private bank = inject(QuestionBankService);
  private router = inject(Router);

  readonly grades = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  readonly letters = OPTION_LETTERS;
  readonly counts = [3, 5, 10];
  readonly aiEnabled = environment.aiEnabled;

  private allCategories = toSignal(this.firestoreSvc.allCategories(), { initialValue: [] as TestCategory[] });
  grade = signal(4);
  subject = signal('');
  categoryId = signal('');
  outcomeCode = signal<string | null>(null);
  count = signal(5);
  difficulty = signal<number | null>(null);
  style = signal<'standard' | 'yeni-nesil'>('standard');
  sourceText = signal('');
  useSource = signal(false);

  gradeCategories = computed(() => categoriesForGrade(this.allCategories(), this.grade()));
  subjects = computed(() => subjectsOf(this.gradeCategories()));
  topics = computed(() => this.gradeCategories().filter((c) => c.subject === this.subject()));
  category = computed(() => this.allCategories().find((c) => c.id === this.categoryId()) ?? null);
  outcomes = computed(() => this.category()?.outcomes ?? []);

  busy = signal(false);
  error = signal<string | null>(null);
  drafts = signal<Draft[]>([]);
  usage = signal<{ used: number; limit: number } | null>(null);
  saving = signal(false);
  savedCount = signal(0);
  selectedCount = computed(() => this.drafts().filter((d) => d.selected).length);

  chooseGrade(g: number) {
    this.grade.set(g);
    this.subject.set('');
    this.categoryId.set('');
    this.outcomeCode.set(null);
  }

  chooseSubject(s: string) {
    this.subject.set(s);
    this.categoryId.set('');
    this.outcomeCode.set(null);
  }

  chooseTopic(id: string) {
    this.categoryId.set(id);
    this.outcomeCode.set(null);
  }

  async generate() {
    if (!this.categoryId()) {
      this.error.set('Önce sınıf, ders ve konu seçin.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.savedCount.set(0);
    try {
      const call = httpsCallableFromURL<
        Record<string, unknown>,
        { questions: AiQuestion[]; used: number; limit: number }
      >(this.functions, apiUrl('teacherAiQuestions'), { timeout: 120_000 });
      const res = await call({
        categoryId: this.categoryId(),
        grade: this.grade(),
        outcomeCode: this.outcomeCode(),
        count: this.count(),
        difficulty: this.difficulty(),
        questionStyle: this.style(),
        sourceText: this.useSource() ? this.sourceText().slice(0, 6000) : null,
      });
      this.drafts.set(res.data.questions.map((q) => ({ ...q, selected: true })));
      this.usage.set({ used: res.data.used, limit: res.data.limit });
    } catch (err) {
      this.error.set(aiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  toggle(i: number) {
    this.drafts.update((list) => list.map((d, j) => (j === i ? { ...d, selected: !d.selected } : d)));
  }

  edit(i: number, field: 'prompt' | 'explanation', value: string) {
    this.drafts.update((list) => list.map((d, j) => (j === i ? { ...d, [field]: value } : d)));
  }

  editOption(i: number, k: number, value: string) {
    this.drafts.update((list) =>
      list.map((d, j) => (j === i ? { ...d, options: d.options.map((o, m) => (m === k ? value : o)) } : d))
    );
  }

  setCorrect(i: number, k: number) {
    this.drafts.update((list) => list.map((d, j) => (j === i ? { ...d, correctIndex: k } : d)));
  }

  async saveSelected() {
    const cat = this.category();
    if (!cat) return;
    const outcome = this.outcomes().find((o) => o.code === this.outcomeCode()) ?? null;
    const chosen = this.drafts().filter((d) => d.selected);
    if (!chosen.length) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      for (const d of chosen) {
        await this.bank.saveQuestion({
          grade: this.grade(),
          level: cat.level ?? levelForGrade(this.grade()),
          subject: cat.subject,
          categoryId: cat.id,
          topic: cat.topic,
          outcomeCode: outcome?.code ?? null,
          outcomeText: outcome?.text ?? null,
          prompt: d.prompt,
          options: d.options,
          correctIndex: d.correctIndex,
          explanation: d.explanation,
          difficulty: d.difficulty,
        });
      }
      this.savedCount.set(chosen.length);
      this.drafts.update((list) => list.filter((d) => !d.selected));
    } catch (err) {
      console.error('[AiGenerator] save failed:', err);
      this.error.set('Kaydedilemedi. İnternet bağlantınızı kontrol edin.');
    } finally {
      this.saving.set(false);
    }
  }

  goExam() {
    void this.router.navigateByUrl('/ogretmen/sinav/yeni');
  }
}
