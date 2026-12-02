import { Component, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PRINT_RUBRIC_KEY, RubricPrint as PrintData, rubricScore } from '../../../../core/rubric';

/** /ogretmen/olcek-yazdir: dereceli puanlama anahtarı, one page per student (or a blank form). */
@Component({
  selector: 'app-rubric-print',
  imports: [FormsModule],
  templateUrl: './rubric-print.html',
  styleUrl: './rubric-print.scss',
})
export class RubricPrint {
  data: PrintData | null = (() => {
    try {
      return JSON.parse(sessionStorage.getItem(PRINT_RUBRIC_KEY) || 'null');
    } catch {
      return null;
    }
  })();
  school = '';
  teacher = '';
  copies = 1;

  pages = computed(() => {
    const d = this.data;
    if (!d) return [];
    const list = d.students.length ? d.students : [{ name: '', marks: [] as number[] }];
    return list.map((s) => ({ ...s, score: rubricScore(d.rubric, s.marks) }));
  });

  blankPages() {
    return Array.from({ length: Math.max(1, Math.min(60, this.copies || 1)) });
  }

  print() {
    window.print();
  }
}
