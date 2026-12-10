/**
 * Canlı destek: sitedeki balondan gelen kullanıcı mesajları.
 * Kullanıcılar Firestore'a doğrudan yazamaz (kurallar); her mesaj buradan
 * geçer: açık mı, engelli mi, hız sınırı, Turnstile (misafirde), doğrulama.
 * Yönetici cevapları panelden doğrudan Firestore'a yazılır.
 */
import type { Env } from './env';
import { HttpsError, type CallableRequest } from './callable';
import { Firestore, autoId } from './firestore';
import {
  MAX_EMAIL,
  MAX_NAME,
  MAX_STREAK,
  MAX_TEXT,
  TOPIC_LABEL,
  cleanLine,
  cleanMessage,
  cleanPage,
  hasLink,
  isChatId,
  isEmail,
  isTopic,
  newChatId,
} from './supportLogic';

interface Settings {
  enabled: boolean;
  blockedIps: string[];
  blockedUids: string[];
}

let settingsCache: { value: Settings; expires: number } | null = null;

async function loadSettings(db: Firestore): Promise<Settings> {
  if (settingsCache && settingsCache.expires > Date.now()) return settingsCache.value;
  const [pub, main] = await Promise.all([db.get('supportSettings/public'), db.get('supportSettings/main')]);
  const value: Settings = {
    enabled: pub.data['enabled'] !== false,
    blockedIps: Array.isArray(main.data['blockedIps']) ? main.data['blockedIps'] : [],
    blockedUids: Array.isArray(main.data['blockedUids']) ? main.data['blockedUids'] : [],
  };
  settingsCache = { value, expires: Date.now() + 60_000 };
  return value;
}

/** Testler için. */
export function resetSupportCache(): void {
  settingsCache = null;
}

async function verifyTurnstile(env: Env, token: unknown, ip: string): Promise<boolean> {
  if (!env.TURNSTILE_SECRET) return true; // anahtar girilmeden önce kapalı
  if (typeof token !== 'string' || !token || token.length > 4096) return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    const out = (await res.json()) as { success?: boolean };
    return out.success === true;
  } catch {
    return false;
  }
}

/** Panel kapalıyken haber: Telegram botu (TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID secret'ları varsa). */
async function notifyTelegram(env: Env, line: string): Promise<void> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: line, disable_web_page_preview: true }),
    });
  } catch (err) {
    console.warn('telegram failed', String(err));
  }
}

export async function destekMesaj({ data, auth, request }: CallableRequest, env: Env, ctx: ExecutionContext) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new HttpsError('failed-precondition', 'Canlı destek henüz hazır değil.');
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  const d = (data ?? {}) as Record<string, unknown>;

  const text = cleanMessage(d['text']);
  if (!text) throw new HttpsError('invalid-argument', 'Mesaj boş olamaz.');
  if (text.length > MAX_TEXT) throw new HttpsError('invalid-argument', `Mesaj en çok ${MAX_TEXT} karakter olabilir.`);

  if (env.SUPPORT_LIMITER && ip) {
    const { success } = await env.SUPPORT_LIMITER.limit({ key: ip });
    if (!success) throw new HttpsError('resource-exhausted', 'Çok hızlı mesaj gönderiyorsunuz. Biraz bekleyin.');
  }

  const db = new Firestore(env);
  const settings = await loadSettings(db);
  if (!settings.enabled) throw new HttpsError('failed-precondition', 'Canlı destek şu an kapalı. info@odivon.com adresine yazabilirsiniz.');
  if ((ip && settings.blockedIps.includes(ip)) || (auth && settings.blockedUids.includes(auth.uid))) {
    throw new HttpsError('permission-denied', 'Mesaj gönderilemedi.');
  }

  const now = Date.now();
  const page = cleanPage(d['pageUrl']);

  for (let attempt = 0; attempt < 3; attempt++) {
    let chatId = isChatId(d['chatId']) ? (d['chatId'] as string) : null;
    let chat = chatId ? await db.get(`supportChats/${chatId}`) : null;
    if (chat && !chat.exists) chat = null;

    if (chat) {
      const c = chat.data;
      const owner = c['uid'] as string | null;
      // Üyenin sohbeti yalnızca ona; misafir sohbeti anahtarı bilen herkese (giriş yaparsa hesaba bağlanır).
      if (owner && owner !== auth?.uid) throw new HttpsError('permission-denied', 'Bu sohbete erişiminiz yok.');
      if (Number(c['userStreak'] ?? 0) >= MAX_STREAK) {
        throw new HttpsError('resource-exhausted', 'Önceki mesajlarınız iletildi; yanıtımızı bekleyin lütfen.');
      }
    }

    const writes: Parameters<Firestore['commit']>[0] = [];
    let senderName: string;
    let isNew = false;

    if (!chat) {
      isNew = true;
      chatId = newChatId();
      const topic = isTopic(d['topic']) ? d['topic'] : 'diger';
      const base = {
        topic,
        status: 'open',
        createdAt: now,
        closedAt: null,
        adminSeenAt: 0,
        userSeenAt: now,
        adminTypingAt: 0,
        userStreak: 0,
        pageUrl: page,
        userAgent: cleanLine(request.headers.get('User-Agent'), 200),
        flagged: false,
      };
      if (auth) {
        const user = await db.get(`users/${auth.uid}`);
        const u = user.data;
        senderName = cleanLine(u['displayName'] ?? auth.name, MAX_NAME) || 'Üye';
        writes.push({
          set: `supportChats/${chatId}`,
          ifUpdateTime: null,
          data: {
            ...base,
            uid: auth.uid,
            kind: 'member',
            name: senderName,
            email: cleanLine(u['email'] ?? auth.email, MAX_EMAIL),
            role: cleanLine(u['role'], 20) || 'student',
            plan: cleanLine(u['subscriptionPlan'], 20) || (u['subscriptionStatus'] === 'active' ? 'pro' : 'free'),
            consentAt: now,
          },
        });
      } else {
        senderName = cleanLine(d['name'], MAX_NAME);
        if (senderName.length < 2) throw new HttpsError('invalid-argument', 'Lütfen adınızı yazın.');
        const email = cleanLine(d['email'], MAX_EMAIL);
        if (email && !isEmail(email)) throw new HttpsError('invalid-argument', 'E-posta adresi geçerli görünmüyor.');
        if (d['consent'] !== true) throw new HttpsError('invalid-argument', 'Aydınlatma metnini onaylamanız gerekiyor.');
        if (!(await verifyTurnstile(env, d['turnstileToken'], ip))) {
          throw new HttpsError('permission-denied', 'Robot doğrulaması başarısız. Sayfayı yenileyip tekrar deneyin.');
        }
        writes.push({
          set: `supportChats/${chatId}`,
          ifUpdateTime: null,
          data: { ...base, uid: null, kind: 'guest', name: senderName, email, role: 'guest', plan: '', consentAt: now },
        });
      }
    } else {
      const c = chat!.data;
      senderName = String(c['name'] ?? 'Kullanıcı');
      const update: Record<string, unknown> = {};
      // Misafir giriş yaptıysa sohbet hesabına bağlanır.
      if (!c['uid'] && auth) {
        const user = await db.get(`users/${auth.uid}`);
        const u = user.data;
        senderName = cleanLine(u['displayName'] ?? auth.name, MAX_NAME) || senderName;
        Object.assign(update, {
          uid: auth.uid,
          kind: 'member',
          name: senderName,
          email: cleanLine(u['email'] ?? auth.email, MAX_EMAIL) || c['email'] || '',
          role: cleanLine(u['role'], 20) || 'student',
          plan: cleanLine(u['subscriptionPlan'], 20) || (u['subscriptionStatus'] === 'active' ? 'pro' : 'free'),
        });
      }
      Object.assign(update, {
        status: 'open',
        closedAt: null,
        userStreak: Number(c['userStreak'] ?? 0) + 1,
        userSeenAt: now,
        pageUrl: page,
      });
      if (c['kind'] === 'guest' && !auth && hasLink(text)) update['flagged'] = true;
      writes.push({ merge: `supportChats/${chatId}`, ifUpdateTime: chat!.updateTime, data: update });
    }

    const last = { lastText: text.slice(0, 120), lastFrom: 'user', lastAt: now };
    const first = writes[0] as { data: Record<string, unknown> };
    Object.assign(first.data, last);
    if (isNew) {
      first.data['userStreak'] = 1;
      if (!auth && hasLink(text)) first.data['flagged'] = true;
    }
    // IP yalnızca yöneticinin görebildiği ayrı belgede (paneldeki "Engelle" için).
    if (isNew && ip) writes.push({ set: `supportPrivate/${chatId}`, data: { ip, createdAt: now } });
    writes.push({
      set: `supportChats/${chatId}/messages/${autoId()}`,
      data: { from: 'user', text, senderName, createdAt: now },
    });

    if (await db.commit(writes)) {
      const kind = auth ? 'Üye' : 'Misafir';
      const head = isNew ? `Yeni destek sohbeti (${TOPIC_LABEL[(first.data['topic'] as keyof typeof TOPIC_LABEL) ?? 'diger'] ?? ''})` : 'Destek mesajı';
      ctx.waitUntil(notifyTelegram(env, `${head}\n${kind}: ${senderName}\n${text.slice(0, 200)}\n${env.ADMIN_URL ?? ''}/destek/${chatId}`));
      return { chatId };
    }
    // Aynı anda başka bir yazma oldu: yeniden oku ve dene.
  }
  throw new HttpsError('unavailable', 'Mesaj şu an gönderilemedi, tekrar deneyin.');
}
