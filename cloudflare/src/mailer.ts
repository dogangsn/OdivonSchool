/**
 * E-posta gönderimi: Hostinger Mail HTTPS API (info@odivon.com).
 * Workers smtp.hostinger.com'a TCP soketi açamaz: alan adı Cloudflare
 * adresine çözülür ve Workers Cloudflare IP'lerine soket açamaz
 * ("Stream was cancelled"). OdivonMainApi de aynı nedenle bu API'yi kullanır.
 * Secret'lar: HOSTINGER_MAIL_API_TOKEN (yalnız info@odivon.com'a yetkili),
 * HOSTINGER_MAILBOX_RESOURCE_ID (GET https://api.mail.hostinger.com/api/v1/me).
 */
import type { MailContent } from './mailTemplates';

export interface MailConfig {
  token: string;
  mailboxId: string;
  /** Gelen kutusunda görünen gönderen adı. */
  displayName: string;
}

export interface MailMessage extends MailContent {
  to: string;
}

export type Sender = (cfg: MailConfig, msg: MailMessage) => Promise<void>;

const hostingerSender: Sender = async (cfg, msg) => {
  const res = await fetch(`https://api.mail.hostinger.com/api/v1/mailboxes/${encodeURIComponent(cfg.mailboxId)}/send`, {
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
