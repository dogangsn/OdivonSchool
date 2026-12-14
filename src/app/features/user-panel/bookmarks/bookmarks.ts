import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { BookmarkedQuestion, QuestionFeedbackService } from '../../../core/services/question-feedback';

@Component({
  selector: 'app-bookmarks',
  imports: [RouterLink],
  template: `
    <div class="bm-page">
      <header class="bm-head">
        <div>
          <h1>Favori Sorularım</h1>
          <p>Test çözerken yıldızladığın zor veya önemli sorular burada toplanır.</p>
        </div>
        <a routerLink="/panel/kategoriler" class="btn-primary">Test Çözmeye Dön</a>
      </header>

      @if (subjects().length > 1) {
        <div class="chips">
          <button type="button" [class.active]="filterSubject() === 'all'" (click)="filterSubject.set('all')">
            Tümü ({{ bookmarks().length }})
          </button>
          @for (s of subjects(); track s) {
            <button type="button" [class.active]="filterSubject() === s" (click)="filterSubject.set(s)">{{ s }}</button>
          }
        </div>
      }

      @if (filtered().length === 0) {
        <div class="empty">
          <p>Henüz favori sorun yok. Test çözerken soru kartındaki <strong>★ Favorile</strong> düğmesine basarak buraya ekleyebilirsin.</p>
        </div>
      } @else {
        <div class="bm-list">
          @for (b of filtered(); track b.questionId) {
            <article class="bm-card">
              <div class="bm-meta">
                <span class="tag">{{ b.subject || 'Genel' }}</span>
                <button type="button" class="btn-remove" (click)="remove(b)">Favoriden Çıkar</button>
              </div>
              <p class="prompt">{{ b.prompt }}</p>
              <div class="opts">
                @for (o of b.options; track o.id) {
                  <div class="opt" [class.correct]="revealed()[b.questionId] && o.id === b.correctOptionId">
                    <span class="letter">{{ o.id.toUpperCase() }}</span>
                    <span>{{ o.text }}</span>
                  </div>
                }
              </div>
              <div class="bm-foot">
                <button type="button" class="btn-reveal" (click)="toggleReveal(b.questionId)">
                  {{ revealed()[b.questionId] ? 'Çözümü Gizle' : 'Doğru Cevabı & Çözümü Gör' }}
                </button>
                <a [routerLink]="['/panel/test', b.categoryId]" class="link">Bu Kategoriden Test Çöz →</a>
              </div>
              @if (revealed()[b.questionId] && b.explanation) {
                <div class="exp">{{ b.explanation }}</div>
              }
            </article>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .bm-page { max-width: 880px; margin: 0 auto; padding: 24px 16px 56px; }
    .bm-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 18px; }
    .bm-head h1 { margin: 0 0 4px; font-size: 26px; }
    .bm-head p { margin: 0; color: #64748b; }
    .btn-primary { background: #4f46e5; color: #fff; padding: 10px 16px; border-radius: 10px; text-decoration: none; font-weight: 600; font-size: 14px; }
    .chips { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px; }
    .chips button { border: 1px solid #cbd5e1; background: #fff; padding: 6px 14px; border-radius: 999px; cursor: pointer; font-weight: 600; font-size: 13px; color: #334155; }
    .chips button.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }
    .empty { background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 16px; padding: 36px 20px; text-align: center; color: #475569; }
    .bm-list { display: flex; flex-direction: column; gap: 16px; }
    .bm-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 18px; box-shadow: 0 1px 6px rgba(15,23,42,0.04); }
    .bm-meta { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    .tag { background: #eef2ff; color: #4338ca; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
    .btn-remove { border: 0; background: transparent; color: #dc2626; font-size: 13px; font-weight: 600; cursor: pointer; }
    .prompt { font-size: 16px; font-weight: 600; color: #0f172a; margin: 0 0 12px; white-space: pre-line; }
    .opts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px; }
    @media (max-width: 640px) { .opts { grid-template-columns: 1fr; } }
    .opt { display: flex; gap: 8px; align-items: flex-start; padding: 8px 10px; border: 1px solid #e2e8f0; border-radius: 10px; font-size: 14px; }
    .opt.correct { background: #ecfdf5; border-color: #10b981; color: #065f46; font-weight: 600; }
    .letter { font-weight: 800; color: #4f46e5; }
    .bm-foot { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
    .btn-reveal { border: 1px solid #cbd5e1; background: #f8fafc; padding: 7px 12px; border-radius: 8px; cursor: pointer; font-weight: 600; font-size: 13px; }
    .link { color: #4f46e5; font-weight: 600; font-size: 13px; text-decoration: none; }
    .exp { margin-top: 12px; padding: 12px; border-radius: 10px; background: #f8fafc; border-left: 3px solid #4f46e5; font-size: 14px; color: #334155; }
  `],
})
export class BookmarksPage {
  private auth = inject(AuthService);
  private feedback = inject(QuestionFeedbackService);

  private user = toSignal(this.auth.authState$, { initialValue: null });
  bookmarks = toSignal(
    this.auth.authState$.pipe(switchMap((u) => this.feedback.bookmarks$(u?.uid))),
    { initialValue: [] as BookmarkedQuestion[] }
  );

  filterSubject = signal('all');
  revealed = signal<Record<string, boolean>>({});

  subjects = computed(() => Array.from(new Set(this.bookmarks().map((b) => b.subject).filter(Boolean))));
  filtered = computed(() => {
    const sub = this.filterSubject();
    return sub === 'all' ? this.bookmarks() : this.bookmarks().filter((b) => b.subject === sub);
  });

  toggleReveal(id: string) {
    this.revealed.update((m) => ({ ...m, [id]: !m[id] }));
  }

  async remove(b: BookmarkedQuestion) {
    const uid = this.user()?.uid;
    if (!uid) return;
    await this.feedback.removeBookmark(uid, b.questionId);
  }
}
