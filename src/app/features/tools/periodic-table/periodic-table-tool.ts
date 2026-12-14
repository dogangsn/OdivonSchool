import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  ChemicalElement,
  ELEMENTS,
  ELEMENT_CATEGORIES,
  ElementCategory,
  electronShells,
} from '../../../tools/periodic-table';

@Component({
  selector: 'app-periodic-table-tool',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="pt-page">
      <header class="pt-head">
        <div>
          <a routerLink="/araclar" class="back">← Tüm Araçlar</a>
          <h1>⚗️ İnteraktif Periyodik Tablo</h1>
          <p>118 elementin tamamı; katman dizilimi, kategori filtresi ve mini element bulma oyunu.</p>
        </div>
        <div class="controls">
          <input
            type="search"
            placeholder="Element ara (ör. Demir, Fe, 26)"
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
          />
          <button type="button" class="quiz-btn" [class.active]="quizMode()" (click)="toggleQuiz()">
            {{ quizMode() ? '🎯 Oyunu Bitir' : '🎯 Element Bulmaca' }}
          </button>
        </div>
      </header>

      @if (quizMode() && quizTarget(); as target) {
        <div class="quiz-banner">
          <div>
            <strong>Tablodan bul:</strong>
            <span class="q-ask">{{ target.name }}</span>
            <small>(Atom No: {{ target.z }})</small>
          </div>
          <div class="q-stat">
            <span>Seri: <b>{{ quizStreak() }}</b></span>
            @if (quizFeedback()) { <span class="fb">{{ quizFeedback() }}</span> }
          </div>
        </div>
      }

      @if (selected(); as el) {
        <section class="detail-card" [style.borderColor]="catMeta(el.cat).color">
          <div class="el-tile" [style.background]="catMeta(el.cat).bg" [style.color]="catMeta(el.cat).color">
            <span class="z">{{ el.z }}</span>
            <strong class="sym">{{ el.symbol }}</strong>
            <span class="nm">{{ el.name }}</span>
          </div>
          <div class="el-info">
            <div class="el-title">
              <h2>{{ el.name }} ({{ el.symbol }})</h2>
              <span class="cat-pill" [style.background]="catMeta(el.cat).bg" [style.color]="catMeta(el.cat).color">
                {{ catMeta(el.cat).label }}
              </span>
            </div>
            <div class="el-stats">
              <div><span>Atom Numarası</span><strong>{{ el.z }}</strong></div>
              <div><span>Atom Kütlesi</span><strong>{{ el.mass }}</strong></div>
              <div><span>Periyot</span><strong>{{ el.period <= 7 ? el.period : el.period === 8 ? 6 : 7 }}</strong></div>
              <div><span>Grup</span><strong>{{ el.group }}</strong></div>
              <div><span>Katman Dizilimi</span><strong>{{ shells(el.z) }}</strong></div>
            </div>
          </div>
        </section>
      }

      <div class="cat-bar">
        <button type="button" [class.active]="activeCat() === 'all'" (click)="activeCat.set('all')">Tümü</button>
        @for (c of categoryList; track c.id) {
          <button
            type="button"
            [class.active]="activeCat() === c.id"
            [style.--c-bg]="c.bg"
            [style.--c-fg]="c.color"
            (click)="activeCat.set(c.id)"
          >
            {{ c.label }}
          </button>
        }
      </div>

      <div class="pt-scroll">
        <div class="pt-grid">
          @for (el of elements; track el.z) {
            <button
              type="button"
              class="cell"
              [class.dim]="!matches(el)"
              [class.selected]="selected()?.z === el.z"
              [style.gridColumn]="el.group"
              [style.gridRow]="el.period"
              [style.background]="catMeta(el.cat).bg"
              [style.color]="catMeta(el.cat).color"
              (click)="pick(el)"
              [title]="el.z + ' ' + el.name"
            >
              <span class="cz">{{ el.z }}</span>
              <strong class="cs">{{ quizMode() ? '?' : el.symbol }}</strong>
              <span class="cn">{{ quizMode() ? el.z : el.name }}</span>
            </button>
          }
        </div>
      </div>
    </div>
  `,
  styles: [`
    .pt-page { max-width: 1240px; margin: 0 auto; padding: 20px 14px 56px; }
    .back { color: #4f46e5; text-decoration: none; font-weight: 600; font-size: 14px; }
    .pt-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 14px; flex-wrap: wrap; margin-bottom: 16px; }
    .pt-head h1 { margin: 6px 0 4px; font-size: clamp(22px, 3.5vw, 30px); }
    .pt-head p { margin: 0; color: #64748b; }
    .controls { display: flex; gap: 8px; flex-wrap: wrap; }
    .controls input { padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 10px; min-width: 220px; font-size: 14px; }
    .quiz-btn { border: 1px solid #4f46e5; background: #eef2ff; color: #4338ca; padding: 9px 14px; border-radius: 10px; font-weight: 700; cursor: pointer; }
    .quiz-btn.active { background: #4f46e5; color: #fff; }
    .quiz-banner { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; background: #fefce8; border: 1px solid #fde047; border-radius: 14px; padding: 12px 16px; margin-bottom: 14px; }
    .q-ask { font-size: 20px; font-weight: 800; color: #1e1b4b; margin: 0 8px; }
    .q-stat { display: flex; gap: 12px; align-items: center; font-size: 14px; }
    .fb { font-weight: 700; color: #4f46e5; }
    .detail-card { display: flex; gap: 18px; align-items: center; flex-wrap: wrap; background: #fff; border: 2px solid #cbd5e1; border-radius: 16px; padding: 14px 18px; margin-bottom: 14px; }
    .el-tile { width: 84px; height: 84px; border-radius: 14px; display: flex; flex-direction: column; align-items: center; justify-content: center; flex-shrink: 0; }
    .el-tile .z { font-size: 11px; font-weight: 700; }
    .el-tile .sym { font-size: 28px; line-height: 1.05; }
    .el-tile .nm { font-size: 11px; font-weight: 600; }
    .el-info { flex: 1; min-width: 240px; }
    .el-title { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }
    .el-title h2 { margin: 0; font-size: 20px; }
    .cat-pill { padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
    .el-stats { display: flex; gap: 16px; flex-wrap: wrap; }
    .el-stats > div span { display: block; font-size: 11px; color: #64748b; }
    .el-stats > div strong { font-size: 15px; color: #0f172a; }
    .cat-bar { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; }
    .cat-bar button { border: 1px solid #cbd5e1; background: var(--c-bg, #fff); color: var(--c-fg, #334155); padding: 5px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; cursor: pointer; }
    .cat-bar button.active { outline: 2px solid #1e1b4b; outline-offset: 1px; }
    .pt-scroll { overflow-x: auto; padding-bottom: 8px; }
    .pt-grid { display: grid; grid-template-columns: repeat(18, minmax(56px, 1fr)); grid-auto-rows: 60px; gap: 4px; min-width: 1040px; }
    .cell { border: 1px solid rgba(15,23,42,0.12); border-radius: 8px; padding: 3px; display: flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer; transition: transform 0.12s, opacity 0.12s; }
    .cell:hover { transform: scale(1.07); z-index: 2; }
    .cell.selected { outline: 2.5px solid #1e1b4b; z-index: 3; }
    .cell.dim { opacity: 0.22; }
    .cz { font-size: 10px; align-self: flex-start; opacity: 0.75; line-height: 1; }
    .cs { font-size: 17px; line-height: 1.1; }
    .cn { font-size: 9px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  `],
})
export class PeriodicTableTool {
  readonly elements = ELEMENTS;
  readonly categoryList = (Object.keys(ELEMENT_CATEGORIES) as ElementCategory[]).map((id) => ({
    id,
    ...ELEMENT_CATEGORIES[id],
  }));

  search = signal('');
  activeCat = signal<ElementCategory | 'all'>('all');
  selected = signal<ChemicalElement>(ELEMENTS[0]);

  quizMode = signal(false);
  quizTarget = signal<ChemicalElement | null>(null);
  quizStreak = signal(0);
  quizFeedback = signal('');

  catMeta(cat: ElementCategory) {
    return ELEMENT_CATEGORIES[cat];
  }

  shells(z: number): string {
    return electronShells(z).join(' – ');
  }

  matches(el: ChemicalElement): boolean {
    const cat = this.activeCat();
    if (cat !== 'all' && el.cat !== cat) return false;
    const q = this.search().trim().toLocaleLowerCase('tr');
    if (!q) return true;
    return (
      el.name.toLocaleLowerCase('tr').includes(q) ||
      el.symbol.toLowerCase().includes(q) ||
      String(el.z) === q
    );
  }

  toggleQuiz() {
    const next = !this.quizMode();
    this.quizMode.set(next);
    this.quizStreak.set(0);
    this.quizFeedback.set('');
    if (next) this.nextQuestion();
  }

  private nextQuestion() {
    // İlk 36 element (okul müfredatında en sık sorulanlar)
    const pool = ELEMENTS.slice(0, 36);
    this.quizTarget.set(pool[Math.floor(Math.random() * pool.length)]);
  }

  pick(el: ChemicalElement) {
    this.selected.set(el);
    if (!this.quizMode()) return;
    const target = this.quizTarget();
    if (!target) return;
    if (el.z === target.z) {
      this.quizStreak.update((s) => s + 1);
      this.quizFeedback.set(`Doğru! ${el.symbol} (${el.name}) 🎉`);
      this.nextQuestion();
    } else {
      this.quizStreak.set(0);
      this.quizFeedback.set(`Bu ${el.name} (${el.symbol}) idi — tekrar dene!`);
    }
  }
}
