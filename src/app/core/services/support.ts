import { Injectable, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Firestore, collection, collectionData, doc, docData, orderBy, query, where, limit } from '@angular/fire/firestore';
import { Functions, httpsCallableFromURL } from '@angular/fire/functions';
import { Observable, catchError, map, of, switchMap } from 'rxjs';
import { AuthService } from './auth';
import { apiUrl } from '../utils/api-url';

/** Canlı destek sohbeti (cloudflare/src/support.ts yazar, yönetim paneli cevaplar). */
export interface SupportChat {
  id: string;
  uid: string | null;
  kind: 'guest' | 'member';
  name: string;
  status: 'open' | 'waiting' | 'closed';
  lastText: string;
  lastFrom: 'user' | 'admin';
  lastAt: number;
  adminSeenAt: number;
  adminTypingAt: number;
}

export interface SupportMessage {
  id: string;
  from: 'user' | 'admin' | 'system';
  text: string;
  senderName: string;
  createdAt: number;
  /** Yalnızca istemcide: gönderiliyor / gönderilemedi. */
  pending?: boolean;
  failed?: boolean;
}

export interface SupportPublic {
  enabled?: boolean;
  adminOnlineAt?: number;
}

export const SUPPORT_TOPICS = [
  { id: 'uyelik', label: 'Üyelik ve ödeme' },
  { id: 'teknik', label: 'Teknik sorun' },
  { id: 'okul', label: 'Öğretmen / okul lisansı' },
  { id: 'diger', label: 'Diğer' },
] as const;

const KEY = 'odivon.support.chat';
const SEEN_PREFIX = 'odivon.support.seen.';
/** Misafir sohbeti bu cihazda 30 gün görünür. */
const GUEST_TTL = 30 * 24 * 3600 * 1000;
/** Yönetici paneli son 5 dakikada açıksa "çevrimiçi". */
export const ONLINE_WINDOW = 5 * 60 * 1000;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* gizli sekme */
  }
}

interface StoredChat {
  id: string;
  at: number;
  /** Sohbeti başlatan/bağlayan hesap; misafirde null. */
  uid: string | null;
}

function storedChat(): StoredChat | null {
  const raw = read(KEY);
  if (!raw) return null;
  try {
    const c = JSON.parse(raw) as StoredChat;
    if (typeof c.id === 'string' && /^[A-Za-z0-9]{32}$/.test(c.id) && Date.now() - c.at < GUEST_TTL) {
      return { id: c.id, at: c.at, uid: c.uid ?? null };
    }
  } catch {
    /* bozuk kayıt */
  }
  write(KEY, null);
  return null;
}

@Injectable({ providedIn: 'root' })
export class SupportService {
  private firestore = inject(Firestore);
  private functions = inject(Functions);
  private auth = inject(AuthService);

  readonly isOpen = signal(false);
  /** Kullanıcı balonu en az bir kez açtı mı (üye sohbet sorgusu ve ayarlar ancak o zaman okunur). */
  private readonly activated = signal(!!storedChat());
  private readonly stored = signal<StoredChat | null>(storedChat());
  private readonly uid = toSignal(this.auth.authState$.pipe(map((u) => u?.uid ?? null)), { initialValue: null });
  /** Bu cihazdaki sohbet: misafir sohbeti herkese, üye sohbeti yalnızca o hesaba (ortak cihaz). */
  private readonly localChatId = computed(() => {
    const s = this.stored();
    return s && (s.uid === null || s.uid === this.uid()) ? s.id : null;
  });

  /** Üyenin hesabındaki en yeni sohbet (başka cihazda başlattığı da). */
  private readonly memberChatId = toSignal(
    toObservable(computed(() => (this.activated() ? this.uid() : null))).pipe(
      switchMap((uid) => {
        if (!uid) return of(null);
        const q = query(collection(this.firestore, 'supportChats'), where('uid', '==', uid), limit(20));
        return (collectionData(q, { idField: 'id' }) as Observable<SupportChat[]>).pipe(
          map((chats) => chats.sort((a, b) => b.lastAt - a.lastAt)[0]?.id ?? null),
          catchError(() => of(null)),
        );
      }),
    ),
    { initialValue: null },
  );

  readonly chatId = computed(() => this.localChatId() ?? this.memberChatId());

  readonly chat = toSignal(
    toObservable(this.chatId).pipe(
      switchMap((id) =>
        id
          ? (docData(doc(this.firestore, `supportChats/${id}`), { idField: 'id' }) as Observable<SupportChat | undefined>).pipe(
              map((c) => c ?? null),
              catchError(() => of(null)),
            )
          : of(null),
      ),
    ),
    { initialValue: null },
  );

  private readonly serverMessages = toSignal(
    toObservable(computed(() => (this.isOpen() ? this.chatId() : null))).pipe(
      switchMap((id) =>
        id
          ? (collectionData(query(collection(this.firestore, `supportChats/${id}/messages`), orderBy('createdAt')), {
              idField: 'id',
            }) as Observable<SupportMessage[]>).pipe(catchError(() => of([] as SupportMessage[])))
          : of([] as SupportMessage[]),
      ),
    ),
    { initialValue: [] as SupportMessage[] },
  );

  /** Gönderilmekte olan / gönderilemeyen mesajlar (sunucudan gelene kadar). */
  private readonly outbox = signal<SupportMessage[]>([]);

  readonly messages = computed(() => {
    const server = this.serverMessages();
    const texts = new Set(server.filter((m) => m.from === 'user').map((m) => m.text));
    return [...server, ...this.outbox().filter((m) => m.failed || !texts.has(m.text))];
  });

  readonly settings = toSignal(
    toObservable(this.isOpen).pipe(
      switchMap((open) =>
        open
          ? (docData(doc(this.firestore, 'supportSettings/public')) as Observable<SupportPublic | undefined>).pipe(
              map((s) => s ?? {}),
              catchError(() => of({} as SupportPublic)),
            )
          : of(null),
      ),
    ),
    { initialValue: null },
  );

  private readonly seenAt = signal(0);

  /** Okunmamış yönetici cevabı var mı (balondaki rozet). */
  readonly unread = computed(() => {
    const c = this.chat();
    if (!c || c.lastFrom !== 'admin' || this.isOpen()) return false;
    return c.lastAt > Math.max(this.seenAt(), Number(read(SEEN_PREFIX + c.id) ?? 0));
  });

  readonly adminTyping = computed(() => {
    const c = this.chat();
    return !!c && Date.now() - (c.adminTypingAt ?? 0) < 8000;
  });

  open(): void {
    this.activated.set(true);
    this.isOpen.set(true);
    this.markSeen();
  }

  close(): void {
    this.markSeen();
    this.isOpen.set(false);
  }

  markSeen(): void {
    const id = this.chatId();
    if (!id) return;
    const now = Date.now();
    write(SEEN_PREFIX + id, String(now));
    this.seenAt.set(now);
  }

  /** Yeni sohbet: misafirin eski sohbetini bu cihazdan unutur. */
  forget(): void {
    write(KEY, null);
    this.stored.set(null);
  }

  async send(text: string, extra: { name?: string; email?: string; topic?: string; consent?: boolean; turnstileToken?: string } = {}): Promise<void> {
    const temp: SupportMessage = { id: `tmp-${Date.now()}`, from: 'user', text: text.trim(), senderName: '', createdAt: Date.now(), pending: true };
    this.outbox.update((o) => [...o.filter((m) => !m.failed), temp]);
    try {
      const call = httpsCallableFromURL<Record<string, unknown>, { chatId: string }>(this.functions, apiUrl('destekMesaj'));
      const res = await call({
        chatId: this.chatId(),
        text,
        pageUrl: location.pathname,
        ...extra,
      });
      const rec: StoredChat = { id: res.data.chatId, at: Date.now(), uid: this.uid() };
      write(KEY, JSON.stringify(rec));
      this.stored.set(rec);
      this.activated.set(true);
      this.markSeen();
    } catch (err) {
      this.outbox.update((o) => o.map((m) => (m.id === temp.id ? { ...m, pending: false, failed: true } : m)));
      throw err;
    }
  }
}
