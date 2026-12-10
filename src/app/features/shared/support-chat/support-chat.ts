import {
  AfterViewChecked,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { ONLINE_WINDOW, SUPPORT_TOPICS, SupportService } from '../../../core/services/support';
import { environment } from '../../../../environments/environment';
import { AnalyticsService } from '../../../core/services/analytics';
import type { AppUser } from '../../../models/user';

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id?: string) => void;
    };
  }
}

/** Balonun gizlendiği sayfalar: sınav, oyun, sunum ve tam ekran araçlar. */
const HIDDEN_PREFIXES = [
  '/test/', '/oyun/', '/oyunlar/', '/minik', '/konu/', '/sinav/', '/canli/', '/sunum/', '/duello/', '/odev/',
  '/araclar/', '/canlandirma/', '/simulasyon/', '/okuma/', '/ogretmen/canli/', '/kutuphane/', '/eposta-dogrula',
];

export function supportHiddenOn(url: string): boolean {
  const path = url.split(/[?#]/)[0];
  return HIDDEN_PREFIXES.some((p) => path.startsWith(p)) || /^\/ogretmen\/sunum\/[^/]+\/sun/.test(path);
}

const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let turnstileLoading: Promise<void> | null = null;
function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  turnstileLoading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = TURNSTILE_SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      turnstileLoading = null;
      reject(new Error('turnstile'));
    };
    document.head.appendChild(s);
  });
  return turnstileLoading;
}

/** Sağ altta canlı destek balonu; mesajlar yönetim panelindeki Canlı Destek sayfasına düşer. */
@Component({
  selector: 'app-support-chat',
  imports: [RouterLink],
  template: `
    @if (visible()) {
      @if (!support.isOpen()) {
        <button
          type="button"
          class="sc-fab"
          [class.raised]="raised()"
          [class.banner]="bannerOpen()"
          (click)="support.open()"
          [attr.aria-label]="support.unread() ? 'Canlı destek: yeni cevap var' : 'Canlı destek'"
        >
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            <path fill="currentColor" d="M12 3C6.5 3 2 6.9 2 11.7c0 2.4 1.1 4.6 3 6.2-.2 1.3-.8 2.6-1.9 3.6 2 0 3.8-.7 5.1-1.7 1.2.4 2.5.6 3.8.6 5.5 0 10-3.9 10-8.7S17.5 3 12 3z"/>
          </svg>
          @if (support.unread()) { <span class="sc-badge">1</span> }
        </button>
      } @else {
        <section class="sc-panel" role="dialog" aria-label="Odivon canlı destek">
          <header>
            <div class="sc-avatar" aria-hidden="true">O</div>
            <div class="sc-head">
              <strong>Odivon Destek</strong>
              <small>
                <span class="dot" [class.on]="online()"></span>
                {{ online() ? 'Çevrimiçi · genelde birkaç dakikada yanıtlıyoruz' : 'Şu an çevrimdışıyız · mesajınızı bırakın' }}
              </small>
            </div>
            @if (support.chatId() && isGuest()) {
              <button type="button" class="icon" title="Yeni sohbet" (click)="newChat()">↺</button>
            }
            <button type="button" class="icon" title="Kapat" (click)="support.close()">✕</button>
          </header>

          @if (disabled()) {
            <div class="sc-empty">
              Canlı destek şu an kapalı. Bize <a href="mailto:info@odivon.com">info&#64;odivon.com</a> adresinden ulaşabilirsiniz.
            </div>
          } @else {
            <div class="sc-msgs" #scroller>
              <div class="sc-msg admin"><span class="txt">Merhaba{{ firstName() ? ' ' + firstName() : '' }}! 👋 Size nasıl yardımcı olabiliriz?</span></div>
              @for (m of support.messages(); track m.id) {
                <div class="sc-msg" [class.me]="m.from === 'user'" [class.admin]="m.from !== 'user'" [class.failed]="m.failed">
                  @if (m.from === 'admin' && m.senderName) { <span class="who">{{ m.senderName }}</span> }
                  <span class="txt">{{ m.text }}</span>
                  <span class="meta">
                    @if (m.pending) { gönderiliyor… } @else if (m.failed) { gönderilemedi } @else { {{ time(m.createdAt) }} }
                  </span>
                </div>
              }
              @if (support.adminTyping()) {
                <div class="sc-msg admin typing"><span></span><span></span><span></span></div>
              }
              @if (seen()) { <div class="sc-seen">Görüldü</div> }
              @if (support.chat()?.status === 'closed') {
                <div class="sc-note">Bu sohbet kapatıldı. Yeni bir mesaj yazarsanız yeniden açılır.</div>
              }
            </div>

            @if (!support.chatId()) {
              <div class="sc-topics" role="group" aria-label="Konu">
                @for (t of topics; track t.id) {
                  <button type="button" [class.on]="topic() === t.id" (click)="topic.set(t.id)">{{ t.label }}</button>
                }
              </div>
              @if (isGuest()) {
                <div class="sc-guest">
                  <input type="text" maxlength="80" placeholder="Adınız *" autocomplete="name"
                    [value]="name()" (input)="name.set($any($event.target).value)" aria-label="Adınız" />
                  <input type="email" maxlength="120" placeholder="E-posta (isteğe bağlı)" autocomplete="email"
                    [value]="email()" (input)="email.set($any($event.target).value)" aria-label="E-posta"
                    [class.bad]="emailInvalid()" [attr.aria-invalid]="emailInvalid()" />
                  @if (emailInvalid()) { <small class="sc-hint">E-posta adresi geçerli görünmüyor (ör. ad&#64;ornek.com).</small> }
                  <label class="sc-consent">
                    <input type="checkbox" [checked]="consent()" (change)="consent.set($any($event.target).checked)" />
                    <span><a routerLink="/kvkk" target="_blank">Aydınlatma metnini</a> okudum; mesajımın yanıtlanması için işlenmesini kabul ediyorum.</span>
                  </label>
                  <div #turnstileBox class="sc-turnstile"></div>
                </div>
              }
            }

            @if (error()) { <div class="sc-error" role="alert">{{ error() }}</div> }

            <form (submit)="$event.preventDefault(); submit()">
              <textarea
                rows="1"
                maxlength="1000"
                placeholder="Mesajınızı yazın…"
                [value]="draft()"
                (input)="draft.set($any($event.target).value)"
                (keydown.enter)="onEnter($any($event))"
                aria-label="Mesaj"
              ></textarea>
              <button type="submit" class="send" [disabled]="!canSend()" aria-label="Gönder">➤</button>
            </form>
            <footer>Şifre, T.C. kimlik no veya kart bilgisi paylaşmayın.</footer>
          }
        </section>
      }
    }
  `,
  styleUrl: './support-chat.scss',
})
export class SupportChat implements AfterViewChecked, OnDestroy {
  support = inject(SupportService);
  private router = inject(Router);
  private analytics = inject(AnalyticsService);
  /** Çerez onayı şeridi açıkken balon onun üstünde durur. */
  bannerOpen = computed(() => this.analytics.consent() === null);

  /** Giriş yapmış kullanıcı (yoksa misafir). */
  user = input<AppUser | null>(null);
  /** Odi düğmesi de görünüyorsa balon onun üstüne çıkar. */
  raised = input(false);

  readonly topics = SUPPORT_TOPICS;
  draft = signal('');
  name = signal('');
  email = signal('');
  consent = signal(false);
  topic = signal<string>('diger');
  error = signal('');
  sending = signal(false);
  private turnstileToken = signal('');
  private turnstileId: string | null = null;
  private now = signal(Date.now());
  private timer = setInterval(() => this.now.set(Date.now()), 20_000);

  @ViewChild('scroller') scroller?: ElementRef<HTMLDivElement>;
  @ViewChild('turnstileBox') set turnstileBox(el: ElementRef<HTMLDivElement> | undefined) {
    if (el && !this.turnstileId && environment.turnstileSiteKey) void this.renderTurnstile(el.nativeElement);
    if (!el) this.turnstileId = null;
  }
  private lastCount = -1;

  private url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  isGuest = computed(() => !this.user());
  firstName = computed(() => (this.user()?.displayName ?? '').split(' ')[0]);

  visible = computed(() => {
    const u = this.user();
    if (u?.role === 'admin' || u?.gradeLevel === 'okuloncesi') return false;
    return !supportHiddenOn(this.url());
  });

  disabled = computed(() => this.support.settings()?.enabled === false);
  online = computed(() => this.now() - (this.support.settings()?.adminOnlineAt ?? 0) < ONLINE_WINDOW);

  seen = computed(() => {
    const c = this.support.chat();
    return !!c && c.lastFrom === 'user' && c.adminSeenAt >= c.lastAt;
  });

  /** E-posta isteğe bağlı; yazıldıysa geçerli olmalı (Worker da aynı kontrolü yapar). */
  emailInvalid = computed(() => {
    const e = this.email().trim();
    return !!e && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
  });

  canSend = computed(() => {
    if (this.sending() || !this.draft().trim()) return false;
    if (!this.support.chatId() && this.isGuest()) {
      if (this.name().trim().length < 2 || !this.consent() || this.emailInvalid()) return false;
      if (environment.turnstileSiteKey && !this.turnstileToken()) return false;
    }
    return true;
  });

  constructor() {
    // Panel açıkken yeni cevap gelirse okundu say.
    effect(() => {
      const c = this.support.chat();
      if (c && this.support.isOpen() && c.lastFrom === 'admin') this.support.markSeen();
    });
  }

  ngAfterViewChecked(): void {
    if (!this.support.isOpen()) return;
    const n = this.support.messages().length + (this.support.adminTyping() ? 1 : 0);
    if (n !== this.lastCount && this.scroller) {
      this.lastCount = n;
      const el = this.scroller.nativeElement;
      el.scrollTop = el.scrollHeight;
    }
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  time(ms: number): string {
    return new Date(ms).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  }

  onEnter(e: KeyboardEvent): void {
    if (e.shiftKey) return;
    e.preventDefault();
    if (this.canSend()) void this.submit();
  }

  newChat(): void {
    this.support.forget();
    this.error.set('');
    this.lastCount = -1;
  }

  async submit(): Promise<void> {
    if (!this.canSend()) return;
    const text = this.draft().trim();
    const first = !this.support.chatId();
    this.error.set('');
    this.sending.set(true);
    this.draft.set('');
    try {
      await this.support.send(
        text,
        first
          ? {
              topic: this.topic(),
              ...(this.isGuest()
                ? { name: this.name().trim(), email: this.email().trim(), consent: this.consent(), turnstileToken: this.turnstileToken() }
                : {}),
            }
          : {},
      );
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message;
      this.error.set(msg && !/internal/i.test(msg) ? msg : 'Mesaj gönderilemedi. Bağlantınızı kontrol edip tekrar deneyin.');
      if (this.draft() === '') this.draft.set(text);
      if (first && this.turnstileId) {
        window.turnstile?.reset(this.turnstileId);
        this.turnstileToken.set('');
      }
    } finally {
      this.sending.set(false);
    }
  }

  private async renderTurnstile(el: HTMLElement): Promise<void> {
    try {
      await loadTurnstile();
      if (!el.isConnected || !window.turnstile) return;
      this.turnstileId = window.turnstile.render(el, {
        sitekey: environment.turnstileSiteKey,
        language: 'tr',
        size: 'flexible',
        callback: (t: string) => this.turnstileToken.set(t),
        'expired-callback': () => this.turnstileToken.set(''),
        'error-callback': () => this.turnstileToken.set(''),
      });
    } catch {
      this.error.set('Robot doğrulaması yüklenemedi. Sayfayı yenileyin.');
    }
  }
}
