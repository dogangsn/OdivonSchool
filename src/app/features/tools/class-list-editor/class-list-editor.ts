import { Component, computed, inject, input, model, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, of, switchMap } from 'rxjs';
import { parseNames, saveClassList } from '../../../tools/class-list';
import { AuthService } from '../../../core/services/auth';
import { ClassroomService } from '../../../core/services/classroom';

/** Textarea for the class list, shared by Şans Çarkı and Grup Oluşturucu. */
@Component({
  selector: 'app-class-list-editor',
  template: `
    <div class="cl-editor card">
      <div class="cl-head">
        <strong>📋 Sınıf listesi ({{ names().length }})</strong>
        <button type="button" class="btn sm outline" (click)="open.set(!open())">
          {{ open() ? 'Kapat' : 'Düzenle' }}
        </button>
      </div>
      @if (open()) {
        <textarea
          rows="8"
          [value]="draft()"
          (input)="draft.set($any($event.target).value)"
          placeholder="Her satıra bir ad yazın veya virgülle ayırın"
        ></textarea>
        <div class="cl-actions">
          <button type="button" class="btn sm primary" (click)="save()">Kaydet</button>
          <button type="button" class="btn sm outline" (click)="useSample()">Örnek liste</button>
          @if (classes().length) {
            <select class="cl-import" (change)="importClass($any($event.target).value); $any($event.target).value = ''">
              <option value="">🏫 Sınıfımdan al…</option>
              @for (c of classes(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
            </select>
          }
        </div>
        <p class="cl-note">{{ hint() }}</p>
      }
    </div>
  `,
})
export class ClassListEditor {
  names = model.required<string[]>();
  hint = input('Liste yalnızca bu tarayıcıda saklanır.');
  open = signal(false);
  draft = signal('');

  private classroom = inject(ClassroomService);
  private allClasses = toSignal(
    inject(AuthService).appUser$.pipe(
      switchMap((u) => (u && (u.role === 'teacher' || u.role === 'admin') ? this.classroom.myClasses(u.uid) : of([])))
    ),
    { initialValue: [] }
  );
  classes = computed(() => this.allClasses().filter((c) => !c.archived));

  /** Fills the list with the class's students (teacher accounts only). */
  async importClass(id: string) {
    if (!id) return;
    const members = await firstValueFrom(this.classroom.members(id)).catch(() => []);
    const names = members.map((m) => m.displayName).sort((a, b) => a.localeCompare(b, 'tr'));
    if (names.length) this.draft.set(names.join('\n'));
  }

  ngOnInit() {
    this.draft.set(this.names().join('\n'));
    if (this.names().length === 0) this.open.set(true);
  }

  save() {
    const list = parseNames(this.draft());
    this.names.set(list);
    saveClassList(list);
    this.draft.set(list.join('\n'));
    this.open.set(false);
  }

  useSample() {
    this.draft.set(['Ada', 'Ali', 'Asya', 'Berk', 'Defne', 'Efe', 'Elif', 'Emir', 'Mira', 'Kerem', 'Zeynep', 'Yusuf'].join('\n'));
  }
}
