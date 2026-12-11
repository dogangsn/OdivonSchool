/**
 * SMTP gönderimi: nodemailer + node:tls (nodejs_compat). OdivonMainApi ile
 * aynı yöntem; aynı Hostinger hesabıyla (info@odivon.com) Workers'ta çalıştığı
 * kanıtlı. nodemailer host'u kendisi IP'ye çözüp SNI'yı elle verir, Workers
 * soketleri bunu desteklemez; bu yüzden soket burada host adıyla açılıp verilir.
 * Port 465 = doğrudan TLS, 587 = STARTTLS. Workers'ta port 25 kapalıdır.
 */
import * as net from 'node:net';
import * as tls from 'node:tls';
import type { MailContent } from './mailTemplates';

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  /** Görünen gönderen: "Odivon <info@odivon.com>" biçiminde. */
  from: string;
}

export interface MailMessage extends MailContent {
  to: string;
}

/** Testler gerçek SMTP yerine bunu verir. */
export type Sender = (cfg: SmtpConfig, msg: MailMessage) => Promise<void>;

/** Adresi "Ad <adres>" içinden ayıklar. */
export function bareAddress(from: string): string {
  const m = from.match(/<([^>]+)>/);
  return (m ? m[1] : from).trim();
}

/** "Ad <adres>" -> nodemailer adres nesnesi (Türkçe ad nodemailer'da kodlanır). */
export function parseFrom(from: string): { name: string; address: string } {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].trim() || 'Odivon', address: m[2].trim() } : { name: 'Odivon', address: from.trim() };
}

const nodemailerSender: Sender = async (cfg, msg) => {
  const nodemailer = await import('nodemailer');
  const secure = cfg.port === 465;
  const transport = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure,
    auth: { user: cfg.user, pass: cfg.pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    getSocket: (_options: unknown, callback: (err: Error | null, info?: unknown) => void) => {
      const socket = secure
        ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host })
        : net.connect(cfg.port, cfg.host);
      const onError = (error: Error) => callback(error);
      socket.once('error', onError);
      socket.once(secure ? 'secureConnect' : 'connect', () => {
        socket.removeListener('error', onError);
        callback(null, { connection: socket, secured: secure });
      });
    },
  } as any);
  try {
    await transport.sendMail({
      from: parseFrom(cfg.from),
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      headers: { 'Auto-Submitted': 'auto-generated' },
    });
  } finally {
    transport.close();
  }
};

export async function sendMail(cfg: SmtpConfig, msg: MailMessage, sender: Sender = nodemailerSender): Promise<void> {
  if (/[\r\n<>,;]/.test(msg.to)) throw new Error('Geçersiz alıcı adresi');
  await sender(cfg, msg);
}
