/**
 * TeneffusLobby: Hızlı Eşleşme (Quick Match) kuyruğu ve oyun kartlarındaki
 * canlı oyuncu/kuyruk sayılarını tutan tekil Durable Object.
 */
import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { getTeneffusGame, isTeneffusGameId, type GradeBand, type TeneffusGameId } from '../../../src/app/models/teneffus/catalog';
import {
  randomTeneffusCode,
  type LobbyClientMsg,
  type LobbyServerMsg,
  type LobbyStats,
} from '../../../src/app/models/teneffus/protocol';
import { isAuthRequired, resolveTeneffusIdentity } from './auth';
import type { RoomInitBody } from './room';

interface LobbyAttachment {
  uid: string | null;
  name: string;
  isGuest: boolean;
  gameId: TeneffusGameId | null;
  gradeBand: GradeBand;
  queuedAt: number | null;
}

export class TeneffusLobby extends DurableObject<Env> {
  private send(ws: WebSocket, msg: LobbyServerMsg): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {}
  }

  private getAtt(ws: WebSocket): LobbyAttachment {
    return (
      (ws.deserializeAttachment() as LobbyAttachment | null) ?? {
        uid: null,
        name: 'Oyuncu',
        isGuest: true,
        gameId: null,
        gradeBand: 'genel',
        queuedAt: null,
      }
    );
  }

  private computeStats(): LobbyStats {
    const byGame: LobbyStats['byGame'] = {};
    let totalOnline = 0;
    for (const ws of this.ctx.getWebSockets()) {
      const a = this.getAtt(ws);
      if (a.uid) totalOnline += 1;
      if (a.gameId) {
        const cur = byGame[a.gameId] ?? { waiting: 0, activeRooms: 0 };
        cur.waiting += 1;
        byGame[a.gameId] = cur;
      }
    }
    return { totalOnline, byGame, requireAuth: isAuthRequired(this.env) };
  }

  private broadcastStats(): void {
    const stats = this.computeStats();
    for (const ws of this.ctx.getWebSockets()) {
      const a = this.getAtt(ws);
      if (a.uid) this.send(ws, { type: 'stats', stats });
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/stats') {
      return Response.json(this.computeStats());
    }
    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({
        uid: null,
        name: 'Oyuncu',
        isGuest: true,
        gameId: null,
        gradeBand: 'genel',
        queuedAt: null,
      } satisfies LobbyAttachment);
      return new Response(null, { status: 101, webSocket: client });
    }
    return new Response('not found', { status: 404 });
  }

  private async tryMatch(gameId: TeneffusGameId): Promise<void> {
    const meta = getTeneffusGame(gameId);
    const waiters: { ws: WebSocket; att: LobbyAttachment }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const att = this.getAtt(ws);
      if (att.uid && att.gameId === gameId) waiters.push({ ws, att });
    }
    if (waiters.length < meta.minPlayers) return;

    waiters.sort((a, b) => (a.att.queuedAt ?? 0) - (b.att.queuedAt ?? 0));
    const now = Date.now();
    // Önce aynı yaş bandından eşleştirmeye çalış; 10 sn geçenler herkesle eşleşebilir.
    const first = waiters[0];
    const seen = new Set<string>([first.att.uid!]);
    const matched = [first];
    for (const w of waiters.slice(1)) {
      if (matched.length >= meta.minPlayers) break;
      if (!w.att.uid || seen.has(w.att.uid)) continue;
      const bandOk =
        w.att.gradeBand === first.att.gradeBand ||
        w.att.gradeBand === 'genel' ||
        first.att.gradeBand === 'genel' ||
        now - (first.att.queuedAt ?? now) > 10_000;
      if (bandOk) {
        seen.add(w.att.uid);
        matched.push(w);
      }
    }
    if (matched.length < meta.minPlayers) return;
    // Kuyruktan düşür
    for (const m of matched) {
      m.ws.serializeAttachment({ ...m.att, gameId: null, queuedAt: null });
    }

    // Yeni TeneffusRoom başlat
    let code = '';
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = randomTeneffusCode();
      const stub = this.env.TENEFFUS_ROOM.get(this.env.TENEFFUS_ROOM.idFromName(candidate));
      const body: RoomInitBody = {
        code: candidate,
        hostUid: first.att.uid!,
        config: {
          gameId,
          gradeBand: first.att.gradeBand,
          maxPlayers: meta.maxPlayers,
          classroomMode: false,
          hostPlays: true,
          vsBot: false,
        },
        prePlayers: matched.map((m) => ({
          uid: m.att.uid!,
          name: m.att.name,
          isGuest: m.att.isGuest,
        })),
      };
      const res = await stub.fetch('https://teneffus-room/init', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (res.ok) {
        code = candidate;
        break;
      }
    }

    if (!code) {
      for (const m of matched) {
        this.send(m.ws, { type: 'error', code: 'internal', message: 'Oda kurulamadı, tekrar dene.' });
      }
      return;
    }

    for (const m of matched) {
      this.send(m.ws, { type: 'match_found', code, gameId });
    }
    this.broadcastStats();
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 8000) return;
    let msg: LobbyClientMsg;
    try {
      msg = JSON.parse(raw) as LobbyClientMsg;
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      this.send(ws, { type: 'pong', t: msg.t });
      return;
    }

    const att = this.getAtt(ws);

    if (msg.type === 'auth') {
      const ident = await resolveTeneffusIdentity(this.env, {
        token: msg.token,
        guestToken: msg.guestToken,
        fallbackName: msg.name,
      });
      if (!ident) {
        this.send(ws, {
          type: 'error',
          code: isAuthRequired(this.env) ? 'auth_required' : 'invalid_token',
          message: isAuthRequired(this.env) ? 'Eşleşmek için giriş yapmalısın.' : 'Oturum doğrulanamadı.',
        });
        ws.close(1008, 'unauthorized');
        return;
      }
      ws.serializeAttachment({ ...att, uid: ident.uid, name: ident.name, isGuest: ident.isGuest });
      this.send(ws, { type: 'welcome', uid: ident.uid, stats: this.computeStats() });
      return;
    }

    if (!att.uid) {
      this.send(ws, { type: 'error', code: 'invalid_token', message: 'Önce kimlik doğrulaması yapılmalı.' });
      return;
    }

    if (msg.type === 'queue_join') {
      if (!isTeneffusGameId(msg.gameId)) {
        this.send(ws, { type: 'error', code: 'invalid_action', message: 'Geçersiz oyun.' });
        return;
      }
      const now = Date.now();
      ws.serializeAttachment({
        ...att,
        gameId: msg.gameId,
        gradeBand: msg.gradeBand || 'genel',
        queuedAt: now,
      });
      const stats = this.computeStats();
      this.send(ws, {
        type: 'queue_status',
        gameId: msg.gameId,
        waiting: stats.byGame[msg.gameId]?.waiting ?? 1,
        since: now,
      });
      this.broadcastStats();
      await this.tryMatch(msg.gameId);
      return;
    }

    if (msg.type === 'queue_leave') {
      ws.serializeAttachment({ ...att, gameId: null, queuedAt: null });
      this.broadcastStats();
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const att = this.getAtt(ws);
    if (att.gameId) {
      ws.serializeAttachment({ ...att, gameId: null, queuedAt: null });
      this.broadcastStats();
    }
  }
}
