import { Component, ElementRef, OnDestroy, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { Firestore, doc, updateDoc } from '@angular/fire/firestore';
import { AuthService } from '../../../core/services/auth';
import { isUnlocked } from '../../../core/avatar';
import { isUnlimited } from '../../../core/entitlements';
import { COSTUMES, COSTUME_STORAGE_KEY, CostumeDef, HEROES, HERO_STORAGE_KEY, HeroDef, costumeById, heroById } from '../../../games/adventure3d';
import {
  HOME_ITEMS,
  HomeItemDef,
  HomeItemId,
  XP_PER_HOME_STAR,
  canBuy,
  nextGoal,
  ownedItems,
  shownItems,
  starBalance,
} from '../../../games/hero-home';
import { badgeById } from '../../../games/scoring';
import { sfx } from '../../../games/sound';
import { webglAvailable } from '../../animations3d/stage';
import type { HeroHomeScene } from './hero-home3d';

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Remembering the choice is optional.
  }
}

/** /oyunlar/kahraman-evi — the hero's room, furnished with stars earned in games. */
@Component({
  selector: 'app-hero-home',
  imports: [RouterLink],
  templateUrl: './hero-home.html',
  styleUrl: './hero-home.scss',
})
export class HeroHome implements OnDestroy {
  private auth = inject(AuthService);
  private fs = inject(Firestore);
  private cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private host = viewChild<ElementRef<HTMLElement>>('host');

  readonly webgl = webglAvailable();
  readonly items = HOME_ITEMS;
  readonly xpPerStar = XP_PER_HOME_STAR;
  user = toSignal(this.auth.appUser$, { initialValue: null });
  pro = computed(() => isUnlimited(this.user()));
  /** Bought this session, shown before Firestore echoes it back. */
  private pending = signal<HomeItemId[]>([]);
  owned = computed(() => ownedItems([...(this.user()?.homeItems ?? []), ...this.pending()]));
  balance = computed(() => starBalance(this.user()?.xp, this.owned()));
  goal = computed(() => nextGoal(this.user()?.xp, this.owned()));
  shown = computed(() => shownItems(this.owned(), this.pro()));
  badges = computed(() => (this.user()?.badges ?? []).map((b) => badgeById(b)?.emoji).filter((e): e is string => !!e));

  hero = signal(heroById(stored(HERO_STORAGE_KEY)).id);
  costume = signal(costumeById(stored(COSTUME_STORAGE_KEY)).id);
  heroes = computed(() => HEROES.filter((h) => this.unlocked(h)));
  costumes = computed(() => COSTUMES.filter((c) => this.unlocked(c)));
  message = signal<string | null>(null);
  busy = signal<HomeItemId | null>(null);

  private scene: HeroHomeScene | null = null;
  private loading = false;
  private destroyed = false;
  private lastShown: HomeItemId[] = [];

  constructor() {
    effect(() => {
      const ids = this.shown();
      const badges = this.badges();
      const cv = this.cv()?.nativeElement;
      const host = this.host()?.nativeElement;
      if (!cv || !host) return;
      untracked(() => void this.apply(cv, host, ids, badges));
    });
    // A locked hero or costume (e.g. after signing out) falls back to a free one.
    effect(() => {
      if (!this.unlocked(heroById(this.hero()))) this.hero.set(HEROES[0].id);
      if (!this.unlocked(costumeById(this.costume()))) this.costume.set('yok');
    });
  }

  private unlocked(item: HeroDef | CostumeDef) {
    return isUnlocked({ id: item.id, label: '', level: item.level, premium: item.premium }, this.user());
  }

  private async apply(cv: HTMLCanvasElement, host: HTMLElement, ids: HomeItemId[], badges: string[]) {
    if (!this.scene) {
      if (this.loading) return;
      this.loading = true;
      const { HeroHomeScene } = await import('./hero-home3d');
      if (this.destroyed) return;
      this.scene = new HeroHomeScene(cv, host, this.hero(), this.costume()).init();
      ids = this.shown();
      badges = this.badges();
      this.scene.setItems(ids);
      this.lastShown = ids;
      this.scene.setBadges(badges);
      return;
    }
    const added = ids.some((id) => !this.lastShown.includes(id));
    this.scene.setItems(ids, added && this.lastShown.length > 0);
    this.lastShown = ids;
    this.scene.setBadges(badges);
  }

  status(item: HomeItemDef): 'owned' | 'buy' | 'premium' | 'stars' {
    if (this.shown().includes(item.id)) return 'owned';
    const c = canBuy(item, this.user()?.xp, this.owned(), this.pro());
    return c.ok ? 'buy' : c.reason === 'owned' ? 'owned' : c.reason;
  }

  missing(item: HomeItemDef): number {
    return Math.max(0, item.cost - this.balance());
  }

  async buy(item: HomeItemDef) {
    const u = this.user();
    if (!u || this.busy()) return;
    const check = canBuy(item, u.xp, this.owned(), this.pro());
    if (!check.ok) {
      this.message.set(check.reason === 'stars' ? `${check.missing} yıldız daha topla, sonra alabilirsin.` : 'Bu eşya Pro ile açılır.');
      return;
    }
    this.busy.set(item.id);
    const next = [...this.owned(), item.id];
    this.pending.set(next);
    try {
      await updateDoc(doc(this.fs, 'users', u.uid), { homeItems: next });
      sfx.finish();
      this.message.set(`${item.emoji} ${item.label} odana yerleşti!`);
    } catch {
      this.pending.set([]);
      this.message.set('Kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene.');
    } finally {
      this.busy.set(null);
    }
  }

  pickHero(h: HeroDef) {
    this.hero.set(h.id);
    store(HERO_STORAGE_KEY, h.id);
    this.scene?.setHero(h.id, this.costume());
  }

  pickCostume(c: CostumeDef) {
    this.costume.set(c.id);
    store(COSTUME_STORAGE_KEY, c.id);
    this.scene?.setHero(this.hero(), c.id);
  }

  cheer() {
    this.scene?.cheer();
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.scene?.dispose();
  }
}
