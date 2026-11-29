import { AfterViewChecked, Component, ElementRef, ViewChild, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OdiService } from '../../../core/services/odi';

/** Floating "Odi" button + chat panel (signed-in students and teachers). */
@Component({
  selector: 'app-odi-chat',
  imports: [RouterLink],
  template: `
    @if (!odi.isOpen()) {
      @if (showFab()) {
        <button type="button" class="odi-fab" (click)="odi.open()" aria-label="Yapay zekâ öğretmen Odi'yi aç">
          <span class="face">🦉</span><span class="lbl">Odi'ye sor</span>
        </button>
      }
    } @else {
      <section class="odi-panel" role="dialog" aria-label="Odi, yapay zekâ öğretmen">
        <header>
          <span class="face">🦉</span>
          <div>
            <strong>Odi</strong>
            <small>Yapay zekâ öğretmenin · cevabı değil yolu gösterir</small>
          </div>
          <button type="button" class="icon" title="Yeni sohbet" (click)="odi.reset()">↺</button>
          <button type="button" class="icon" title="Kapat" (click)="odi.close()">✕</button>
        </header>
        @if (odi.context()?.question; as q) {
          <div class="ctx">📌 {{ q.prompt.length > 110 ? q.prompt.slice(0, 110) + '…' : q.prompt }}</div>
        }
        <div class="msgs" #scroller>
          @for (m of odi.messages(); track $index) {
            <div class="msg" [class.me]="m.role === 'student'" [class.err]="m.error">{{ m.text }}</div>
          }
          @if (odi.busy()) { <div class="msg typing"><span></span><span></span><span></span></div> }
        </div>
        @if (odi.context()?.question && odi.messages().length < 3) {
          <div class="quick">
            <button type="button" (click)="quick('Bana bir ipucu verir misin?')">💡 İpucu ver</button>
            <button type="button" (click)="quick('Benim cevabım neden yanlış?')">❓ Neden yanlış?</button>
            <button type="button" (click)="quick('Adım adım çözer misin?')">🪜 Adım adım çöz</button>
          </div>
        }
        <form (submit)="$event.preventDefault(); submit()">
          <input
            type="text"
            maxlength="1000"
            placeholder="Odi'ye yaz…"
            [value]="draft()"
            (input)="draft.set($any($event.target).value)"
            aria-label="Mesaj"
          />
          <button type="submit" class="send" [disabled]="odi.busy() || !draft().trim()">➤</button>
        </form>
        <footer>
          @if (odi.usage(); as u) { Bugün {{ u.used }}/{{ u.limit }} soru · }
          Odi hata yapabilir; emin olmadığında öğretmenine sor.
          @if (odi.usage(); as u) { @if (u.limit <= 5) { <a routerLink="/fiyatlandirma" (click)="odi.close()">Pro ile günde 60 soru</a> } }
        </footer>
      </section>
    }
  `,
  styleUrl: './odi-chat.scss',
})
export class OdiChat implements AfterViewChecked {
  odi = inject(OdiService);
  showFab = input(true);
  draft = signal('');
  @ViewChild('scroller') scroller?: ElementRef<HTMLDivElement>;
  private lastCount = 0;
  count = computed(() => this.odi.messages().length + (this.odi.busy() ? 1 : 0));

  ngAfterViewChecked() {
    const n = this.count();
    if (n !== this.lastCount && this.scroller) {
      this.lastCount = n;
      const el = this.scroller.nativeElement;
      el.scrollTop = el.scrollHeight;
    }
  }

  submit() {
    const t = this.draft();
    this.draft.set('');
    void this.odi.send(t);
  }

  quick(t: string) {
    void this.odi.send(t);
  }
}
