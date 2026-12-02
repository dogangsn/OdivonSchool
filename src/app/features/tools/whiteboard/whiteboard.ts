import { Component, DestroyRef, ElementRef, HostListener, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toggleFullscreen } from '../tool-fullscreen';

type Bg = 'bos' | 'kareli' | 'cizgili' | 'nokta';
interface Stroke {
  color: string;
  size: number;
  erase: boolean;
  pts: number[]; // x, y pairs in canvas pixels
}

const MAX_UNDO = 60;

/** Beyaz tahta: kalem, silgi, geri al, kareli/çizgili zemin, PNG indir, birden çok sayfa. */
@Component({
  selector: 'app-whiteboard',
  imports: [RouterLink],
  templateUrl: './whiteboard.html',
  styleUrl: './whiteboard.scss',
})
export class Whiteboard {
  stage = viewChild<ElementRef<HTMLElement>>('stage');
  canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  readonly colors = ['#111827', '#dc2626', '#2563eb', '#16a34a', '#f59e0b', '#9333ea', '#ffffff'];
  readonly sizes = [3, 6, 12, 24];
  color = signal('#111827');
  size = signal(6);
  erase = signal(false);
  bg = signal<Bg>('kareli');
  pages = signal<Stroke[][]>([[]]);
  page = signal(0);
  private redo: Stroke[] = [];
  private current: Stroke | null = null;
  private ro: ResizeObserver | null = null;

  constructor() {
    afterNextRender(() => {
      const c = this.canvas()!.nativeElement;
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(c.parentElement!);
      this.resize();
    });
    inject(DestroyRef).onDestroy(() => this.ro?.disconnect());
  }

  private strokes() {
    return this.pages()[this.page()];
  }

  private resize() {
    const c = this.canvas()?.nativeElement;
    if (!c) return;
    const r = c.parentElement!.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (c.width === w && c.height === h) return;
    // keep drawings when the board grows (full screen): scale points to the new size
    const sx = c.width ? w / c.width : 1, sy = c.height ? h / c.height : 1;
    if (c.width) this.pages.update((ps) => ps.map((p) => p.map((s) => ({ ...s, size: s.size, pts: s.pts.map((v, i) => (i % 2 ? v * sy : v * sx)) }))));
    c.width = w;
    c.height = h;
    this.redraw();
  }

  redraw() {
    const c = this.canvas()?.nativeElement;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    for (const s of this.strokes()) this.paint(ctx, s);
  }

  private paint(ctx: CanvasRenderingContext2D, s: Stroke) {
    const dpr = window.devicePixelRatio || 1;
    ctx.save();
    ctx.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over';
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = s.size * dpr * (s.erase ? 3 : 1);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const p = s.pts;
    if (p.length === 2) {
      ctx.beginPath();
      ctx.arc(p[0], p[1], ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length - 2; i += 2) {
        const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2;
        ctx.quadraticCurveTo(p[i], p[i + 1], mx, my);
      }
      ctx.lineTo(p[p.length - 2], p[p.length - 1]);
      ctx.stroke();
    }
    ctx.restore();
  }

  private at(e: PointerEvent) {
    const c = this.canvas()!.nativeElement;
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height];
  }

  down(e: PointerEvent) {
    if (e.button > 0) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    this.current = { color: this.color(), size: this.size(), erase: this.erase(), pts: this.at(e) };
    this.redo = [];
    this.redrawWith(this.current);
  }

  move(e: PointerEvent) {
    if (!this.current) return;
    const events = e.getCoalescedEvents?.() ?? [e];
    for (const ev of events) this.current.pts.push(...this.at(ev));
    this.redrawWith(this.current);
  }

  up() {
    if (!this.current) return;
    const s = this.current;
    this.current = null;
    this.pages.update((ps) => ps.map((p, i) => (i === this.page() ? [...p, s].slice(-500) : p)));
    this.redraw();
  }

  private redrawWith(s: Stroke) {
    this.redraw();
    this.paint(this.canvas()!.nativeElement.getContext('2d')!, s);
  }

  undo() {
    const p = this.strokes();
    if (!p.length) return;
    this.redo.push(p[p.length - 1]);
    if (this.redo.length > MAX_UNDO) this.redo.shift();
    this.pages.update((ps) => ps.map((x, i) => (i === this.page() ? x.slice(0, -1) : x)));
    this.redraw();
  }

  redoOne() {
    const s = this.redo.pop();
    if (!s) return;
    this.pages.update((ps) => ps.map((x, i) => (i === this.page() ? [...x, s] : x)));
    this.redraw();
  }

  clear() {
    if (this.strokes().length && !confirm('Bu sayfa temizlensin mi?')) return;
    this.pages.update((ps) => ps.map((x, i) => (i === this.page() ? [] : x)));
    this.redo = [];
    this.redraw();
  }

  addPage() {
    this.pages.update((ps) => [...ps, []].slice(0, 20));
    this.page.set(this.pages().length - 1);
    this.redo = [];
    this.redraw();
  }

  goPage(i: number) {
    if (i < 0 || i >= this.pages().length) return;
    this.page.set(i);
    this.redo = [];
    this.redraw();
  }

  pickColor(c: string) {
    this.color.set(c);
    this.erase.set(false);
  }

  @HostListener('window:keydown', ['$event'])
  keys(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.redoOne();
      else this.undo();
    }
  }

  /** PNG with the chosen background drawn in. */
  download() {
    const c = this.canvas()!.nativeElement;
    const out = document.createElement('canvas');
    out.width = c.width;
    out.height = c.height;
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    const step = 32 * (window.devicePixelRatio || 1);
    ctx.strokeStyle = '#dbe3ee';
    ctx.fillStyle = '#c3cfdd';
    if (this.bg() === 'kareli' || this.bg() === 'cizgili') {
      ctx.beginPath();
      for (let y = step; y < out.height; y += step) (ctx.moveTo(0, y), ctx.lineTo(out.width, y));
      if (this.bg() === 'kareli') for (let x = step; x < out.width; x += step) (ctx.moveTo(x, 0), ctx.lineTo(x, out.height));
      ctx.stroke();
    } else if (this.bg() === 'nokta') {
      for (let y = step; y < out.height; y += step) for (let x = step; x < out.width; x += step) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
    ctx.drawImage(c, 0, 0);
    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = `beyaz-tahta-${this.page() + 1}.png`;
    a.click();
  }

  fullscreen() {
    toggleFullscreen(this.stage()?.nativeElement);
  }
}
