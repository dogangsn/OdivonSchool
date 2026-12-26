import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../core/services/auth';
import { normalizeRoomCode } from '../../../models/duel-live';

/**
 * Ana sayfa (herkese açık) ve öğrenci paneli için Düello tanıtım bandı.
 * Tek tıkla /duello'ya götürür; misafir authGuard ile girişe gider ve sonra geri döner.
 * Kod kutusu doğrudan /duello/:code odasına yönlendirir.
 */
@Component({
  selector: 'app-duel-promo',
  imports: [RouterLink],
  templateUrl: './duel-promo.html',
  styleUrl: './duel-promo.scss',
})
export class DuelPromo {
  private auth = inject(AuthService);
  private router = inject(Router);

  /** Panelde daha kısa bir bant gösterilir. */
  compact = input(false);

  private appUser = toSignal(this.auth.appUser$, { initialValue: null });
  signedIn = computed(() => !!this.appUser());

  code = signal('');
  codeError = signal(false);

  onCode(value: string) {
    this.code.set(value.toUpperCase());
    this.codeError.set(false);
  }

  join(event: Event) {
    event.preventDefault();
    const code = normalizeRoomCode(this.code());
    if (!code) {
      this.codeError.set(true);
      return;
    }
    void this.router.navigate(['/duello', code]);
  }
}
