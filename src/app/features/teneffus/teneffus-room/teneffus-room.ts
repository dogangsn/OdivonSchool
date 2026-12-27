import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TeneffusRoomConnection, TeneffusSocketService } from '../../../core/services/teneffus-socket.service';
import { getTeneffusGame } from '../../../models/teneffus/catalog';
import { normalizeTeneffusCode, TENEFFUS_REACTIONS } from '../../../models/teneffus/protocol';
import { XoxBoard } from '../games/xox-board';
import { SosBoard } from '../games/sos-board';
import { BattleshipBoard } from '../games/battleship-board';
import { IsimSehirBoard } from '../games/isim-sehir-board';
import { TabuBoard } from '../games/tabu-board';
import { Connect4Board } from '../games/connect4-board';
import { HangmanBoard } from '../games/hangman-board';
import { WordChainBoard } from '../games/word-chain-board';
import { RpsBoard } from '../games/rps-board';
import { MemoryVsBoard } from '../games/memory-vs-board';
import { DrawGuessBoard } from '../games/draw-guess-board';
import { MangalaBoard } from '../games/mangala-board';
import { DotsBoxesBoard } from '../games/dots-boxes-board';
import { MastermindBoard } from '../games/mastermind-board';
import { ReversiBoard } from '../games/reversi-board';
import { WordleVsBoard } from '../games/wordle-vs-board';
import { BoggleBoard } from '../games/boggle-board';
import { AnagramBoard } from '../games/anagram-board';
import { CodenamesBoard } from '../games/codenames-board';
import { SpyfallBoard } from '../games/spyfall-board';
import { TurkeyMapBoard } from '../games/turkey-map-board';
import { TriviaTfBoard } from '../games/trivia-tf-board';
import { ReactionBoard } from '../games/reaction-board';
import { StroopBoard } from '../games/stroop-board';
import { TargetNumBoard } from '../games/target-num-board';

@Component({
  selector: 'app-teneffus-room',
  imports: [
    RouterLink,
    XoxBoard,
    SosBoard,
    BattleshipBoard,
    IsimSehirBoard,
    TabuBoard,
    Connect4Board,
    HangmanBoard,
    WordChainBoard,
    RpsBoard,
    MemoryVsBoard,
    DrawGuessBoard,
    MangalaBoard,
    DotsBoxesBoard,
    MastermindBoard,
    ReversiBoard,
    WordleVsBoard,
    BoggleBoard,
    AnagramBoard,
    CodenamesBoard,
    SpyfallBoard,
    TurkeyMapBoard,
    TriviaTfBoard,
    ReactionBoard,
    StroopBoard,
    TargetNumBoard,
  ],
  templateUrl: './teneffus-room.html',
  styleUrl: './teneffus-room.scss',
})
export class TeneffusRoomPage implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private teneffus = inject(TeneffusSocketService);

  readonly reactionsList = TENEFFUS_REACTIONS;
  readonly code = signal('');
  readonly copied = signal(false);
  readonly nowMs = signal(Date.now());

  conn: TeneffusRoomConnection | null = null;
  private clockTimer: ReturnType<typeof setInterval> | null = null;

  readonly room = computed(() => this.conn?.room() ?? null);
  readonly gameMeta = computed(() => {
    const r = this.room();
    return r ? getTeneffusGame(r.gameId) : null;
  });
  readonly myUid = computed(() => this.conn?.myUid() ?? null);
  readonly isHost = computed(() => this.conn?.isHost() ?? false);
  readonly isBoard = computed(() => this.conn?.isBoard() ?? false);
  readonly linkStatus = computed(() => this.conn?.status() ?? 'connecting');
  readonly error = computed(() => this.conn?.error() ?? null);
  readonly lastEvent = computed(() => this.conn?.lastEvent() ?? null);
  readonly floatingReactions = computed(() => this.conn?.reactions() ?? []);

  readonly secondsLeft = computed(() => {
    const d = this.room()?.deadlineAt;
    if (!d || !this.conn) return null;
    const rem = Math.ceil((d - (this.nowMs() + this.conn.clockOffset())) / 1000);
    return Math.max(0, rem);
  });

  readonly activePlayers = computed(() => (this.room()?.players ?? []).filter((p) => !p.left));
  readonly myPlayer = computed(() => this.activePlayers().find((p) => p.uid === this.myUid()) ?? null);

  readonly joinUrl = computed(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}/teneffus/oda/${this.code()}`;
  });

  readonly qrUrl = computed(() => {
    const u = this.joinUrl();
    return u ? `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(u)}` : '';
  });

  ngOnInit(): void {
    const raw = this.route.snapshot.paramMap.get('code') || '';
    const code = normalizeTeneffusCode(raw);
    if (code.length !== 6) {
      void this.router.navigate(['/teneffus']);
      return;
    }
    this.code.set(code);
    this.conn = this.teneffus.connectRoom(code);
    this.clockTimer = setInterval(() => this.nowMs.set(Date.now()), 500);
  }

  ngOnDestroy(): void {
    if (this.clockTimer) clearInterval(this.clockTimer);
    this.conn?.close();
  }

  copyLink(): void {
    const text = this.joinUrl();
    if (!text || typeof navigator === 'undefined') return;
    void navigator.clipboard?.writeText(text).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1800);
    });
  }

  onGameAction(payload: unknown): void {
    this.conn?.action(payload);
  }

  toggleReady(): void {
    const cur = this.myPlayer()?.ready ?? false;
    this.conn?.send({ type: 'ready', ready: !cur });
  }

  startGame(): void {
    this.conn?.send({ type: 'start' });
  }

  sendReact(idx: number): void {
    this.conn?.send({ type: 'react', idx });
  }

  voteRematch(): void {
    this.conn?.send({ type: 'rematch' });
  }

  setTeam(uid: string, team: 'A' | 'B'): void {
    this.conn?.send({ type: 'set_team', uid, team });
  }

  autoTeams(): void {
    this.conn?.send({ type: 'auto_teams' });
  }

  togglePause(): void {
    const paused = this.room()?.phase === 'paused';
    this.conn?.send({ type: 'host_pause', paused: !paused });
  }

  hostSkip(): void {
    this.conn?.send({ type: 'host_skip' });
  }

  hostNextChallenger(): void {
    this.conn?.send({ type: 'host_next_challenger' });
  }

  hostKick(uid: string): void {
    this.conn?.send({ type: 'host_kick', uid });
  }

  asAny(v: unknown): any {
    return v as any;
  }

  playerName(uid: string): string {
    return this.room()?.players.find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }
}
