import { Component, ElementRef, OnDestroy, computed, effect, input, untracked, viewChild } from '@angular/core';
import { XP_PER_FLOOR, classTower } from '../../../games/class-race';
import { webglAvailable } from '../../animations3d/stage';
import type { ClassTowerScene } from './class-tower3d';

/** Sınıf Kulesi: this week's league XP of a class as a growing 3D tower. */
@Component({
  selector: 'app-class-tower',
  template: `
    <section class="ct" #wrap>
      <header class="ct-head">
        <div>
          <h3>🏙️ Sınıf Kulesi</h3>
          <p>Sınıfın bu hafta kazandığı her {{ perFloor }} XP kuleye bir kat ekler. Hedefe birlikte ulaşın!</p>
        </div>
        <button type="button" class="ct-full" (click)="fullscreen()" title="Tahtada tam ekran göster">⛶</button>
      </header>
      @if (webgl) {
        <div class="ct-stage" #host><canvas #cv aria-hidden="true"></canvas></div>
      }
      <div class="ct-bar" role="progressbar" [attr.aria-valuenow]="state().floors" [attr.aria-valuemax]="state().goal">
        <div [style.width.%]="state().pct"></div>
      </div>
      <p class="ct-meta">
        <strong>{{ state().floors }} / {{ state().goal }} kat</strong> · {{ state().xp }} XP
        @if (state().reached) { · 🎉 Haftalık hedefe ulaştınız! }
      </p>
      @if (state().top.length) {
        <p class="ct-top">En çok kat çıkanlar: @for (t of state().top; track t.name; let i = $index) { <span>{{ ['🥇', '🥈', '🥉'][i] }} {{ t.name }}</span> }</p>
      }
    </section>
  `,
  styles: `
    .ct { background: #fff; border-radius: 20px; padding: 16px; box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08); margin: 12px 0; }
    .ct:fullscreen { display: flex; flex-direction: column; padding: 24px; }
    .ct:fullscreen .ct-stage { flex: 1; height: auto; }
    .ct-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
    .ct-head h3 { margin: 0 0 2px; }
    .ct-head p { margin: 0; color: #475569; font-size: 0.92rem; }
    .ct-full { border: 0; background: #eef2ff; color: #4338ca; border-radius: 10px; width: 38px; height: 38px; font-size: 1.1rem; cursor: pointer; flex: none; }
    .ct-stage { height: 300px; border-radius: 16px; overflow: hidden; margin: 10px 0; background: #dbeafe; }
    .ct-stage canvas { display: block; width: 100%; height: 100%; }
    .ct-bar { height: 12px; border-radius: 999px; background: #e2e8f0; overflow: hidden; margin-top: 8px; }
    .ct-bar div { height: 100%; background: linear-gradient(90deg, #f97316, #22c55e); border-radius: 999px; transition: width 0.5s; }
    .ct-meta { margin: 8px 0 0; }
    .ct-top { margin: 4px 0 0; color: #475569; display: flex; flex-wrap: wrap; gap: 10px; }
  `,
})
export class ClassTowerView implements OnDestroy {
  entries = input<{ displayName: string; xp: number }[]>([]);
  memberCount = input(0);

  readonly webgl = webglAvailable();
  readonly perFloor = XP_PER_FLOOR;
  state = computed(() => classTower(this.entries(), this.memberCount()));
  private cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private host = viewChild<ElementRef<HTMLElement>>('host');
  private wrap = viewChild<ElementRef<HTMLElement>>('wrap');
  private scene: ClassTowerScene | null = null;
  private loading = false;
  private destroyed = false;

  constructor() {
    effect(() => {
      const st = this.state();
      const cv = this.cv()?.nativeElement;
      const host = this.host()?.nativeElement;
      if (!cv || !host) return;
      untracked(() => void this.apply(cv, host, st.floors, st.goal));
    });
  }

  private async apply(cv: HTMLCanvasElement, host: HTMLElement, floors: number, goal: number) {
    if (!this.scene) {
      if (this.loading) return;
      this.loading = true;
      const { ClassTowerScene } = await import('./class-tower3d');
      if (this.destroyed) return;
      this.scene = new ClassTowerScene(cv, host).init();
      const st = this.state();
      floors = st.floors;
      goal = st.goal;
    }
    this.scene.setState(floors, goal);
  }

  fullscreen() {
    void this.wrap()?.nativeElement.requestFullscreen?.().catch(() => undefined);
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.scene?.dispose();
  }
}
