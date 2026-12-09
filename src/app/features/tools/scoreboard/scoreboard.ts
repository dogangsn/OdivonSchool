import { Component, ElementRef, computed, effect, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toggleFullscreen } from '../tool-fullscreen';
import { sfx } from '../../../games/sound';

const KEY = 'odivon_scoreboard';
const COLORS = ['#6366f1', '#ec4899', '#10b981', '#f59e0b', '#0ea5e9', '#ef4444', '#8b5cf6', '#14b8a6'];
const NAMES = ['Kartallar', 'Yıldızlar', 'Roketler', 'Kaşifler', 'Şimşekler', 'Aslanlar', 'Bilgeler', 'Martılar'];

interface Team {
  name: string;
  score: number;
}

/** Puan tablosu: takımlar arası yarışmalar ve sınıf içi oyunlar için skor. */
@Component({
  selector: 'app-scoreboard',
  imports: [RouterLink],
  template: `
    <div class="tool-page container wide animate-fade-in">
      <div class="tool-topbar">
        <a routerLink="/araclar" class="tool-back">← Araçlar</a>
        <h1>🏆 Puan Tablosu</h1>
        <button type="button" class="btn sm outline" (click)="editing.set(!editing())">✏️ {{ editing() ? 'Bitti' : 'Takımları düzenle' }}</button>
        <button type="button" class="btn sm outline" (click)="fullscreen()">⛶ Tam ekran</button>
      </div>

      @if (editing()) {
        <div class="card tool-box sb-edit">
          <div class="sb-edit-row">
            <span class="tool-muted">Takım sayısı:</span>
            @for (n of [2, 3, 4, 5, 6, 7, 8]; track n) {
              <button type="button" class="chip" [class.active]="teams().length === n" (click)="setCount(n)">{{ n }}</button>
            }
          </div>
          <div class="sb-names">
            @for (t of teams(); track $index; let i = $index) {
              <label><span class="dot" [style.background]="color(i)"></span><input [value]="t.name" maxlength="24" (input)="rename(i, $any($event.target).value)" /></label>
            }
          </div>
          <div class="sb-edit-row">
            <span class="tool-muted">Butonlardaki puan:</span>
            @for (s of [1, 5, 10]; track s) {
              <button type="button" class="chip" [class.active]="step() === s" (click)="step.set(s)">{{ s }}</button>
            }
            <button type="button" class="btn sm ghost" (click)="resetScores()">Puanları sıfırla</button>
          </div>
        </div>
      }

      <div class="tool-stage sb-stage" #stage>
        <div class="sb-grid" [style.--cols]="teams().length > 4 ? Math.ceil(teams().length / 2) : teams().length">
          @for (t of teams(); track $index; let i = $index) {
            <div class="sb-team" [style.--c]="color(i)" [class.lead]="leader() === i">
              <div class="sb-name">@if (leader() === i) { 👑 } {{ t.name }}</div>
              <div class="sb-score" [class.bump]="bumped() === i">{{ t.score }}</div>
              <div class="sb-btns">
                <button type="button" (click)="add(i, -step())" [attr.aria-label]="t.name + ' puan azalt'">−{{ step() }}</button>
                <button type="button" class="plus" (click)="add(i, step())" [attr.aria-label]="t.name + ' puan ekle'">+{{ step() }}</button>
              </div>
            </div>
          }
        </div>
        <small class="tool-muted">Puan tablosu bu cihazda saklanır; sayfayı kapatsanız da kalır.</small>
      </div>
    </div>
  `,
  styles: `
    .sb-stage { justify-content: flex-start; }
    .sb-grid { width: 100%; display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: 16px; }
    .sb-team { border-radius: 22px; padding: 18px 14px; background: color-mix(in srgb, var(--c) 10%, #fff); border: 3px solid var(--c); display: flex; flex-direction: column; align-items: center; gap: 10px; transition: transform 0.2s; }
    .sb-team.lead { transform: translateY(-4px); box-shadow: 0 14px 30px color-mix(in srgb, var(--c) 35%, transparent); }
    .sb-name { font-weight: 800; font-size: clamp(1rem, 1.8vw, 1.5rem); color: var(--c); text-align: center; }
    .sb-score { font-size: clamp(3rem, 8vw, 6.5rem); font-weight: 900; line-height: 1; color: #0f172a; }
    .sb-score.bump { animation: sb-bump 0.35s; }
    @keyframes sb-bump { 50% { transform: scale(1.18); } }
    .sb-btns { display: flex; gap: 8px; width: 100%; }
    .sb-btns button { flex: 1; padding: 12px 0; border-radius: 14px; border: 2px solid var(--c); background: #fff; color: var(--c); font: inherit; font-weight: 800; font-size: 1.2rem; cursor: pointer; }
    .sb-btns button.plus { background: var(--c); color: #fff; }
    .sb-edit { margin-bottom: 14px; }
    .sb-edit-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .sb-names { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
    .sb-names label { display: flex; align-items: center; gap: 8px; }
    .sb-names input { flex: 1; }
    .dot { width: 14px; height: 14px; border-radius: 50%; flex-shrink: 0; }
    .tool-stage:fullscreen .sb-score { font-size: min(14vh, 9vw); }
    @media (max-width: 700px) { .sb-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  `,
})
export class Scoreboard {
  readonly Math = Math;
  stage = viewChild<ElementRef<HTMLElement>>('stage');
  teams = signal<Team[]>(this.load());
  step = signal(1);
  editing = signal(false);
  bumped = signal<number | null>(null);

  leader = computed(() => {
    const t = this.teams();
    const top = Math.max(...t.map((x) => x.score));
    const leaders = t.filter((x) => x.score === top);
    return top > 0 && leaders.length === 1 ? t.indexOf(leaders[0]) : -1;
  });

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.teams()));
      } catch {
        /* private mode */
      }
    });
  }

  private load(): Team[] {
    try {
      const t = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (Array.isArray(t) && t.length >= 2 && t.length <= 8) {
        return t.map((x, i) => ({ name: String(x?.name ?? NAMES[i]).slice(0, 24), score: Number(x?.score) || 0 }));
      }
    } catch {
      /* ignore */
    }
    return NAMES.slice(0, 2).map((name) => ({ name, score: 0 }));
  }

  color(i: number) {
    return COLORS[i % COLORS.length];
  }

  setCount(n: number) {
    const t = this.teams();
    this.teams.set(Array.from({ length: n }, (_, i) => t[i] ?? { name: NAMES[i], score: 0 }));
  }

  rename(i: number, name: string) {
    this.teams.update((t) => t.map((x, j) => (j === i ? { ...x, name: name.slice(0, 24) } : x)));
  }

  add(i: number, delta: number) {
    this.teams.update((t) => t.map((x, j) => (j === i ? { ...x, score: x.score + delta } : x)));
    if (delta > 0) sfx.correct();
    else sfx.flip();
    this.bumped.set(null);
    setTimeout(() => this.bumped.set(i));
  }

  resetScores() {
    this.teams.update((t) => t.map((x) => ({ ...x, score: 0 })));
  }

  fullscreen() {
    toggleFullscreen(this.stage()?.nativeElement);
  }
}
