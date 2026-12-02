import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../../core/services/auth';
import { ANALYSIS_KEY, AnalysisInput, analyze } from '../../../../core/item-analysis';
import { schoolYear } from '../../../../core/paper-exam';

/** /ogretmen/sinav-analizi — printable MEB-style exam analysis (data handed over in sessionStorage). */
@Component({
  selector: 'app-exam-analysis',
  imports: [FormsModule, RouterLink],
  templateUrl: './exam-analysis.html',
  styleUrl: './exam-analysis.scss',
})
export class ExamAnalysis {
  private auth = inject(AuthService);
  user = toSignal(this.auth.appUser$, { initialValue: null });

  readonly letters = ['A', 'B', 'C', 'D', 'E'];
  readonly bandLabels = ['0-49 (1)', '50-59 (2)', '60-69 (3)', '70-84 (4)', '85-100 (5)'];
  input = signal<AnalysisInput | null>(this.load());
  r = computed(() => {
    const i = this.input();
    return i && i.sheets.length ? analyze(i) : null;
  });
  maxBand = computed(() => Math.max(1, ...(this.r()?.bands ?? [1])));

  school = '';
  year = schoolYear();
  date = new Date().toLocaleDateString('tr-TR');
  principal = '';
  notes = '';

  constructor() {
    const u = this.user();
    if (u?.school) this.school = u.school;
  }

  private load(): AnalysisInput | null {
    try {
      return JSON.parse(sessionStorage.getItem(ANALYSIS_KEY) || 'null');
    } catch {
      return null;
    }
  }

  weakSuggestion = computed(() => {
    const r = this.r();
    if (!r) return '';
    const weak = r.outcomes.filter((o) => o.pct < 50).map((o) => o.outcome);
    const bad = r.questions.filter((q) => q.quality === 'çıkarılmalı').map((q) => q.label);
    const parts: string[] = [];
    parts.push(`Sınıf ortalaması ${r.mean}, başarı oranı %${r.successRate}.`);
    if (weak.length) parts.push(`Başarının %50'nin altında kaldığı kazanımlar (${weak.join(', ')}) için telafi çalışması planlanacaktır.`);
    if (bad.length) parts.push(`Ayırt ediciliği düşük sorular (${bad.join(', ')}) gözden geçirilecektir.`);
    return parts.join(' ');
  });

  fillNotes() {
    this.notes = this.weakSuggestion();
  }

  print() {
    window.print();
  }
}
