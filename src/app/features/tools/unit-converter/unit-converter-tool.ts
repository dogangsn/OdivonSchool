import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { UNIT_CATEGORIES, UnitCategoryId, convertUnit } from '../../../tools/unit-converter';

@Component({
  selector: 'app-unit-converter-tool',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="uc-page">
      <a routerLink="/araclar" class="back">← Tüm Araçlar</a>
      <header class="uc-head">
        <h1>📐 Birim Çevirici</h1>
        <p>Matematik ve Fen derslerindeki tüm temel birimleri adım adım formülüyle çevir.</p>
      </header>

      <div class="cat-tabs">
        @for (c of categories; track c.id) {
          <button type="button" [class.active]="catId() === c.id" (click)="selectCat(c.id)">{{ c.label }}</button>
        }
      </div>

      <section class="uc-card">
        <div class="uc-row">
          <div class="field">
            <label for="valInput">Değer</label>
            <input id="valInput" type="number" step="any" [ngModel]="amount()" (ngModelChange)="amount.set(+$event || 0)" />
          </div>
          <div class="field">
            <label for="fromSel">Kaynak Birim</label>
            <select id="fromSel" [ngModel]="fromId()" (ngModelChange)="fromId.set($event)">
              @for (u of currentCat().units; track u.id) {
                <option [value]="u.id">{{ u.label }} ({{ u.symbol }})</option>
              }
            </select>
          </div>
          <button type="button" class="swap-btn" (click)="swap()" title="Birimleri değiştir">⇄</button>
          <div class="field">
            <label for="toSel">Hedef Birim</label>
            <select id="toSel" [ngModel]="toId()" (ngModelChange)="toId.set($event)">
              @for (u of currentCat().units; track u.id) {
                <option [value]="u.id">{{ u.label }} ({{ u.symbol }})</option>
              }
            </select>
          </div>
        </div>

        <div class="result-box">
          <span class="res-label">Sonuç</span>
          <div class="res-val">{{ converted().value }} <small>{{ toUnit()?.symbol }}</small></div>
          @if (converted().formula) {
            <div class="formula">Formül: {{ converted().formula }}</div>
          }
        </div>
      </section>
    </div>
  `,
  styles: [`
    .uc-page { max-width: 820px; margin: 0 auto; padding: 24px 16px 56px; }
    .back { color: #4f46e5; text-decoration: none; font-weight: 600; font-size: 14px; }
    .uc-head h1 { margin: 8px 0 6px; font-size: clamp(22px, 3.5vw, 30px); }
    .uc-head p { margin: 0 0 18px; color: #64748b; }
    .cat-tabs { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 18px; }
    .cat-tabs button { border: 1px solid #cbd5e1; background: #fff; padding: 8px 14px; border-radius: 10px; font-weight: 700; font-size: 13px; cursor: pointer; color: #334155; }
    .cat-tabs button.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }
    .uc-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 20px; padding: 22px; box-shadow: 0 2px 12px rgba(15,23,42,0.05); }
    .uc-row { display: grid; grid-template-columns: 1fr 1.2fr auto 1.2fr; gap: 12px; align-items: end; margin-bottom: 20px; }
    @media (max-width: 680px) { .uc-row { grid-template-columns: 1fr; } }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field label { font-size: 12px; font-weight: 700; color: #64748b; }
    .field input, .field select { padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 15px; }
    .swap-btn { border: 1px solid #cbd5e1; background: #f8fafc; width: 42px; height: 42px; border-radius: 10px; font-size: 18px; cursor: pointer; }
    .result-box { background: linear-gradient(135deg, #eef2ff 0%, #f8fafc 100%); border: 1px solid #c7d2fe; border-radius: 16px; padding: 20px; text-align: center; }
    .res-label { font-size: 12px; font-weight: 700; text-transform: uppercase; color: #4338ca; }
    .res-val { font-size: clamp(32px, 6vw, 48px); font-weight: 800; color: #1e1b4b; margin: 4px 0; font-variant-numeric: tabular-nums; }
    .res-val small { font-size: 0.5em; color: #4338ca; }
    .formula { display: inline-block; margin-top: 8px; padding: 6px 12px; border-radius: 8px; background: #fff; border: 1px solid #e2e8f0; font-size: 13px; color: #334155; font-weight: 600; }
  `],
})
export class UnitConverterTool {
  readonly categories = UNIT_CATEGORIES;
  catId = signal<UnitCategoryId>('length');
  amount = signal(1);
  fromId = signal('km');
  toId = signal('m');

  currentCat = computed(() => UNIT_CATEGORIES.find((c) => c.id === this.catId()) ?? UNIT_CATEGORIES[0]);
  toUnit = computed(() => this.currentCat().units.find((u) => u.id === this.toId()));
  converted = computed(() => convertUnit(this.catId(), this.amount(), this.fromId(), this.toId()));

  selectCat(id: UnitCategoryId) {
    this.catId.set(id);
    const units = (UNIT_CATEGORIES.find((c) => c.id === id) ?? UNIT_CATEGORIES[0]).units;
    this.fromId.set(units[units.length - 1].id);
    this.toId.set(units[Math.max(0, units.length - 2)].id);
  }

  swap() {
    const f = this.fromId();
    this.fromId.set(this.toId());
    this.toId.set(f);
  }
}
