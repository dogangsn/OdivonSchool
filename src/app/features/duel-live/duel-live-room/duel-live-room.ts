import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom, of, switchMap, take, timeout } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { DuelConnection, DuelLiveService, duelErrorText } from '../../../core/services/duel-live';
import { FriendsService, Classmate } from '../../../core/services/friends';
import { GameProgressService } from '../../../core/services/game-progress';
import { LearningService } from '../../../core/services/learning';
import { Avatar } from '../../shared/avatar/avatar';
import { LIVE_SHAPES } from '../../live/live-host/live-host';
import { whatsappShareUrl } from '../../../core/duel';
import { quizStars } from '../../../games/scoring';
import { sfx } from '../../../games/sound';
import { GameMistake, GameReward } from '../../../games/game-models';
import { AnsweredPoolQuestion } from '../../../models/learning';
import { badgeById } from '../../../games/scoring';
import { DUEL_REACTIONS, RevealView, RoomPlayerView, normalizeRoomCode } from '../../../models/duel-live';

interface InviteTarget {
  uid: string;
  name: string;
  note: string;
}

/**
 * /duello/:code — canlı düello odası: lobi (kod, davet), soru, açıklama ve
 * sonuç. Hakem sunucudur; bu sayfa yalnız gösterir ve şıkkı yollar.
 */
@Component({
  selector: 'app-duel-live-room',
  imports: [RouterLink, NgTemplateOutlet, Avatar],
  templateUrl: './duel-live-room.html',
  styleUrl: './duel-live-room.scss',
})
export class DuelLiveRoom {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private auth = inject(AuthService);
  private duels = inject(DuelLiveService);
  private friendsSvc = inject(FriendsService);
  private progress = inject(GameProgressService);
  private learning = inject(LearningService);
  private destroyRef = inject(DestroyRef);

  readonly shapes = LIVE_SHAPES;
  readonly reactionsList = DUEL_REACTIONS;
  readonly code = normalizeRoomCode(this.route.snapshot.paramMap.get('code')) ?? '';
  readonly shareUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/duello/${this.code}`;

  conn: DuelConnection | null = this.code ? this.duels.connect(this.code) : null;
  room = computed(() => this.conn?.room() ?? null);
  status = computed(() => this.conn?.status() ?? 'closed');
  error = computed(() => this.conn?.error() ?? null);
  myUid = computed(() => this.conn?.uid() ?? null);
  mine = computed(() => this.conn?.mine() ?? null);
  quality = computed(() => this.conn?.quality() ?? 'good');
  floating = computed(() => this.conn?.reactions() ?? []);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  now = signal(Date.now());
  copied = signal(false);
  localError = signal<string | null>(null);

  isHost = computed(() => !!this.room() && this.room()!.hostUid === this.myUid());
  me = computed(() => this.room()?.players.find((p) => p.uid === this.myUid()) ?? null);
  amPlayer = computed(() => !!this.me());
  spectator = computed(() => this.isHost() && !this.room()?.config.hostPlays);
  players = computed(() => [...(this.room()?.players ?? [])].sort((a, b) => b.score - a.score));
  connectedCount = computed(() => this.room()?.players.filter((p) => p.connected).length ?? 0);

  // ---- zaman (sunucu saatiyle) ----
  serverNow = computed(() => {
    this.now();
    return this.conn?.serverNow() ?? Date.now();
  });
  countdown = computed(() => {
    const r = this.room();
    if (!r || r.phase !== 'question') return 0;
    return Math.max(0, Math.ceil((r.showAt - this.serverNow()) / 1000));
  });
  showing = computed(() => {
    const r = this.room();
    return !!r && r.phase === 'question' && this.serverNow() >= r.showAt;
  });
  timeLeft = computed(() => {
    const r = this.room();
    if (!r || r.phase !== 'question') return 0;
    return Math.max(0, Math.ceil((r.endsAt - Math.max(this.serverNow(), r.showAt)) / 1000));
  });
  timerPct = computed(() => {
    const r = this.room();
    return r ? Math.round((this.timeLeft() / r.config.secPerQ) * 100) : 0;
  });
  canAnswer = computed(() => this.showing() && this.amPlayer() && !this.mine() && !this.me()?.left && this.timeLeft() > 0);

  reveal = computed<RevealView | null>(() => this.room()?.reveal ?? null);
  winner = computed(() => {
    const rv = this.reveal();
    return rv?.winnerUid ? (this.room()?.players.find((p) => p.uid === rv.winnerUid) ?? null) : null;
  });
  myReveal = computed(() => this.reveal()?.answers.find((a) => a.uid === this.myUid()) ?? null);

  ranking = computed(() => this.room()?.ranking ?? []);
  myRank = computed(() => this.ranking().find((r) => r.uid === this.myUid()) ?? null);
  myBadges = computed(() => {
    const b = this.room()?.badges?.[this.myUid() ?? ''] ?? [];
    return b.map((id) => badgeById(id)).filter((x) => !!x);
  });
  reward = signal<GameReward | null>(null);

  // ---- davet ----
  private friends = toSignal(this.auth.appUser$.pipe(switchMap((u) => (u ? this.friendsSvc.friends(u.uid) : of([])))), {
    initialValue: [],
  });
  classmates = signal<Classmate[]>([]);
  inviteTargets = computed<InviteTarget[]>(() => {
    const inRoom = new Set(this.room()?.players.map((p) => p.uid) ?? []);
    const seen = new Set<string>();
    const out: InviteTarget[] = [];
    for (const f of this.friends()) {
      if (inRoom.has(f.uid) || seen.has(f.uid)) continue;
      seen.add(f.uid);
      out.push({ uid: f.uid, name: f.name, note: 'Arkadaş' });
    }
    for (const c of this.classmates()) {
      if (inRoom.has(c.uid) || seen.has(c.uid)) continue;
      seen.add(c.uid);
      out.push({ uid: c.uid, name: c.name, note: c.className });
    }
    return out;
  });
  invited = signal<Record<string, 'sending' | 'sent' | 'error'>>({});

  // ---- bitişte kaydedilecekler ----
  private recorded = new Set<string>();
  private learned: AnsweredPoolQuestion[] = [];
  private mistakes: GameMistake[] = [];
  private savedMatch: string | null = null;
  private lastPhaseKey = '';

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 100);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      this.conn?.close();
    });
    void this.friendsSvc.classmates().then((c) => this.classmates.set(c));

    // Açıklama geldiğinde: ses + öğrenme kaydı için cevabımı topla.
    effect(() => {
      const r = this.room();
      const rv = this.reveal();
      const uid = this.myUid();
      if (!r || !uid) return;
      const key = `${r.matchId}:${r.phase}:${r.qIndex}`;
      if (key === this.lastPhaseKey) return;
      this.lastPhaseKey = key;
      untracked(() => {
        if (r.phase === 'reveal' && rv && this.amPlayer()) this.collect(r.matchId, rv, r.question?.prompt ?? '', r.question?.options ?? []);
        if (r.phase === 'finished' && this.amPlayer()) void this.saveMatch();
        if (r.phase === 'lobby' && this.savedMatch && this.savedMatch !== r.matchId) this.resetMatch();
      });
    });
  }

  private resetMatch() {
    this.learned = [];
    this.mistakes = [];
    this.reward.set(null);
  }

  private collect(matchId: string, rv: RevealView, prompt: string, options: string[]) {
    const key = `${matchId}:${rv.index}`;
    if (this.recorded.has(key)) return;
    this.recorded.add(key);
    const mine = rv.answers.find((a) => a.uid === this.myUid());
    const right = !!mine?.correct;
    if (rv.winnerUid === this.myUid()) sfx.correct();
    else if (mine && !right) sfx.wrong();
    if (!right) {
      this.mistakes.push({ prompt, correctAnswer: options[rv.correctIndex] ?? '', given: mine ? (options[mine.choice] ?? null) : null });
    }
    const subject = this.room()?.config.subject ?? '';
    if (rv.questionId && rv.categoryId) {
      this.learned.push({
        questionId: rv.questionId,
        categoryId: rv.categoryId,
        subject,
        outcomeCode: rv.outcomeCode,
        correct: right,
        chosen: mine && rv.optionIds ? (rv.optionIds[mine.choice] ?? null) : null,
      });
    }
  }

  private async saveMatch() {
    const r = this.room();
    const user = this.user();
    const me = this.myRank();
    if (!r || !user || !me || this.savedMatch === r.matchId) return;
    this.savedMatch = r.matchId;
    sfx.finish();
    // Sunucunun verdiği rozetler profilime düşmeden XP yazılırsa rozet listesi eskisiyle ezilir.
    const want = r.badges?.[user.uid] ?? [];
    if (want.length) {
      await firstValueFrom(
        this.auth.appUser$.pipe(
          filter((u) => !!u && want.every((b) => (u.badges ?? []).includes(b))),
          take(1),
          timeout({ first: 4000, with: () => of(null) })
        )
      ).catch(() => null);
    }
    if (this.learned.length) void this.learning.record(user, this.learned, 'duello').catch(() => undefined);
    try {
      const total = r.total + (r.qIndex >= r.total ? 1 : 0);
      const reward = await this.progress.complete({
        gameType: 'quiz',
        gameKey: `duello-${r.matchId}`,
        title: `Düello · ${r.config.title}`,
        subject: r.config.subject,
        grade: r.config.grade,
        score: me.score,
        stars: quizStars(me.correct, Math.max(1, total)),
        correct: me.correct,
        total: Math.max(me.correct, total),
        durationMs: me.answeredMs,
        mistakes: this.mistakes,
      });
      this.reward.set(reward);
    } catch (err) {
      console.warn('[DuelLiveRoom] XP kaydedilemedi', err);
    }
  }

  // ---- eylemler ----
  choose(i: number) {
    const r = this.room();
    if (!r || !this.canAnswer()) return;
    this.conn?.send({ t: 'answer', q: r.qIndex, choice: i });
  }

  start() {
    this.conn?.send({ t: 'start' });
  }

  rematch() {
    this.conn?.send({ t: 'rematch' });
  }

  react(e: number) {
    this.conn?.send({ t: 'react', e });
  }

  kick(uid: string) {
    this.conn?.send({ t: 'kick', uid });
  }

  async leave() {
    this.conn?.send({ t: 'leave' });
    await this.router.navigate(['/duello']);
  }

  async invite(t: InviteTarget) {
    this.invited.update((m) => ({ ...m, [t.uid]: 'sending' }));
    try {
      await this.duels.invite(this.code, t.uid);
      this.invited.update((m) => ({ ...m, [t.uid]: 'sent' }));
    } catch (err) {
      this.invited.update((m) => ({ ...m, [t.uid]: 'error' }));
      this.localError.set(duelErrorText(err));
    }
  }

  async copyLink() {
    try {
      await navigator.clipboard.writeText(this.shareUrl);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      prompt('Linki kopyala:', this.shareUrl);
    }
  }

  whatsapp = computed(() => {
    const r = this.room();
    return whatsappShareUrl(`⚔️ Seni düelloya çağırıyorum: "${r?.config.title ?? ''}". Kod: ${this.code} → ${this.shareUrl}`);
  });

  // ---- görünüm yardımcıları ----
  playerState(p: RoomPlayerView): string {
    if (p.left) return 'ayrıldı';
    if (!p.connected) return 'bağlantı koptu…';
    const r = this.room();
    if (r?.phase === 'question' && this.showing()) return p.locked ? '🔒 kilitlendi' : p.answered ? '✓ cevapladı' : 'düşünüyor…';
    return '';
  }

  pointsOf(uid: string): number {
    return this.reveal()?.answers.find((a) => a.uid === uid)?.points ?? 0;
  }

  nameOf(uid: string | null): string {
    return this.room()?.players.find((p) => p.uid === uid)?.name ?? '';
  }

  seconds(ms: number | null): string {
    return ms == null ? '' : (ms / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  }

  medal(place: number): string {
    return ['🥇', '🥈', '🥉'][place - 1] ?? `${place}.`;
  }

  optionClass(i: number): Record<string, boolean> {
    const rv = this.reveal();
    const m = this.mine();
    return {
      right: !!rv && i === rv.correctIndex,
      dim: (!!rv && i !== rv.correctIndex) || (!!m && m.choice !== i),
      picked: !!m && m.choice === i,
      wrong: !!rv && !!this.myReveal() && this.myReveal()!.choice === i && i !== rv.correctIndex,
    };
  }
}
