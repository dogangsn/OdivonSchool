import { Component, computed, effect, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClassListEditor } from '../class-list-editor/class-list-editor';
import { loadClassList } from '../../../tools/class-list';
import { arrangeSeats, swapSeats, syncSeats } from '../../../tools/seating';

const KEY = 'odivon_seating_plan';

interface Plan {
  rows: number;
  cols: number;
  pairs: boolean;
  seats: (string | null)[];
}

/** Oturma planı: sıraları karıştır, iki öğrenciye tıklayıp yer değiştir, yazdır. */
@Component({
  selector: 'app-seating-plan',
  imports: [RouterLink, ClassListEditor],
  template: `
    <div class="tool-page container wide animate-fade-in">
      <div class="tool-topbar no-print">
        <a routerLink="/araclar" class="tool-back">← Araçlar</a>
        <h1>🪑 Oturma Planı</h1>
        <button type="button" class="btn sm primary" (click)="print()">🖨️ Yazdır / PDF</button>
      </div>

      <div class="tool-layout">
        <div class="tool-stage sp-stage">
          <h2 class="print-only sp-title">Oturma Planı</h2>
          <div class="sp-board">🧑‍🏫 Tahta / Öğretmen masası</div>
          @if (!names().length) {
            <div class="tool-empty"><span>📋</span><p>Sağdaki listeye öğrenci adlarını yazın ya da sınıfınızdan alın.</p></div>
          }
          <div class="sp-grid" [style.--cols]="plan().cols" [class.pairs]="plan().pairs">
            @for (s of plan().seats; track $index; let i = $index) {
              <button
                type="button"
                class="sp-seat"
                [class.empty]="!s"
                [class.sel]="selected() === i"
                [class.gap]="plan().pairs && i % plan().cols % 2 === 1 && i % plan().cols !== plan().cols - 1"
                (click)="tap(i)"
              >
                <small>{{ seatLabel(i) }}</small>
                <span>{{ s || '—' }}</span>
              </button>
            }
          </div>
          <small class="tool-muted no-print">
            @if (selected() !== null) { Şimdi yer değiştireceği sıraya tıklayın. } @else { İki öğrencinin yerini değiştirmek için önce birine, sonra diğerine tıklayın. }
          </small>
        </div>

        <aside class="tool-side no-print">
          <app-class-list-editor [(names)]="names" />
          <div class="card tool-box">
            <label>Sıra (ön-arka): <b>{{ plan().rows }}</b>
              <input type="range" min="1" max="10" [value]="plan().rows" (input)="resize(+$any($event.target).value, plan().cols)" />
            </label>
            <label>Sütun (yan yana): <b>{{ plan().cols }}</b>
              <input type="range" min="1" max="10" [value]="plan().cols" (input)="resize(plan().rows, +$any($event.target).value)" />
            </label>
            <label class="tool-check"><input type="checkbox" [checked]="plan().pairs" (change)="setPairs($any($event.target).checked)" /> İkili sıralar (aralarda koridor)</label>
            <small class="tool-muted">{{ plan().rows * plan().cols }} yer · {{ names().length }} öğrenci
              @if (names().length > plan().rows * plan().cols) { · <b class="sp-warn">{{ names().length - plan().rows * plan().cols }} öğrenciye yer yok</b> }
            </small>
            <button type="button" class="btn primary" (click)="shuffle()">🔀 Karıştır</button>
            <button type="button" class="btn sm outline" (click)="alphabetical()">🔤 Alfabetik yerleştir</button>
          </div>
        </aside>
      </div>
    </div>
  `,
  styles: `
    .sp-stage { justify-content: flex-start; gap: 14px; }
    .sp-board { width: min(100%, 520px); text-align: center; padding: 10px; border-radius: 12px; background: #1e293b; color: #fff; font-weight: 700; }
    .sp-grid { width: 100%; display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: 10px; }
    .sp-seat { position: relative; min-height: 66px; padding: 8px 6px; border-radius: 12px; border: 2px solid var(--border); background: var(--surface); font: inherit; font-weight: 700; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; word-break: break-word; }
    .sp-seat small { position: absolute; top: 4px; left: 8px; font-size: 0.65rem; color: var(--text-subtle); font-weight: 600; }
    .sp-seat span { font-size: clamp(0.8rem, 1.2vw, 1rem); }
    .sp-seat.empty { border-style: dashed; color: var(--text-subtle); }
    .sp-seat.sel { border-color: var(--primary); background: var(--primary-light); box-shadow: 0 0 0 3px var(--primary-glow); }
    .sp-grid.pairs .sp-seat.gap { margin-right: 18px; }
    .sp-warn { color: var(--danger); }
    .sp-title { text-align: center; }
    .tool-box label:not(.tool-check) { display: flex; flex-direction: column; gap: 4px; font-weight: 600; font-size: 0.9rem; }
    @media print {
      .sp-seat { border: 1.5px solid #000; min-height: 56px; }
      .sp-board { background: #fff; color: #000; border: 1.5px solid #000; }
    }
  `,
})
export class SeatingPlan {
  names = signal<string[]>(loadClassList());
  plan = signal<Plan>(this.load());
  selected = signal<number | null>(null);
  total = computed(() => this.plan().rows * this.plan().cols);

  constructor() {
    effect(() => {
      const names = this.names();
      const p = this.plan();
      const seats = syncSeats(p.seats, names, p.rows * p.cols);
      if (JSON.stringify(seats) !== JSON.stringify(p.seats)) this.plan.set({ ...p, seats });
    });
    effect(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.plan()));
      } catch {
        /* private mode */
      }
    });
  }

  private load(): Plan {
    try {
      const p = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (p && Array.isArray(p.seats) && p.rows >= 1 && p.cols >= 1) {
        return { rows: Math.min(10, p.rows), cols: Math.min(10, p.cols), pairs: !!p.pairs, seats: p.seats };
      }
    } catch {
      /* ignore */
    }
    return { rows: 5, cols: 6, pairs: true, seats: arrangeSeats(loadClassList(), 5, 6, false) };
  }

  /** Front row is 1; columns are letters, like "2-C". */
  seatLabel(i: number) {
    const cols = this.plan().cols;
    return `${Math.floor(i / cols) + 1}-${String.fromCharCode(65 + (i % cols))}`;
  }

  resize(rows: number, cols: number) {
    const p = this.plan();
    // Keep each student in the same row/column where that seat still exists.
    const seats: (string | null)[] = Array(rows * cols).fill(null);
    p.seats.forEach((s, i) => {
      const r = Math.floor(i / p.cols);
      const c = i % p.cols;
      if (s && r < rows && c < cols) seats[r * cols + c] = s;
    });
    this.selected.set(null);
    this.plan.set({ ...p, rows, cols, seats: syncSeats(seats, this.names(), rows * cols) });
  }

  setPairs(pairs: boolean) {
    this.plan.update((p) => ({ ...p, pairs }));
  }

  shuffle() {
    const p = this.plan();
    this.selected.set(null);
    this.plan.set({ ...p, seats: arrangeSeats(this.names(), p.rows, p.cols, true) });
  }

  alphabetical() {
    const p = this.plan();
    const sorted = [...this.names()].sort((a, b) => a.localeCompare(b, 'tr'));
    this.selected.set(null);
    this.plan.set({ ...p, seats: arrangeSeats(sorted, p.rows, p.cols, false) });
  }

  tap(i: number) {
    const sel = this.selected();
    if (sel === null) {
      this.selected.set(i);
      return;
    }
    if (sel !== i) this.plan.update((p) => ({ ...p, seats: swapSeats(p.seats, sel, i) }));
    this.selected.set(null);
  }

  print() {
    window.print();
  }
}
