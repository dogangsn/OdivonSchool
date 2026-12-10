/**
 * Küçük bir SMTP istemcisi (Cloudflare Workers TCP soketleri, cloudflare:sockets).
 * Port 465: doğrudan TLS; 587 (ve diğerleri): STARTTLS. Kimlik: AUTH LOGIN.
 * Workers'ta port 25 kapalıdır; sağlayıcının 465 ya da 587 portunu kullan.
 */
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

/** Testler için soyutlama: cloudflare:sockets Socket ile aynı yüz. */
export interface SmtpSocket {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  startTls(): SmtpSocket;
  close(): Promise<void>;
}
export type Connector = (host: string, port: number, tls: boolean) => SmtpSocket | Promise<SmtpSocket>;

async function defaultConnector(host: string, port: number, tls: boolean): Promise<SmtpSocket> {
  // Dinamik içe aktarma: testler Node'da çalışır, orada bu modül yoktur.
  const { connect } = await import('cloudflare:sockets');
  return connect({ hostname: host, port }, { secureTransport: tls ? 'on' : 'starttls', allowHalfOpen: false }) as unknown as SmtpSocket;
}

const enc = new TextEncoder();

function b64(s: string): string {
  const bytes = enc.encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** RFC 2047: Türkçe karakterli başlık değerleri. */
export function encodeHeader(s: string): string {
  return /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`;
}

function wrap76(s: string): string {
  return s.replace(/.{1,76}/g, '$&\r\n').trimEnd();
}

/** Adresi "Ad <adres>" içinden ayıklar. */
export function bareAddress(from: string): string {
  const m = from.match(/<([^>]+)>/);
  return (m ? m[1] : from).trim();
}

function formatFrom(from: string): string {
  const m = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  if (!m || !m[1]) return bareAddress(from);
  return `${encodeHeader(m[1].replace(/"/g, ''))} <${m[2]}>`;
}

/** multipart/alternative ileti (düz metin + HTML), base64 gövdeli. */
export function buildMime(from: string, msg: MailMessage, now = new Date()): string {
  const boundary = `odv_${crypto.randomUUID().replace(/-/g, '')}`;
  const domain = bareAddress(from).split('@')[1] || 'odivon.com';
  const lines = [
    `From: ${formatFrom(from)}`,
    `To: <${msg.to}>`,
    `Subject: ${encodeHeader(msg.subject)}`,
    `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    'MIME-Version: 1.0',
    'Auto-Submitted: auto-generated',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(b64(msg.text)),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(b64(msg.html)),
    `--${boundary}--`,
    '',
  ];
  return lines.join('\r\n');
}

class Conversation {
  private reader!: ReadableStreamDefaultReader<Uint8Array>;
  private writer!: WritableStreamDefaultWriter<Uint8Array>;
  private buf = '';
  private dec = new TextDecoder();

  constructor(private socket: SmtpSocket) {
    this.attach(socket);
  }

  private attach(socket: SmtpSocket) {
    this.socket = socket;
    this.reader = socket.readable.getReader();
    this.writer = socket.writable.getWriter();
    this.buf = '';
  }

  /** Çok satırlı yanıtı okur ("250-..." ... "250 ..."), kodu döner. */
  async read(): Promise<{ code: number; text: string }> {
    const lines: string[] = [];
    for (;;) {
      const nl = this.buf.indexOf('\n');
      if (nl >= 0) {
        const line = this.buf.slice(0, nl).replace(/\r$/, '');
        this.buf = this.buf.slice(nl + 1);
        lines.push(line);
        if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) {
          return { code: Number(line.slice(0, 3)), text: lines.join('\n') };
        }
        continue;
      }
      const { value, done } = await this.reader.read();
      if (done) throw new Error(`SMTP bağlantısı kapandı: ${lines.join(' | ')}`);
      this.buf += this.dec.decode(value, { stream: true });
    }
  }

  async send(line: string): Promise<void> {
    await this.writer.write(enc.encode(`${line}\r\n`));
  }

  async cmd(line: string, expect: number[], label = line.split(' ')[0]): Promise<string> {
    await this.send(line);
    const r = await this.read();
    if (!expect.includes(r.code)) throw new Error(`SMTP ${label} reddedildi: ${r.text.slice(0, 300)}`);
    return r.text;
  }

  async upgradeTls(): Promise<void> {
    this.reader.releaseLock();
    this.writer.releaseLock();
    this.attach(this.socket.startTls());
  }

  async close(): Promise<void> {
    try {
      await this.send('QUIT');
    } catch {
      /* yok say */
    }
    try {
      await this.socket.close();
    } catch {
      /* yok say */
    }
  }
}

export async function sendMail(cfg: SmtpConfig, msg: MailMessage, connector: Connector = defaultConnector): Promise<void> {
  if (/[\r\n<>]/.test(msg.to)) throw new Error('Geçersiz alıcı adresi');
  const implicitTls = cfg.port === 465;
  const conv = new Conversation(await connector(cfg.host, cfg.port, implicitTls));
  try {
    const hello = await conv.read();
    if (hello.code !== 220) throw new Error(`SMTP karşılama hatası: ${hello.text}`);
    let caps = await conv.cmd('EHLO odivon.com', [250]);
    if (!implicitTls) {
      if (!/STARTTLS/i.test(caps)) throw new Error('SMTP sunucusu STARTTLS sunmuyor');
      await conv.cmd('STARTTLS', [220]);
      await conv.upgradeTls();
      caps = await conv.cmd('EHLO odivon.com', [250]);
    }
    if (/AUTH[ =][^\n]*PLAIN/i.test(caps)) {
      await conv.cmd(`AUTH PLAIN ${b64(`\u0000${cfg.user}\u0000${cfg.pass}`)}`, [235], 'AUTH');
    } else {
      await conv.cmd('AUTH LOGIN', [334]);
      await conv.cmd(b64(cfg.user), [334], 'AUTH kullanıcı');
      await conv.cmd(b64(cfg.pass), [235], 'AUTH şifre');
    }
    await conv.cmd(`MAIL FROM:<${bareAddress(cfg.from)}>`, [250]);
    await conv.cmd(`RCPT TO:<${msg.to}>`, [250, 251]);
    await conv.cmd('DATA', [354]);
    // Nokta ile başlayan satırlar çiftlenir (base64 gövdede olmaz ama başlıklar için güvenli).
    const body = buildMime(cfg.from, msg).replace(/\r\n\./g, '\r\n..');
    await conv.send(`${body}\r\n.`);
    const done = await conv.read();
    if (done.code !== 250) throw new Error(`SMTP ileti reddedildi: ${done.text.slice(0, 300)}`);
  } finally {
    await conv.close();
  }
}
