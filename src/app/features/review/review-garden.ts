import { Component, ElementRef, OnDestroy, computed, effect, input, untracked, viewChild } from '@angular/core';
import { webglAvailable } from '../animations3d/stage';
import { GardenPlant, gardenState } from '../../games/review-garden';
import { ReviewCard } from '../../models/learning';
import type { ReviewGardenScene } from './review-garden3d';

/** Tekrar Bahçesi: the student's review cards as a 3D garden on /tekrar. */
@Component({
  selector: 'app-review-garden',
  template: `
    <section class="rg">
      <header>
        <h2>🌻 Tekrar Bahçem</h2>
        <p>
          Her yanlışın bir fidan olur. Doğru bildikçe büyür, 5. tekrarda çiçek açar.
          @if (state().thirsty) { Damlalı fidanlar bugün sulanmayı, yani tekrar edilmeyi bekliyor. }
        </p>
      </header>
      @if (webgl) {
        <div class="rg-stage" #host><canvas #cv aria-hidden="true"></canvas></div>
      }
      <div class="rg-stats">
        <span>🌱 {{ state().total }} fidan</span>
        <span class="thirsty">💧 {{ state().thirsty }} susamış</span>
        <span class="bloom">🌸 {{ state().blooming }} çiçekli fidan</span>
        @if (state().total > state().plants.length) { <small>Bahçede ilk {{ state().plants.length }} fidan görünüyor.</small> }
      </div>
    </section>
  `,
  styles: `
    .rg { background: #fff; border-radius: 20px; padding: 16px; box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08); margin: 16px 0; }
    .rg h2 { margin: 0 0 4px; font-size: 1.2rem; }
    .rg p { margin: 0; color: #475569; font-size: 0.92rem; }
    .rg-stage { height: 280px; border-radius: 16px; overflow: hidden; margin: 10px 0; background: #e0f2fe; }
    .rg-stage canvas { display: block; width: 100%; height: 100%; }
    .rg-stats { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 8px; }
    .rg-stats span { background: #f0fdf4; color: #166534; border-radius: 999px; padding: 4px 12px; font-weight: 600; font-size: 0.9rem; }
    .rg-stats .thirsty { background: #e0f2fe; color: #075985; }
    .rg-stats .bloom { background: #fdf2f8; color: #9d174d; }
    .rg-stats small { color: #64748b; }
  `,
})
export class ReviewGardenView implements OnDestroy {
  cards = input<ReviewCard[]>([]);
  now = input(Date.now());

  readonly webgl = webglAvailable();
  state = computed(() => gardenState(this.cards(), this.now()));
  private cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private host = viewChild<ElementRef<HTMLElement>>('host');
  private scene: ReviewGardenScene | null = null;
  private loading = false;
  private destroyed = false;

  constructor() {
    effect(() => {
      const plants = this.state().plants;
      const cv = this.cv()?.nativeElement;
      const host = this.host()?.nativeElement;
      if (!cv || !host) return;
      untracked(() => void this.apply(cv, host, plants));
    });
  }

  private async apply(cv: HTMLCanvasElement, host: HTMLElement, plants: GardenPlant[]) {
    if (!this.scene) {
      if (this.loading) return;
      this.loading = true;
      const { ReviewGardenScene } = await import('./review-garden3d');
      if (this.destroyed) return;
      this.scene = new ReviewGardenScene(cv, host).init();
      plants = this.state().plants;
    }
    this.scene.setPlants(plants);
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.scene?.dispose();
  }
}
