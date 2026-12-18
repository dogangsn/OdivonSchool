import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import type { AppUser } from '../../../models/user';
import { isStudent, roleLabel } from '../../../models/user';
import { NavGroup, buildAccountLinks, buildNav, homePath } from '../../../core/nav/nav-config';
import { NavIcon } from '../../../core/nav/nav-icons';
import { NotificationBell } from '../notification-bell/notification-bell';
import { A11yMenu } from '../a11y/a11y-panel';
import { Avatar } from '../avatar/avatar';

/**
 * Üst menü. Masaüstünde (≥1180px) özellikler gruplu açılır panellerde, daha dar ekranlarda
 * sağdan açılan bir çekmecede (arama + katlanır bölümler) gösterilir. Menü içeriği
 * core/nav/nav-config.ts dosyasından gelir.
 */
@Component({
  selector: 'app-site-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, NavIcon, NotificationBell, A11yMenu, Avatar],
  templateUrl: './site-header.html',
  styleUrl: './site-header.scss',
  host: {
    '(document:keydown.escape)': 'closeAll()',
    '(document:click)': 'onDocClick($event)',
  },
})
export class SiteHeader {
  private router = inject(Router);
  private host = inject(ElementRef<HTMLElement>);
  private doc = inject(DOCUMENT);

  user = input<AppUser | null>(null);
  guestRemaining = input(5);
  logout = output<void>();

  readonly adminUrl = environment.adminUrl;
  readonly roleLabel = roleLabel;

  groups = computed(() => buildNav(this.user()));
  accountLinks = computed(() => {
    const u = this.user();
    return u ? buildAccountLinks(u) : [];
  });
  home = computed(() => homePath(this.user()));
  /** Duyurular her role gider; öğrenciler ayrıca yeni soru ve öğretmen mesajlarını görür. */
  showBell = computed(() => !!this.user());
  showAvatar = computed(() => isStudent(this.user()));

  private url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** Masaüstünde açık olan grup paneli. */
  openGroup = signal<string | null>(null);
  accountOpen = signal(false);
  drawerOpen = signal(false);
  query = signal('');
  /** Çekmecede açık bölümler. */
  expanded = signal<ReadonlySet<string>>(new Set());

  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private hoverOpenedAt = 0;
  private canHover =
    typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;

  /** Etkin sayfanın bulunduğu grup (masaüstünde vurgulanır, çekmecede açık gelir). */
  activeGroupId = computed(() => {
    const path = (this.url() || '/').split(/[?#]/)[0];
    let best: { id: string; len: number } | null = null;
    for (const g of this.groups()) {
      const links = g.path ? [g.path] : (g.items ?? []).map((i) => i.path);
      for (const l of links) {
        if (l === '/' ? path === '/' : path === l || path.startsWith(l + '/')) {
          if (!best || l.length > best.len) best = { id: g.id, len: l.length };
        }
      }
    }
    return best?.id ?? null;
  });

  /** Çekmece araması: eşleşen grupları ve maddeleri döndürür. */
  drawerGroups = computed<NavGroup[]>(() => {
    const q = this.query().trim().toLocaleLowerCase('tr');
    if (!q) return this.groups();
    const hit = (s?: string) => !!s && s.toLocaleLowerCase('tr').includes(q);
    const out: NavGroup[] = [];
    for (const g of this.groups()) {
      if (g.path) {
        if (hit(g.label)) out.push(g);
        continue;
      }
      const items = (g.items ?? []).filter((i) => hit(i.label) || hit(i.desc) || hit(g.label));
      if (items.length) out.push({ ...g, items });
    }
    return out;
  });

  constructor() {
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.closeAll());

    // Çekmece açıkken sayfa kaymasın.
    effect(() => {
      const open = this.drawerOpen();
      this.doc.body.classList.toggle('nav-drawer-open', open);
    });
    inject(DestroyRef).onDestroy(() => this.doc.body.classList.remove('nav-drawer-open'));
  }

  // ---- Masaüstü açılır paneller ----
  toggleGroup(id: string, ev: Event) {
    ev.stopPropagation();
    this.accountOpen.set(false);
    // Fare üzerine gelince panel zaten açıldıysa, hemen ardından gelen tık onu kapatmasın.
    if (this.openGroup() === id && Date.now() - this.hoverOpenedAt < 400) return;
    this.openGroup.update((cur) => (cur === id ? null : id));
  }

  hoverOpen(id: string) {
    if (!this.canHover) return;
    this.cancelClose();
    this.accountOpen.set(false);
    if (this.openGroup() !== id) this.hoverOpenedAt = Date.now();
    this.openGroup.set(id);
  }

  hoverClose() {
    if (!this.canHover) return;
    this.cancelClose();
    this.closeTimer = setTimeout(() => this.openGroup.set(null), 180);
  }

  cancelClose() {
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.closeTimer = null;
  }

  /** Klavye: aşağı ok paneli açar ve ilk bağlantıya odaklanır. */
  onTriggerKey(id: string, ev: KeyboardEvent) {
    if (ev.key !== 'ArrowDown') return;
    ev.preventDefault();
    this.openGroup.set(id);
    setTimeout(() => {
      const first = this.host.nativeElement.querySelector(`#nav-panel-${id} a`) as HTMLElement | null;
      first?.focus();
    });
  }

  toggleAccount(ev: Event) {
    ev.stopPropagation();
    this.openGroup.set(null);
    this.accountOpen.update((v) => !v);
  }

  // ---- Çekmece ----
  openDrawer() {
    this.openGroup.set(null);
    this.accountOpen.set(false);
    this.query.set('');
    const active = this.activeGroupId();
    // İlk açılışta etkin grup ya da ilk grup açık gelsin.
    const firstGroup = this.groups().find((g) => !g.path)?.id;
    const start = active && this.groups().some((g) => g.id === active && !g.path) ? active : firstGroup;
    this.expanded.set(new Set(start ? [start] : []));
    this.drawerOpen.set(true);
  }

  closeDrawer() {
    this.drawerOpen.set(false);
  }

  toggleSection(id: string) {
    this.expanded.update((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  isExpanded(id: string): boolean {
    return !!this.query().trim() || this.expanded().has(id);
  }

  onQuery(ev: Event) {
    this.query.set((ev.target as HTMLInputElement).value);
  }

  closeAll() {
    this.cancelClose();
    this.openGroup.set(null);
    this.accountOpen.set(false);
    this.drawerOpen.set(false);
  }

  onDocClick(ev: MouseEvent) {
    if (!this.openGroup() && !this.accountOpen()) return;
    const header = this.host.nativeElement.querySelector('.site-header');
    if (header && !header.contains(ev.target as Node)) {
      this.openGroup.set(null);
      this.accountOpen.set(false);
    }
  }

  doLogout() {
    this.closeAll();
    this.logout.emit();
  }

  initial(u: AppUser): string {
    return (u.displayName || u.email || 'U').charAt(0).toUpperCase();
  }

  firstName(u: AppUser): string {
    const n = (u.displayName || '').trim();
    if (!n) return roleLabel(u.role);
    return n.split(/\s+/)[0];
  }
}
