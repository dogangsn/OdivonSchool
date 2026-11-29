import { isNativeShell } from '../../../core/native-shell';
import { Component, computed, inject, signal } from '@angular/core';
import { InstallService } from '../../../core/services/install';

/** Small bottom banner: "OdivonSchool'u telefonuna ekle". */
@Component({
  selector: 'app-install-banner',
  template: `
    @if (show()) {
      <div class="install-banner" role="dialog" aria-label="Uygulamayı yükle">
        <img src="/icon-192.png" alt="" width="40" height="40" />
        <div class="txt">
          <strong>Odivon'u ana ekrana ekle</strong>
          @if (iosHelp()) {
            <small>Safari'de <b>Paylaş</b> <span aria-hidden="true">⎋</span> → <b>Ana Ekrana Ekle</b>'ye dokun.</small>
          } @else {
            <small>Uygulama gibi tek dokunuşla aç, internet yokken de açılsın.</small>
          }
        </div>
        @if (install.canPrompt()) {
          <button type="button" class="btn primary sm" (click)="add()">Yükle</button>
        } @else if (install.isIos() && !iosHelp()) {
          <button type="button" class="btn primary sm" (click)="iosHelp.set(true)">Nasıl?</button>
        }
        <button type="button" class="close" aria-label="Kapat" (click)="install.dismiss()">✕</button>
      </div>
    }
  `,
  styles: `
    .install-banner {
      position: fixed; left: 50%; bottom: 16px; transform: translateX(-50%);
      width: min(520px, calc(100% - 32px)); z-index: 900;
      display: flex; align-items: center; gap: 12px; padding: 12px 14px;
      background: var(--surface, #fff); color: var(--text-primary, #0f172a);
      border: 1px solid var(--border, #e2e8f0); border-radius: 16px;
      box-shadow: 0 12px 30px rgba(15, 23, 42, 0.18);
    }
    img { border-radius: 10px; flex-shrink: 0; }
    .txt { flex: 1; display: grid; gap: 2px; min-width: 0; }
    .txt small { color: var(--text-secondary, #64748b); line-height: 1.35; }
    .close { background: none; border: 0; font-size: 16px; cursor: pointer; color: var(--text-secondary, #64748b); padding: 4px; }
  `,
})
export class InstallBanner {
  install = inject(InstallService);
  iosHelp = signal(false);
  readonly native = isNativeShell();
  show = computed(
    () =>
      !this.native &&
      !this.install.installed() &&
      !this.install.dismissed() &&
      (this.install.canPrompt() || this.install.isIos())
  );

  async add() {
    await this.install.prompt();
  }
}
