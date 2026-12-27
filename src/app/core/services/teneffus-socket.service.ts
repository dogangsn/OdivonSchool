import { Injectable, NgZone, inject, signal } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { apiUrl } from '../utils/api-url';
import type { GradeBand, TeneffusGameId } from '../../models/teneffus/catalog';
import type {
  LobbyClientMsg,
  LobbyServerMsg,
  LobbyStats,
  TeneffusClientMsg,
  TeneffusEvent,
  TeneffusRoomSnapshot,
  TeneffusServerMsg,
} from '../../models/teneffus/protocol';

const GUEST_STORAGE_KEY = 'odivon_teneffus_guest_tab_v2';
const GUEST_NICK_KEY = 'odivon_teneffus_nick_v1';

interface StoredGuest {
  guestToken: string;
  uid: string;
  name: string;
  savedAt: number;
}

export type TeneffusLinkStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface CreateRoomParams {
  gameId: TeneffusGameId;
  gradeBand?: GradeBand;
  classroomMode?: boolean;
  hostPlays?: boolean;
  vsBot?: boolean;
  maxPlayers?: number;
  gameOptions?: Record<string, unknown>;
}

/** Teneffüs Oyunları için Lobi (Hızlı Eşleşme) soket bağlantısı. */
export class TeneffusLobbyConnection {
  readonly status = signal<TeneffusLinkStatus>('connecting');
  readonly stats = signal<LobbyStats | null>(null);
  readonly queuedGame = signal<TeneffusGameId | null>(null);
  readonly waitingCount = signal(0);
  readonly queuedSince = signal<number | null>(null);
  readonly matchFound = signal<{ code: string; gameId: TeneffusGameId } | null>(null);
  readonly error = signal<string | null>(null);

  private ws: WebSocket | null = null;
  private closedByUs = false;
  private authenticated = false;
  private pendingQueue: { gameId: TeneffusGameId; gradeBand: GradeBand } | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly getCreds: () => Promise<{ token?: string; guestToken?: string; name?: string }>,
    private readonly zone: NgZone,
  ) {
    this.connect();
  }

  private connect(): void {
    if (this.closedByUs) return;
    const url = apiUrl('teneffus/lobby').replace(/^http/, 'ws');
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.zone.run(() => {
        this.status.set('closed');
        this.error.set('Eşleşme sunucusuna bağlanılamadı.');
      });
      return;
    }
    this.ws = ws;

    ws.onopen = async () => {
      try {
        const creds = await this.getCreds();
        this.send({ type: 'auth', ...creds });
        this.zone.run(() => this.status.set('open'));
        this.pingTimer = setInterval(() => this.send({ type: 'ping', t: Date.now() }), 25_000);
      } catch (e: any) {
        this.zone.run(() => {
          this.error.set(e?.message || 'Oturum başlatılamadı.');
          this.status.set('closed');
        });
      }
    };

    ws.onmessage = (ev) => {
      let msg: LobbyServerMsg;
      try {
        msg = JSON.parse(String(ev.data)) as LobbyServerMsg;
      } catch {
        return;
      }
      this.zone.run(() => {
        if (msg.type === 'welcome') {
          this.authenticated = true;
          this.stats.set(msg.stats);
          if (this.pendingQueue) {
            const q = this.pendingQueue;
            this.pendingQueue = null;
            this.send({ type: 'queue_join', gameId: q.gameId, gradeBand: q.gradeBand });
          }
        } else if (msg.type === 'stats') {
          this.stats.set(msg.stats);
        } else if (msg.type === 'queue_status') {
          this.queuedGame.set(msg.gameId);
          this.waitingCount.set(msg.waiting);
          this.queuedSince.set(msg.since);
        } else if (msg.type === 'match_found') {
          this.queuedGame.set(null);
          this.pendingQueue = null;
          this.matchFound.set({ code: msg.code, gameId: msg.gameId });
        } else if (msg.type === 'error') {
          this.error.set(msg.message);
        }
      });
    };

    ws.onerror = () => {
      this.zone.run(() => {
        if (!this.authenticated) this.error.set('Canlı eşleşme soketine bağlanılamadı. Sunucu çalışıyor mu?');
      });
    };

    ws.onclose = () => {
      this.authenticated = false;
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = null;
      this.zone.run(() => this.status.set('closed'));
    };
  }

  send(msg: LobbyClientMsg): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  joinQueue(gameId: TeneffusGameId, gradeBand: GradeBand): void {
    this.error.set(null);
    this.matchFound.set(null);
    this.queuedGame.set(gameId);
    this.queuedSince.set(Date.now());
    if (this.authenticated) {
      this.send({ type: 'queue_join', gameId, gradeBand });
    } else {
      this.pendingQueue = { gameId, gradeBand };
    }
  }

  leaveQueue(): void {
    this.pendingQueue = null;
    this.queuedGame.set(null);
    this.queuedSince.set(null);
    if (this.authenticated) this.send({ type: 'queue_leave' });
  }

  close(): void {
    this.closedByUs = true;
    if (this.pingTimer) clearInterval(this.pingTimer);
    try {
      this.ws?.close(1000, 'bye');
    } catch {}
  }
}

/** Teneffüs Oyunları için Oda WebSocket bağlantısı (auto-reconnect destekli). */
export class TeneffusRoomConnection {
  readonly status = signal<TeneffusLinkStatus>('connecting');
  readonly room = signal<TeneffusRoomSnapshot | null>(null);
  readonly myUid = signal<string | null>(null);
  readonly isGuest = signal(false);
  readonly isHost = signal(false);
  readonly isBoard = signal(false);
  readonly error = signal<string | null>(null);
  readonly lastEvent = signal<TeneffusEvent | null>(null);
  readonly reactions = signal<{ id: number; uid: string; idx: number }[]>([]);
  readonly clockOffset = signal(0);

  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private closedByUs = false;
  private reactSeq = 0;

  constructor(
    readonly code: string,
    private readonly getCreds: () => Promise<{ token?: string; guestToken?: string; name?: string }>,
    private readonly zone: NgZone,
  ) {
    this.connect();
  }

  serverNow(): number {
    return Date.now() + this.clockOffset();
  }

  private connect(): void {
    if (this.closedByUs) return;
    this.status.set(this.attempts === 0 ? 'connecting' : 'reconnecting');
    const url = apiUrl(`teneffus/ws?code=${encodeURIComponent(this.code)}`).replace(/^http/, 'ws');
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.scheduleRetry();
      return;
    }
    this.ws = ws;

    ws.onopen = async () => {
      this.attempts = 0;
      const creds = await this.getCreds();
      this.send({ type: 'auth', token: creds.token ?? '', guestToken: creds.guestToken, name: creds.name });
      this.zone.run(() => this.status.set('open'));
      this.pingTimer = setInterval(() => this.send({ type: 'ping', t: Date.now() }), 20_000);
    };

    ws.onmessage = (ev) => {
      let msg: TeneffusServerMsg;
      try {
        msg = JSON.parse(String(ev.data)) as TeneffusServerMsg;
      } catch {
        return;
      }
      this.zone.run(() => {
        if (msg.type === 'welcome') {
          this.myUid.set(msg.uid);
          this.isGuest.set(msg.isGuest);
          this.isHost.set(msg.isHost);
          this.isBoard.set(msg.isBoard);
          this.clockOffset.set(msg.serverNow - Date.now());
          this.error.set(null);
        } else if (msg.type === 'state') {
          this.room.set(msg.room);
          this.clockOffset.set(msg.room.serverNow - Date.now());
        } else if (msg.type === 'event') {
          this.lastEvent.set(msg.event);
        } else if (msg.type === 'react') {
          const id = ++this.reactSeq;
          this.reactions.update((list) => [...list.slice(-6), { id, uid: msg.uid, idx: msg.idx }]);
          setTimeout(() => this.reactions.update((list) => list.filter((x) => x.id !== id)), 2600);
        } else if (msg.type === 'pong') {
          this.clockOffset.set(msg.serverNow - Date.now());
        } else if (msg.type === 'error') {
          this.error.set(msg.message);
          if (msg.code === 'room_not_found' || msg.code === 'kicked' || msg.code === 'room_full') {
            this.closedByUs = true;
          }
        } else if (msg.type === 'closed') {
          this.closedByUs = true;
          this.error.set(msg.reason);
        }
      });
    };

    ws.onclose = () => {
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = null;
      if (this.closedByUs) {
        this.zone.run(() => this.status.set('closed'));
      } else {
        this.scheduleRetry();
      }
    };
  }

  private scheduleRetry(): void {
    if (this.closedByUs || this.attempts >= 5) {
      this.zone.run(() => this.status.set('closed'));
      return;
    }
    this.attempts += 1;
    this.zone.run(() => this.status.set('reconnecting'));
    this.retryTimer = setTimeout(() => this.connect(), Math.min(4000, 600 * this.attempts));
  }

  send(msg: TeneffusClientMsg): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  action(payload: unknown): void {
    this.send({ type: 'action', payload });
  }

  close(): void {
    this.closedByUs = true;
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    try {
      this.send({ type: 'leave' });
      this.ws?.close(1000, 'leave');
    } catch {}
  }
}

@Injectable({ providedIn: 'root' })
export class TeneffusSocketService {
  private auth = inject(Auth);
  private zone = inject(NgZone);

  readonly guestProfile = signal<StoredGuest | null>(this.readStoredGuest());

  private readStoredGuest(): StoredGuest | null {
    try {
      const raw = sessionStorage.getItem(GUEST_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as StoredGuest;
      // 11 saatten eskiyse yenile
      if (!parsed.guestToken || Date.now() - parsed.savedAt > 11 * 3600 * 1000) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async ensureGuest(preferredName?: string): Promise<StoredGuest> {
    const existing = this.guestProfile();
    if (existing && (!preferredName || existing.name === preferredName)) return existing;
    const savedNick = (() => {
      try {
        return localStorage.getItem(GUEST_NICK_KEY) || '';
      } catch {
        return '';
      }
    })();
    const res = await fetch(apiUrl('teneffus/guest'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: preferredName || existing?.name || savedNick }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(err.message || 'Misafir oturumu başlatılamadı.');
    }
    const data = (await res.json()) as { guestToken: string; uid: string; name: string };
    const stored: StoredGuest = { ...data, savedAt: Date.now() };
    try {
      sessionStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(stored));
      localStorage.setItem(GUEST_NICK_KEY, data.name);
    } catch {}
    this.guestProfile.set(stored);
    return stored;
  }

  async getCredentials(preferredGuestName?: string): Promise<{ token?: string; guestToken?: string; name?: string }> {
    const user = this.auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      return { token, name: user.displayName || undefined };
    }
    const guest = await this.ensureGuest(preferredGuestName);
    return { guestToken: guest.guestToken, name: guest.name };
  }

  async fetchStats(): Promise<LobbyStats> {
    const res = await fetch(apiUrl('teneffus/stats'));
    if (!res.ok) return { totalOnline: 0, byGame: {}, requireAuth: false };
    return (await res.json()) as LobbyStats;
  }

  async createRoom(params: CreateRoomParams): Promise<{ code: string }> {
    const creds = await this.getCredentials();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (creds.token) headers['Authorization'] = `Bearer ${creds.token}`;
    if (creds.guestToken) headers['X-Teneffus-Guest'] = creds.guestToken;
    const res = await fetch(apiUrl('teneffus/create'), {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...params, name: creds.name }),
    });
    const data = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
    if (!res.ok || !data.code) {
      throw new Error(data.message || 'Oda kurulamadı.');
    }
    return { code: data.code };
  }

  connectLobby(): TeneffusLobbyConnection {
    return new TeneffusLobbyConnection(() => this.getCredentials(), this.zone);
  }

  connectRoom(code: string): TeneffusRoomConnection {
    return new TeneffusRoomConnection(code, () => this.getCredentials(), this.zone);
  }
}
