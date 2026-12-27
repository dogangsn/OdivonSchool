/**
 * Teneffüs Oyunları HTTP ve WebSocket uçları:
 * - POST /api/teneffus/guest   : Misafir oturum token'ı (TENEFFUS_REQUIRE_AUTH !== 'true')
 * - GET  /api/teneffus/stats   : Lobi canlı oyuncu / kuyruk istatistikleri
 * - POST /api/teneffus/create  : Özel, Bot veya Sınıf/Akıllı Tahta odası kurar
 * - GET  /api/teneffus/info?code=XXXXXX : Oda özeti
 * - GET  /api/teneffus/lobby   : Lobi WebSocket bağlantısı
 * - GET  /api/teneffus/ws?code=XXXXXX   : Oda WebSocket bağlantısı
 */
import type { Env } from '../env';
import { getTeneffusGame, isTeneffusGameId, type GradeBand } from '../../../src/app/models/teneffus/catalog';
import { normalizeTeneffusCode, randomTeneffusCode, type TeneffusRoomConfig } from '../../../src/app/models/teneffus/protocol';
import { isAuthRequired, issueGuestToken, resolveTeneffusIdentity } from './auth';
import type { RoomInitBody } from './room';

function lobbyStub(env: Env): DurableObjectStub {
  return env.TENEFFUS_LOBBY.get(env.TENEFFUS_LOBBY.idFromName('global-v1'));
}

function roomStub(env: Env, code: string): DurableObjectStub {
  return env.TENEFFUS_ROOM.get(env.TENEFFUS_ROOM.idFromName(code));
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function handleTeneffusRequest(subpath: string, request: Request, env: Env): Promise<Response> {
  // 1. Misafir token üretimi
  if (subpath === 'guest' && request.method === 'POST') {
    if (isAuthRequired(env)) {
      return json({ error: 'auth_required', message: 'Teneffüs oyunları için üye girişi gerekiyor.' }, 403);
    }
    if (env.TENEFFUS_LIMITER) {
      const ip = request.headers.get('CF-Connecting-IP') || 'anon';
      const rl = await env.TENEFFUS_LIMITER.limit({ key: `guest:${ip}` });
      if (!rl.success) return json({ error: 'rate_limited', message: 'Çok fazla istek, biraz bekle.' }, 429);
    }
    let body: { name?: string } = {};
    try {
      body = (await request.json()) as { name?: string };
    } catch {}
    const issued = await issueGuestToken(env, body.name);
    return json(issued);
  }

  // 2. Canlı lobi istatistikleri
  if (subpath === 'stats' && request.method === 'GET') {
    return lobbyStub(env).fetch('https://teneffus-lobby/stats');
  }

  // 3. Oda bilgisi
  if (subpath === 'info' && request.method === 'GET') {
    const code = normalizeTeneffusCode(new URL(request.url).searchParams.get('code') || '');
    if (code.length !== 6) return json({ exists: false });
    return roomStub(env, code).fetch('https://teneffus-room/info');
  }

  // 4. Oda oluşturma (özel / bot / sınıf modu)
  if (subpath === 'create' && request.method === 'POST') {
    if (env.TENEFFUS_LIMITER) {
      const ip = request.headers.get('CF-Connecting-IP') || 'anon';
      const rl = await env.TENEFFUS_LIMITER.limit({ key: `create:${ip}` });
      if (!rl.success) return json({ error: 'rate_limited', message: 'Çok sık oda kuruldu, birkaç saniye bekle.' }, 429);
    }
    let body: Record<string, any> = {};
    try {
      body = (await request.json()) as Record<string, any>;
    } catch {
      return json({ error: 'invalid_action', message: 'Geçersiz istek.' }, 400);
    }

    const authHeader = request.headers.get('Authorization');
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const guestToken = request.headers.get('X-Teneffus-Guest') || body['guestToken'] || undefined;

    const ident = await resolveTeneffusIdentity(env, {
      token: bearer,
      guestToken,
      fallbackName: body['name'],
    });
    if (!ident) {
      return json(
        {
          error: isAuthRequired(env) ? 'auth_required' : 'invalid_token',
          message: isAuthRequired(env) ? 'Oda kurmak için giriş yapmalısın.' : 'Oturum doğrulanamadı.',
        },
        401,
      );
    }

    const gameId = body['gameId'];
    if (!isTeneffusGameId(gameId)) {
      return json({ error: 'invalid_action', message: 'Geçerli bir oyun seç.' }, 400);
    }
    const meta = getTeneffusGame(gameId);
    const classroomMode = Boolean(body['classroomMode']);
    const hostPlays = classroomMode ? body['hostPlays'] === true : true;
    const vsBot = !classroomMode && Boolean(body['vsBot']) && meta.supportsBot;
    const cap = classroomMode ? meta.classroomMaxPlayers : meta.maxPlayers;
    const maxPlayers = Math.min(cap, Math.max(meta.minPlayers, Math.floor(Number(body['maxPlayers']) || cap)));
    const rawBand = body['gradeBand'];
    const gradeBand: GradeBand =
      rawBand === 'ilkokul' || rawBand === 'ortaokul' || rawBand === 'lise' ? rawBand : 'genel';

    const config: TeneffusRoomConfig = {
      gameId,
      gradeBand,
      maxPlayers,
      classroomMode,
      hostPlays,
      vsBot,
      gameOptions: typeof body['gameOptions'] === 'object' && body['gameOptions'] ? body['gameOptions'] : undefined,
    };

    for (let attempt = 0; attempt < 6; attempt++) {
      const code = randomTeneffusCode();
      const initBody: RoomInitBody = {
        code,
        hostUid: ident.uid,
        hostName: ident.name,
        config,
      };
      const res = await roomStub(env, code).fetch('https://teneffus-room/init', {
        method: 'POST',
        body: JSON.stringify(initBody),
      });
      if (res.status === 409) continue;
      if (res.ok) return json({ code, config });
    }
    return json({ error: 'internal', message: 'Oda kodu üretilemedi, tekrar dene.' }, 503);
  }

  // 5. Lobi WebSocket
  if (subpath === 'lobby') {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    return lobbyStub(env).fetch(request);
  }

  // 6. Oda WebSocket
  if (subpath === 'ws') {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    const code = normalizeTeneffusCode(new URL(request.url).searchParams.get('code') || '');
    if (code.length !== 6) return new Response('Invalid room code', { status: 400 });
    return roomStub(env, code).fetch(request);
  }

  return json({ error: 'not_found', message: 'Böyle bir teneffüs servisi yok.' }, 404);
}
