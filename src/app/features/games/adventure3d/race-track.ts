import { Component, ElementRef, OnDestroy, effect, input, untracked, viewChild } from '@angular/core';
import { Racer, raceLanes } from '../../../games/class-race';
import { webglAvailable } from '../../animations3d/stage';
import type { RaceTrack as RaceScene } from './race3d';

/** 3B yarış pisti for the düello and the canlı sınıf koşusu. Shows nothing without WebGL. */
@Component({
  selector: 'app-race-track',
  template: `
    @if (webgl) {
      <div class="rt" #host [style.height.px]="height()">
        <canvas #cv aria-hidden="true"></canvas>
      </div>
    }
  `,
  styles: `
    .rt { position: relative; width: 100%; border-radius: 20px; overflow: hidden; background: #bae6fd; box-shadow: 0 6px 20px rgba(15, 23, 42, 0.12); margin: 8px 0 14px; }
    .rt canvas { display: block; width: 100%; height: 100%; }
  `,
})
export class RaceTrackView implements OnDestroy {
  racers = input<Racer[]>([]);
  meId = input<string | null>(null);
  maxLanes = input(8);
  height = input(300);

  readonly webgl = webglAvailable();
  private cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private host = viewChild<ElementRef<HTMLElement>>('host');
  private scene: RaceScene | null = null;
  private loading = false;
  private destroyed = false;

  constructor() {
    effect(() => {
      const lanes = raceLanes(this.racers(), this.maxLanes(), this.meId());
      const cv = this.cv()?.nativeElement;
      const host = this.host()?.nativeElement;
      if (!cv || !host) return;
      untracked(() => void this.apply(cv, host, lanes));
    });
  }

  private pending: Racer[] = [];

  private async apply(cv: HTMLCanvasElement, host: HTMLElement, lanes: Racer[]) {
    this.pending = lanes;
    if (!this.scene) {
      if (this.loading) return;
      this.loading = true;
      const { RaceTrack } = await import('./race3d');
      if (this.destroyed) return;
      this.scene = new RaceTrack(cv, host, this.meId()).init();
    }
    this.scene.setRacers(this.pending);
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.scene?.dispose();
  }
}
