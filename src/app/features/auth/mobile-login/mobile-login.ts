import { Component, OnInit, inject, signal } from '@angular/core';
import { Auth, signInWithCustomToken } from '@angular/fire/auth';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

/** Only internal paths; anything else falls back to the panel. */
export function safeReturnPath(raw: string | null | undefined): string {
  return raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\') ? raw : '/panel/anasayfa';
}

/**
 * /mobil-giris?donus=/deneme#t=<custom token>
 * Mobil uygulama (OdivonSchoolMobile) uygulama içinde bir web sayfası açarken
 * önce buraya gelir: Worker'ın /api/mobilOturum ile ürettiği kısa ömürlü token
 * ile oturum açılır, sonra istenen sayfaya geçilir. Token URL'nin #parçasında
 * taşınır, böylece sunucu günlüklerine ve Referer başlığına düşmez.
 */
@Component({
  selector: 'app-mobile-login',
  imports: [RouterLink],
  template: `
    <div class="container" style="padding: 4rem 1rem; text-align: center">
      @if (error()) {
        <p>{{ error() }}</p>
        <a class="btn btn-primary" routerLink="/giris" [queryParams]="{ donus: back }">Giriş yap</a>
      } @else {
        <p>Oturum açılıyor…</p>
      }
    </div>
  `,
})
export class MobileLogin implements OnInit {
  private auth = inject(Auth);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  error = signal<string | null>(null);
  back = safeReturnPath(this.route.snapshot.queryParamMap.get('donus'));

  async ngOnInit() {
    const token = new URLSearchParams((this.route.snapshot.fragment ?? '').replace(/^#/, '')).get('t');
    // Remove the token from the address bar / history right away.
    history.replaceState(history.state, '', location.pathname + location.search);
    if (!token) {
      this.router.navigateByUrl(this.back, { replaceUrl: true });
      return;
    }
    try {
      await signInWithCustomToken(this.auth, token);
      this.router.navigateByUrl(this.back, { replaceUrl: true });
    } catch (err) {
      console.warn('[MobileLogin] custom token sign-in failed', err);
      this.error.set('Oturum aktarılamadı. Lütfen bir kez giriş yapın.');
    }
  }
}
