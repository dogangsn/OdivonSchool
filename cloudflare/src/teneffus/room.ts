/**
 * TeneffusRoom: oda kodu başına bir Durable Object (SQLite + WebSocket Hibernation).
 * Tüm 11 Teneffüs Oyununu eklenti (TeneffusGameEngine) arayüzüyle çalıştırır.
 * Sınıf / Akıllı Tahta modu, bot rakip, reconnect ve rövanş akışlarını yönetir.
 */
import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { getTeneffusGame } from '../../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer, ViewerRole } from '../../../src/app/models/teneffus/engine';
import {
  TENEFFUS_REACTIONS,
  type TeneffusClientMsg,
  type TeneffusErrorCode,
  type TeneffusEvent,
  type TeneffusGameResult,
  type TeneffusPhase,
  type TeneffusPlayerView,
  type TeneffusRoomConfig,
  type TeneffusRoomSnapshot,
  type TeneffusServerMsg,
} from '../../../src/app/models/teneffus/protocol';
import { isAuthRequired, resolveTeneffusIdentity } from './auth';
import { getEngine } from './registry';
import { validateTeneffusActionWords } from './tdkValidator';

interface SocketAttachment {
  uid: string | null;
  isGuest: boolean;
}

export interface RoomInitBody {
  code: string;
  hostUid: string;
  hostName?: string;
  config: TeneffusRoomConfig;
  /** Hızlı eşleşmeden gelen ön kayıtlı oyuncular (varsa). */
  prePlayers?: { uid: string; name: string; isGuest: boolean }[];
}

interface StoredPlayer extends TeneffusPlayerView {
  disconnectedAt: number | null;
}

interface StoredRoom {
  code: string;
  hostUid: string;
  config: TeneffusRoomConfig;
  phase: TeneffusPhase;
  players: StoredPlayer[];
  gameState: unknown;
  result: TeneffusGameResult | null;
  rematchVotes: string[];
  eventSeq: number;
  createdAt: number;
  lastActiveAt: number;
  /** 1v1 sınıf meydan okuma modunda şu an masada oturan 2 oyuncu uid'si. */
  activePair: string[];
}

const ROOM_IDLE_TTL_MS = 20 * 60 * 1000;
const RECONNECT_GRACE_MS = 25 * 1000;

export class TeneffusRoom extends DurableObject<Env> {
  private s: StoredRoom | null = null;
  private loaded = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private lastActionAt = new Map<string, number>();

  private async load(): Promise<StoredRoom | null> {
    if (!this.loaded) {
      this.s = ((await this.ctx.storage.get<StoredRoom>('room')) as StoredRoom | undefined) ?? null;
      this.loaded = true;
    }
    return this.s;
  }

  private async save(): Promise<void> {
    if (!this.s) return;
    this.s.lastActiveAt = Date.now();
    await this.ctx.storage.put('room', this.s);
    await this.schedule();
  }

  private engineCtx(s: StoredRoom): EngineContext {
    return {
      gradeBand: s.config.gradeBand,
      classroomMode: s.config.classroomMode,
      hostUid: s.hostUid,
      hostPlays: s.config.hostPlays,
    };
  }

  private nextDeadline(s: StoredRoom): number | null {
    if (s.phase === 'closed') return null;
    const candidates: number[] = [s.lastActiveAt + ROOM_IDLE_TTL_MS];
    if (s.phase === 'playing' && s.gameState) {
      const d = getEngine(s.config.gameId).nextDeadline(s.gameState);
      if (d !== null) candidates.push(d);
    }
    for (const p of s.players) {
      if (!p.connected && !p.left && !p.isBot && p.disconnectedAt) {
        candidates.push(p.disconnectedAt + RECONNECT_GRACE_MS);
      }
    }
    return candidates.length ? Math.min(...candidates) : null;
  }

  private async schedule(): Promise<void> {
    if (!this.s) return;
    const at = this.nextDeadline(this.s);
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (at === null) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    await this.ctx.storage.setAlarm(at);
    const wait = at - Date.now();
    if (wait < 35_000 && this.s.phase === 'playing') {
      this.timer = setTimeout(() => void this.runTick(), Math.max(0, wait));
    }
  }

  private scheduleBotIfNeeded(s: StoredRoom): void {
    if (this.botTimer) clearTimeout(this.botTimer);
    this.botTimer = null;
    if (s.phase !== 'playing' || !s.gameState) return;
    const engine = getEngine(s.config.gameId);
    if (!engine.botAction) return;
    const bot = s.players.find((p) => p.isBot && p.activeSeat);
    if (!bot) return;
    const act = engine.botAction(s.gameState, bot.uid, Date.now());
    if (!act) return;
    this.botTimer = setTimeout(() => void this.runBotTurn(bot.uid), 700);
  }

  private async runBotTurn(botUid: string): Promise<void> {
    const s = await this.load();
    if (!s || s.phase !== 'playing' || !s.gameState) return;
    const engine = getEngine(s.config.gameId);
    if (!engine.botAction) return;
    const now = Date.now();
    const act = engine.botAction(s.gameState, botUid, now);
    if (!act) return;
    const res = engine.applyAction(s.gameState, botUid, act, now, this.engineCtx(s));
    if (!res.ok) return;
    s.gameState = res.state;
    this.checkFinish(s);
    await this.save();
    if (res.event) this.broadcastEvent(s, res.event);
    this.broadcast(s);
    this.scheduleBotIfNeeded(s);
  }

  private checkFinish(s: StoredRoom): void {
    if (s.phase !== 'playing' || !s.gameState) return;
    const res = getEngine(s.config.gameId).getResult(s.gameState);
    if (res) {
      s.result = res;
      s.phase = 'finished';
      s.rematchVotes = [];
      for (const r of res.rankings) {
        const p = s.players.find((x) => x.uid === r.uid);
        if (p) p.score = r.score;
      }
    }
  }

  private async runTick(): Promise<void> {
    const s = await this.load();
    if (!s) return;
    const now = Date.now();
    let changed = false;

    // 1. Kopuk oyuncuların grace süresi doldu mu?
    for (const p of s.players) {
      if (!p.connected && !p.left && !p.isBot && p.disconnectedAt && now >= p.disconnectedAt + RECONNECT_GRACE_MS) {
        p.left = true;
        changed = true;
      }
    }

    // 2. Oyun motoru tick
    let evt: Omit<TeneffusEvent, 'id'> | undefined;
    if (s.phase === 'playing' && s.gameState) {
      const tickRes = getEngine(s.config.gameId).tick(s.gameState, now, this.engineCtx(s));
      if (tickRes.changed) {
        s.gameState = tickRes.state;
        evt = tickRes.event;
        changed = true;
        this.checkFinish(s);
      }
    }

    // 3. Boş / zaman aşımına uğramış odayı kapat
    const sockets = this.ctx.getWebSockets();
    if (now >= s.lastActiveAt + ROOM_IDLE_TTL_MS && sockets.length === 0) {
      await this.ctx.storage.deleteAll();
      this.s = null;
      return;
    }

    if (changed) {
      await this.save();
      if (evt) this.broadcastEvent(s, evt);
      this.broadcast(s);
      this.scheduleBotIfNeeded(s);
    } else {
      await this.schedule();
    }
  }

  async alarm(): Promise<void> {
    await this.runTick();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/init' && request.method === 'POST') {
      return this.handleInit((await request.json()) as RoomInitBody);
    }
    if (url.pathname === '/info') {
      const s = await this.load();
      if (!s || s.phase === 'closed') return Response.json({ exists: false });
      return Response.json({
        exists: true,
        code: s.code,
        gameId: s.config.gameId,
        phase: s.phase,
        playerCount: s.players.filter((p) => !p.left).length,
        maxPlayers: s.config.maxPlayers,
        classroomMode: s.config.classroomMode,
      });
    }
    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ uid: null, isGuest: false } satisfies SocketAttachment);
      return new Response(null, { status: 101, webSocket: client });
    }
    return new Response('not found', { status: 404 });
  }

  private async handleInit(body: RoomInitBody): Promise<Response> {
    const existing = await this.load();
    if (existing && existing.phase !== 'closed') {
      return Response.json({ error: 'already_exists' }, { status: 409 });
    }
    const now = Date.now();
    const players: StoredPlayer[] = (body.prePlayers ?? []).map((p, idx) => ({
      uid: p.uid,
      name: p.name,
      isGuest: p.isGuest,
      isBot: false,
      connected: false,
      ready: true,
      left: false,
      score: 0,
      team: body.config.gameId === 'tabu' || body.config.gameId === 'codenames' ? (idx % 2 === 0 ? 'A' : 'B') : null,
      activeSeat: true,
      disconnectedAt: null,
    }));

    if (body.config.vsBot) {
      const meta = getTeneffusGame(body.config.gameId);
      if (meta.supportsBot) {
        players.push({
          uid: `bot_${body.config.gameId}`,
          name: 'Teneffüs Bot 🤖',
          isGuest: false,
          isBot: true,
          connected: true,
          ready: true,
          left: false,
          score: 0,
          team: null,
          activeSeat: true,
          disconnectedAt: null,
        });
      }
    }

    this.s = {
      code: body.code,
      hostUid: body.hostUid,
      config: body.config,
      phase: 'lobby',
      players,
      gameState: null,
      result: null,
      rematchVotes: [],
      eventSeq: 0,
      createdAt: now,
      lastActiveAt: now,
      activePair: [],
    };
    this.loaded = true;
    await this.save();
    return Response.json({ ok: true, code: body.code });
  }

  private send(ws: WebSocket, msg: TeneffusServerMsg): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Socket kapanmış olabilir
    }
  }

  private sendError(ws: WebSocket, code: TeneffusErrorCode, message: string): void {
    this.send(ws, { type: 'error', code, message });
  }

  private broadcastEvent(s: StoredRoom, evt: Omit<TeneffusEvent, 'id'>): void {
    s.eventSeq += 1;
    const full: TeneffusEvent = { id: s.eventSeq, ...evt };
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (att?.uid) this.send(ws, { type: 'event', event: full });
    }
  }

  private snapshotFor(s: StoredRoom, viewerUid: string): TeneffusRoomSnapshot {
    const isBoard = viewerUid === s.hostUid && !s.config.hostPlays;
    const isPlayer = s.players.some((p) => p.uid === viewerUid && !p.left && p.activeSeat);
    const role: ViewerRole = isBoard ? 'board' : isPlayer ? 'player' : 'spectator';
    const engine = getEngine(s.config.gameId);
    const gameView = s.gameState ? engine.projectState(s.gameState, viewerUid, role) : null;
    const deadlineAt = s.phase === 'playing' && s.gameState ? engine.nextDeadline(s.gameState) : null;
    return {
      code: s.code,
      gameId: s.config.gameId,
      phase: s.phase,
      hostUid: s.hostUid,
      config: s.config,
      players: s.players.map(({ disconnectedAt: _d, ...view }) => view),
      gameView,
      result: s.result,
      rematchVotes: s.rematchVotes,
      serverNow: Date.now(),
      deadlineAt,
    };
  }

  private broadcast(s: StoredRoom): void {
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (!att?.uid) continue;
      this.send(ws, { type: 'state', room: this.snapshotFor(s, att.uid) });
    }
  }

  private startGame(s: StoredRoom, now: number): string | null {
    const meta = getTeneffusGame(s.config.gameId);
    const eligible = s.players.filter((p) => !p.left);
    if (eligible.length < meta.minPlayers) {
      return `Başlamak için en az ${meta.minPlayers} oyuncu gerekli.`;
    }
    // 1v1 oyunlarda (sınıf meydan okuma modunda) aktif 2 oyuncu seçilir, diğerleri sırada bekler.
    let active: StoredPlayer[];
    if (meta.maxPlayers === 2 && eligible.length > 2) {
      const prevPair = s.activePair.map((id) => eligible.find((p) => p.uid === id)).filter((x): x is StoredPlayer => Boolean(x));
      active = prevPair.length === 2 ? prevPair : eligible.slice(0, 2);
      s.activePair = active.map((p) => p.uid);
    } else {
      active = eligible.slice(0, s.config.classroomMode ? meta.classroomMaxPlayers : meta.maxPlayers);
      s.activePair = active.map((p) => p.uid);
    }
    for (const p of s.players) {
      p.activeSeat = s.activePair.includes(p.uid);
    }

    const engine = getEngine(s.config.gameId);
    const enginePlayers: EnginePlayer[] = active.map((p, idx) => ({
      uid: p.uid,
      name: p.name,
      isBot: p.isBot,
      team: s.config.gameId === 'tabu' || s.config.gameId === 'codenames' ? (p.team ?? (idx % 2 === 0 ? 'A' : 'B')) : p.team,
    }));
    // Takım atamalarını sakla
    for (const ep of enginePlayers) {
      const sp = s.players.find((x) => x.uid === ep.uid);
      if (sp) sp.team = ep.team;
    }

    const cfg = engine.validateConfig(s.config.gameOptions);
    s.gameState = engine.createInitialState(enginePlayers, cfg, now, this.engineCtx(s));
    s.result = null;
    s.rematchVotes = [];
    s.phase = 'playing';
    return null;
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 32_000) return;
    let msg: TeneffusClientMsg;
    try {
      msg = JSON.parse(raw) as TeneffusClientMsg;
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      this.send(ws, { type: 'pong', t: msg.t, serverNow: Date.now() });
      return;
    }

    const s = await this.load();
    if (!s || s.phase === 'closed') {
      this.sendError(ws, 'room_not_found', 'Oda bulunamadı veya kapandı.');
      ws.close(1000, 'room_not_found');
      return;
    }

    const att = (ws.deserializeAttachment() as SocketAttachment | null) ?? { uid: null, isGuest: false };

    if (msg.type === 'auth') {
      const ident = await resolveTeneffusIdentity(this.env, {
        token: msg.token || undefined,
        guestToken: msg.guestToken || undefined,
        fallbackName: msg.name,
      });
      if (!ident) {
        this.sendError(
          ws,
          isAuthRequired(this.env) ? 'auth_required' : 'invalid_token',
          isAuthRequired(this.env) ? 'Oynamak için giriş yapmalısın.' : 'Oturum doğrulanamadı.',
        );
        ws.close(1008, 'unauthorized');
        return;
      }

      const isBoard = ident.uid === s.hostUid && !s.config.hostPlays;
      let existing = s.players.find((p) => p.uid === ident.uid);

      if (!isBoard) {
        if (existing) {
          existing.connected = true;
          existing.left = false;
          existing.disconnectedAt = null;
          existing.name = ident.name;
        } else {
          const activeCount = s.players.filter((p) => !p.left).length;
          if (activeCount >= s.config.maxPlayers) {
            this.sendError(ws, 'room_full', 'Bu oda dolu.');
            ws.close(1008, 'room_full');
            return;
          }
          existing = {
            uid: ident.uid,
            name: ident.name,
            isGuest: ident.isGuest,
            isBot: false,
            connected: true,
            ready: s.config.vsBot || s.config.classroomMode,
            left: false,
            score: 0,
            team: s.config.gameId === 'tabu' || s.config.gameId === 'codenames' ? (activeCount % 2 === 0 ? 'A' : 'B') : null,
            activeSeat: s.phase === 'lobby',
            disconnectedAt: null,
          };
          s.players.push(existing);
        }
      }

      // Aynı uid ile açık eski soketi kapat
      for (const other of this.ctx.getWebSockets()) {
        if (other === ws) continue;
        const oa = other.deserializeAttachment() as SocketAttachment | null;
        if (oa?.uid === ident.uid) {
          try {
            other.close(1000, 'replaced');
          } catch {}
        }
      }

      ws.serializeAttachment({ uid: ident.uid, isGuest: ident.isGuest } satisfies SocketAttachment);
      this.send(ws, {
        type: 'welcome',
        uid: ident.uid,
        isGuest: ident.isGuest,
        isHost: ident.uid === s.hostUid,
        isBoard,
        serverNow: Date.now(),
      });

      // Bot maçı veya hızlı eşleşme: tüm oyuncular bağlandıysa otomatik başlat
      const humans = s.players.filter((p) => !p.isBot && !p.left);
      const allConnected = humans.length > 0 && humans.every((p) => p.connected);
      const meta = getTeneffusGame(s.config.gameId);
      if (s.phase === 'lobby' && allConnected && (s.config.vsBot || (!s.config.classroomMode && s.players.every((p) => p.ready) && s.players.length >= meta.minPlayers))) {
        this.startGame(s, Date.now());
      }

      await this.save();
      this.broadcast(s);
      this.scheduleBotIfNeeded(s);
      return;
    }

    if (!att.uid) {
      this.sendError(ws, 'invalid_token', 'Önce kimlik doğrulaması yapılmalı.');
      return;
    }
    const uid = att.uid;
    const isHost = uid === s.hostUid;
    const now = Date.now();

    // Basit hız sınırı (çizim paketleri için 50ms, diğerleri için 120ms)
    const minGap = s.config.gameId === 'draw_guess' ? 45 : 100;
    const prevAt = this.lastActionAt.get(uid) ?? 0;
    if (msg.type === 'action' && now - prevAt < minGap) return;
    this.lastActionAt.set(uid, now);

    if (msg.type === 'ready' && s.phase === 'lobby') {
      const p = s.players.find((x) => x.uid === uid);
      if (p) p.ready = Boolean(msg.ready);
      await this.save();
      this.broadcast(s);
      return;
    }

    if (msg.type === 'set_team' && s.phase === 'lobby' && (isHost || msg.uid === uid)) {
      const p = s.players.find((x) => x.uid === msg.uid);
      if (p && (msg.team === 'A' || msg.team === 'B')) p.team = msg.team;
      await this.save();
      this.broadcast(s);
      return;
    }

    if (msg.type === 'auto_teams' && isHost) {
      const active = s.players.filter((p) => !p.left);
      active.forEach((p, idx) => {
        p.team = idx % 2 === 0 ? 'A' : 'B';
      });
      await this.save();
      this.broadcast(s);
      return;
    }

    if (msg.type === 'start') {
      if (!isHost) {
        this.sendError(ws, 'not_host', 'Oyunu yalnızca oda kurucusu başlatabilir.');
        return;
      }
      const err = this.startGame(s, now);
      if (err) {
        this.sendError(ws, 'invalid_action', err);
        return;
      }
      await this.save();
      this.broadcastEvent(s, { kind: 'round', text: 'Oyun başladı! Başarılar!' });
      this.broadcast(s);
      this.scheduleBotIfNeeded(s);
      return;
    }

    if (msg.type === 'action') {
      if (s.phase !== 'playing' || !s.gameState) {
        this.sendError(ws, 'invalid_action', 'Oyun şu an aktif değil.');
        return;
      }
      // Senkron korumalı 3 katmanlı TDK + Argo doğrulaması (hamle zamanı 'now' korunur)
      const wordErr = await validateTeneffusActionWords(s.config.gameId, msg.payload);
      if (wordErr) {
        this.sendError(ws, 'invalid_action', wordErr);
        return;
      }
      if (s.phase !== 'playing' || !s.gameState) return;
      const engine = getEngine(s.config.gameId);
      const res = engine.applyAction(s.gameState, uid, msg.payload, now, this.engineCtx(s));
      if (!res.ok) {
        this.sendError(ws, 'invalid_action', res.error || 'Geçersiz hamle.');
        return;
      }
      s.gameState = res.state;
      this.checkFinish(s);
      await this.save();
      if (res.event) this.broadcastEvent(s, res.event);
      this.broadcast(s);
      this.scheduleBotIfNeeded(s);
      return;
    }

    if (msg.type === 'react') {
      const idx = Math.floor(Number(msg.idx));
      if (idx < 0 || idx >= TENEFFUS_REACTIONS.length) return;
      for (const other of this.ctx.getWebSockets()) {
        const oa = other.deserializeAttachment() as SocketAttachment | null;
        if (oa?.uid) this.send(other, { type: 'react', uid, idx });
      }
      return;
    }

    if (msg.type === 'rematch' && s.phase === 'finished') {
      if (!s.rematchVotes.includes(uid)) s.rematchVotes.push(uid);
      const humans = s.players.filter((p) => !p.isBot && !p.left && p.activeSeat);
      if (isHost || humans.every((p) => s.rematchVotes.includes(p.uid))) {
        this.startGame(s, now);
        this.broadcastEvent(s, { kind: 'round', text: '🔄 Rövanş başladı!' });
      }
      await this.save();
      this.broadcast(s);
      this.scheduleBotIfNeeded(s);
      return;
    }

    if (msg.type === 'host_pause' && isHost) {
      if (msg.paused && s.phase === 'playing') s.phase = 'paused';
      else if (!msg.paused && s.phase === 'paused') s.phase = 'playing';
      await this.save();
      this.broadcast(s);
      return;
    }

    if (msg.type === 'host_skip' && isHost && s.phase === 'playing' && s.gameState) {
      const engine = getEngine(s.config.gameId);
      if (engine.skipTurn) {
        const res = engine.skipTurn(s.gameState, now, this.engineCtx(s));
        if (res.changed) {
          s.gameState = res.state;
          this.checkFinish(s);
          await this.save();
          if (res.event) this.broadcastEvent(s, res.event);
          this.broadcast(s);
        }
      }
      return;
    }

    if (msg.type === 'host_next_challenger' && isHost && s.phase === 'finished') {
      // 1v1 sınıf meydan okuma: kazanan kalır, sıradaki öğrenci gelir.
      const eligible = s.players.filter((p) => !p.left);
      if (eligible.length >= 2) {
        const winner = s.result?.winnerUids[0] ?? s.activePair[0] ?? eligible[0].uid;
        const waiting = eligible.filter((p) => !s.activePair.includes(p.uid));
        const nextChallenger = waiting[0] ?? eligible.find((p) => p.uid !== winner) ?? eligible[1];
        s.activePair = [winner, nextChallenger.uid];
        this.startGame(s, now);
        await this.save();
        this.broadcastEvent(s, { kind: 'round', text: `⚔️ Yeni meydan okuyan: ${nextChallenger.name}!` });
        this.broadcast(s);
      }
      return;
    }

    if (msg.type === 'host_kick' && isHost && msg.uid !== s.hostUid) {
      const target = s.players.find((p) => p.uid === msg.uid);
      if (target) {
        target.left = true;
        target.connected = false;
      }
      for (const other of this.ctx.getWebSockets()) {
        const oa = other.deserializeAttachment() as SocketAttachment | null;
        if (oa?.uid === msg.uid) {
          this.sendError(other, 'kicked', 'Oda yöneticisi tarafından odadan çıkarıldın.');
          other.close(1000, 'kicked');
        }
      }
      await this.save();
      this.broadcast(s);
      return;
    }

    if (msg.type === 'leave') {
      const p = s.players.find((x) => x.uid === uid);
      if (p) {
        p.left = true;
        p.connected = false;
      }
      await this.save();
      this.broadcast(s);
      ws.close(1000, 'left');
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att?.uid) return;
    const s = await this.load();
    if (!s) return;
    const p = s.players.find((x) => x.uid === att.uid);
    if (p) {
      p.connected = false;
      p.disconnectedAt = Date.now();
    }
    await this.save();
    this.broadcast(s);
  }
}
