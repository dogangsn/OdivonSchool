import { Component, inject, signal } from '@angular/core';
import { A11yService } from '../../../core/services/a11y';

/** Header "Aa" menu: okuma dostu yazı tipi, yazı boyutu, aralık, kontrast, hareket, sesli okuma. */
@Component({
  selector: 'app-a11y-menu',
  template: `
    <div class="a11y-wrap">
      <button type="button" class="a11y-btn" (click)="open.set(!open())" [attr.aria-expanded]="open()" aria-label="Erişilebilirlik ve okuma ayarları" title="Okuma ayarları">Aa</button>
      @if (open()) {
        <div class="a11y-backdrop" (click)="open.set(false)"></div>
        <div class="a11y-pop" role="dialog" aria-label="Erişilebilirlik ayarları" (keydown.escape)="open.set(false)">
          <h3>Okuma ve erişilebilirlik</h3>
          @let p = a11y.prefs();
          <label class="sw"><input type="checkbox" [checked]="p.readFont" (change)="a11y.set('readFont', $any($event.target).checked)" /> <span><b>Okuma dostu yazı tipi</b><small>Disleksi ve okuma güçlüğü için daha açık harfler</small></span></label>
          <div class="sizes" role="radiogroup" aria-label="Yazı boyutu">
            <span>Yazı boyutu</span>
            @for (s of sizes; track s.v) {
              <button type="button" role="radio" [attr.aria-checked]="p.size === s.v" [class.on]="p.size === s.v" (click)="a11y.set('size', s.v)" [style.font-size.px]="s.px">A</button>
            }
          </div>
          <label class="sw"><input type="checkbox" [checked]="p.spacing" (change)="a11y.set('spacing', $any($event.target).checked)" /> <span><b>Geniş harf ve satır aralığı</b></span></label>
          <label class="sw"><input type="checkbox" [checked]="p.contrast" (change)="a11y.set('contrast', $any($event.target).checked)" /> <span><b>Yüksek kontrast</b></span></label>
          <label class="sw"><input type="checkbox" [checked]="p.reduceMotion" (change)="a11y.set('reduceMotion', $any($event.target).checked)" /> <span><b>Animasyonları azalt</b></span></label>
          @if (a11y.ttsSupported) {
            <label class="sw"><input type="checkbox" [checked]="p.tts" (change)="a11y.set('tts', $any($event.target).checked)" /> <span><b>Sorularda 🔊 sesli oku</b><small>Soruyu ve şıkları Türkçe okur</small></span></label>
          }
          <button type="button" class="reset" (click)="a11y.reset()">Varsayılana dön</button>
        </div>
      }
    </div>
  `,
  styles: `
    .a11y-wrap { position: relative; }
    .a11y-btn { width: 38px; height: 38px; border-radius: 10px; border: 1px solid var(--border, #e2e8f0); background: var(--surface, #fff); color: inherit; font-weight: 800; cursor: pointer; }
    .a11y-backdrop { position: fixed; inset: 0; z-index: 199; }
    .a11y-pop { position: absolute; right: 0; top: 46px; z-index: 200; width: min(320px, calc(100vw - 24px)); padding: 14px; border-radius: 14px; background: var(--surface, #fff); color: var(--text-main, #0f172a); box-shadow: 0 16px 40px rgba(15, 23, 42, 0.18); border: 1px solid var(--border, #e2e8f0); display: flex; flex-direction: column; gap: 10px; }
    h3 { margin: 0; font-size: 1rem; }
    .sw { display: flex; gap: 10px; align-items: flex-start; cursor: pointer; font-size: 0.9rem; }
    .sw input { margin-top: 3px; width: 18px; height: 18px; }
    .sw span { display: flex; flex-direction: column; }
    .sw small { color: var(--text-muted, #64748b); font-size: 0.78rem; }
    .sizes { display: flex; align-items: center; gap: 6px; font-size: 0.9rem; font-weight: 700; }
    .sizes span { flex: 1; }
    .sizes button { width: 38px; height: 34px; border-radius: 8px; border: 1px solid var(--border, #cbd5e1); background: transparent; color: inherit; cursor: pointer; font-weight: 800; }
    .sizes button.on { background: #4f46e5; color: #fff; border-color: #4f46e5; }
    .reset { align-self: flex-start; border: 0; background: none; color: #4f46e5; cursor: pointer; padding: 0; font-weight: 600; }
    @media (max-width: 768px) {
      .a11y-pop { position: fixed; top: 68px; left: auto; right: 12px; width: min(340px, calc(100vw - 24px)); max-height: calc(100dvh - 88px); overflow-y: auto; }
    }
  `,
})
export class A11yMenu {
  a11y = inject(A11yService);
  open = signal(false);
  readonly sizes: { v: 0 | 1 | 2; px: number }[] = [
    { v: 0, px: 13 },
    { v: 1, px: 16 },
    { v: 2, px: 19 },
  ];
}
