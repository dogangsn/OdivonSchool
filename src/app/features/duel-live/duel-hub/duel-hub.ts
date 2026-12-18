import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { FirestoreService } from '../../../core/services/firestore';
import { ClassroomService } from '../../../core/services/classroom';
import { DuelLiveService, duelErrorText } from '../../../core/services/duel-live';
import { FriendsService, LeagueRow, rankLeague } from '../../../core/services/friends';
import { Avatar } from '../../shared/avatar/avatar';
import { SPEED_PRESETS } from '../../../games/math-generator';
import { TestCategory, levelForGrade, EducationLevel } from '../../../models/test-category';
import { isStudent, isTeacher } from '../../../models/user';
import { isUnlimited } from '../../../core/entitlements';
import {
  DUEL_COUNTS,
  DUEL_SECONDS,
  DuelMode,
  DuelRoomConfig,
  DuelStats,
  FREE_DAILY_DUELS,
  MAX_STUDENT_ROOM,
  MAX_TEACHER_ROOM,
  istanbulDay,
  normalizeRoomCode,
} from '../../../models/duel-live';
import { Classroom } from '../../../models/classroom';

const MIX = '__mix__';

/** Konuların derslere göre gruplanmış hali. */
export function groupBySubject(cats: TestCategory[]): { subject: string; topics: TestCategory[] }[] {
  const map = new Map<string, TestCategory[]>();
  for (const c of cats) {
    const list = map.get(c.subject) ?? [];
    list.push(c);
    map.set(c.subject, list);
  }
  return [...map.entries()].map(([subject, topics]) => ({ subject, topics: topics.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) }));
}

/**
 * /duello — Düello 2.0 merkezi: oda kur (sınıf → ders → ünite ya da karışık),
 * kodla katıl, gelen davetler, son düellolar ve arkadaş ligi.
 */
@Component({
  selector: 'app-duel-hub',
  imports: [RouterLink, FormsModule, Avatar],
  templateUrl: './duel-hub.html',
  styleUrl: './duel-hub.scss',
})
export class DuelHub {
  private auth = inject(AuthService);
  private firestoreSvc = inject(FirestoreService);
  private classroomSvc = inject(ClassroomService);
  private duels = inject(DuelLiveService);
  private friendsSvc = inject(FriendsService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  readonly MIX = MIX;
  readonly counts = DUEL_COUNTS;
  readonly seconds = DUEL_SECONDS;
  readonly freeDaily = FREE_DAILY_DUELS;

  user = toSignal(this.auth.appUser$, { initialValue: null });
  teacher = computed(() => isTeacher(this.user()));
  student = computed(() => isStudent(this.user()));
  blocked = computed(() => {
    const u = this.user();
    if (!u) return null;
    if (u.role === 'parent') return 'Düello öğrenciler içindir. Çocuğunun düellolarını veli panelinden takip edebilirsin.';
    if (u.gradeLevel === 'okuloncesi') return 'Minik kademesinde düello yok; Minik etkinliklerine göz at.';
    return null;
  });

  // ---- öğretmen: sınıf için oda ----
  teacherClassList = toSignal(
    this.auth.appUser$.pipe(switchMap((u) => (u && isTeacher(u) ? this.classroomSvc.myClasses(u.uid) : of([] as Classroom[])))),
    { initialValue: [] as Classroom[] }
  );
  classId = signal<string | null>(this.route.snapshot.queryParamMap.get('sinif'));
  classroom = computed(() => this.teacherClassList().find((c) => c.id === this.classId()) ?? null);

  // ---- içerik seçimi ----
  pickedGrade = signal<number | null>(null);
  grade = computed(() => this.pickedGrade() ?? this.classroom()?.grade ?? this.user()?.grade ?? null);
  level = computed<EducationLevel>(() => {
    const u = this.user();
    const g = this.grade();
    if (this.pickedGrade() == null && !this.classroom() && u?.gradeLevel === 'kpss') return 'kpss';
    if (!g) return u?.gradeLevel && u.gradeLevel !== 'okuloncesi' ? u.gradeLevel : 'ilkokul';
    return levelForGrade(g);
  });
  gradeChoices = computed(() => {
    if (this.teacher()) return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const g = this.user()?.grade;
    if (!g) return [];
    return g > 1 ? [g, g - 1] : [g];
  });
  levelLabel = computed(() => (this.level() === 'kpss' ? 'KPSS' : this.grade() ? `${this.grade()}. Sınıf` : ''));

  private levelCategories = toSignal(
    toObservable(this.level).pipe(switchMap((lv) => this.firestoreSvc.categoriesByLevel(lv))),
    { initialValue: [] as TestCategory[] }
  );
  categories = computed(() => {
    const g = this.grade();
    return this.levelCategories().filter((c) => !g || !c.grades?.length || c.grades.includes(g));
  });
  subjects = computed(() => groupBySubject(this.categories()));
  speedPresets = computed(() => {
    const g = this.grade();
    return g && g <= 4 ? SPEED_PRESETS.filter((p) => p.grade <= g).reverse() : [];
  });

  subject = signal<string | null>(null);
  topic = signal<string | null>(null);
  speed = signal<string | null>(null);
  mode = signal<DuelMode>('kapis');
  count = signal<number>(10);
  secPerQ = signal<number>(20);
  maxPlayers = signal<number>(2);
  hostPlays = signal(true);

  topicsOfSubject = computed(() => this.subjects().find((s) => s.subject === this.subject())?.topics ?? []);
  playerChoices = computed(() => {
    const max = this.teacher() && !this.hostPlays() ? MAX_TEACHER_ROOM : MAX_STUDENT_ROOM;
    return this.teacher() && !this.hostPlays() ? [10, 20, 30, 40].filter((n) => n <= max) : Array.from({ length: max - 1 }, (_, i) => i + 2);
  });

  /** Seçimden sunucuya gidecek ayar. */
  config = computed<DuelRoomConfig | null>(() => {
    const base = {
      levelLabel: this.levelLabel(),
      grade: this.level() === 'kpss' ? null : this.grade(),
      mode: this.mode(),
      count: this.count(),
      secPerQ: this.secPerQ(),
      maxPlayers: this.maxPlayers(),
      hostPlays: this.teacher() ? this.hostPlays() : true,
      classId: this.teacher() ? this.classId() : null,
    };
    const sp = this.speed();
    if (sp) {
      const p = SPEED_PRESETS.find((x) => x.id === sp);
      return p ? { ...base, source: 'speed', refs: [p.id], title: `Hız Turu · ${p.title}`, subject: 'Matematik' } : null;
    }
    const subject = this.subject();
    if (!subject) return null;
    if (subject === MIX) {
      const cats = this.categories();
      return cats.length ? { ...base, source: 'pool', refs: cats.map((c) => c.id), title: 'Karışık · tüm dersler', subject: 'Karışık' } : null;
    }
    const topic = this.topic();
    if (!topic) return null;
    if (topic === MIX) {
      const list = this.topicsOfSubject();
      return list.length ? { ...base, source: 'pool', refs: list.map((c) => c.id), title: `${subject} · karışık`, subject } : null;
    }
    const cat = this.categories().find((c) => c.id === topic);
    return cat ? { ...base, source: 'pool', refs: [cat.id], title: `${cat.subject} · ${cat.topic}`, subject: cat.subject } : null;
  });

  busy = signal(false);
  error = signal<string | null>(null);
  joinCode = signal('');
  joinError = signal<string | null>(null);

  // ---- davetler, geçmiş, lig ----
  invites = toSignal(this.auth.appUser$.pipe(switchMap((u) => (u ? this.friendsSvc.invites(u.uid) : of([])))), { initialValue: [] });
  liveInvites = computed(() => this.invites().filter((i) => i.expiresAt > Date.now()));
  history = toSignal(this.auth.appUser$.pipe(switchMap((u) => (u ? this.friendsSvc.history(u.uid, 10) : of([])))), { initialValue: [] });
  private friendsList = toSignal(this.auth.appUser$.pipe(switchMap((u) => (u ? this.friendsSvc.friends(u.uid) : of([])))), {
    initialValue: [],
  });
  requests = toSignal(this.auth.appUser$.pipe(switchMap((u) => (u ? this.friendsSvc.incoming(u.uid) : of([])))), { initialValue: [] });
  friendCount = computed(() => this.friendsList().length);
  league = signal<LeagueRow[]>([]);
  myStats = signal<DuelStats | null>(null);
  dailyLeft = computed(() => {
    const u = this.user();
    if (!u || isUnlimited(u) || this.teacher()) return null;
    const s = this.myStats();
    const used = s && s.day === istanbulDay(Date.now()) ? s.dayPlayed : 0;
    return Math.max(0, FREE_DAILY_DUELS - used);
  });

  constructor() {
    // Arkadaş ligi: arkadaşlarımın ve benim bu haftaki galibiyetlerim.
    effect(() => {
      const u = this.user();
      const friends = this.friendsList();
      if (!u) return;
      void this.friendsSvc.stats([u.uid, ...friends.map((f) => f.uid)]).then((stats) => {
        this.myStats.set(stats.find((s) => s.uid === u.uid) ?? null);
        this.league.set(rankLeague(stats, u.uid).slice(0, 10));
      });
    });
    // Öğretmen sınıf için kuruyorsa: varsayılan kalabalık oda, Herkes Cevaplar.
    effect(() => {
      if (this.teacher() && this.classId()) {
        this.hostPlays.set(false);
        this.mode.set('herkes');
        this.maxPlayers.set(40);
      }
    });
    const pre = normalizeRoomCode(this.route.snapshot.queryParamMap.get('kod'));
    if (pre) this.joinCode.set(pre);
  }

  pickGrade(g: number) {
    this.pickedGrade.set(g);
    this.subject.set(null);
    this.topic.set(null);
    this.speed.set(null);
  }

  pickSubject(s: string) {
    this.subject.set(s);
    this.topic.set(null);
    this.speed.set(null);
  }

  pickSpeed(id: string) {
    this.speed.set(id);
    this.subject.set(null);
    this.topic.set(null);
  }

  setHostPlays(v: boolean) {
    this.hostPlays.set(v);
    this.maxPlayers.set(v ? 2 : 30);
    this.mode.set(v ? 'kapis' : 'herkes');
  }

  async create() {
    const cfg = this.config();
    if (!cfg || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const { code } = await this.duels.create(cfg);
      await this.router.navigate(['/duello', code]);
    } catch (err) {
      this.error.set(duelErrorText(err));
    } finally {
      this.busy.set(false);
    }
  }

  join() {
    const code = normalizeRoomCode(this.joinCode());
    if (!code) {
      this.joinError.set('Kod 6 karakter olmalı (ör. K7M4PX).');
      return;
    }
    this.joinError.set(null);
    void this.router.navigate(['/duello', code]);
  }

  async acceptInvite(code: string, id: string) {
    const u = this.user();
    if (u) void this.friendsSvc.dismissInvite(u.uid, id);
    await this.router.navigate(['/duello', code]);
  }

  dismiss(id: string) {
    const u = this.user();
    if (u) void this.friendsSvc.dismissInvite(u.uid, id);
  }

  outcomeText(o: string): string {
    return o === 'win' ? '🏆 Kazandın' : o === 'draw' ? '🤝 Berabere' : '💪 Kaybettin';
  }

  rivals(h: { players: { uid: string; name: string }[] }): string {
    const me = this.user()?.uid;
    return h.players.filter((p) => p.uid !== me).map((p) => p.name).join(', ') || '—';
  }
}

