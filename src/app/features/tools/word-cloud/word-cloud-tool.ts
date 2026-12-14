import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

interface CloudWord {
  text: string;
  count: number;
  sizePx: number;
  color: string;
}

const PALETTE = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444', '#14b8a6'];

@Component({
  selector: 'app-word-cloud-tool',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="wc-page">
      <div class="wc-head no-print">
        <a routerLink="/araclar" class="back">← Tüm Araçlar</a>
        <h1>☁️ Akıllı Tahta Kelime Bulutu &amp; Çıkış Bileti</h1>
        <p>Ders sonunda sınıfına tek soru sor, öğrencilerin söylediği kelimeleri ekle; çok tekrarlanan kavramlar büyüsün.</p>
      </div>

      <section class="card question-bar no-print">
        <label for="qInput">Tahta Sorusu</label>
        <input id="qInput" type="text" [ngModel]="question()" (ngModelChange)="question.set($event)" placeholder="Bugünkü dersten aklında kalan tek kelime ne?" />
      </section>

      <div class="wc-grid">
        <section class="card board">
          <h2 class="board-q">{{ question() || 'Dersin Kelime Bulutu' }}</h2>
          @if (cloud().length === 0) {
            <p class="empty">Henüz kelime eklenmedi. Sağdaki kutudan kelime gir veya hazır örneği yükle.</p>
          } @else {
            <div class="cloud">
              @for (w of cloud(); track w.text) {
                <button
                  type="button"
                  class="word"
                  [style.fontSize.px]="w.sizePx"
                  [style.color]="w.color"
                  (click)="addWord(w.text)"
                  [title]="w.text + ' (' + w.count + ' kez) — artırmak için tıkla'"
                >
                  {{ w.text }}
                  @if (w.count > 1) { <sup>{{ w.count }}</sup> }
                </button>
              }
            </div>
          }
          <div class="board-foot">
            <span>Toplam yanıt: <strong>{{ totalEntries() }}</strong> · Farklı kavram: <strong>{{ cloud().length }}</strong></span>
            <button type="button" class="btn-print no-print" (click)="printBoard()">🖨️ Yazdır / PDF</button>
          </div>
        </section>

        <aside class="card side no-print">
          <h3>Yanıt Ekle</h3>
          <form class="add-form" (ngSubmit)="submitInput()">
            <input
              type="text"
              [ngModel]="draft()"
              (ngModelChange)="draft.set($event)"
              name="draft"
              placeholder="Kelime yaz (virgülle çoklu ekle)"
              maxlength="120"
            />
            <button type="submit" class="btn-add">Ekle</button>
          </form>

          <div class="quick-actions">
            <button type="button" class="btn-ghost" (click)="loadSample()">✨ Örnek Yükle</button>
            <button type="button" class="btn-ghost danger" (click)="clear()">🗑️ Temizle</button>
          </div>

          @if (cloud().length > 0) {
            <div class="top-list">
              <h4>En Çok Tekrarlananlar</h4>
              @for (w of cloud().slice(0, 8); track w.text) {
                <div class="top-row">
                  <span>{{ w.text }}</span>
                  <div class="row-btns">
                    <b>{{ w.count }}</b>
                    <button type="button" (click)="removeWord(w.text)" title="Sil">✕</button>
                  </div>
                </div>
              }
            </div>
          }
        </aside>
      </div>
    </div>
  `,
  styles: [`
    .wc-page { max-width: 1100px; margin: 0 auto; padding: 24px 16px 56px; }
    .back { color: #4f46e5; text-decoration: none; font-weight: 600; font-size: 14px; }
    .wc-head h1 { margin: 8px 0 4px; font-size: clamp(22px, 3.5vw, 30px); }
    .wc-head p { margin: 0 0 16px; color: #64748b; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 18px; padding: 18px; box-shadow: 0 2px 10px rgba(15,23,42,0.04); }
    .question-bar { margin-bottom: 16px; display: flex; flex-direction: column; gap: 6px; }
    .question-bar label { font-size: 12px; font-weight: 700; color: #64748b; }
    .question-bar input { padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 15px; font-weight: 600; }
    .wc-grid { display: grid; grid-template-columns: 1.6fr 1fr; gap: 18px; align-items: start; }
    @media (max-width: 820px) { .wc-grid { grid-template-columns: 1fr; } }
    .board { min-height: 360px; display: flex; flex-direction: column; justify-content: space-between; background: linear-gradient(180deg, #fafaff 0%, #fff 100%); border-color: #c7d2fe; }
    .board-q { text-align: center; margin: 0 0 16px; font-size: 20px; color: #1e1b4b; }
    .empty { text-align: center; color: #64748b; margin: auto; }
    .cloud { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 10px 18px; padding: 16px 8px; flex: 1; }
    .word { border: 0; background: transparent; font-weight: 800; cursor: pointer; line-height: 1.15; transition: transform 0.15s; padding: 2px 6px; }
    .word:hover { transform: scale(1.1); }
    .word sup { font-size: 0.45em; opacity: 0.7; margin-left: 2px; }
    .board-foot { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 13px; color: #475569; }
    .btn-print { border: 1px solid #cbd5e1; background: #fff; padding: 6px 12px; border-radius: 8px; font-weight: 700; cursor: pointer; font-size: 13px; }
    .side h3 { margin: 0 0 10px; font-size: 16px; }
    .add-form { display: flex; gap: 8px; margin-bottom: 12px; }
    .add-form input { flex: 1; padding: 9px 10px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 14px; }
    .btn-add { border: 0; background: #4f46e5; color: #fff; padding: 9px 16px; border-radius: 10px; font-weight: 700; cursor: pointer; }
    .quick-actions { display: flex; gap: 8px; margin-bottom: 16px; }
    .btn-ghost { flex: 1; border: 1px solid #cbd5e1; background: #fff; padding: 7px 10px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .btn-ghost.danger { color: #dc2626; }
    .top-list h4 { margin: 0 0 8px; font-size: 13px; color: #64748b; }
    .top-row { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px solid #f1f5f9; font-size: 14px; }
    .row-btns { display: inline-flex; align-items: center; gap: 8px; }
    .row-btns button { border: 0; background: #fee2e2; color: #b91c1c; width: 22px; height: 22px; border-radius: 6px; cursor: pointer; font-size: 11px; }
    @media print { .no-print { display: none !important; } .wc-grid { grid-template-columns: 1fr; } }
  `],
})
export class WordCloudTool {
  question = signal('Bugünkü dersten aklında kalan en önemli kavram ne?');
  draft = signal('');
  counts = signal<Record<string, number>>({});

  totalEntries = computed(() => Object.values(this.counts()).reduce((a, b) => a + b, 0));

  cloud = computed<CloudWord[]>(() => {
    const entries = Object.entries(this.counts()).sort((a, b) => b[1] - a[1]);
    const max = entries[0]?.[1] ?? 1;
    return entries.map(([text, count], idx) => ({
      text,
      count,
      sizePx: Math.round(18 + (count / max) * 34),
      color: PALETTE[idx % PALETTE.length],
    }));
  });

  submitInput() {
    const raw = this.draft().trim();
    if (!raw) return;
    raw.split(',').forEach((part) => this.addWord(part));
    this.draft.set('');
  }

  addWord(raw: string) {
    const clean = raw.trim().replace(/\s+/g, ' ').slice(0, 32);
    if (!clean) return;
    const key = clean.charAt(0).toLocaleUpperCase('tr') + clean.slice(1).toLocaleLowerCase('tr');
    this.counts.update((m) => ({ ...m, [key]: (m[key] ?? 0) + 1 }));
  }

  removeWord(key: string) {
    this.counts.update((m) => {
      const next = { ...m };
      delete next[key];
      return next;
    });
  }

  loadSample() {
    this.counts.set({
      Fotosentez: 6,
      Kloroplast: 4,
      Oksijen: 5,
      Güneş: 3,
      Glikoz: 3,
      Yaprak: 2,
      Karbondioksit: 4,
      Enerji: 2,
    });
  }

  clear() {
    this.counts.set({});
  }

  printBoard() {
    window.print();
  }
}
