import { AfterViewInit, Component, ElementRef, ViewChild, computed, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { DrawGuessView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

const COLORS = ['#0f172a', '#ef4444', '#2563eb', '#16a34a', '#eab308', '#9333ea', '#f97316', '#ffffff'];

@Component({
  selector: 'app-draw-guess-board',
  imports: [FormsModule],
  template: `
    <div class="dg-wrap">
      <div class="dg-top">
        <span>🎨 Tur {{ view().round }} / {{ view().maxRounds }} · Çizer: <strong>{{ nameOf(view().drawerUid) }}</strong></span>
        <span class="hint-word">
          {{ view().word ? 'Kelime: ' + view().word : view().wordHint }}
        </span>
      </div>

      @if (view().phase === 'picking' && view().wordChoices; as choices) {
        <div class="pick-box">
          <h3>Çizeceğin kelimeyi seç:</h3>
          <div class="pick-btns">
            @for (w of choices; track $index) {
              <button type="button" (click)="pickWord($index)">{{ w }}</button>
            }
          </div>
        </div>
      } @else {
        <div class="dg-main">
          <div class="canvas-col">
            <canvas
              #canvasEl
              width="560"
              height="360"
              class="dg-canvas"
              [class.drawable]="isDrawer() && view().phase === 'drawing'"
              (pointerdown)="onDown($event)"
              (pointermove)="onMove($event)"
              (pointerup)="onUp()"
              (pointerleave)="onUp()"
            ></canvas>

            @if (isDrawer() && view().phase === 'drawing') {
              <div class="tools-row">
                <div class="colors">
                  @for (c of colors; track c) {
                    <button
                      type="button"
                      class="swatch"
                      [style.background]="c"
                      [class.sel]="color() === c"
                      (click)="color.set(c)"
                    ></button>
                  }
                </div>
                <input type="range" min="2" max="16" [ngModel]="width()" (ngModelChange)="width.set(+$event)" />
                <button type="button" class="btn-clear" (click)="clear()">🗑️ Temizle</button>
              </div>
            }
          </div>

          <div class="guess-col">
            <h4>💭 Tahminler</h4>
            <div class="msg-list">
              @for (m of view().messages; track m.id) {
                <div class="msg" [class.ok]="m.correct">
                  <strong>{{ m.name }}:</strong> {{ m.text }}
                </div>
              } @empty {
                <p class="empty">İlk doğru bilen +30 puan alır!</p>
              }
            </div>

            @if (!isDrawer() && !isBoard() && view().phase === 'drawing' && !alreadyGuessed()) {
              <div class="guess-row">
                <input
                  type="text"
                  maxlength="32"
                  placeholder="Tahminini yaz..."
                  [ngModel]="guessText()"
                  (ngModelChange)="guessText.set($event)"
                  (keyup.enter)="sendGuess()"
                />
                <button type="button" (click)="sendGuess()">Gönder</button>
              </div>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .dg-wrap { display: flex; flex-direction: column; gap: 0.9rem; width: 100%; }
    .dg-top { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; background: #eef2ff; padding: 0.7rem 1rem; border-radius: 12px; }
    .hint-word { font-family: monospace; font-size: 1.2rem; font-weight: 900; letter-spacing: 0.14em; color: #312e81; }
    .pick-box { text-align: center; padding: 2rem; background: #f8fafc; border-radius: 16px; }
    .pick-btns { display: flex; gap: 0.75rem; justify-content: center; flex-wrap: wrap; }
    .pick-btns button { padding: 0.8rem 1.4rem; border-radius: 12px; border: none; background: #4f46e5; color: #fff; font-weight: 800; font-size: 1.05rem; cursor: pointer; }
    .dg-main { display: grid; grid-template-columns: 1.5fr 1fr; gap: 1rem; }
    @media (max-width: 820px) { .dg-main { grid-template-columns: 1fr; } }
    .dg-canvas { width: 100%; height: auto; background: #fff; border: 2px solid #cbd5e1; border-radius: 14px; touch-action: none; display: block; }
    .dg-canvas.drawable { cursor: crosshair; border-color: #4f46e5; }
    .tools-row { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.5rem; }
    .colors { display: flex; gap: 0.3rem; }
    .swatch { width: 26px; height: 26px; border-radius: 50%; border: 2px solid #cbd5e1; cursor: pointer; }
    .swatch.sel { border-color: #0f172a; transform: scale(1.18); }
    .btn-clear { padding: 0.35rem 0.75rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-weight: 700; cursor: pointer; }
    .guess-col { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 0.85rem; display: flex; flex-direction: column; gap: 0.5rem; }
    .guess-col h4 { margin: 0; }
    .msg-list { flex: 1; min-height: 180px; max-height: 280px; overflow-y: auto; display: flex; flex-direction: column; gap: 0.35rem; }
    .msg { padding: 0.35rem 0.6rem; border-radius: 8px; background: #f8fafc; font-size: 0.88rem; }
    .msg.ok { background: #dcfce7; color: #166534; font-weight: 700; }
    .empty { color: #94a3b8; font-size: 0.85rem; }
    .guess-row { display: flex; gap: 0.4rem; }
    .guess-row input { flex: 1; padding: 0.55rem 0.7rem; border-radius: 10px; border: 2px solid #cbd5e1; }
    .guess-row button { padding: 0.55rem 0.9rem; border-radius: 10px; border: none; background: #4f46e5; color: #fff; font-weight: 700; cursor: pointer; }
  `,
})
export class DrawGuessBoard implements AfterViewInit {
  @ViewChild('canvasEl') canvasRef?: ElementRef<HTMLCanvasElement>;

  readonly view = input.required<DrawGuessView>();
  readonly myUid = input<string | null>(null);
  readonly isBoard = input(false);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly colors = COLORS;
  readonly color = signal('#0f172a');
  readonly width = signal(5);
  readonly guessText = signal('');

  readonly isDrawer = computed(() => this.view().drawerUid === this.myUid());
  readonly alreadyGuessed = computed(() => this.view().guessedUids.includes(this.myUid() ?? ''));

  private drawing = false;
  private currentPoints: [number, number][] = [];

  constructor() {
    effect(() => {
      const strokes = this.view().strokes;
      queueMicrotask(() => this.redraw(strokes));
    });
  }

  ngAfterViewInit(): void {
    this.redraw(this.view().strokes);
  }

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  pickWord(index: number): void {
    this.act.emit({ kind: 'pick_word', index });
  }

  clear(): void {
    this.act.emit({ kind: 'clear_canvas' });
  }

  sendGuess(): void {
    const t = this.guessText().trim();
    if (!t) return;
    this.act.emit({ kind: 'guess', text: t });
    this.guessText.set('');
  }

  private relPoint(ev: PointerEvent): [number, number] | null {
    const el = this.canvasRef?.nativeElement;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width)),
      Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height)),
    ];
  }

  onDown(ev: PointerEvent): void {
    if (!this.isDrawer() || this.view().phase !== 'drawing') return;
    const pt = this.relPoint(ev);
    if (!pt) return;
    this.drawing = true;
    this.currentPoints = [pt];
  }

  onMove(ev: PointerEvent): void {
    if (!this.drawing) return;
    const pt = this.relPoint(ev);
    if (!pt) return;
    this.currentPoints.push(pt);
    this.redraw([...this.view().strokes, { color: this.color(), width: this.width(), points: this.currentPoints }]);
  }

  onUp(): void {
    if (!this.drawing) return;
    this.drawing = false;
    if (this.currentPoints.length > 0) {
      this.act.emit({
        kind: 'stroke',
        stroke: { color: this.color(), width: this.width(), points: this.currentPoints },
      });
    }
    this.currentPoints = [];
  }

  private redraw(strokes: DrawGuessView['strokes']): void {
    const el = this.canvasRef?.nativeElement;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of strokes) {
      if (!s.points.length) continue;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.moveTo(s.points[0][0] * el.width, s.points[0][1] * el.height);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i][0] * el.width, s.points[i][1] * el.height);
      }
      if (s.points.length === 1) ctx.lineTo(s.points[0][0] * el.width + 0.5, s.points[0][1] * el.height + 0.5);
      ctx.stroke();
    }
  }
}
