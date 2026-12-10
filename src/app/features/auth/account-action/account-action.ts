import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  Auth,
  applyActionCode,
  checkActionCode,
  confirmPasswordReset,
  verifyPasswordResetCode,
} from '@angular/fire/auth';
import { AuthService } from '../../../core/services/auth';

type View = 'loading' | 'verified' | 'reset-form' | 'reset-done' | 'recovered' | 'error';

/**
 * Odivon'un kendi "hesap işlemi" sayfası: e-postadaki doğrulama ve şifre
 * sıfırlama bağlantıları buraya gelir (Firebase'in İngilizce sayfası yerine).
 * Firebase Console > Authentication > Templates > "Customize action URL"
 * https://school.odivon.com/hesap-islem yapılırsa Firebase e-postaları da buraya düşer.
 */
@Component({
  selector: 'app-account-action',
  imports: [RouterLink, FormsModule],
  templateUrl: './account-action.html',
  styleUrl: './account-action.scss',
})
export class AccountAction implements OnInit {
  private auth = inject(Auth);
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  view = signal<View>('loading');
  errorText = signal('');
  resetEmail = signal('');
  restoredEmail = signal('');
  signedIn = signal(false);
  password = '';
  password2 = '';
  saving = signal(false);
  formError = signal<string | null>(null);
  showPassword = signal(false);

  private code = '';

  async ngOnInit() {
    const q = this.route.snapshot.queryParamMap;
    const mode = q.get('mode');
    this.code = q.get('oobCode') ?? '';
    // Kodu adres çubuğundan kaldır (geçmişte / paylaşılan ekran görüntüsünde kalmasın).
    history.replaceState(history.state, '', location.pathname);

    if (!this.code) return this.fail('Bağlantı eksik görünüyor. E-postadaki bağlantıyı yeniden açmayı dene.');
    try {
      if (mode === 'verifyEmail') await this.verifyEmail();
      else if (mode === 'resetPassword') await this.prepareReset();
      else if (mode === 'recoverEmail') await this.recoverEmail();
      else this.fail('Bu bağlantı tanınmadı.');
    } catch (err) {
      this.fail(this.messageFor(err));
    }
  }

  private async verifyEmail() {
    await applyActionCode(this.auth, this.code);
    const user = this.auth.currentUser;
    if (user) {
      try {
        await user.reload();
        await user.getIdToken(true);
      } catch {
        /* sayfa yine de başarı gösterir */
      }
    }
    this.signedIn.set(!!user);
    this.view.set('verified');
  }

  private async prepareReset() {
    this.resetEmail.set(await verifyPasswordResetCode(this.auth, this.code));
    this.view.set('reset-form');
  }

  private async recoverEmail() {
    const info = await checkActionCode(this.auth, this.code);
    await applyActionCode(this.auth, this.code);
    this.restoredEmail.set(info.data.email ?? '');
    this.view.set('recovered');
  }

  async saveNewPassword() {
    this.formError.set(null);
    if (this.password.length < 6) return this.formError.set('Şifre en az 6 karakter olmalı.');
    if (this.password !== this.password2) return this.formError.set('Şifreler birbirini tutmuyor.');
    this.saving.set(true);
    try {
      await confirmPasswordReset(this.auth, this.code, this.password);
      this.view.set('reset-done');
    } catch (err) {
      this.formError.set(this.messageFor(err));
    } finally {
      this.saving.set(false);
    }
  }

  async continue() {
    this.router.navigateByUrl(this.signedIn() ? await this.authService.homeUrl() : '/giris');
  }

  private fail(text: string) {
    this.errorText.set(text);
    this.view.set('error');
  }

  private messageFor(err: unknown): string {
    const code = (err as { code?: string })?.code ?? '';
    switch (code) {
      case 'auth/expired-action-code':
        return 'Bu bağlantının süresi dolmuş. Uygulamadan yeni bir e-posta isteyebilirsin.';
      case 'auth/invalid-action-code':
        return 'Bu bağlantı geçersiz ya da daha önce kullanılmış. Hesabın zaten doğrulanmış olabilir; giriş yapmayı dene.';
      case 'auth/user-disabled':
        return 'Bu hesap devre dışı bırakılmış. Destek ekibiyle iletişime geç.';
      case 'auth/user-not-found':
        return 'Bu bağlantıya ait hesap bulunamadı.';
      case 'auth/weak-password':
        return 'Şifre çok zayıf. En az 6 karakterli, tahmin edilmesi zor bir şifre seç.';
      case 'auth/network-request-failed':
        return 'İnternet bağlantını kontrol edip sayfayı yenile.';
      default:
        return 'Bir şeyler ters gitti. Sayfayı yenileyip tekrar dene.';
    }
  }
}
