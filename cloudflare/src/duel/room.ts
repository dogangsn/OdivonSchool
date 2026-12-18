/**
 * DuelRoom: oda kodu başına bir Durable Object. Oyuncular /api/duel/ws?code=
 * adresinden WebSocket ile bağlanır ve ilk mesajda Firebase ID token'ı yollar.
 * Oda tek iş parçacıklıdır: aynı anda gelen iki cevaptan biri önce işlenir,
 * "kim önce bildi" kararı tek yerde verilir. Süreler alarmla (ve oyun
 * sürerken kısa setTimeout ile) yürür; durum depoda saklanır, böylece
 * WebSocket Hibernation sırasında oda uyuyabilir.
 */
import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { verifyIdToken } from '../auth';
import { autoId } from '../firestore';
import * as L from './logic';
import { buildQuestions, recentlySeen, NotEnoughQuestions } from './questions';
import { loadProfile, saveResults, countDailyStart, type Profile } from './results';
import {
  DUEL_REACTIONS,
  FREE_DAILY_DUELS,
  type ClientMsg,
  type DuelRoomConfig,
  type ServerMsg,
} from '../../../src/app/models/duel-live';

interface Attachment {
  uid: string | null;
}

export interface InitBody {
  code: string;
  hostUid: string;
  config: DuelRoomConfig;
  /** Öğretmen odası: günlük hak sayılmaz. */
  teacherRoom: boolean;
}

export interface RoomInfo {
  exists: boolean;
  phase?: string;
  title?: string;
  subject?: string;
  hostUid?: string;
  players?: string[];
  maxPlayers?: number;
}

type Stored = L.RoomState & { teacherRoom: boolean };

export class DuelRoom extends DurableObject<Env> {
  private s: Stored | null = null;
  private loaded = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastReact = new Map<string, number>();
  private profiles = new Map<string, Profile>();

  private async load(): Promise<Stored | null> {
    if (!this.loaded) {
      this.s = ((await this.ctx.storage.get<Stored>('room')) as Stored | undefined) ?? null;
      this.loaded = true;
    }
    return this.s;
  }

  private async save(): Promise<void> {
    if (!this.s) return;
    await this.ctx.storage.put('room', this.s);
    await this.schedule();
  }

  private async schedule(): Promise<void> {
    if (!this.s) return;
    const at = L.nextDeadline(this.s);
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (at === null) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    await this.ctx.storage.setAlarm(at);
    // Oyun sürerken alarmdan daha hassas olsun diye kısa süreli zamanlayıcı da kur.
    const wait = at - Date.now();
    if (wait < 40_000 && (this.s.phase === 'question' || this.s.phase === 'reveal')) {
      this.timer = setTimeout(() => void this.runTick(), Math.max(0, wait));
    }
  }

  private async runTick(): Promise<void> {
    const s = await this.load();
    if (!s) return;
    const now = Date.now();
    const changed = L.tick(s, now);
    if (s.phase === 'finished' && !s.resultsSaved) await this.finishUp();
    if (s.phase === 'closed' && this.ctx.getWebSockets().length === 0) {
      await this.ctx.storage.deleteAll();
      this.s = null;
      return;
    }
    if (changed) {
      await this.save();
      this.broadcast();
    } else {
      await this.schedule();
    }
  }

  async alarm(): Promise<void> {
    await this.runTick();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/init' && request.method === 'POST') return this.init((await request.json()) as InitBody);
    if (url.pathname === '/info') return Response.json(await this.info());
    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ uid: null } satisfies Attachment);
      return new Response(null, { status: 101, webSocket: client });
    }
    return new Response('not found', { status: 404 });
  }

  private async init(body: InitBody): Promise<Response> {
    const s = await this.load();
    const now = Date.now();
    if (s && s.phase !== 'closed' && now - s.createdAt < 60 * 60_000) return new Response('exists', { status: 409 });
    let questions: L.RoomQuestion[];
    try {
      questions = await buildQuestions(this.env, body.config);
    } catch (err) {
      if (err instanceof NotEnoughQuestions) return Response.json({ error: 'questions', available: err.available }, { status: 422 });
      throw err;
    }
    await this.ctx.storage.deleteAll();
    this.s = { ...L.newRoom(body.code, autoId(), body.hostUid, body.config, questions, now), teacherRoom: body.teacherRoom };
    this.loaded = true;
    await this.save();
    return Response.json({ ok: true, count: Math.min(questions.length, body.config.count) });
  }

  private async info(): Promise<RoomInfo> {
    const s = await this.load();
    if (!s || s.phase === 'closed') return { exists: false };
    return {
      exists: true,
      phase: s.phase,
      title: s.config.title,
      subject: s.config.subject,
      hostUid: s.hostUid,
      players: s.players.map((p) => p.uid),
      maxPlayers: s.config.maxPlayers,
    };
  }

  // ---- WebSocket ----

  private send(ws: WebSocket, msg: ServerMsg): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* kapanmış */
    }
  }

  private uidOf(ws: WebSocket): string | null {
    return ((ws.deserializeAttachment() as Attachment | null) ?? { uid: null }).uid;
  }

  private broadcast(): void {
    const s = this.s;
    if (!s) return;
    const room = L.view(s);
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const uid = this.uidOf(ws);
      if (!uid) continue;
      this.send(ws, { t: 'state', room, now, mine: L.myAnswer(s, uid) });
    }
  }

  private fail(ws: WebSocket, code: Extract<ServerMsg, { t: 'error' }>['code'], message: string, close = false): void {
    this.send(ws, { t: 'error', code, message });
    if (close) {
      try {
        ws.close(4000 + (code === 'not-found' ? 4 : 1), message.slice(0, 100));
      } catch {
        /* */
      }
    }
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 8192) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw) as ClientMsg;
    } catch {
      return;
    }
    const s = await this.load();
    const now = Date.now();
    if (msg.t === 'ping') {
      const uid = this.uidOf(ws);
      if (s && uid) {
        const p = L.playerOf(s, uid);
        if (p && typeof msg.rtt === 'number' && msg.rtt >= 0 && msg.rtt < 10_000) p.rtt = Math.round(msg.rtt);
      }
      this.send(ws, { t: 'pong', c: Number(msg.c) || 0, s: now });
      return;
    }
    if (!s || s.phase === 'closed') return this.fail(ws, 'not-found', 'Bu oda bulunamadı ya da kapandı.', true);

    if (msg.t === 'hello') return this.hello(ws, s, String(msg.token ?? ''), now);

    const uid = this.uidOf(ws);
    if (!uid) return this.fail(ws, 'auth', 'Önce giriş yapılmalı.', true);
    const isHost = uid === s.hostUid;

    switch (msg.t) {
      case 'start': {
        if (!isHost) return this.fail(ws, 'not-host', 'Oyunu odayı kuran başlatır.');
        const ok = L.canStart(s, uid);
        if (!ok.ok) return this.fail(ws, 'bad', ok.message);
        await this.refreshQuestions(s, now);
        L.start(s, Date.now());
        await this.save();
        this.broadcast();
        if (!s.teacherRoom) {
          const counted = s.players.filter((p) => !p.unlimited);
          await countDailyStart(this.env, counted, Date.now()).catch(() => undefined);
          for (const p of counted) p.dayPlayed = Math.max(0, p.dayPlayed) + 1;
          await this.ctx.storage.put('room', s);
        }
        return;
      }
      case 'answer': {
        if (L.answer(s, uid, Number(msg.q), Number(msg.choice), now) === 'ignored') return;
        if (s.closingAt !== null && s.closingAt <= now) L.closeQuestion(s, now);
        await this.save();
        this.broadcast();
        return;
      }
      case 'away': {
        const p = L.playerOf(s, uid);
        if (p && s.phase === 'question') {
          p.tabAway++;
          await this.ctx.storage.put('room', s);
        }
        return;
      }
      case 'react': {
        const e = Number(msg.e);
        if (!Number.isInteger(e) || e < 0 || e >= DUEL_REACTIONS.length || !L.playerOf(s, uid)) return;
        if ((this.lastReact.get(uid) ?? 0) > now - 1500) return;
        this.lastReact.set(uid, now);
        for (const other of this.ctx.getWebSockets()) if (this.uidOf(other)) this.send(other, { t: 'react', uid, e });
        return;
      }
      case 'rematch': {
        if (!isHost || s.phase !== 'finished') return;
        try {
          const questions = await buildQuestions(this.env, s.config);
          L.rematch(s, autoId(), questions, Date.now());
          for (const p of s.players) {
            if (!s.teacherRoom && !p.unlimited && p.dayPlayed >= FREE_DAILY_DUELS) p.dayPlayed = -1;
          }
        } catch {
          return this.fail(ws, 'questions', 'Yeni soru seti hazırlanamadı.');
        }
        await this.save();
        this.broadcast();
        return;
      }
      case 'leave': {
        if (isHost && s.phase === 'lobby') {
          s.phase = 'closed';
          s.message = 'Odayı kuran ayrıldı, oda kapandı.';
          await this.save();
          this.broadcast();
          return;
        }
        L.leave(s, uid, now);
        ws.serializeAttachment({ uid: null } satisfies Attachment);
        if (s.phase === 'question' && s.closingAt !== null && s.closingAt <= now) L.closeQuestion(s, now);
        if ((s.phase === 'question' || s.phase === 'reveal') && L.activePlayers(s).length < 2) {
          if (s.phase === 'question') L.closeQuestion(s, now);
          L.finish(s, now, true);
          await this.finishUp();
        }
        await this.save();
        this.broadcast();
        try {
          ws.close(1000, 'left');
        } catch {
          /* */
        }
        return;
      }
      case 'kick': {
        if (!isHost || s.phase !== 'lobby' || msg.uid === uid) return;
        s.players = s.players.filter((p) => p.uid !== msg.uid);
        for (const other of this.ctx.getWebSockets()) {
          if (this.uidOf(other) === msg.uid) {
            other.serializeAttachment({ uid: null } satisfies Attachment);
            this.fail(other, 'bad', 'Odayı kuran seni odadan çıkardı.', true);
          }
        }
        await this.save();
        this.broadcast();
        return;
      }
    }
  }

  private dayValue(s: Stored, prof: Profile): number {
    if (s.teacherRoom || prof.unlimited) return 0;
    return prof.dayPlayed >= FREE_DAILY_DUELS ? -1 : prof.dayPlayed;
  }

  private async hello(ws: WebSocket, s: Stored, token: string, now: number): Promise<void> {
    const claims = await verifyIdToken(token, this.env.FIREBASE_PROJECT_ID);
    if (!claims) return this.fail(ws, 'auth', 'Oturum doğrulanamadı. Yeniden giriş yap.', true);
    const uid = claims.uid;
    const isHostSpectator = uid === s.hostUid && !s.config.hostPlays;
    if (!isHostSpectator) {
      let prof = this.profiles.get(uid);
      if (!prof || !L.playerOf(s, uid)) {
        try {
          prof = await loadProfile(this.env, uid, Date.now());
        } catch {
          return this.fail(ws, 'bad', 'Profil okunamadı, biraz sonra tekrar dene.', true);
        }
        this.profiles.set(uid, prof);
      }
      if (prof.denied) return this.fail(ws, 'bad', prof.denied, true);
      const res = L.join(
        s,
        {
          uid,
          name: prof.name,
          avatar: prof.avatar,
          grade: prof.grade,
          classIds: prof.classIds,
          unlimited: prof.unlimited,
          dayPlayed: this.dayValue(s, prof),
        },
        Date.now(),
      );
      if (!res.ok) {
        return this.fail(ws, res.code, res.code === 'full' ? 'Oda dolu.' : 'Oyun başladı, artık katılamazsın.', true);
      }
    }
    // Aynı hesabın eski bağlantısını kapat (aynı odaya iki cihazdan girilmez).
    for (const other of this.ctx.getWebSockets()) {
      if (other !== ws && this.uidOf(other) === uid) {
        other.serializeAttachment({ uid: null } satisfies Attachment);
        this.fail(other, 'bad', 'Bu düelloya başka bir cihazdan bağlandın.', true);
      }
    }
    ws.serializeAttachment({ uid } satisfies Attachment);
    this.send(ws, { t: 'welcome', uid, now: Date.now() });
    await this.save();
    this.broadcast();
    void now;
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.dropSocket(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.dropSocket(ws);
  }

  private async dropSocket(ws: WebSocket): Promise<void> {
    const uid = this.uidOf(ws);
    if (!uid) return;
    ws.serializeAttachment({ uid: null } satisfies Attachment);
    const s = await this.load();
    if (!s) return;
    const stillHere = this.ctx.getWebSockets().some((o) => o !== ws && this.uidOf(o) === uid);
    if (stillHere) return;
    const now = Date.now();
    if (uid === s.hostUid && s.phase === 'lobby' && !s.config.hostPlays) {
      // Öğretmen lobiden düştü: oda açık kalır, geri gelince devam eder.
      return;
    }
    L.disconnect(s, uid, now);
    await this.save();
    this.broadcast();
  }

  /** Başlarken: oyuncuların yakında gördüğü soruları atlayarak seti tazele. */
  private async refreshQuestions(s: Stored, now: number): Promise<void> {
    if (s.config.source !== 'pool') return;
    try {
      const avoid = await recentlySeen(this.env, s.players.map((p) => p.uid), s.config.refs, now);
      if (avoid.size === 0) return;
      const fresh = await buildQuestions(this.env, s.config, avoid);
      if (fresh.length >= s.config.count) s.questions = fresh;
    } catch {
      /* eski set kalır */
    }
  }

  private async finishUp(): Promise<void> {
    const s = this.s;
    if (!s || s.resultsSaved) return;
    s.resultsSaved = true;
    try {
      s.badges = await saveResults(this.env, s, this.profiles, Date.now());
    } catch (err) {
      console.error('[duel] results not saved', err);
    }
  }
}
