import { Component, ElementRef, computed, inject, input, model, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, of, switchMap } from 'rxjs';
import { parseNames, saveClassList, shuffled } from '../../../tools/class-list';
import { AuthService } from '../../../core/services/auth';
import { ClassroomService } from '../../../core/services/classroom';

const DOT_COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#0ea5e9', '#a855f7', '#ef4444', '#14b8a6'];
const SAMPLE_NAMES = ['Ada', 'Ali', 'Asya', 'Berk', 'Defne', 'Efe', 'Elif', 'Emir', 'Mira', 'Kerem', 'Zeynep', 'Yusuf'];
const MAX_NAMES = 60;

/** Modern class list editor shared by Şans Çarkı, Grup Oluşturucu, Rastgele Öğrenci and Oturma Planı. */
@Component({
  selector: 'app-class-list-editor',
  template: `
    <div class="cl-editor card">
      <div class="cl-head">
        <div class="cl-title">
          <span class="cl-title-icon" aria-hidden="true">📋</span>
          <strong>Sınıf listesi</strong>
          <span class="cl-count-badge">{{ names().length }}</span>
        </div>
        <button
          type="button"
          class="cl-toggle-btn"
          (click)="open.set(!open())"
          [attr.aria-expanded]="open()"
        >
          {{ open() ? 'Gizle' : 'Düzenle' }}
        </button>
      </div>

      @if (open()) {
        <div class="cl-mode-tabs" role="tablist" aria-label="Ekleme modu">
          <button
            type="button"
            role="tab"
            class="cl-mode-tab"
            [class.active]="mode() === 'single'"
            [attr.aria-selected]="mode() === 'single'"
            (click)="setMode('single')"
          >
            + Kişi ekle
          </button>
          <button
            type="button"
            role="tab"
            class="cl-mode-tab"
            [class.active]="mode() === 'bulk'"
            [attr.aria-selected]="mode() === 'bulk'"
            (click)="setMode('bulk')"
          >
            Toplu yapıştır
          </button>
        </div>

        @if (mode() === 'single') {
          <form class="cl-add-bar" (submit)="onSubmitSingle($event)">
            <input
              #nameInput
              type="text"
              class="cl-add-input"
              [value]="singleInput()"
              (input)="singleInput.set($any($event.target).value); feedback.set(null)"
              (paste)="onSinglePaste($event)"
              placeholder="Öğrenci adı yazıp Enter'a bas…"
              autocomplete="off"
              maxlength="120"
            />
            <button
              type="submit"
              class="btn sm primary cl-add-btn"
              [disabled]="!singleInput().trim() || names().length >= maxNames"
              title="Kişi ekle"
            >
              + Ekle
            </button>
          </form>
        } @else {
          <div class="cl-bulk">
            <textarea
              rows="5"
              [value]="bulkDraft()"
              (input)="bulkDraft.set($any($event.target).value)"
              placeholder="Her satıra bir ad yazın veya virgülle ayırın&#10;Örn: Ada, Ali, Zeynep"
            ></textarea>
            <div class="cl-bulk-foot">
              <span class="cl-bulk-count">
                @if (bulkPreviewCount() > 0) {
                  {{ bulkPreviewCount() }} kişi algılandı
                } @else {
                  Liste yapıştırın
                }
              </span>
              <div class="cl-bulk-actions">
                <button
                  type="button"
                  class="btn sm outline"
                  [disabled]="bulkPreviewCount() === 0"
                  (click)="applyBulk(false)"
                >
                  Ekle
                </button>
                <button
                  type="button"
                  class="btn sm primary"
                  [disabled]="bulkPreviewCount() === 0"
                  (click)="applyBulk(true)"
                >
                  Listeyi güncelle
                </button>
              </div>
            </div>
          </div>
        }

        @if (feedback(); as msg) {
          <p class="cl-feedback">{{ msg }}</p>
        }

        <div class="cl-quick-bar">
          <button type="button" class="cl-quick-btn" (click)="useSample()">✨ Örnek liste</button>
          @if (classes().length) {
            <select
              class="cl-import"
              aria-label="Sınıfımdan al"
              (change)="importClass($any($event.target).value); $any($event.target).value = ''"
            >
              <option value="">🏫 Sınıfımdan al…</option>
              @for (c of classes(); track c.id) {
                <option [value]="c.id">{{ c.name }}</option>
              }
            </select>
          }
          @if (names().length > 1) {
            <button type="button" class="cl-quick-btn" (click)="shuffleList()" title="Listeyi karıştır">
              🔀 Karıştır
            </button>
          }
          @if (names().length > 0) {
            <button type="button" class="cl-quick-btn danger" (click)="clearAll()" title="Tümünü temizle">
              Temizle
            </button>
          }
        </div>

        @if (names().length > 0) {
          <div class="cl-chips" role="list" aria-label="Eklenen kişiler">
            @for (name of names(); track name; let i = $index) {
              <span class="cl-chip" role="listitem">
                <span class="cl-chip-dot" [style.background]="dotColor(i)" aria-hidden="true"></span>
                <span class="cl-chip-name">{{ name }}</span>
                <button
                  type="button"
                  class="cl-chip-rm"
                  (click)="removeName(name)"
                  [attr.aria-label]="name + ' kişisini çıkar'"
                  title="Çıkar"
                >
                  ×
                </button>
              </span>
            }
          </div>
        } @else {
          <div class="cl-empty-box">
            <span>Henüz kişi eklenmedi</span>
            <small>Yukarıdan tek tek ekleyin veya "Örnek liste"ye tıklayın.</small>
          </div>
        }

        <p class="cl-note">{{ hint() }}</p>
      }
    </div>
  `,
})
export class ClassListEditor {
  readonly maxNames = MAX_NAMES;

  names = model.required<string[]>();
  hint = input('Liste yalnızca bu tarayıcıda saklanır.');

  nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  open = signal(true);
  mode = signal<'single' | 'bulk'>('single');
  singleInput = signal('');
  bulkDraft = signal('');
  feedback = signal<string | null>(null);

  bulkPreviewCount = computed(() => parseNames(this.bulkDraft()).length);

  private classroom = inject(ClassroomService);
  private allClasses = toSignal(
    inject(AuthService).appUser$.pipe(
      switchMap((u) => (u && (u.role === 'teacher' || u.role === 'admin') ? this.classroom.myClasses(u.uid) : of([])))
    ),
    { initialValue: [] }
  );
  classes = computed(() => this.allClasses().filter((c) => !c.archived));

  dotColor(index: number): string {
    return DOT_COLORS[index % DOT_COLORS.length];
  }

  setMode(next: 'single' | 'bulk') {
    this.mode.set(next);
    this.feedback.set(null);
    if (next === 'bulk' && !this.bulkDraft()) {
      this.bulkDraft.set(this.names().join('\n'));
    }
  }

  onSubmitSingle(event: Event) {
    event.preventDefault();
    this.addFromText(this.singleInput());
    this.singleInput.set('');
    this.nameInput()?.nativeElement.focus();
  }

  onSinglePaste(event: ClipboardEvent) {
    const pasted = event.clipboardData?.getData('text') ?? '';
    if (/[\n,;]/.test(pasted)) {
      event.preventDefault();
      this.addFromText(pasted);
      this.singleInput.set('');
    }
  }

  private addFromText(raw: string) {
    const incoming = parseNames(raw);
    if (!incoming.length) return;

    const current = this.names();
    const seen = new Set(current.map((n) => n.toLocaleLowerCase('tr')));
    const added: string[] = [];

    for (const name of incoming) {
      if (current.length + added.length >= MAX_NAMES) break;
      const key = name.toLocaleLowerCase('tr');
      if (seen.has(key)) continue;
      seen.add(key);
      added.push(name);
    }

    if (!added.length) {
      this.feedback.set(
        current.length >= MAX_NAMES
          ? `En fazla ${MAX_NAMES} kişi eklenebilir.`
          : 'Bu isim zaten listede var.'
      );
      return;
    }

    this.commit([...current, ...added]);
    this.feedback.set(added.length > 1 ? `${added.length} kişi eklendi.` : null);
  }

  removeName(target: string) {
    const next = this.names().filter((n) => n !== target);
    this.commit(next);
    this.feedback.set(null);
  }

  applyBulk(replace: boolean) {
    const parsed = parseNames(this.bulkDraft());
    if (!parsed.length) return;

    if (replace) {
      this.commit(parsed);
      this.feedback.set(`${parsed.length} kişi kaydedildi.`);
    } else {
      const current = this.names();
      const seen = new Set(current.map((n) => n.toLocaleLowerCase('tr')));
      const merged = [...current];
      let addedCount = 0;
      for (const name of parsed) {
        if (merged.length >= MAX_NAMES) break;
        const key = name.toLocaleLowerCase('tr');
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(name);
        addedCount++;
      }
      this.commit(merged);
      this.feedback.set(addedCount > 0 ? `${addedCount} yeni kişi eklendi.` : 'Tüm isimler zaten listede.');
    }

    this.mode.set('single');
  }

  shuffleList() {
    this.commit(shuffled(this.names()));
    this.feedback.set(null);
  }

  clearAll() {
    this.commit([]);
    this.bulkDraft.set('');
    this.feedback.set(null);
  }

  useSample() {
    this.commit([...SAMPLE_NAMES]);
    this.bulkDraft.set(SAMPLE_NAMES.join('\n'));
    this.mode.set('single');
    this.feedback.set(null);
  }

  /** Fills the list with the class's students (teacher accounts only). */
  async importClass(id: string) {
    if (!id) return;
    const members = await firstValueFrom(this.classroom.members(id)).catch(() => []);
    const imported = parseNames(
      members
        .map((m) => m.displayName)
        .sort((a, b) => a.localeCompare(b, 'tr'))
        .join('\n')
    );
    if (imported.length) {
      this.commit(imported);
      this.bulkDraft.set(imported.join('\n'));
      this.mode.set('single');
      this.feedback.set(`${imported.length} öğrenci sınıftan aktarıldı.`);
    }
  }

  private commit(list: string[]) {
    this.names.set(list);
    saveClassList(list);
  }
}
