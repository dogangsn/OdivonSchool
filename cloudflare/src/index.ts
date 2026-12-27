/**
 * OdivonSchool on Cloudflare Workers.
 * Static files (Angular build) are served by the assets layer with SPA
 * fallback; only /api/* reaches this code (run_worker_first in wrangler.jsonc).
 */
import type { Env } from './env';
import { HttpsError, errorResponse, runCallable, type CallableHandler } from './callable';
import { paytrResult, paytrStart } from './paytr';
import { kitapPdf } from './bookProxy';
import { destekMesaj } from './support';
import { dogrulamaMaili } from './verifyEmail';
import { ogrenciSifre, veliBilgi } from './studentAccounts';
import { bildirimTetikle, processPendingPush } from './push';
import { duelCreate, duelInvite, duelSocket } from './duel/api';
import { arkadasEkle, arkadasKodum, arkadasSil, arkadasYanit, engelKaldir, sinifArkadaslari } from './duel/friends';

export { DuelRoom } from './duel/room';
export { GuestQuota } from './guestQuota';
export { TeneffusLobby } from './teneffus/lobby';
export { TeneffusRoom } from './teneffus/room';
import { handleTeneffusRequest } from './teneffus/api';
import { misafirHak } from './guestQuota';
import { davetKodum, davetKullan } from './referral';
import { mobilOturum } from './mobileSession';
import { askOdi, solvePhoto, summarizeBookPage, teacherAiQuestions, teacherAssistant } from './ai';

/** Callable endpoints: the client calls them with httpsCallableFromURL(`/api/<name>`). */
const CALLABLES: Record<string, CallableHandler> = {
  paytrStart,
  destekMesaj,
  dogrulamaMaili,
  ogrenciSifre,
  veliBilgi,
  duelCreate,
  duelInvite,
  arkadasKodum,
  arkadasEkle,
  arkadasYanit,
  arkadasSil,
  engelKaldir,
  sinifArkadaslari,
  davetKodum,
  davetKullan,
  mobilOturum,
  misafirHak,
  askOdi,
  solvePhoto,
  teacherAiQuestions,
  summarizeBookPage,
  teacherAssistant,
};

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const name = url.pathname.slice(5).replace(/\/$/, '');

    if (name === 'health') return new Response('ok', { headers: { 'Cache-Control': 'no-store' } });
    if (name === 'paytrResult') return paytrResult(request, env);
    if (name === 'kitapPdf') return kitapPdf(request);
    if (name === 'bildirimTetikle') return bildirimTetikle(request, env, ctx);
    if (name === 'duel/ws') return duelSocket(request, env);
    if (name.startsWith('teneffus/')) return handleTeneffusRequest(name.slice('teneffus/'.length), request, env);

    const handler = CALLABLES[name];
    if (handler) return runCallable(handler, request, env, ctx);
    return errorResponse(new HttpsError('not-found', 'Böyle bir servis yok.'));
  },

  /** Cron (wrangler.jsonc triggers): tetiklenmemiş bekleyen bildirimleri gönderir. */
  async scheduled(_controller, env, ctx): Promise<void> {
    ctx.waitUntil(processPendingPush(env).then(() => undefined));
  },
} satisfies ExportedHandler<Env>;
