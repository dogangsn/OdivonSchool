import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Op, Problem, makeWorksheet } from '../../../tools/worksheet';

const OPS: { op: Op; label: string }[] = [
  { op: '+', label: 'Toplama' },
  { op: '-', label: 'Çıkarma' },
  { op: '×', label: 'Çarpma' },
  { op: '÷', label: 'Bölme' },
];

/** İşlem kağıdı: seviyeye göre dört işlem alıştırması üret, cevap anahtarıyla yazdır. */
@Component({
  selector: 'app-worksheet-maker',
  imports: [RouterLink],
  template: `
    <div class="tool-page container wide animate-fade-in">
      <div class="tool-topbar no-print">
        <a routerLink="/araclar" class="tool-back">← Araçlar</a>
        <h1>➗ İşlem Kağıdı Hazırla</h1>
        <button type="button" class="btn sm primary" (click)="print()">🖨️ Yazdır / PDF</button>
      </div>

      <div class="tool-layout">
        <div class="tool-stage wk-sheet">
          <h2 class="wk-title">{{ title() }}</h2>
          <p class="wk-name">Ad Soyad: ...................................... Sınıf: .......... Tarih: ....../....../......</p>
          <div class="wk-grid" [class.vertical]="vertical()" [style.--cols]="vertical() ? 5 : 3">
            @for (p of problems(); track $index; let i = $index) {
              @if (vertical()) {
                <div class="wk-v">
                  <small>{{ i + 1 }})</small>
                  <div class="wk-v-body">
                    <span>{{ p.a }}</span>
                    <span><i>{{ sign(p.op) }}</i>{{ p.b }}</span>
                    <span class="wk-v-ans">{{ showAnswers() ? p.answer : '' }}</span>
                  </div>
                </div>
              } @else {
                <div class="wk-h">
                  <small>{{ i + 1 }})</small>
                  <span>{{ p.a }} {{ sign(p.op) }} {{ p.b }} =</span>
                  <b class="wk-blank">{{ showAnswers() ? p.answer : '' }}</b>
                </div>
              }
            }
          </div>
          <footer class="wk-print-foot">OdivonSchool Ücretsiz İşlem Kağıdı · school.odivon.com/araclar/islem-kagidi</footer>
        </div>

        <aside class="tool-side no-print">
          <div class="card tool-box wk-form">
            <label>Başlık <input type="text" [value]="title()" (input)="title.set($any($event.target).value)" maxlength="60" /></label>
            <div>
              <strong class="wk-lbl">İşlemler</strong>
              <div class="wk-ops">
                @for (o of opList; track o.op) {
                  <button type="button" class="chip" [class.active]="ops().includes(o.op)" (click)="toggleOp(o.op)">{{ sign(o.op) }} {{ o.label }}</button>
                }
              </div>
            </div>
            <label>Birinci sayı: {{ digitsA() }} basamaklı
              <input type="range" min="1" max="4" [value]="digitsA()" (change)="digitsA.set(+$any($event.target).value); generate()" />
            </label>
            <label>İkinci sayı: {{ digitsB() }} basamaklı
              <input type="range" min="1" max="3" [value]="digitsB()" (change)="digitsB.set(+$any($event.target).value); generate()" />
            </label>
            <label>Soru sayısı: {{ count() }}
              <input type="range" min="6" max="60" step="3" [value]="count()" (change)="count.set(+$any($event.target).value); generate()" />
            </label>
            <label class="tool-check"><input type="checkbox" [checked]="vertical()" (change)="vertical.set($any($event.target).checked)" /> Alt alta yazılış</label>
            <label class="tool-check"><input type="checkbox" [checked]="showAnswers()" (change)="showAnswers.set($any($event.target).checked)" /> Cevapları göster (cevap anahtarı)</label>
            <button type="button" class="btn primary" (click)="generate()">🎲 Yeni sorular</button>
            <p class="tool-muted">Çıkarmada sonuç hiç negatif olmaz, bölmeler hep kalansızdır. PDF için yazdır penceresinde "PDF olarak kaydet"i seçin.</p>
          </div>
        </aside>
      </div>
    </div>
  `,
  styles: `
    .wk-sheet { justify-content: flex-start; align-items: stretch; background: #fff; color: #0f172a; }
    .wk-title { text-align: center; font-size: 1.5rem; font-weight: 800; }
    .wk-name { font-size: 0.9rem; color: #334155; text-align: center; }
    .wk-grid { display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: 18px 24px; margin-top: 8px; }
    .wk-h { display: flex; align-items: baseline; gap: 8px; font-size: 1.25rem; font-variant-numeric: tabular-nums; }
    .wk-h small, .wk-v small { color: #64748b; font-size: 0.8rem; min-width: 26px; }
    .wk-blank { display: inline-block; min-width: 70px; border-bottom: 2px solid #94a3b8; text-align: center; color: #dc2626; }
    .wk-v { display: flex; gap: 6px; }
    .wk-v-body { display: flex; flex-direction: column; align-items: flex-end; font-size: 1.3rem; font-family: ui-monospace, monospace; min-width: 80px; }
    .wk-v-body span:nth-child(2) { border-bottom: 2px solid #0f172a; width: 100%; text-align: right; }
    .wk-v-body i { font-style: normal; float: left; padding-right: 6px; }
    .wk-v-ans { min-height: 1.6em; color: #dc2626; }
    .wk-lbl { font-size: 0.9rem; }
    .wk-ops { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
    .wk-form label { display: flex; flex-direction: column; gap: 4px; font-weight: 600; font-size: 0.9rem; }
    .wk-form label.tool-check { flex-direction: row; }
    .wk-print-foot { margin-top: 20px; padding-top: 8px; border-top: 1px dashed #cbd5e1; text-align: center; font-size: 0.78rem; color: #64748b; }
    @media (max-width: 700px) { .wk-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media print {
      .wk-grid { gap: 22px 28px; }
      .wk-blank, .wk-v-ans { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  `,
})
export class WorksheetMaker {
  readonly opList = OPS;
  title = signal('Dört İşlem Alıştırması');
  ops = signal<Op[]>(['+', '-']);
  digitsA = signal(2);
  digitsB = signal(2);
  count = signal(24);
  vertical = signal(false);
  showAnswers = signal(false);
  problems = signal<Problem[]>([]);

  constructor() {
    this.generate();
  }

  sign(op: Op) {
    return op === '-' ? '−' : op;
  }

  toggleOp(op: Op) {
    const cur = this.ops();
    const next = cur.includes(op) ? cur.filter((o) => o !== op) : [...cur, op];
    if (!next.length) return;
    this.ops.set(OPS.map((o) => o.op).filter((o) => next.includes(o)));
    this.generate();
  }

  generate() {
    this.problems.set(makeWorksheet({ ops: this.ops(), digitsA: this.digitsA(), digitsB: this.digitsB(), count: this.count() }));
  }

  print() {
    window.print();
  }
}
