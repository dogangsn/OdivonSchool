import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { ParentService } from '../../../core/services/parent';
import { ParentLink } from '../../../models/parent';

/** Profil → Veli bağlantısı: the student makes a code and sees linked parents. */
@Component({
  selector: 'app-parent-link',
  template: `
    <div class="card form-card parent-link">
      <h2 class="card-title">👨‍👩‍👧 Veli bağlantısı</h2>
      <p class="card-desc">
        Velin kendi veli hesabında bu kodu yazınca çalışmalarını (testler, seri, zorlandığın konular) görebilir.
        Veli hiçbir şeyi değiştiremez, sadece görür.
      </p>
      @if (code(); as c) {
        <div class="code-box">
          <span class="code">{{ c }}</span>
          <small>24 saat geçerli · Velin odivonschool.com'da "Ben veliyim" ile kayıt olup <b>Veli Paneli</b>'ne bu kodu yazar.</small>
        </div>
      } @else {
        <button type="button" class="btn primary" [disabled]="busy()" (click)="make()">
          {{ busy() ? 'Oluşturuluyor…' : 'Veli kodu oluştur' }}
        </button>
      }
      @if (error()) { <div class="t-alert danger">{{ error() }}</div> }

      @if (parents().length) {
        <h3>Bağlı veliler</h3>
        <ul class="plist">
          @for (p of parents(); track p.parentUid) {
            <li>
              <span>{{ p.parentName }}</span>
              <button type="button" class="btn ghost sm" (click)="remove(p)">Kaldır</button>
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    .code-box { display: grid; gap: 6px; padding: 14px; border-radius: 12px; background: var(--primary-light); }
    .code { font-size: 2rem; font-weight: 800; letter-spacing: 8px; color: var(--primary); font-family: ui-monospace, monospace; }
    .code-box small { color: var(--text-secondary, #64748b); line-height: 1.45; }
    h3 { font-size: 1rem; margin: 18px 0 6px; }
    .plist { list-style: none; padding: 0; margin: 0; }
    .plist li { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--border, #e2e8f0); }
    .t-alert { margin-top: 10px; }
  `,
})
export class ParentLinkCard {
  private auth = inject(AuthService);
  private parentsSvc = inject(ParentService);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  parents = toSignal(
    this.auth.authState$.pipe(switchMap((u) => (u ? this.parentsSvc.parentsOf(u.uid) : of([])))),
    { initialValue: [] as ParentLink[] }
  );
  code = signal<string | null>(null);
  busy = signal(false);
  error = signal<string | null>(null);

  async make() {
    const u = this.user();
    if (!u) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const invite = await this.parentsSvc.createInvite({ ...u, uid: u.uid });
      this.code.set(invite.code);
    } catch (err) {
      console.error('[ParentLink] invite failed:', err);
      this.error.set('Kod oluşturulamadı. Biraz sonra tekrar dene.');
    } finally {
      this.busy.set(false);
    }
  }

  async remove(p: ParentLink) {
    const u = this.user();
    if (!u || !confirm(`${p.parentName} artık çalışmalarını göremeyecek. Emin misin?`)) return;
    await this.parentsSvc.removeParent(u.uid, p.parentUid);
  }
}
