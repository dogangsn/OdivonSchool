import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/services/auth';
import { ReferralRow, ReferralService, ReferralStats } from '../../core/services/referral';
import {
  CLAIM_WINDOW_DAYS,
  INVITEE_PRO_DAYS,
  INVITEE_XP,
  INVITER_XP,
  MAX_REWARDED_INVITES,
  REFERRAL_MILESTONES,
  inviteLink,
  nextMilestone,
} from '../../core/referral';
import { badgeById } from '../../games/scoring';

/** /davet: kişisel davet linki, ödül tablosu ve davet edilen arkadaşlar. */
@Component({
  selector: 'app-invite-page',
  template: `
    <section class="container inv">
      <header class="inv-hero card">
        <div class="inv-emoji" aria-hidden="true">💌</div>
        <div>
          <h1>Arkadaşını davet et, XP kazan</h1>
          <p>
            Linkini paylaş. Arkadaşın bu linkle üye olup e-postasını doğruladığında
            sen <strong>+{{ inviterXp }} XP</strong>, o da <strong>+{{ inviteeXp }} XP</strong> ve
            <strong>{{ inviteeDays }} gün Pro</strong> kazanır.
          </p>
        </div>
      </header>

      @if (error()) {
        <div class="t-alert danger">{{ error() }}</div>
      } @else if (!stats()) {
        <div class="card inv-loading">Davet linkin hazırlanıyor…</div>
      } @else {
        <div class="card inv-link">
          <h2>Davet linkin</h2>
          <div class="inv-row">
            <input type="text" readonly [value]="link()" aria-label="Davet linki" (focus)="$any($event.target).select()" />
            <button type="button" class="btn primary" (click)="copy()">{{ copied() ? 'Kopyalandı ✓' : 'Kopyala' }}</button>
          </div>
          <div class="inv-code">Davet kodun: <strong>{{ stats()!.code }}</strong></div>
          <div class="inv-share">
            <a class="btn outline" [href]="whatsapp()" target="_blank" rel="noopener">WhatsApp'ta paylaş</a>
            @if (canShare) {
              <button type="button" class="btn outline" (click)="share()">Diğer uygulamalar</button>
            }
          </div>
        </div>

        <div class="inv-stats">
          <div class="card stat"><span class="num">{{ stats()!.count }}</span><span>davet edilen arkadaş</span></div>
          <div class="card stat"><span class="num">{{ stats()!.xp }}</span><span>davetten XP</span></div>
          <div class="card stat"><span class="num">{{ stats()!.proDays }}</span><span>davetten Pro gün</span></div>
        </div>

        <div class="card">
          <h2>Basamak ödülleri</h2>
          @if (next(); as n) {
            <p class="inv-next">Sonraki ödüle <strong>{{ n.count - stats()!.count }}</strong> arkadaş kaldı.</p>
            <div class="inv-bar" role="progressbar" [attr.aria-valuenow]="stats()!.count" [attr.aria-valuemax]="n.count">
              <span [style.width.%]="(stats()!.count / n.count) * 100"></span>
            </div>
          } @else {
            <p class="inv-next">Tüm basamakları tamamladın, teşekkürler! 🏆</p>
          }
          <ul class="inv-steps">
            @for (m of milestones; track m.count) {
              <li [class.done]="stats()!.count >= m.count">
                <span class="step-n">{{ m.count }} arkadaş</span>
                <span>
                  @if (m.proDays) { {{ m.proDays }} gün Pro }
                  @if (m.proDays && m.badge) { + }
                  @if (m.badge) { {{ badgeLabel(m.badge) }} rozeti }
                </span>
                @if (stats()!.count >= m.count) { <span class="ok">✓</span> }
              </li>
            }
          </ul>
        </div>

        <div class="card">
          <h2>Davet ettiklerin</h2>
          @if (rows().length) {
            <ul class="inv-friends">
              @for (r of rows(); track r.createdAt) {
                <li>
                  <span>{{ r.inviteeName }}</span>
                  <small>{{ r.createdAt | date: 'd MMM y' }}</small>
                  <strong>+{{ r.inviterXp }} XP @if (r.inviterProDays) { · {{ r.inviterProDays }} gün Pro }</strong>
                </li>
              }
            </ul>
          } @else {
            <p class="muted">Henüz davetinle üye olan yok. Linkini sınıf arkadaşlarınla paylaş!</p>
          }
        </div>

        <details class="card inv-rules">
          <summary>Kurallar</summary>
          <ul>
            <li>Ödül, arkadaşın linkinle üye olup e-posta adresini doğruladığında verilir.</li>
            <li>Yalnızca yeni açılan hesaplar sayılır (en fazla {{ windowDays }} gün önce açılmış).</li>
            <li>Her arkadaş bir kez sayılır; kendi linkinle ikinci hesap açmak ödül vermez.</li>
            <li>İlk {{ maxInvites }} davet için XP ve Pro gün yazılır.</li>
            <li>Pro günleri aboneliğin varsa bitiş tarihine eklenir, yoksa Pro deneme olarak başlar.</li>
          </ul>
        </details>
      }
    </section>
  `,
  imports: [DatePipe],
  styles: `
    .inv { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; display: grid; gap: 16px; }
    .inv-hero { display: flex; gap: 16px; align-items: center; background: linear-gradient(135deg, #eef2ff, #fdf2f8); }
    .inv-emoji { font-size: 3rem; }
    h1 { margin: 0 0 6px; font-size: 1.5rem; }
    h2 { margin: 0 0 12px; font-size: 1.1rem; }
    .inv-hero p { margin: 0; color: #475569; line-height: 1.5; }
    .inv-row { display: flex; gap: 8px; }
    .inv-row input { flex: 1; min-width: 0; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font: inherit; background: #f8fafc; }
    .inv-code { margin: 10px 0; color: #475569; }
    .inv-code strong { letter-spacing: 2px; color: #1e293b; }
    .inv-share { display: flex; gap: 8px; flex-wrap: wrap; }
    .inv-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
    .stat { display: grid; text-align: center; gap: 2px; color: #64748b; font-size: 0.85rem; }
    .stat .num { font-size: 1.6rem; font-weight: 700; color: #4f46e5; }
    .inv-next { margin: 0 0 8px; color: #475569; }
    .inv-bar { height: 10px; background: #e2e8f0; border-radius: 99px; overflow: hidden; margin-bottom: 12px; }
    .inv-bar span { display: block; height: 100%; background: linear-gradient(90deg, #6366f1, #ec4899); }
    .inv-steps, .inv-friends { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
    .inv-steps li, .inv-friends li { display: flex; gap: 12px; align-items: center; padding: 10px 12px; border-radius: 10px; background: #f8fafc; }
    .inv-steps li.done { background: #ecfdf5; }
    .step-n { font-weight: 700; min-width: 90px; }
    .ok { margin-left: auto; color: #059669; font-weight: 700; }
    .inv-friends small { color: #64748b; }
    .inv-friends strong { margin-left: auto; color: #4f46e5; font-size: 0.9rem; }
    .inv-rules summary { cursor: pointer; font-weight: 600; }
    .inv-rules ul { margin: 10px 0 0; padding-left: 18px; color: #475569; line-height: 1.6; }
    .muted { color: #64748b; margin: 0; }
    @media (max-width: 560px) {
      .inv-hero { flex-direction: column; text-align: center; }
      .inv-row { flex-direction: column; }
      .inv-stats { grid-template-columns: 1fr; }
    }
  `,
})
export class InvitePage {
  private referral = inject(ReferralService);
  private auth = inject(AuthService);
  private user = toSignal(this.auth.appUser$, { initialValue: null });

  readonly inviterXp = INVITER_XP;
  readonly inviteeXp = INVITEE_XP;
  readonly inviteeDays = INVITEE_PRO_DAYS;
  readonly windowDays = CLAIM_WINDOW_DAYS;
  readonly maxInvites = MAX_REWARDED_INVITES;
  readonly milestones = REFERRAL_MILESTONES;
  readonly canShare = typeof navigator !== 'undefined' && 'share' in navigator;

  stats = signal<ReferralStats | null>(null);
  rows = signal<ReferralRow[]>([]);
  error = signal<string | null>(null);
  copied = signal(false);

  link = computed(() => (this.stats() ? inviteLink(this.stats()!.code) : ''));
  next = computed(() => nextMilestone(this.stats()?.count ?? 0));
  private message = computed(
    () => `Odivon'da birlikte çalışalım! Bu linkle üye olursan ${INVITEE_XP} XP ve ${INVITEE_PRO_DAYS} gün Pro hediye: ${this.link()}`
  );
  whatsapp = computed(() => `https://wa.me/?text=${encodeURIComponent(this.message())}`);

  constructor() {
    void this.load();
  }

  private async load() {
    try {
      this.stats.set(await this.referral.myStats());
      const uid = this.auth.currentUser()?.uid ?? this.user()?.uid;
      if (uid) this.rows.set(await this.referral.myReferrals(uid).catch(() => []));
    } catch (err) {
      console.error('[InvitePage] load failed:', err);
      this.error.set('Davet linkin şu an hazırlanamadı. Biraz sonra tekrar dene.');
    }
  }

  badgeLabel(id: string): string {
    const b = badgeById(id);
    return b ? `${b.emoji} ${b.title}` : id;
  }

  async copy() {
    try {
      await navigator.clipboard.writeText(this.link());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      /* input seçilebilir durumda */
    }
  }

  async share() {
    try {
      await navigator.share({ title: 'Odivon davetiyesi', text: this.message(), url: this.link() });
    } catch {
      /* kullanıcı vazgeçti */
    }
  }
}
