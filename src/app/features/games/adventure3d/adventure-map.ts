import { Component, ElementRef, OnDestroy, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../core/services/auth';
import { GAMES_MAX_GRADE } from '../../../models/user';
import {
  BEST_STARS_KEY,
  COSTUME_STORAGE_KEY,
  CostumeId,
  HERO_STORAGE_KEY,
  HeroId,
  MapRegion,
  costumeById,
  heroById,
  mapRegions,
  parseBestStars,
} from '../../../games/adventure3d';
import { webglAvailable } from '../../animations3d/stage';
import type { IslandMap } from './island-map3d';

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** /oyunlar/macera-adasi — every 3B Macera world on one island. */
@Component({
  selector: 'app-adventure-map',
  imports: [RouterLink],
  templateUrl: './adventure-map.html',
  styleUrl: './adventure-map.scss',
})
export class AdventureMap implements OnDestroy {
  private auth = inject(AuthService);
  private router = inject(Router);
  private canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private hostRef = viewChild<ElementRef<HTMLElement>>('host');

  readonly webgl = webglAvailable();
  readonly grades = Array.from({ length: GAMES_MAX_GRADE }, (_, i) => i + 1);
  private user = toSignal(this.auth.appUser$, { initialValue: null });
  grade = signal(3);
  private gradeTouched = false;
  private best = parseBestStars(stored(BEST_STARS_KEY));
  private openAll = computed(() => ['teacher', 'admin'].includes(this.user()?.role ?? ''));
  regions = computed(() => mapRegions(this.grade(), this.best, this.openAll()));
  totalStars = computed(() => this.regions().reduce((n, r) => n + r.stars, 0));
  loading = signal(true);
  hint = signal('Açık bir bölgeye dokun, macera başlasın!');

  private map: IslandMap | null = null;
  private destroyed = false;
  private building = 0;

  constructor() {
    effect(() => {
      const g = this.user()?.grade;
      if (!this.gradeTouched && g && g >= 1 && g <= GAMES_MAX_GRADE) this.grade.set(g);
    });
    effect(() => {
      const regions = this.regions();
      const cv = this.canvasRef()?.nativeElement;
      const host = this.hostRef()?.nativeElement;
      if (cv && host && this.webgl) untracked(() => void this.build(cv, host, regions));
    });
  }

  pickGrade(g: number) {
    this.gradeTouched = true;
    this.grade.set(g);
  }

  private async build(cv: HTMLCanvasElement, host: HTMLElement, regions: MapRegion[]) {
    const ticket = ++this.building;
    this.loading.set(true);
    const { IslandMap } = await import('./island-map3d');
    if (this.destroyed || ticket !== this.building) return;
    this.map?.dispose();
    const hero = heroById((stored(HERO_STORAGE_KEY) ?? 'odi') as HeroId).id;
    const costume = costumeById((stored(COSTUME_STORAGE_KEY) ?? 'yok') as CostumeId).id;
    this.map = new IslandMap(cv, host, hero, costume, regions).init();
    this.loading.set(false);
  }

  onCanvasClick(ev: MouseEvent) {
    const id = this.map?.pick(ev);
    const r = id ? this.regions().find((x) => x.id === id) : undefined;
    if (r) this.open(r);
  }

  open(r: MapRegion) {
    if (!r.unlocked) {
      const i = this.regions().indexOf(r);
      const prev = this.regions()[i - 1];
      this.hint.set(prev ? `${r.title} için önce ${prev.title} oyununda en az 1 yıldız kazan.` : 'Bu bölge henüz kilitli.');
      this.map?.burst(r.id);
      return;
    }
    void this.router.navigate(['/oyun/macera', r.id, r.setId]);
  }

  starText(n: number) {
    return '★'.repeat(n) + '☆'.repeat(3 - n);
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.map?.dispose();
  }
}
