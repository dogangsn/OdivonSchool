import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../../core/services/auth';
import { PaperExamStore } from '../../../../core/services/paper-exam';
import { PaperQuestion, answerKey, buildGroup, schoolYear } from '../../../../core/paper-exam';

/** /ogretmen/yazili — yazılı sınav kağıdı (A/B grubu) ve cevap anahtarı, yazdırmaya hazır. */
@Component({
  selector: 'app-paper-exam',
  imports: [FormsModule, RouterLink],
  templateUrl: './paper-exam.html',
  styleUrl: './paper-exam.scss',
})
export class PaperExam {
  private store = inject(PaperExamStore);
  user = toSignal(inject(AuthService).appUser$, { initialValue: null });
  readonly letters = ['A', 'B', 'C', 'D', 'E'];
  draft = this.store.draft;

  school = signal('');
  title = signal('');
  subject = signal('');
  className = signal('');
  term = signal(`${schoolYear()} Eğitim-Öğretim Yılı 1. Dönem 1. Yazılı Sınavı`);
  minutes = signal(40);
  groups = signal<'A' | 'AB'>('AB');
  withKey = signal(true);
  showTopic = signal(false);
  twoCol = signal(true);
  readonly seed = this.store.draft()?.seed ?? 'odivon';

  constructor() {
    const d = this.draft();
    this.title.set(d?.title ?? '');
    this.subject.set(d?.subject && d.subject !== 'Karma' ? d.subject : '');
    this.className.set(d?.grade ? `${d.grade}. Sınıf` : '');
    const u = this.user();
    if (u?.school) this.school.set(u.school);
  }

  schoolName = computed(() => this.school() || this.user()?.school || '');
  sheets = computed(() => {
    const items = this.draft()?.items ?? [];
    const list: { group: 'A' | 'B'; questions: PaperQuestion[] }[] = [{ group: 'A', questions: buildGroup(items, 'A', this.seed) }];
    if (this.groups() === 'AB') list.push({ group: 'B', questions: buildGroup(items, 'B', this.seed) });
    return list;
  });
  keys = computed(() => this.sheets().map((s) => ({ group: s.group, key: answerKey(s.questions, this.letters) })));

  print() {
    window.print();
  }
}
