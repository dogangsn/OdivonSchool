import { Injectable, NgZone, inject, signal } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { Functions, httpsCallableFromURL } from '@angular/fire/functions';
import { apiUrl } from '../utils/api-url';
import {
  ClientMsg,
  DuelErrorCode,
  DuelRoomConfig,
  RoomView,
  ServerMsg,
} from '../../models/duel-live';

export type LinkStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

/** Saat farkı ölçümü: en düşük gecikmeli örnek en güvenilir olandır. */
export class ClockSync {
  private samples: { rtt: number; offset: number }[] = [];

  add(clientSent: number, serverAt: number, clientGot: number): void {
    const rtt = Math.max(0, clientGot - clientSent);
    this.samples.push({ rtt, offset: serverAt - (clientSent + rtt / 2) });
    if (this.samples.length > 10) this.samples.shift();
  }

  /** Sunucu saati - istemci saati (ms). */
  get offset(): number {
    if (this.samples.length === 0) return 0;
    return [...this.samples].sort((a, b) => a.rtt - b.rtt)[0].offset;
  }

  /** Son ölçülen gecikme. */
  get rtt(): number {
    return this.samples.at(-1)?.rtt ?? 0;
  }

  /** Bağlantı kalitesi: yeşil < 150 ms, sarı < 400 ms. */
  get quality(): 'good' | 'ok' | 'bad' {
    const r = this.rtt;
    return r < 150 ? 'good' : r < 400 ? 'ok' : 'bad';
  }
}

/** /api/duel/ws için ws(s):// adresi. */
export function duelSocketUrl(code: string): string {
  return apiUrl(`duel/ws?code=${encodeURIComponent(code)}`).replace(/^http/, 'ws');
}

/** Odaya açık bir bağlantı. Sayfa kapanınca close() çağrılmalı. */
export class DuelConnection {
  readonly status = signal<LinkStatus>('connecting');
  readonly room = signal<RoomView | null>(null);
  readonly mine = signal<{ choice: number; correct: boolean } | null>(null);
  readonly uid = signal<string | null>(null);
  readonly error = signal<{ code: DuelErrorCode; message: string } | null>(null);
  readonly quality = signal<'good' | 'ok' | 'bad'>('good');
  readonly rtt = signal(0);
  /** Son tepkiler (ekranda uçuşan emojiler). */
  readonly reactions = signal<{ id: number; uid: string; e: number }[]>([]);
  readonly clock = new ClockSync();

  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private closedByUs = false;
  private reactionId = 0;

  constructor(
    readonly code: string,
    private readonly token: () => Promise<string | null>,
    private readonly zone: NgZone,
  ) {
    this.connect();
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** Sunucu saatiyle şimdi. */
  serverNow(): number {
    return Date.now() + this.clock.offset;
  }

  private connect(): void {
    if (this.closedByUs) return;
    this.status.set(this.attempts === 0 ? 'connecting' : 'reconnecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(duelSocketUrl(this.code));
    } catch {
      this.scheduleRetry();
      return;
    }
    this.ws = ws;
    ws.onopen = async () => {
      const token = await this.token();
      if (!token) {
        this.error.set({ code: 'auth', message: 'Düelloya katılmak için giriş yapmalısın.' });
        this.close();
        return;
      }
      this.raw({ t: 'hello', token });
      this.ping();
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.ping(), 2000);
    };
    ws.onmessage = (ev) => this.zone.run(() => this.onMessage(String(ev.data)));
    ws.onclose = (ev) =>
      this.zone.run(() => {
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = null;
        if (this.ws === ws) this.ws = null;
        // 4001/4004: sunucu bilerek kapattı (oda yok, dolu, giriş yok...).
        const final = this.closedByUs || ev.code === 4004 || ev.code === 4001 || this.room()?.phase === 'closed';
        if (final) {
          this.status.set('closed');
          return;
        }
        this.scheduleRetry();
      });
  }

  private scheduleRetry(): void {
    if (this.closedByUs) return;
    this.status.set('reconnecting');
    this.attempts++;
    const wait = Math.min(15_000, 500 * 2 ** Math.min(this.attempts, 5));
    this.retryTimer = setTimeout(() => this.connect(), wait);
  }

  private onMessage(data: string): void {
    let msg: ServerMsg;
    try {
      msg = JSON.parse(data) as ServerMsg;
    } catch {
      return;
    }
    switch (msg.t) {
      case 'welcome':
        this.uid.set(msg.uid);
        this.attempts = 0;
        this.error.set(null);
        this.status.set('open');
        break;
      case 'state':
        this.room.set(msg.room);
        this.mine.set(msg.mine);
        break;
      case 'pong':
        this.clock.add(msg.c, msg.s, Date.now());
        this.rtt.set(this.clock.rtt);
        this.quality.set(this.clock.quality);
        break;
      case 'react': {
        const id = ++this.reactionId;
        this.reactions.update((r) => [...r.slice(-11), { id, uid: msg.uid, e: msg.e }]);
        setTimeout(() => this.reactions.update((r) => r.filter((x) => x.id !== id)), 2600);
        break;
      }
      case 'error':
        this.error.set({ code: msg.code, message: msg.message });
        break;
    }
  }

  private ping(): void {
    this.raw({ t: 'ping', c: Date.now(), rtt: this.clock.rtt });
  }

  private raw(msg: ClientMsg): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  send(msg: Exclude<ClientMsg, { t: 'hello' } | { t: 'ping' }>): void {
    this.error.set(null);
    this.raw(msg);
  }

  private onVisibility = () => {
    if (document.visibilityState === 'hidden' && this.room()?.phase === 'question') this.raw({ t: 'away' });
  };

  close(): void {
    this.closedByUs = true;
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    try {
      this.ws?.close(1000);
    } catch {
      /* */
    }
    this.ws = null;
    this.status.set('closed');
  }
}

/** Düello 2.0 istemcisi: oda kurma, davet, odaya bağlanma. */
@Injectable({ providedIn: 'root' })
export class DuelLiveService {
  private auth = inject(Auth);
  private functions = inject(Functions);
  private zone = inject(NgZone);

  private async token(): Promise<string | null> {
    return (await this.auth.currentUser?.getIdToken()) ?? null;
  }

  connect(code: string): DuelConnection {
    return new DuelConnection(code, () => this.token(), this.zone);
  }

  async create(config: DuelRoomConfig): Promise<{ code: string; count: number }> {
    const call = httpsCallableFromURL<DuelRoomConfig, { code: string; count: number }>(this.functions, apiUrl('duelCreate'));
    return (await call(config)).data;
  }

  async invite(code: string, to: string): Promise<void> {
    const call = httpsCallableFromURL<{ code: string; to: string }, { ok: true }>(this.functions, apiUrl('duelInvite'));
    await call({ code, to });
  }
}

/** Callable hatasını Türkçe metne çevirir. */
export function duelErrorText(err: unknown): string {
  const msg = (err as { message?: string })?.message ?? '';
  if (msg && !/^(internal|INTERNAL)$/.test(msg) && !msg.startsWith('Firebase')) return msg;
  return 'Bir sorun oldu, biraz sonra tekrar dene.';
}

