import { MINIK_ACTIVITIES, MinikActivity, emptyProgress, weeklySummary } from '../../core/minik';
import { localDay } from '../../games/scoring';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, of, switchMap } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { ChildData, ParentService } from '../../core/services/parent';
import { FirestoreService } from '../../core/services/firestore';
import { ChildLink } from '../../models/parent';
import { isParent } from '../../models/user';
import { hasPremium } from '../../models/subscription';
import { WeekSummary, parentTips, weakestOutcomes, weekSummary } from '../../core/parent-summary';
import { dueCards, outcomeKey } from '../../core/learning';
import type { ReviewCard } from '../../models/learning';
import { levelForXp } from '../../games/scoring';
import { ChildSchool } from './child-school/child-school';
import { ChildFriends } from './child-friends/child-friends';
import { DenemeSummaryRow, denemeSummaries } from '../../core/deneme';

const DAY_LABELS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

interface ChildView {
  link: ChildLink;
  loading: boolean;
  error: string | null;
  data: ChildData | null;
  week: WeekSummary | null;
  premium: boolean;
  level: number;
  streak: number;
  due: number;
  weak: { code: string; text: string; pct: number; topic: string }[];
  tips: string[];
  minik: MinikView | null;
  denemeler: DenemeSummaryRow[];
}

interface MinikView {
  minutes: number;
  activeDays: number;
  stars: number;
  suggest: MinikActivity;
  acts: { a: MinikActivity; played: number; best: number }[];
}

/** /veli — veli paneli: bağlı çocukların haftalık özeti. */
@Component({
  selector: 'app-parent-home',
  imports: [RouterLink, ChildSchool, ChildFriends],
  templateUrl: './parent-home.html',
  styleUrl: './parent-home.scss',
})
export class ParentHome {
  private auth = inject(AuthService);
  private parents = inject(ParentService);
  private firestoreSvc = inject(FirestoreService);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  isParent = computed(() => isParent(this.user()));
  links = toSignal(
    this.auth.appUser$.pipe(switchMap((u) => (u && isParent(u) ? this.parents.children(u.uid) : of([])))),
    { initialValue: [] as ChildLink[] }
  );
  views = signal<Record<string, ChildView>>({});
  children = computed(() =>
    this.links()
      .slice()
      .sort((a, b) => a.linkedAt - b.linkedAt)
      .map((l) => this.views()[l.childUid] ?? this.emptyView(l))
  );

  code = '';
  linking = signal(false);
  linkError = signal<string | null>(null);
  linkOk = signal<string | null>(null);

  readonly dayLabels = computed(() => {
    const today = new Date().getDay();
    return Array.from({ length: 7 }, (_, i) => DAY_LABELS[(today - 6 + i + 7) % 7]);
  });

  constructor() {
    effect(() => {
      for (const l of this.links()) {
        if (!this.views()[l.childUid]) void this.load(l);
      }
    });
  }

  private emptyView(link: ChildLink): ChildView {
    return { link, loading: true, error: null, data: null, week: null, premium: false, level: 1, streak: 0, due: 0, weak: [], tips: [], minik: null, denemeler: [] };
  }

  private setView(uid: string, v: ChildView) {
    this.views.update((all) => ({ ...all, [uid]: v }));
  }

  async load(link: ChildLink) {
    this.setView(link.childUid, this.emptyView(link));
    try {
      const data = await this.parents.childData(link.childUid);
      if (!data.user) {
        this.setView(link.childUid, {
          ...this.emptyView(link),
          loading: false,
          error: 'Bu hesaba artık erişim yok. Çocuğunuz bağlantıyı kaldırmış olabilir.',
        });
        return;
      }
      if (data.user.gradeLevel === 'okuloncesi') {
        const p = (await this.parents.childMinik(link.childUid)) ?? emptyProgress();
        const s = weeklySummary(p, localDay(new Date()));
        this.setView(link.childUid, {
          ...this.emptyView(link),
          loading: false,
          data,
          premium: hasPremium(data.user),
          minik: {
            ...s,
            stars: p.stars,
            acts: MINIK_ACTIVITIES.map((a) => ({ a, played: p.acts[a.id]?.played ?? 0, best: p.acts[a.id]?.best ?? 0 })),
          },
        });
        return;
      }
      const week = weekSummary(data.attempts, data.games);
      const stats = Object.values(data.outcomes?.outcomes ?? {});
      const weakStats = weakestOutcomes(stats, 5);
      const due = dueCards(data.cards, Date.now(), 999).length;
      const weak = await this.describeOutcomes(weakStats);
      this.setView(link.childUid, {
        link,
        loading: false,
        error: null,
        data,
        week,
        premium: hasPremium(data.user),
        level: levelForXp(data.user.xp ?? 0),
        streak: data.user.streakDays ?? 0,
        due,
        weak,
        tips: parentTips(week, weakStats, due, radarForParent(data.cards)),
        minik: null,
        denemeler: denemeSummaries(data.denemeler, Date.now()),
      });
    } catch (err) {
      console.error('[ParentHome] load failed:', err);
      this.setView(link.childUid, { ...this.emptyView(link), loading: false, error: 'Bilgiler yüklenemedi.' });
    }
  }

  /** Kazanım codes → plain text from the category's outcome list. */
  private async describeOutcomes(stats: { code: string; categoryId: string; correct: number; total: number }[]) {
    const cats = new Map<string, Awaited<ReturnType<typeof this.categoryOnce>>>();
    for (const s of stats) {
      if (!cats.has(s.categoryId)) cats.set(s.categoryId, await this.categoryOnce(s.categoryId));
    }
    return stats.map((s) => {
      const cat = cats.get(s.categoryId);
      const o = cat?.outcomes?.find((x) => outcomeKey(x.code) === outcomeKey(s.code));
      return {
        code: s.code,
        text: o?.text ?? s.code,
        topic: cat ? `${cat.subject} · ${cat.topic}` : '',
        pct: Math.round((s.correct / Math.max(1, s.total)) * 100),
      };
    });
  }

  private async categoryOnce(id: string) {
    try {
      return await firstValueFrom(this.firestoreSvc.categoryById(id));
    } catch {
      return undefined;
    }
  }

  async link() {
    const u = this.user();
    if (!u) return;
    this.linkError.set(null);
    this.linkOk.set(null);
    this.linking.set(true);
    try {
      const name = await this.parents.redeem(u, this.code);
      this.linkOk.set(`${name} hesabınıza bağlandı.`);
      this.code = '';
    } catch (err: any) {
      const msg = String(err?.message ?? '');
      this.linkError.set(
        msg.includes('permission') || msg.includes('insufficient')
          ? 'Kod doğrulanamadı. Kodun süresi dolmuş ya da hatalı olabilir.'
          : msg || 'Bağlanamadı, tekrar deneyin.'
      );
    } finally {
      this.linking.set(false);
    }
  }

  async unlink(c: ChildView) {
    const u = this.user();
    if (!u) return;
    if (!confirm(`${c.link.name} ile bağlantı kaldırılsın mı?`)) return;
    await this.parents.unlinkChild(u.uid, c.link.childUid);
    this.views.update((all) => {
      const { [c.link.childUid]: _, ...rest } = all;
      return rest;
    });
  }

  lastTests(c: ChildView) {
    return (c.data?.attempts ?? []).slice(0, 5);
  }

  newDenemeCount(c: ChildView): number {
    return c.denemeler.filter((d) => d.isNew).length;
  }

  scoreName(d: DenemeSummaryRow): string {
    return d.scoreKind === 'lgs' ? 'LGS puanı' : d.scoreKind === 'kpss' ? 'KPSS P3' : 'TYT puanı';
  }

  dateLabel(at: number): string {
    return new Date(at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
  }
}

/** Most frequent kök eksik and the "hâlâ anlamadım" count from the child's radar. */
function radarForParent(cards: ReviewCard[]): { notYet: number; root: string | null } {
  const roots = new Map<string, number>();
  let notYet = 0;
  for (const c of cards) {
    if (c.status === 'understood') continue;
    if (c.status === 'notYet') notYet++;
    if (c.rootText || c.root) roots.set(c.rootText || c.root!, (roots.get(c.rootText || c.root!) ?? 0) + 1);
  }
  const root = [...roots.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return { notYet, root };
}
