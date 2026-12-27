import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../core/services/auth';
import { TeneffusLobbyConnection, TeneffusSocketService } from '../../../core/services/teneffus-socket.service';
import {
  TENEFFUS_GAMES,
  type GradeBand,
  type TeneffusCategory,
  type TeneffusGameId,
  type TeneffusGameMeta,
} from '../../../models/teneffus/catalog';
import { normalizeTeneffusCode, type LobbyStats } from '../../../models/teneffus/protocol';

type FilterTab = 'all' | TeneffusCategory | 'classroom';

@Component({
  selector: 'app-teneffus-hub',
  imports: [FormsModule],
  templateUrl: './teneffus-hub.html',
  styleUrl: './teneffus-hub.scss',
})
export class TeneffusHub implements OnInit, OnDestroy {
  private auth = inject(AuthService);
  private teneffus = inject(TeneffusSocketService);
  private router = inject(Router);

  readonly allGames = TENEFFUS_GAMES;
  readonly appUser = toSignal(this.auth.appUser$, { initialValue: null });

  readonly filter = signal<FilterTab>('all');
  readonly gradeBand = signal<GradeBand>('genel');
  readonly joinCode = signal('');
  readonly guestName = signal('');
  readonly stats = signal<LobbyStats>({ totalOnline: 0, byGame: {}, requireAuth: false });
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  // Hızlı Eşleşme modal durumu (reaktif signal ile effect her zaman dinler!)
  readonly lobby = signal<TeneffusLobbyConnection | null>(null);
  readonly matchingGame = signal<TeneffusGameMeta | null>(null);
  readonly matchElapsedSec = signal(0);
  private elapsedTimer: ReturnType<typeof setInterval> | null = null;

  readonly lobbyError = computed(() => this.lobby()?.error() ?? null);
  readonly lobbyWaiting = computed(() => this.lobby()?.waitingCount() ?? 1);

  readonly filteredGames = computed(() => {
    const f = this.filter();
    if (f === 'all') return this.allGames;
    if (f === 'classroom') return this.allGames.filter((g) => g.classroomMode === 'full');
    return this.allGames.filter((g) => g.category === f);
  });

  readonly isGuest = computed(() => !this.appUser());
  readonly displayName = computed(
    () => this.appUser()?.displayName || this.guestName() || this.teneffus.guestProfile()?.name || 'Misafir Oyuncu',
  );

  constructor() {
    effect(() => {
      const conn = this.lobby();
      if (!conn) return;
      const m = conn.matchFound();
      if (m) {
        this.stopMatchTimer();
        this.matchingGame.set(null);
        void this.router.navigate(['/teneffus/oda', m.code]);
      }
    });
    effect(() => {
      const conn = this.lobby();
      const s = conn?.stats();
      if (s) this.stats.set(s);
    });
  }

  async ngOnInit(): Promise<void> {
    const stored = this.teneffus.guestProfile();
    if (stored) this.guestName.set(stored.name);
    try {
      const s = await this.teneffus.fetchStats();
      this.stats.set(s);
    } catch {}
  }

  ngOnDestroy(): void {
    this.stopMatchTimer();
    this.lobby()?.close();
  }

  waitingFor(id: TeneffusGameId): number {
    return this.stats().byGame[id]?.waiting ?? 0;
  }

  async saveGuestName(): Promise<void> {
    if (!this.isGuest()) return;
    this.error.set(null);
    try {
      const g = await this.teneffus.ensureGuest(this.guestName().trim());
      this.guestName.set(g.name);
    } catch (e: any) {
      this.error.set(e?.message || 'Takma ad güncellenemedi.');
    }
  }

  joinByCode(): void {
    const code = normalizeTeneffusCode(this.joinCode());
    if (code.length !== 6) {
      this.error.set('6 haneli oda kodunu gir.');
      return;
    }
    this.error.set(null);
    void this.router.navigate(['/teneffus/oda', code]);
  }

  async quickMatch(game: TeneffusGameMeta): Promise<void> {
    this.error.set(null);
    try {
      if (this.isGuest()) {
        const g = await this.teneffus.ensureGuest(this.guestName().trim() || undefined);
        this.guestName.set(g.name);
      }
      let conn = this.lobby();
      if (!conn || conn.status() === 'closed') {
        conn = this.teneffus.connectLobby();
        this.lobby.set(conn);
      }
      this.matchingGame.set(game);
      this.matchElapsedSec.set(0);
      this.stopMatchTimer();
      this.elapsedTimer = setInterval(() => this.matchElapsedSec.update((v) => v + 1), 1000);
      // joinQueue, welcome gelene kadar otomatik bekletir ve kimlik doğrulanır doğrulanmaz kuyruğa girer!
      conn.joinQueue(game.id, this.gradeBand());
    } catch (e: any) {
      this.matchingGame.set(null);
      this.error.set(e?.message || 'Eşleşme başlatılamadı.');
    }
  }

  cancelMatch(): void {
    this.lobby()?.leaveQueue();
    this.matchingGame.set(null);
    this.stopMatchTimer();
  }

  async playVsBot(game: TeneffusGameMeta): Promise<void> {
    this.cancelMatch();
    await this.createAndGo(game, { vsBot: true });
  }

  async createPrivate(game: TeneffusGameMeta): Promise<void> {
    await this.createAndGo(game, { classroomMode: false, hostPlays: true });
  }

  async createClassroom(game: TeneffusGameMeta): Promise<void> {
    await this.createAndGo(game, { classroomMode: true, hostPlays: false });
  }

  private async createAndGo(
    game: TeneffusGameMeta,
    opts: { classroomMode?: boolean; hostPlays?: boolean; vsBot?: boolean },
  ): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      if (this.isGuest()) {
        const g = await this.teneffus.ensureGuest(this.guestName().trim() || undefined);
        this.guestName.set(g.name);
      }
      const { code } = await this.teneffus.createRoom({
        gameId: game.id,
        gradeBand: this.gradeBand(),
        classroomMode: opts.classroomMode ?? false,
        hostPlays: opts.hostPlays ?? true,
        vsBot: opts.vsBot ?? false,
      });
      await this.router.navigate(['/teneffus/oda', code]);
    } catch (e: any) {
      this.error.set(e?.message || 'Oda kurulamadı.');
    } finally {
      this.busy.set(false);
    }
  }

  private stopMatchTimer(): void {
    if (this.elapsedTimer) clearInterval(this.elapsedTimer);
    this.elapsedTimer = null;
  }
}
