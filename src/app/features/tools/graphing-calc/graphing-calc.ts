import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { toggleFullscreen } from '../tool-fullscreen';
import {
  Fn,
  ResolvedLine,
  SpecialPoint,
  asFraction,
  formatNumber,
  intersections,
  niceStep,
  resolveAll,
  specialPoints,
  tickLabel,
} from '../../../tools/graph-math';

interface Row {
  id: number;
  text: string;
  color: string;
  hidden: boolean;
  min: number;
  max: number;
  playing: boolean;
  dir: 1 | -1;
}

interface View {
  cx: number;
  cy: number;
  /** Bir birimin piksel karşılığı. */
  scale: number;
}

interface Hit {
  x: number;
  y: number;
  label: string;
  color: string;
  rowId: number;
  key: string;
}

const COLORS = ['#2563eb', '#e11d48', '#059669', '#7c3aed', '#ea580c', '#0f172a', '#0891b2', '#ca8a04'];
const STORE_KEY = 'odivon.grafik.v1';

const EXAMPLES: { title: string; lines: string[] }[] = [
  { title: 'Doğru: y = mx + n', lines: ['m = 2', 'n = 1', 'y = m x + n'] },
  { title: 'Parabol ve kökleri', lines: ['a = 1', 'b = -2', 'c = -3', 'y = a x^2 + b x + c'] },
  { title: 'İki doğrunun kesişimi', lines: ['y = 2x - 1', 'y = -x + 5'] },
  { title: 'Parabol ile doğru', lines: ['y = x^2', 'y = x + 2'] },
  { title: 'Sinüs dalgası', lines: ['A = 2', 'k = 1', 'y = A sin(k x)', 'y = cos x'] },
  { title: 'Çember', lines: ['r = 3', 'x^2 + y^2 = r^2'] },
  { title: 'Elips', lines: ['x^2/16 + y^2/9 = 1'] },
  { title: 'Eşitsizlik bölgesi', lines: ['y > x^2 - 4', 'y <= 2 - x'] },
  { title: 'Üstel ve logaritma', lines: ['y = 2^x', 'y = log_2(x)', 'y = x'] },
  { title: 'Mutlak değer', lines: ['y = |x - 2| - 3'] },
  { title: 'Fonksiyon ve türevi', lines: ['f(x) = x^3 - 3x', "y = f'(x)"] },
  { title: 'Noktalar', lines: ['(1, 2), (3, 5), (-2, -1)'] },
  { title: 'Parametrik eğri', lines: ['(3cos t, 2sin t)'] },
  { title: 'Kutupsal gül', lines: ['k = 4', 'r = 3 sin(k θ)'] },
  { title: 'Hesap makinesi', lines: ['2^10', 'sqrt(2)', 'sin(30°)', '5!', '3/4 + 1/6'] },
];

type Key = { l: string; ins?: string; act?: 'back' | 'left' | 'right' | 'enter' | 'clear'; wide?: boolean; tone?: 'fn' | 'op' | 'ok' };

const KEYS: Key[] = [
  { l: 'x', ins: 'x' }, { l: 'y', ins: 'y' }, { l: 'a²', ins: '^2', tone: 'fn' }, { l: 'aᵇ', ins: '^', tone: 'fn' },
  { l: '7', ins: '7' }, { l: '8', ins: '8' }, { l: '9', ins: '9' }, { l: '÷', ins: '/', tone: 'op' },
  { l: 'sin', ins: 'sin(', tone: 'fn' }, { l: 'cos', ins: 'cos(', tone: 'fn' },

  { l: '(', ins: '(' }, { l: ')', ins: ')' }, { l: '√', ins: 'sqrt(', tone: 'fn' }, { l: '|a|', ins: '|', tone: 'fn' },
  { l: '4', ins: '4' }, { l: '5', ins: '5' }, { l: '6', ins: '6' }, { l: '×', ins: '*', tone: 'op' },
  { l: 'tan', ins: 'tan(', tone: 'fn' }, { l: 'ln', ins: 'ln(', tone: 'fn' },

  { l: '<', ins: '<' }, { l: '>', ins: '>' }, { l: 'π', ins: 'π', tone: 'fn' }, { l: 'θ', ins: 'θ', tone: 'fn' },
  { l: '1', ins: '1' }, { l: '2', ins: '2' }, { l: '3', ins: '3' }, { l: '−', ins: '-', tone: 'op' },
  { l: 'log', ins: 'log(', tone: 'fn' }, { l: 'eˣ', ins: 'e^', tone: 'fn' },

  { l: '=', ins: '=' }, { l: ',', ins: ', ' }, { l: '◀', act: 'left' }, { l: '▶', act: 'right' },
  { l: '0', ins: '0' }, { l: '.', ins: '.' }, { l: '⌫', act: 'back' }, { l: '+', ins: '+', tone: 'op' },
  { l: '°', ins: '°', tone: 'fn' }, { l: '↵', act: 'enter', tone: 'ok' },
];

/** Desmos benzeri, özgün tasarımlı grafik hesap makinesi: ifade yaz, grafiği gör. */
@Component({
  selector: 'app-graphing-calc',
  imports: [RouterLink],
  template: `
    <div class="tool-page container wide animate-fade-in">
      <div class="tool-topbar">
        <a routerLink="/araclar" class="tool-back">← Araçlar</a>
        <h1>📈 Grafik Hesap Makinesi</h1>
        <button type="button" class="btn sm outline" (click)="fullscreen()">⛶ Tam ekran</button>
      </div>

      <div class="gc" #root>
        <aside class="gc-panel">
          <div class="gc-bar">
            <button type="button" class="gc-tbtn primary" (click)="addRow()" title="Yeni ifade">＋ İfade</button>
            <select class="gc-select" (change)="loadExample($any($event.target).value); $any($event.target).value = ''" aria-label="Örnekler">
              <option value="">Örnekler…</option>
              @for (ex of examples; track ex.title; let i = $index) {
                <option [value]="i">{{ ex.title }}</option>
              }
            </select>
            <button type="button" class="gc-tbtn" [class.on]="degrees()" (click)="degrees.set(!degrees())" title="Açı birimi">
              {{ degrees() ? 'DER' : 'RAD' }}
            </button>
            <button type="button" class="gc-tbtn" [class.on]="keypad()" (click)="keypad.set(!keypad())" title="Tuş takımı">⌨</button>
            <button type="button" class="gc-tbtn" [class.on]="help()" (click)="help.set(!help())" title="Yardım">?</button>
          </div>

          @if (help()) {
            <div class="gc-help">
              <b>Nasıl yazılır?</b>
              <ul>
                <li><code>y = 2x + 1</code>, <code>x^2 - 3</code> → grafik</li>
                <li><code>a = 3</code> → kaydırıcı; <code>y = a x^2</code> içinde kullan</li>
                <li><code>f(x) = x^2</code>, sonra <code>f(3)</code> ya da <code>y = f'(x)</code></li>
                <li><code>x^2 + y^2 = 9</code> → çember, <code>y &gt; x</code> → bölge</li>
                <li><code>(2, 3)</code> nokta, <code>(cos t, sin t)</code> parametrik</li>
                <li><code>r = 2sin(3θ)</code> kutupsal; <code>2^10</code>, <code>5!</code> → sonuç</li>
                <li>Ondalık için nokta: <code>2.5</code>. Derece için <code>sin(30°)</code> ya da DER modu</li>
                <li>Fonksiyonlar: sin cos tan cot asin ln log log_2 sqrt abs floor round min max mod nCr</li>
              </ul>
              <small class="tool-muted">Grafikte gri noktalara dokun: kök, tepe ve kesişim noktalarını gösterir.</small>
            </div>
          }

          <div class="gc-list">
            @for (row of rows(); track row.id; let i = $index) {
              @let res = resolved().lines[i];
              <div class="gc-row" [class.sel]="selected() === row.id" [class.err]="!!res?.error">
                <button type="button" class="gc-swatch" [class.off]="row.hidden || !plottable(res)"
                  [style.--c]="row.color" (click)="toggleHidden(row.id)"
                  [attr.aria-label]="row.hidden ? 'Göster' : 'Gizle'" [title]="row.hidden ? 'Göster' : 'Gizle'">
                  <span>{{ i + 1 }}</span>
                </button>
                <div class="gc-main">
                  <input class="gc-input" [id]="'gc-in-' + row.id" [value]="row.text" spellcheck="false"
                    autocomplete="off" autocapitalize="off" placeholder="İfade yaz… ör. y = x^2"
                    (input)="setText(row.id, $any($event.target).value)"
                    (focus)="onFocus(row.id, $any($event.target))"
                    (keydown)="onKey($event, row.id)" />
                  @if (res?.error) {
                    <div class="gc-msg err">
                      ⚠ {{ res!.error }}
                      @if (res!.missing?.length) {
                        <span class="gc-add">
                          Kaydırıcı ekle:
                          @for (m of res!.missing; track m) {
                            <button type="button" (click)="addSlider(m, row.id)">{{ m }}</button>
                          }
                          @if (res!.missing!.length > 1) {
                            <button type="button" (click)="addSliders(res!.missing!, row.id)">hepsi</button>
                          }
                        </span>
                      }
                    </div>
                  } @else if (res?.kind?.kind === 'slider') {
                    <div class="gc-slider">
                      <button type="button" class="gc-play" (click)="togglePlay(row.id)" [attr.aria-label]="row.playing ? 'Durdur' : 'Oynat'">
                        {{ row.playing ? '❚❚' : '▶' }}
                      </button>
                      <input type="number" class="gc-lim" [value]="row.min" (change)="setLimit(row.id, 'min', $any($event.target).value)" aria-label="En küçük" />
                      <input type="range" [min]="row.min" [max]="row.max" [step]="stepOf(row)" [value]="res!.value"
                        (input)="setSlider(row.id, +$any($event.target).value)" [style.accent-color]="row.color" />
                      <input type="number" class="gc-lim" [value]="row.max" (change)="setLimit(row.id, 'max', $any($event.target).value)" aria-label="En büyük" />
                    </div>
                  } @else if (res?.value !== undefined && res?.kind?.kind !== 'slider') {
                    <div class="gc-msg val">= {{ show(res!.value!) }}</div>
                  }
                </div>
                <button type="button" class="gc-del" (click)="removeRow(row.id)" aria-label="Sil" title="Sil">✕</button>
              </div>
            }
          </div>

          <div class="gc-foot">
            <button type="button" class="link-btn" (click)="clearAll()">Tümünü temizle</button>
            <span>·</span>
            <button type="button" class="link-btn" (click)="downloadPng()">PNG indir</button>
            <span>·</span>
            <button type="button" class="link-btn" (click)="copyLink()">{{ copied() ? 'Kopyalandı ✓' : 'Bağlantıyı kopyala' }}</button>
          </div>

          @if (keypad()) {
            <div class="gc-keys">
              @for (k of keys; track k.l) {
                <button type="button" [class]="'gc-key ' + (k.tone || '') + (k.wide ? ' wide' : '')"
                  (mousedown)="$event.preventDefault()" (click)="press(k)">{{ k.l }}</button>
              }
            </div>
          }
        </aside>

        <div class="gc-graph" #wrap>
          <canvas #canvas
            (pointerdown)="onDown($event)" (pointermove)="onMove($event)" (pointerup)="onUp($event)"
            (pointercancel)="onUp($event)" (pointerleave)="onLeave($event)" (wheel)="onWheel($event)"></canvas>
          <div class="gc-zoom">
            <button type="button" (click)="zoomBy(1.4)" aria-label="Yakınlaştır" title="Yakınlaştır">＋</button>
            <button type="button" (click)="zoomBy(1 / 1.4)" aria-label="Uzaklaştır" title="Uzaklaştır">−</button>
            <button type="button" (click)="resetView()" aria-label="Varsayılan görünüm" title="Varsayılan görünüm">⌂</button>
          </div>
          <div class="gc-coords">{{ coordText() }}</div>
        </div>
      </div>
    </div>
  `,
  styles: `
    .gc { display: grid; grid-template-columns: 360px minmax(0, 1fr); gap: 0; height: min(78vh, 820px); min-height: 520px;
      border: 1px solid var(--border); border-radius: 20px; overflow: hidden; background: var(--surface); box-shadow: var(--shadow-xs); }
    .gc:fullscreen { height: 100vh; border-radius: 0; }
    .gc-panel { display: flex; flex-direction: column; border-right: 1px solid var(--border); min-height: 0; background: #f8fafc; }
    .gc-bar { display: flex; gap: 6px; padding: 10px; border-bottom: 1px solid var(--border); flex-wrap: wrap; background: var(--surface); }
    .gc-tbtn { padding: 6px 10px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--surface); font: inherit; font-weight: 700;
      font-size: 0.85rem; cursor: pointer; color: var(--text-muted); min-width: 36px; }
    .gc-tbtn.primary { background: var(--primary); border-color: var(--primary); color: #fff; }
    .gc-tbtn.on { border-color: var(--primary); color: var(--primary); background: var(--primary-light); }
    .gc .gc-bar select.gc-select { width: auto; flex: 1; min-width: 110px; padding: 6px 8px; border-radius: 10px; border: 1.5px solid var(--border); font: inherit; font-size: 0.85rem; background: var(--surface); }
    .gc-help { padding: 10px 14px; font-size: 0.84rem; border-bottom: 1px solid var(--border); background: #fffbeb; }
    .gc-help ul { margin: 6px 0; padding-left: 18px; display: grid; gap: 3px; }
    .gc-help code { background: #fff; border: 1px solid #fde68a; border-radius: 5px; padding: 0 4px; font-size: 0.8rem; }
    .gc-list { flex: 1; overflow-y: auto; min-height: 0; }
    .gc-row { display: grid; grid-template-columns: 40px minmax(0, 1fr) 30px; border-bottom: 1px solid var(--border); background: var(--surface); }
    .gc-row.sel { box-shadow: inset 3px 0 0 var(--primary); background: #fbfcff; }
    .gc-swatch { border: 0; border-right: 1px solid var(--border); background: #f1f5f9; cursor: pointer; display: grid; place-items: center; padding: 0; }
    .gc-swatch span { width: 22px; height: 22px; border-radius: 50%; background: var(--c); color: #fff; font-size: 0.7rem; font-weight: 800;
      display: grid; place-items: center; border: 2px solid var(--c); }
    .gc-swatch.off span { background: transparent; color: var(--c); }
    .gc-main { padding: 8px 8px 8px 10px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
    .gc-input { width: 100%; border: 0; outline: none; background: transparent; font-family: 'Cambria Math', 'STIX Two Math', Georgia, serif;
      font-size: 1.15rem; padding: 4px 0; color: #0f172a; }
    .gc-msg { font-size: 0.8rem; }
    .gc-msg.err { color: #b45309; }
    .gc-msg.val { font-family: 'Cambria Math', Georgia, serif; font-size: 1.05rem; color: #0f172a; font-weight: 600; align-self: flex-end;
      background: #f1f5f9; border-radius: 8px; padding: 2px 10px; }
    .gc-add { display: inline-flex; gap: 4px; align-items: center; flex-wrap: wrap; margin-left: 4px; color: var(--text-muted); }
    .gc-add button { border: 1.5px solid var(--primary); color: var(--primary); background: var(--surface); border-radius: 8px; font: inherit;
      font-weight: 800; padding: 0 8px; cursor: pointer; }
    .gc-slider { display: flex; align-items: center; gap: 6px; }
    .gc-slider input[type='range'] { flex: 1; min-width: 0; }
    .gc .gc-slider input.gc-lim { width: 56px; flex: none; font-size: 0.75rem; padding: 3px 4px; border: 1px solid var(--border); border-radius: 6px; text-align: center; }
    .gc-play { width: 28px; height: 28px; border-radius: 50%; border: 1.5px solid var(--border); background: var(--surface); cursor: pointer;
      font-size: 0.7rem; flex: none; }
    .gc-del { border: 0; background: transparent; color: #94a3b8; cursor: pointer; font-size: 0.9rem; }
    .gc-del:hover { color: #e11d48; }
    .gc-foot { display: flex; gap: 6px; justify-content: center; align-items: center; padding: 8px; font-size: 0.8rem; color: var(--text-muted);
      border-top: 1px solid var(--border); background: var(--surface); }
    .link-btn { background: none; border: 0; color: var(--primary); font: inherit; font-weight: 700; cursor: pointer; padding: 0; }
    .gc-keys { display: grid; grid-template-columns: repeat(10, 1fr); gap: 4px; padding: 8px; border-top: 1px solid var(--border); background: #e2e8f0; }
    .gc-key { padding: 9px 0; border-radius: 8px; border: 0; background: #fff; font: inherit; font-weight: 700; font-size: 0.9rem; cursor: pointer;
      box-shadow: 0 1px 0 #94a3b8; color: #0f172a; }
    .gc-key.fn { background: #f1f5f9; font-family: 'Cambria Math', Georgia, serif; }
    .gc-key.op { background: #e0e7ff; color: #3730a3; }
    .gc-key.ok { background: var(--primary); color: #fff; }
    .gc-key.wide { grid-column: span 2; }
    .gc-key:active { transform: translateY(1px); box-shadow: none; }
    .gc-graph { position: relative; min-width: 0; min-height: 0; background: #fff; }
    .gc-graph canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: grab; display: block; }
    .gc-graph canvas:active { cursor: grabbing; }
    .gc-zoom { position: absolute; top: 12px; right: 12px; display: flex; flex-direction: column; gap: 6px; }
    .gc-zoom button { width: 38px; height: 38px; border-radius: 10px; border: 1px solid var(--border); background: rgba(255, 255, 255, 0.95);
      font-size: 1.15rem; font-weight: 700; cursor: pointer; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08); }
    .gc-coords { position: absolute; left: 10px; bottom: 8px; font-size: 0.75rem; color: #64748b; background: rgba(255, 255, 255, 0.85);
      padding: 2px 8px; border-radius: 6px; pointer-events: none; }
    @media (max-width: 900px) {
      .gc { grid-template-columns: 1fr; grid-template-rows: 52vh auto; height: auto; }
      .gc-graph { order: -1; height: 52vh; }
      .gc-panel { border-right: 0; border-top: 1px solid var(--border); }
      .gc-list { max-height: none; }
      .gc-keys { grid-template-columns: repeat(5, 1fr); }
      .gc-key.wide { grid-column: span 5; }
    }
  `,
})
export class GraphingCalc {
  private destroyRef = inject(DestroyRef);
  root = viewChild<ElementRef<HTMLElement>>('root');
  wrap = viewChild<ElementRef<HTMLElement>>('wrap');
  canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  readonly examples = EXAMPLES;
  readonly keys = KEYS;

  private nextId = 1;
  rows = signal<Row[]>([]);
  degrees = signal(false);
  keypad = signal(false);
  help = signal(false);
  selected = signal<number | null>(null);
  view = signal<View>({ cx: 0, cy: 0, scale: 0 });
  hover = signal<Hit | null>(null);
  pinned = signal<Hit[]>([]);
  pointer = signal<{ x: number; y: number } | null>(null);
  copied = signal(false);

  resolved = computed(() => resolveAll(this.rows().map((r) => r.text), this.degrees()));

  coordText = computed(() => {
    const p = this.pointer();
    if (!p) return 'Sürükle: kaydır · Tekerlek / iki parmak: yakınlaştır';
    return `x: ${tickLabel(p.x, this.unitStep() / 10)}   y: ${tickLabel(p.y, this.unitStep() / 10)}`;
  });

  private size = { w: 0, h: 0 };
  private lastInput: HTMLInputElement | null = null;
  private rafDraw = 0;
  private rafPlay = 0;
  private specialCache: { key: string; pts: Hit[] } = { key: '', pts: [] };

  constructor() {
    this.load();
    effect(() => {
      this.resolved();
      this.view();
      this.hover();
      this.pinned();
      this.selected();
      this.scheduleDraw();
    });
    effect(() => this.save());
    effect(() => {
      const playing = this.rows().some((r) => r.playing);
      if (playing && !this.rafPlay) this.rafPlay = requestAnimationFrame(() => this.playTick());
    });

    afterNextRender(() => {
      const wrap = this.wrap()?.nativeElement;
      if (!wrap) return;
      const ro = new ResizeObserver(() => this.resize());
      ro.observe(wrap);
      this.resize();
      this.destroyRef.onDestroy(() => ro.disconnect());
    });
    this.destroyRef.onDestroy(() => {
      cancelAnimationFrame(this.rafDraw);
      cancelAnimationFrame(this.rafPlay);
    });
  }

  /* ----------------------------- satırlar ------------------------------ */

  private makeRow(text = ''): Row {
    const used = new Set(this.rows().map((r) => r.color));
    const color = COLORS.find((c) => !used.has(c)) ?? COLORS[this.nextId % COLORS.length];
    return { id: this.nextId++, text, color, hidden: false, min: -10, max: 10, playing: false, dir: 1 };
  }

  private load() {
    let texts: string[] | null = null;
    let degrees = false;
    try {
      const q = new URLSearchParams(location.search).get('g');
      if (q) texts = JSON.parse(decodeURIComponent(escape(atob(q))));
    } catch {
      texts = null;
    }
    if (!texts) {
      try {
        const raw = localStorage.getItem(STORE_KEY);
        if (raw) {
          const data = JSON.parse(raw) as { rows: Partial<Row>[]; degrees?: boolean };
          degrees = !!data.degrees;
          const rows: Row[] = [];
          for (const r of data.rows ?? []) {
            const row = this.makeRowFrom(rows, String(r.text ?? ''));
            row.hidden = !!r.hidden;
            if (typeof r.min === 'number') row.min = r.min;
            if (typeof r.max === 'number') row.max = r.max;
            if (typeof r.color === 'string') row.color = r.color;
            rows.push(row);
          }
          if (rows.length) {
            this.rows.set(rows);
            this.degrees.set(degrees);
            return;
          }
        }
      } catch {
        // bozuk kayıt: varsayılanla başla
      }
    }
    if (!Array.isArray(texts) || !texts.length) texts = ['y = x^2 - 2x - 3', ''];
    const rows: Row[] = [];
    for (const t of texts.slice(0, 60)) rows.push(this.makeRowFrom(rows, String(t)));
    this.rows.set(rows);
  }

  private makeRowFrom(existing: Row[], text: string): Row {
    const used = new Set(existing.map((r) => r.color));
    const color = COLORS.find((c) => !used.has(c)) ?? COLORS[existing.length % COLORS.length];
    return { id: this.nextId++, text, color, hidden: false, min: -10, max: 10, playing: false, dir: 1 };
  }

  private save() {
    const data = {
      rows: this.rows().map((r) => ({ text: r.text, hidden: r.hidden, min: r.min, max: r.max, color: r.color })),
      degrees: this.degrees(),
    };
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch {
      // gizli sekme vb.
    }
  }

  private patch(id: number, fn: (r: Row) => Partial<Row>) {
    this.rows.update((rows) => rows.map((r) => (r.id === id ? { ...r, ...fn(r) } : r)));
  }

  setText(id: number, text: string) {
    this.patch(id, () => ({ text }));
    this.pinned.set([]);
  }

  addRow(afterId?: number, text = '') {
    const row = this.makeRow(text);
    this.rows.update((rows) => {
      const i = afterId === undefined ? rows.length : rows.findIndex((r) => r.id === afterId) + 1;
      const copy = [...rows];
      copy.splice(i, 0, row);
      return copy;
    });
    this.focusRow(row.id);
    return row;
  }

  removeRow(id: number) {
    const rows = this.rows();
    const i = rows.findIndex((r) => r.id === id);
    const next = rows.filter((r) => r.id !== id);
    this.rows.set(next.length ? next : [this.makeRow()]);
    this.pinned.set([]);
    const target = this.rows()[Math.max(0, i - 1)];
    if (target) this.focusRow(target.id);
  }

  clearAll() {
    this.rows.set([this.makeRow()]);
    this.pinned.set([]);
    this.focusRow(this.rows()[0].id);
  }

  toggleHidden(id: number) {
    this.patch(id, (r) => ({ hidden: !r.hidden }));
  }

  loadExample(idx: string) {
    const ex = EXAMPLES[+idx];
    if (!ex || idx === '') return;
    const rows: Row[] = [];
    for (const t of ex.lines) rows.push(this.makeRowFrom(rows, t));
    rows.push(this.makeRowFrom(rows, ''));
    this.rows.set(rows);
    this.pinned.set([]);
    this.selected.set(rows[rows.length - 2]?.id ?? null);
    this.resetView();
  }

  private focusRow(id: number) {
    setTimeout(() => {
      const el = document.getElementById('gc-in-' + id) as HTMLInputElement | null;
      el?.focus();
    });
  }

  onFocus(id: number, el: HTMLInputElement) {
    this.selected.set(id);
    this.lastInput = el;
  }

  onKey(e: KeyboardEvent, id: number) {
    const rows = this.rows();
    const i = rows.findIndex((r) => r.id === id);
    if (e.key === 'Enter') {
      e.preventDefault();
      this.addRow(id);
    } else if (e.key === 'Backspace' && !rows[i].text && rows.length > 1) {
      e.preventDefault();
      this.removeRow(id);
    } else if (e.key === 'ArrowDown' && i < rows.length - 1) {
      e.preventDefault();
      this.focusRow(rows[i + 1].id);
    } else if (e.key === 'ArrowUp' && i > 0) {
      e.preventDefault();
      this.focusRow(rows[i - 1].id);
    }
  }

  /* ----------------------------- kaydırıcılar -------------------------- */

  stepOf(r: Row) {
    return niceStep(Math.max(1e-6, (r.max - r.min) / 100));
  }

  addSlider(name: string, beforeId: number) {
    this.addSliders([name], beforeId);
  }

  addSliders(names: string[], beforeId: number) {
    const rows = [...this.rows()];
    const i = rows.findIndex((r) => r.id === beforeId);
    const fresh: Row[] = [];
    for (const n of names) fresh.push(this.makeRowFrom([...rows, ...fresh], `${n} = 1`));
    rows.splice(Math.max(0, i), 0, ...fresh);
    this.rows.set(rows);
  }

  setSlider(id: number, v: number) {
    const row = this.rows().find((r) => r.id === id);
    const res = this.resolved().lines[this.rows().indexOf(row!)];
    if (!row || res?.kind.kind !== 'slider') return;
    const step = this.stepOf(row);
    const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
    const val = Number(v.toFixed(decimals));
    this.patch(id, () => ({ text: `${res.kind.kind === 'slider' ? res.kind.name : ''} = ${val}` }));
  }

  setLimit(id: number, which: 'min' | 'max', raw: string) {
    const v = Number(raw);
    if (!Number.isFinite(v)) return;
    this.patch(id, (r) => {
      const next = { min: r.min, max: r.max, [which]: v };
      if (next.max <= next.min) return which === 'min' ? { min: v, max: v + 1 } : { max: v, min: v - 1 };
      return { [which]: v };
    });
  }

  togglePlay(id: number) {
    this.patch(id, (r) => ({ playing: !r.playing }));
  }

  private playTick() {
    this.rafPlay = 0;
    const rows = this.rows();
    if (!rows.some((r) => r.playing)) return;
    const lines = this.resolved().lines;
    this.rows.set(
      rows.map((r, i) => {
        const k = lines[i]?.kind;
        if (!r.playing || k?.kind !== 'slider') return r;
        const span = r.max - r.min;
        let v = k.value + r.dir * span / 180;
        let dir = r.dir;
        if (v >= r.max) {
          v = r.max;
          dir = -1;
        } else if (v <= r.min) {
          v = r.min;
          dir = 1;
        }
        const decimals = Math.max(0, -Math.floor(Math.log10(this.stepOf(r)) + 1e-9));
        return { ...r, dir, text: `${k.name} = ${Number(v.toFixed(decimals))}` };
      }),
    );
    this.rafPlay = requestAnimationFrame(() => this.playTick());
  }

  /* ----------------------------- tuş takımı ---------------------------- */

  press(k: Key) {
    let el = this.lastInput;
    if (!el || !document.body.contains(el)) {
      const sel = this.selected() ?? this.rows()[this.rows().length - 1]?.id;
      el = document.getElementById('gc-in-' + sel) as HTMLInputElement | null;
    }
    if (!el) return;
    const id = Number(el.id.replace('gc-in-', ''));
    if (k.act === 'enter') {
      this.addRow(id);
      return;
    }
    el.focus();
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    if (k.act === 'left' || k.act === 'right') {
      const p = Math.max(0, Math.min(el.value.length, start + (k.act === 'left' ? -1 : 1)));
      el.setSelectionRange(p, p);
      return;
    }
    if (k.act === 'back') {
      if (start === end && start > 0) el.setRangeText('', start - 1, end, 'end');
      else el.setRangeText('', start, end, 'end');
    } else if (k.ins) {
      let ins = k.ins;
      // sin( gibi açılan parantezi kapat
      if (ins.endsWith('(')) {
        el.setRangeText(ins + ')', start, end, 'end');
        const p = start + ins.length;
        el.setSelectionRange(p, p);
        this.setText(id, el.value);
        return;
      }
      el.setRangeText(ins, start, end, 'end');
    }
    this.setText(id, el.value);
  }

  /* ----------------------------- sonuç biçimi -------------------------- */

  show(v: number) {
    const frac = asFraction(v);
    const dec = formatNumber(v);
    return frac ? `${frac}  ≈ ${dec}` : dec;
  }

  plottable(res: ResolvedLine | undefined) {
    if (!res || res.error) return false;
    const k = res.kind.kind;
    return k === 'yfx' || k === 'xfy' || k === 'polar' || k === 'implicit' || k === 'points' || k === 'param' || (k === 'func' && !!res.f);
  }

  /* ----------------------------- görünüm ------------------------------- */

  private unitStep() {
    const s = this.view().scale || 40;
    return niceStep(110 / s);
  }

  private resize() {
    const wrap = this.wrap()?.nativeElement;
    const canvas = this.canvas()?.nativeElement;
    if (!wrap || !canvas) return;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    const first = !this.size.w;
    this.size = { w, h };
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    if (first || !this.view().scale) this.resetView();
    else this.scheduleDraw();
  }

  resetView() {
    const { w, h } = this.size;
    if (!w || !h) return;
    this.view.set({ cx: 0, cy: 0, scale: Math.max(8, Math.min(w / 22, h / 14)) });
  }

  zoomBy(f: number, px?: number, py?: number) {
    const v = this.view();
    const { w, h } = this.size;
    px ??= w / 2;
    py ??= h / 2;
    const scale = Math.min(1e7, Math.max(1e-4, v.scale * f));
    // imlecin altındaki nokta yerinde kalsın
    const ux = v.cx + (px - w / 2) / v.scale;
    const uy = v.cy - (py - h / 2) / v.scale;
    this.view.set({ scale, cx: ux - (px - w / 2) / scale, cy: uy + (py - h / 2) / scale });
  }

  fullscreen() {
    toggleFullscreen(this.root()?.nativeElement);
  }

  /* ----------------------------- etkileşim ----------------------------- */

  private pointers = new Map<number, { x: number; y: number }>();
  private drag: { mode: 'pan' | 'trace' | 'pinch'; moved: number; rowId?: number; dist?: number } | null = null;

  private local(e: PointerEvent | WheelEvent) {
    const r = (e.target as HTMLElement).getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private toWorld(px: number, py: number) {
    const v = this.view();
    return { x: v.cx + (px - this.size.w / 2) / v.scale, y: v.cy - (py - this.size.h / 2) / v.scale };
  }

  onDown(e: PointerEvent) {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.drag = { mode: 'pinch', moved: 99, dist: Math.hypot(a.x - b.x, a.y - b.y) };
      this.hover.set(null);
      return;
    }
    const hit = this.hitTest(p.x, p.y, e.pointerType === 'touch' ? 22 : 12);
    if (hit && !hit.key.startsWith('pt:') && !hit.key.startsWith('sp:')) {
      this.drag = { mode: 'trace', moved: 0, rowId: hit.rowId };
      this.selected.set(hit.rowId);
      this.hover.set(hit);
    } else {
      this.drag = { mode: 'pan', moved: 0 };
    }
  }

  onMove(e: PointerEvent) {
    const p = this.local(e);
    const prev = this.pointers.get(e.pointerId);
    this.pointer.set(this.toWorld(p.x, p.y));
    if (!this.drag || !prev) {
      if (e.pointerType !== 'touch') this.hover.set(this.hitTest(p.x, p.y, 12));
      return;
    }
    this.pointers.set(e.pointerId, p);
    if (this.drag.mode === 'pinch' && this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (this.drag.dist) this.zoomBy(dist / this.drag.dist, mid.x, mid.y);
      // orta noktanın kayması
      const v = this.view();
      const dx = (p.x - prev.x) / 2;
      const dy = (p.y - prev.y) / 2;
      this.view.set({ ...v, cx: v.cx - dx / v.scale, cy: v.cy + dy / v.scale });
      this.drag.dist = dist;
      return;
    }
    const dx = p.x - prev.x;
    const dy = p.y - prev.y;
    this.drag.moved += Math.abs(dx) + Math.abs(dy);
    if (this.drag.mode === 'pan') {
      const v = this.view();
      this.view.set({ ...v, cx: v.cx - dx / v.scale, cy: v.cy + dy / v.scale });
      this.hover.set(null);
    } else if (this.drag.mode === 'trace') {
      const t = this.traceAt(this.drag.rowId!, p.x, p.y);
      if (t) this.hover.set(t);
    }
  }

  onUp(e: PointerEvent) {
    const p = this.local(e);
    const d = this.drag;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size) return;
    this.drag = null;
    if (d && d.moved < 6 && d.mode !== 'pinch') {
      const hit = this.hitTest(p.x, p.y, e.pointerType === 'touch' ? 22 : 12);
      if (hit && (hit.key.startsWith('sp:') || hit.key.startsWith('pt:'))) {
        const exists = this.pinned().some((h) => h.key === hit.key);
        this.pinned.set(exists ? this.pinned().filter((h) => h.key !== hit.key) : [...this.pinned(), hit]);
        this.selected.set(hit.rowId);
      } else if (hit) {
        this.selected.set(hit.rowId);
      } else if (!hit) {
        this.hover.set(null);
      }
    }
    if (e.pointerType === 'touch' && d?.mode === 'trace') {
      // dokunarak izlenen nokta parmak kalkınca da görünsün
    } else if (e.pointerType === 'touch') this.hover.set(null);
  }

  onLeave(e: PointerEvent) {
    if (this.drag) return;
    this.pointer.set(null);
    if (e.pointerType !== 'touch') this.hover.set(null);
  }

  onWheel(e: WheelEvent) {
    e.preventDefault();
    const p = this.local(e);
    const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0018));
    this.zoomBy(f, p.x, p.y);
  }

  /** İmlece yakın özel nokta, kullanıcı noktası ya da eğri. */
  private hitTest(px: number, py: number, r: number): Hit | null {
    const v = this.view();
    const sx = (x: number) => this.size.w / 2 + (x - v.cx) * v.scale;
    const sy = (y: number) => this.size.h / 2 - (y - v.cy) * v.scale;
    let best: Hit | null = null;
    let bestD = r;
    const consider = (h: Hit) => {
      const d = Math.hypot(sx(h.x) - px, sy(h.y) - py);
      if (d < bestD) {
        bestD = d;
        best = h;
      }
    };
    this.specialCache.pts.forEach(consider);
    const rows = this.rows();
    this.resolved().lines.forEach((l, i) => {
      const row = rows[i];
      if (!row || row.hidden || l.error || !l.points) return;
      l.points.forEach(([x, y], j) =>
        consider({ x, y, label: '', color: row.color, rowId: row.id, key: `pt:${row.id}:${j}` }),
      );
    });
    if (best) return best;
    // eğriler: dikey uzaklık
    let curve: Hit | null = null;
    let curveD = r;
    rows.forEach((row, i) => {
      if (row.hidden) return;
      const t = this.traceAt(row.id, px, py);
      if (!t) return;
      const d = Math.abs(sy(t.y) - py);
      if (d < curveD) {
        curveD = d;
        curve = t;
      }
      void i;
    });
    return curve;
  }

  /** Bir y = f(x) eğrisi üzerinde imlecin x'indeki nokta. */
  private traceAt(rowId: number, px: number, _py: number): Hit | null {
    const rows = this.rows();
    const i = rows.findIndex((r) => r.id === rowId);
    const l = this.resolved().lines[i];
    if (!l || l.error || !l.f) return null;
    const k = l.kind.kind;
    if (k !== 'yfx' && k !== 'func') return null;
    const x = this.toWorld(px, 0).x;
    const y = l.f({ x });
    if (!Number.isFinite(y)) return null;
    return { x, y, label: '', color: rows[i].color, rowId, key: `tr:${rowId}` };
  }

  /* ----------------------------- dışa aktarma -------------------------- */

  downloadPng() {
    const c = this.canvas()?.nativeElement;
    if (!c) return;
    c.toBlob((b) => {
      if (!b) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = 'odivon-grafik.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
  }

  async copyLink() {
    const texts = this.rows().map((r) => r.text).filter((t) => t.trim());
    const g = btoa(unescape(encodeURIComponent(JSON.stringify(texts))));
    const url = `${location.origin}/araclar/grafik-hesap-makinesi?g=${encodeURIComponent(g)}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      prompt('Bağlantıyı kopyala:', url);
    }
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1800);
  }

  /* ----------------------------- çizim --------------------------------- */

  private scheduleDraw() {
    if (this.rafDraw) return;
    this.rafDraw = requestAnimationFrame(() => {
      this.rafDraw = 0;
      this.draw();
    });
  }

  private draw() {
    const canvas = this.canvas()?.nativeElement;
    const { w: W, h: H } = this.size;
    if (!canvas || !W || !H) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = canvas.width / W;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const v = this.view();
    const sx = (x: number) => W / 2 + (x - v.cx) * v.scale;
    const sy = (y: number) => H / 2 - (y - v.cy) * v.scale;
    const ux = (px: number) => v.cx + (px - W / 2) / v.scale;
    const uy = (py: number) => v.cy - (py - H / 2) / v.scale;
    const x0 = ux(0), x1 = ux(W), y0 = uy(H), y1 = uy(0);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    /* ızgara */
    const step = niceStep(110 / v.scale);
    const mant = Math.round(step / Math.pow(10, Math.floor(Math.log10(step) + 1e-9)));
    const minor = step / (mant === 2 ? 4 : 5);
    const lines = (s: number, color: string, width: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let x = Math.ceil(x0 / s) * s; x <= x1; x += s) {
        const p = Math.round(sx(x)) + 0.5;
        ctx.moveTo(p, 0);
        ctx.lineTo(p, H);
      }
      for (let y = Math.ceil(y0 / s) * s; y <= y1; y += s) {
        const p = Math.round(sy(y)) + 0.5;
        ctx.moveTo(0, p);
        ctx.lineTo(W, p);
      }
      ctx.stroke();
    };
    lines(minor, '#f1f4f8', 1);
    lines(step, '#dde3ec', 1);

    /* eksenler */
    const ax = Math.round(sy(0)) + 0.5;
    const ay = Math.round(sx(0)) + 0.5;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (ax >= 0 && ax <= H) {
      ctx.moveTo(0, ax);
      ctx.lineTo(W, ax);
    }
    if (ay >= 0 && ay <= W) {
      ctx.moveTo(ay, 0);
      ctx.lineTo(ay, H);
    }
    ctx.stroke();

    /* eksen etiketleri */
    ctx.font = '600 12px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.fillStyle = '#475569';
    const labelY = Math.min(H - 6, Math.max(16, ax + 16));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
      if (Math.abs(x) < step / 2) continue;
      const t = tickLabel(x, step);
      ctx.strokeText(t, sx(x), labelY);
      ctx.fillText(t, sx(x), labelY);
    }
    ctx.textBaseline = 'middle';
    const leftSide = ay - 8 > 30;
    ctx.textAlign = leftSide ? 'right' : 'left';
    const labelX = leftSide ? Math.min(W - 6, ay - 7) : Math.max(6, ay + 7);
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
      if (Math.abs(y) < step / 2) continue;
      const t = tickLabel(y, step);
      ctx.strokeText(t, labelX, sy(y));
      ctx.fillText(t, labelX, sy(y));
    }
    if (ax >= 0 && ax <= H && ay >= 0 && ay <= W) {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.strokeText('0', ay - 6, ax + 16);
      ctx.fillText('0', ay - 6, ax + 16);
    }

    /* grafikler */
    const res = this.resolved().lines;
    const rows = this.rows();
    const explicit: { f: (x: number) => number; rowId: number; color: string }[] = [];

    res.forEach((l, i) => {
      const row = rows[i];
      if (!row || row.hidden || l.error) return;
      const k = l.kind;
      const color = row.color;
      const strict = 'rel' in k && (k.rel === '<' || k.rel === '>');
      ctx.setLineDash(strict ? [8, 6] : []);
      ctx.lineWidth = this.selected() === row.id ? 3.2 : 2.6;
      ctx.strokeStyle = color;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if ((k.kind === 'yfx' || k.kind === 'func') && l.f) {
        const f = l.f;
        const segs = this.sample((x) => f({ x }), true, x0, x1, W, H, sx, sy, ux);
        if (k.kind === 'yfx' && k.rel !== '=') {
          const above = k.rel === '>' || k.rel === '>=';
          this.shade(ctx, segs, color, (p) => [p[0], above ? -5 : H + 5]);
        }
        this.strokeSegs(ctx, segs);
        if (k.kind === 'func' || k.rel === '=') explicit.push({ f: (x) => f({ x }), rowId: row.id, color });
      } else if (k.kind === 'xfy' && l.f) {
        const f = l.f;
        const segs = this.sample((y) => f({ y }), false, y0, y1, W, H, sx, sy, uy);
        if (k.rel !== '=') {
          const right = k.rel === '>' || k.rel === '>=';
          this.shade(ctx, segs, color, (p) => [right ? W + 5 : -5, p[1]]);
        }
        this.strokeSegs(ctx, segs);
      } else if (k.kind === 'implicit' && l.f) {
        this.drawImplicit(ctx, l.f, k.rel, color, W, H, ux, uy);
      } else if (k.kind === 'polar' && l.f) {
        const f = l.f;
        const full = this.degrees() ? 360 : 2 * Math.PI;
        const rad = this.degrees() ? Math.PI / 180 : 1;
        this.strokeSegs(ctx, this.sampleParam((t) => {
          const r = f({ theta: t });
          return [r * Math.cos(t * rad), r * Math.sin(t * rad)];
        }, 0, full, 1500, sx, sy, H));
      } else if (k.kind === 'param' && l.fx && l.fy) {
        const fx = l.fx, fy = l.fy;
        const full = this.degrees() ? 360 : 2 * Math.PI;
        this.strokeSegs(ctx, this.sampleParam((t) => [fx({ t }), fy({ t })], 0, full, 1200, sx, sy, H));
      } else if (k.kind === 'points' && l.points) {
        ctx.setLineDash([]);
        for (const [x, y] of l.points) {
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(sx(x), sy(y), 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
    ctx.setLineDash([]);

    /* seçili eğrinin önemli noktaları */
    const sel = this.selected();
    const key = `${sel}|${x0.toPrecision(6)}|${x1.toPrecision(6)}|${rows.map((r) => r.text + r.hidden).join('§')}|${this.degrees()}`;
    if (this.specialCache.key !== key) {
      const pts: Hit[] = [];
      const me = explicit.find((e) => e.rowId === sel);
      if (me) {
        const n = Math.min(800, Math.max(200, Math.round(W / 2)));
        for (const p of specialPoints(me.f, x0, x1, n)) pts.push(this.toHit(p, me.color, me.rowId));
        for (const other of explicit) {
          if (other.rowId === me.rowId) continue;
          for (const p of intersections(me.f, other.f, x0, x1, n)) pts.push(this.toHit(p, '#334155', me.rowId));
        }
      }
      this.specialCache = { key, pts: pts.filter((p) => p.y >= y0 - 1e-9 && p.y <= y1 + 1e-9) };
    }
    for (const p of this.specialCache.pts) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx(p.x), sy(p.y), 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    /* etiketler */
    const hover = this.hover();
    const pinned = this.pinned();
    const labels = hover && !pinned.some((p) => p.key === hover.key) ? [...pinned, hover] : pinned;
    for (const h of labels) {
      const px = sx(h.x);
      const py = sy(h.y);
      if (px < -20 || px > W + 20 || py < -20 || py > H + 20) continue;
      ctx.fillStyle = h.color;
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
      const coord = `(${formatNumber(h.x, 6)}, ${formatNumber(h.y, 6)})`;
      const text = h.label ? `${h.label}  ${coord}` : coord;
      ctx.font = '700 13px system-ui, -apple-system, Segoe UI, sans-serif';
      const tw = ctx.measureText(text).width + 16;
      let bx = px + 10;
      let by = py - 34;
      if (bx + tw > W - 4) bx = px - 10 - tw;
      if (by < 4) by = py + 12;
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.strokeStyle = h.color;
      ctx.lineWidth = 1.5;
      this.roundRect(ctx, bx, by, tw, 24, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + 8, by + 12.5);
    }
  }

  private toHit(p: SpecialPoint, color: string, rowId: number): Hit {
    return { x: p.x, y: p.y, label: p.label, color, rowId, key: `sp:${rowId}:${p.label}:${p.x.toPrecision(8)}` };
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /**
   * y = f(x) (alongX) ya da x = f(y) eğrisini piksel adımlarıyla örnekle.
   * Süreksizliklerde (tan x, 1/x) çizgiyi böler.
   */
  private sample(
    f: (u: number) => number,
    alongX: boolean,
    u0: number,
    u1: number,
    W: number,
    H: number,
    sx: (x: number) => number,
    sy: (y: number) => number,
    toU: (p: number) => number,
  ): number[][][] {
    void u0;
    void u1;
    const segs: number[][][] = [];
    let cur: number[][] = [];
    const span = alongX ? W : H;
    const lim = alongX ? H : W;
    const toScreen = (u: number, val: number): number[] => {
      const a = alongX ? sx(u) : sx(val);
      const b = alongX ? sy(val) : sy(u);
      return [a, b];
    };
    const outer = (p: number[]) => (alongX ? p[1] : p[0]);
    const clamp = (q: number) => Math.max(-lim * 2, Math.min(lim * 3, q));
    let prevU = NaN;
    let prevV = NaN;
    const stepPx = 0.75;
    for (let s = -2; s <= span + 2; s += stepPx) {
      const u = toU(s);
      const val = f(u);
      if (!Number.isFinite(val)) {
        if (cur.length > 1) segs.push(cur);
        cur = [];
        prevU = NaN;
        continue;
      }
      const p = toScreen(u, val);
      if (cur.length && Number.isFinite(prevV)) {
        const q = cur[cur.length - 1];
        const jump = Math.abs(outer(p) - outer(q));
        if (jump > lim * 0.5) {
          const mid = f((u + prevU) / 2);
          const mp = Number.isFinite(mid) ? outer(toScreen((u + prevU) / 2, mid)) : NaN;
          const lo = Math.min(outer(p), outer(q));
          const hi = Math.max(outer(p), outer(q));
          if (!(mp >= lo - 1 && mp <= hi + 1)) {
            if (cur.length > 1) segs.push(cur);
            cur = [];
          }
        }
      }
      if (alongX) p[1] = clamp(p[1]);
      else p[0] = clamp(p[0]);
      cur.push(p);
      prevU = u;
      prevV = val;
    }
    if (cur.length > 1) segs.push(cur);
    return segs;
  }

  private sampleParam(
    f: (t: number) => [number, number],
    t0: number,
    t1: number,
    n: number,
    sx: (x: number) => number,
    sy: (y: number) => number,
    H: number,
  ): number[][][] {
    const segs: number[][][] = [];
    let cur: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const [x, y] = f(t0 + ((t1 - t0) * i) / n);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        if (cur.length > 1) segs.push(cur);
        cur = [];
        continue;
      }
      const p = [sx(x), sy(y)];
      const q = cur[cur.length - 1];
      if (q && Math.hypot(p[0] - q[0], p[1] - q[1]) > H) {
        if (cur.length > 1) segs.push(cur);
        cur = [];
      }
      cur.push(p);
    }
    if (cur.length > 1) segs.push(cur);
    return segs;
  }

  private strokeSegs(ctx: CanvasRenderingContext2D, segs: number[][][]) {
    ctx.beginPath();
    for (const s of segs) {
      ctx.moveTo(s[0][0], s[0][1]);
      for (let i = 1; i < s.length; i++) ctx.lineTo(s[i][0], s[i][1]);
    }
    ctx.stroke();
  }

  private shade(ctx: CanvasRenderingContext2D, segs: number[][][], color: string, edge: (p: number[]) => number[]) {
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = color;
    for (const s of segs) {
      ctx.beginPath();
      ctx.moveTo(s[0][0], s[0][1]);
      for (let i = 1; i < s.length; i++) ctx.lineTo(s[i][0], s[i][1]);
      const last = edge(s[s.length - 1]);
      const first = edge(s[0]);
      ctx.lineTo(last[0], last[1]);
      ctx.lineTo(first[0], first[1]);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** F(x, y) = 0 eğrisi (yürüyen kareler) ve F ≶ 0 bölgesi. */
  private drawImplicit(
    ctx: CanvasRenderingContext2D,
    F: Fn,
    rel: string,
    color: string,
    W: number,
    H: number,
    ux: (p: number) => number,
    uy: (p: number) => number,
  ) {
    const c = 4;
    const nx = Math.ceil(W / c) + 1;
    const ny = Math.ceil(H / c) + 1;
    const vals = new Float64Array(nx * ny);
    const scope = { x: 0, y: 0 };
    for (let j = 0; j < ny; j++) {
      scope.y = uy(j * c);
      for (let i = 0; i < nx; i++) {
        scope.x = ux(i * c);
        vals[j * nx + i] = F(scope);
      }
    }
    const at = (i: number, j: number) => vals[j * nx + i];

    if (rel !== '=') {
      const want = (v: number) => (rel === '<' ? v < 0 : rel === '<=' ? v <= 0 : rel === '>' ? v > 0 : v >= 0);
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let j = 0; j < ny - 1; j++) {
        let start = -1;
        for (let i = 0; i <= nx - 1; i++) {
          const ok = i < nx - 1 && want((at(i, j) + at(i + 1, j) + at(i, j + 1) + at(i + 1, j + 1)) / 4);
          if (ok && start < 0) start = i;
          if (!ok && start >= 0) {
            ctx.rect(start * c, j * c, (i - start) * c, c);
            start = -1;
          }
        }
      }
      ctx.fill();
      ctx.restore();
    }

    ctx.beginPath();
    const lerp = (a: number, b: number) => a / (a - b);
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = at(i, j), b = at(i + 1, j), d = at(i, j + 1), e = at(i + 1, j + 1);
        if (![a, b, d, e].every(Number.isFinite)) continue;
        const pts: number[][] = [];
        const X = i * c, Y = j * c;
        if ((a < 0) !== (b < 0)) pts.push([X + lerp(a, b) * c, Y]);
        if ((b < 0) !== (e < 0)) pts.push([X + c, Y + lerp(b, e) * c]);
        if ((d < 0) !== (e < 0)) pts.push([X + lerp(d, e) * c, Y + c]);
        if ((a < 0) !== (d < 0)) pts.push([X, Y + lerp(a, d) * c]);
        if (pts.length >= 2) {
          // kutup (1/x gibi) kaynaklı sahte geçişleri ele
          const mx = Math.max(Math.abs(a), Math.abs(b), Math.abs(d), Math.abs(e));
          const mn = Math.min(Math.abs(a), Math.abs(b), Math.abs(d), Math.abs(e));
          if (mx > 1e3 * (mn + 1e-9) && mx > 1e6) continue;
          ctx.moveTo(pts[0][0], pts[0][1]);
          ctx.lineTo(pts[1][0], pts[1][1]);
          if (pts.length === 4) {
            ctx.moveTo(pts[2][0], pts[2][1]);
            ctx.lineTo(pts[3][0], pts[3][1]);
          }
        }
      }
    }
    ctx.stroke();
  }
}
