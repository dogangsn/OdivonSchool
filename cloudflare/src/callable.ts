/**
 * Firebase "callable" wire protocol, so the Angular app can keep using
 * httpsCallableFromURL() from @angular/fire/functions against this Worker:
 *   request:  POST {"data": ...}  Authorization: Bearer <Firebase ID token>
 *   response: 200 {"result": ...} or {"error": {"status": "INVALID_ARGUMENT", "message": "..."}}
 * The client turns error.status into err.code ('functions/invalid-argument').
 */
import type { Env } from './env';
import { verifyIdToken, type IdToken } from './auth';

export type ErrorCode =
  | 'invalid-argument'
  | 'failed-precondition'
  | 'unauthenticated'
  | 'permission-denied'
  | 'not-found'
  | 'resource-exhausted'
  | 'unavailable'
  | 'internal';

const HTTP_STATUS: Record<ErrorCode, number> = {
  'invalid-argument': 400,
  'failed-precondition': 400,
  unauthenticated: 401,
  'permission-denied': 403,
  'not-found': 404,
  'resource-exhausted': 429,
  unavailable: 503,
  internal: 500,
};

export class HttpsError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface CallableRequest {
  data: any;
  auth: IdToken | null;
  request: Request;
}

export type CallableHandler = (req: CallableRequest, env: Env, ctx: ExecutionContext) => Promise<unknown>;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function errorResponse(err: HttpsError): Response {
  return json(
    { error: { status: err.code.toUpperCase().replace(/-/g, '_'), message: err.message } },
    HTTP_STATUS[err.code],
  );
}

export async function runCallable(
  handler: CallableHandler,
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  if (request.method !== 'POST') return errorResponse(new HttpsError('invalid-argument', 'POST gerekli.'));
  try {
    const body = (await request.json().catch(() => null)) as { data?: unknown } | null;
    if (!body || typeof body !== 'object') throw new HttpsError('invalid-argument', 'Geçersiz istek.');
    let auth: IdToken | null = null;
    const header = request.headers.get('Authorization') ?? '';
    if (header.startsWith('Bearer ')) {
      auth = await verifyIdToken(header.slice(7), env.FIREBASE_PROJECT_ID);
      if (!auth) throw new HttpsError('unauthenticated', 'Oturum doğrulanamadı. Yeniden giriş yap.');
    }
    const result = await handler({ data: body.data ?? null, auth, request }, env, ctx);
    return json({ result: result ?? null });
  } catch (err) {
    if (err instanceof HttpsError) return errorResponse(err);
    console.error('callable failed', String((err as Error)?.stack ?? err));
    return errorResponse(new HttpsError('internal', 'Sunucu hatası.'));
  }
}
