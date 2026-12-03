import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth';
import { FirestoreService } from '../../../core/services/firestore';
import {
  PromotionChoice,
  levelChangeMessage,
  needsPromotion,
  promotionChoices,
  promotionUpdate,
  schoolYearLabel,
  schoolYearOf,
} from '../../../core/grade-promotion';

const LATER_KEY = 'odivon.gradePromotion.later';

/** Yeni ders yılı: öğrenciye bir kez "kaçıncı sınıftasın?" diye sorar. */
@Component({
  selector: 'app-grade-promotion-modal',
  template: `
    @if (done(); as msg) {
      <div class="gp-backdrop" role="dialog" aria-modal="true" aria-labelledby="gp-done">
        <div class="gp-card">
          <div class="gp-icon" aria-hidden="true">🎉</div>
          <h2 id="gp-done">Sınıfın güncellendi</h2>
          <p>{{ msg }}</p>
          <div class="gp-actions">
            @if (lgs()) {
              <button class="btn outline" type="button" (click)="go('/lgs')">LGS sayfasına git</button>
            }
            <button class="btn primary" type="button" (click)="done.set(null)">Harika!</button>
          </div>
        </div>
      </div>
    } @else if (show()) {
      <div class="gp-backdrop" role="dialog" aria-modal="true" aria-labelledby="gp-title">
        <div class="gp-card">
          <div class="gp-icon" aria-hidden="true">🎒</div>
          <h2 id="gp-title">{{ yearLabel }} ders yılı başladı!</h2>
          <p>{{ minik() ? 'Minik’imiz bu yıl hangi grupta? Etkinlikler ona göre ayarlansın.' : 'Kaçıncı sınıftasın? Testler, notlar ve öneriler yeni sınıfına göre ayarlansın.' }}</p>
          <div class="gp-choices">
            @for (c of choices(); track c.label) {
              <button type="button" class="btn" [class.primary]="c.primary" [class.outline]="!c.primary"
                      [disabled]="saving()" (click)="pick(c)">{{ c.label }}</button>
            }
          </div>
          @if (error()) { <p class="gp-err">{{ error() }}</p> }
          <button type="button" class="gp-later" (click)="later()">Daha sonra sor</button>
        </div>
      </div>
    }
  `,
  styles: `
    .gp-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(15, 23, 42, 0.55); }
    .gp-card { width: 100%; max-width: 420px; background: #fff; color: #1e293b; border-radius: 18px; padding: 24px; text-align: center; box-shadow: 0 20px 50px rgba(15, 23, 42, 0.3); }
    .gp-icon { font-size: 2.6rem; }
    h2 { margin: 6px 0 8px; font-size: 1.3rem; }
    p { margin: 0 0 16px; color: #475569; line-height: 1.5; }
    .gp-choices { display: grid; gap: 8px; }
    .gp-actions { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
    .gp-later { margin-top: 12px; background: none; border: 0; color: #64748b; text-decoration: underline; cursor: pointer; font: inherit; font-size: 0.85rem; }
    .gp-err { color: #b91c1c; margin: 10px 0 0; font-size: 0.85rem; }
  `,
})
export class GradePromotionModal {
  private auth = inject(AuthService);
  private fs = inject(FirestoreService);
  private router = inject(Router);

  private user = toSignal(this.auth.appUser$, { initialValue: null });
  private postponed = signal(readLater() === schoolYearOf(Date.now()));
  readonly yearLabel = schoolYearLabel(schoolYearOf(Date.now()));

  saving = signal(false);
  error = signal<string | null>(null);
  done = signal<string | null>(null);
  lgs = signal(false);

  minik = computed(() => this.user()?.gradeLevel === 'okuloncesi');
  show = computed(() => !this.postponed() && needsPromotion(this.user()));
  choices = computed(() => {
    const u = this.user();
    return u ? promotionChoices(u) : [];
  });

  async pick(c: PromotionChoice) {
    const u = this.user();
    if (!u) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.fs.updateUserProfile(u.uid, promotionUpdate(c));
      const from = u.grade ?? 0;
      this.lgs.set(c.grade === 8);
      this.done.set(
        c.gradeLevel === 'okuloncesi'
          ? 'Tamam! Minik etkinlikleri yeni yaş grubuna göre ayarlandı.'
          : c.grade === from
          ? `Tamam, ${from}. sınıf içerikleriyle devam ediyoruz.`
          : levelChangeMessage(from, c.grade) ?? `${c.grade}. sınıfa hoş geldin! İçerikler yeni sınıfına göre ayarlandı.`
      );
    } catch (err: any) {
      this.error.set(`Kaydedilemedi: ${err?.message ?? err}`);
    } finally {
      this.saving.set(false);
    }
  }

  later() {
    try {
      sessionStorage.setItem(LATER_KEY, String(schoolYearOf(Date.now())));
    } catch {
      /* private mode */
    }
    this.postponed.set(true);
  }

  go(path: string) {
    this.done.set(null);
    this.router.navigateByUrl(path);
  }
}

function readLater(): number | null {
  try {
    const v = sessionStorage.getItem(LATER_KEY);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
}
