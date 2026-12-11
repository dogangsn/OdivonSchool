/**
 * E-posta gönderimi: Hostinger Mail HTTPS API (info@odivon.com).
 * Workers smtp.hostinger.com'a TCP soketi açamaz: alan adı Cloudflare
 * adresine çözülür ve Workers Cloudflare IP'lerine soket açamaz
 * ("Stream was cancelled"). OdivonMainApi de aynı nedenle bu API'yi kullanır.
 * Secret'lar: HOSTINGER_MAIL_API_TOKEN (yalnız info@odivon.com'a yetkili),
 * HOSTINGER_MAILBOX_RESOURCE_ID isteğe bağlı: yoksa GET /api/v1/me ile token'dan bulunur.
 */
import type { MailContent } from './mailTemplates';

export interface MailConfig {
  token: string;
  /** Boşsa token'dan bulunur (GET /api/v1/me, fromAddress kutusu). */
  mailboxId: string;
  /** Gönderen kutu adresi, ör. info@odivon.com. */
  fromAddress: string;
  /** Gelen kutusunda görünen gönderen adı. */
  displayName: string;
}

export interface MailMessage extends MailContent {
  to: string;
}

export type Sender = (cfg: MailConfig, msg: MailMessage) => Promise<void>;

const API = 'https://api.mail.hostinger.com/api/v1';
let mailboxCache: { token: string; address: string; id: string } | null = null;

/** /me cevabında adresi eşleşen nesnenin resourceId'sini bulur (şemaya sıkı bağlanmadan). */
export function findMailboxId(json: unknown, address: string): string | null {
  const want = address.toLowerCase();
  const all: string[] = [];
  const visit = (v: unknown): string | null => {
    if (Array.isArray(v)) {
      for (const x of v) {
        const r = visit(x);
        if (r) return r;
      }
      return null;
    }
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      const id = typeof o['resourceId'] === 'string' ? (o['resourceId'] as string) : null;
      const addr = [o['address'], o['email'], o['emailAddress'], o['name']].find((x) => typeof x === 'string') as string | undefined;
      if (id) all.push(id);
      if (id && addr && addr.toLowerCase() === want) return id;
      for (const x of Object.values(o)) {
        const r = visit(x);
        if (r) return r;
      }
    }
    return null;
  };
  const hit = visit(json);
  if (hit) return hit;
  // Token tek kutuya kısıtlıysa adres alanı farklı adlandırılmış olsa da tek ID odur.
  const unique = [...new Set(all.filter((x) => x.startsWith('AC')))];
  return unique.length === 1 ? unique[0] : null;
}

async function resolveMailboxId(cfg: MailConfig): Promise<string> {
  if (cfg.mailboxId) return cfg.mailboxId;
  if (mailboxCache && mailboxCache.token === cfg.token && mailboxCache.address === cfg.fromAddress) return mailboxCache.id;
  const res = await fetch(`${API}/me`, {
    headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Hostinger Mail API /me HTTP ${res.status} (token geçersiz ya da Agentic Mail token'ı değil)`);
  const id = findMailboxId(await res.json(), cfg.fromAddress);
  if (!id) throw new Error(`Hostinger Mail API: token ${cfg.fromAddress} kutusuna yetkili değil`);
  mailboxCache = { token: cfg.token, address: cfg.fromAddress, id };
  return id;
}

const hostingerSender: Sender = async (cfg, msg) => {
  const mailboxId = await resolveMailboxId(cfg);
  const res = await fetch(`${API}/mailboxes/${encodeURIComponent(mailboxId)}/send`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ to: [msg.to], displayName: cfg.displayName, subject: msg.subject, html: msg.html }),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status !== 204 && !res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    throw new Error(`Hostinger Mail API HTTP ${res.status} ${detail}`);
  }
};

export async function sendMail(cfg: MailConfig, msg: MailMessage, sender: Sender = hostingerSender): Promise<void> {
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(msg.to)) throw new Error('Geçersiz alıcı adresi');
  await sender(cfg, msg);
}
