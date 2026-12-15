import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { StudentAccountService } from '../../../../core/services/student-accounts';
import { StudentDetails, credentialsMessage, whatsappNumber } from '../../../../core/student-accounts';

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

/**
 * "Veliye gönder" bar for one student's login info: WhatsApp (opens the
 * teacher's WhatsApp with the message ready), e-posta (info@odivon.com via the
 * Worker, falling back to the teacher's mail app) and an optional veli hesabı.
 */
@Component({
  selector: 'app-parent-send',
  imports: [FormsModule],
  template: `
    <div class="ps">
      <a class="ps-btn wa" [href]="waLink()" target="_blank" rel="noopener" title="WhatsApp ile gönder">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.4-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3.7.3 1.2.5 1.7.6.7.2 1.3.2 1.8.1.6-.1 1.7-.7 1.9-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.6-.3zM12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2z"/></svg>
        WhatsApp
      </a>
      <button type="button" class="ps-btn mail" [disabled]="sending()" (click)="sendMail()">
        {{ sending() ? 'Gönderiliyor…' : '✉️ E-posta' }}
      </button>
      @if (askEmail() || !hasEmail()) {
        <input class="ps-email" type="email" placeholder="veli@ornek.com" maxlength="120" [ngModel]="email()" (ngModelChange)="email.set($event)" (keydown.enter)="sendMail()" aria-label="Veli e-postası" />
      } @else {
        <button type="button" class="ps-to" (click)="askEmail.set(true)" title="Değiştir">{{ email() }}</button>
      }
      <label class="ps-check" title="Veli, e-postadaki bağlantıyla kendi şifresini belirler ve çocuğunu panelinden takip eder">
        <input type="checkbox" [ngModel]="createAccount()" (ngModelChange)="createAccount.set($event)" /> Veli hesabı da aç
      </label>
      @if (status(); as s) { <span class="ps-status" [class.err]="s.err">{{ s.text }}</span> }
    </div>
  `,
  styles: `
    .ps { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
    .ps-btn {
      display: inline-flex; align-items: center; gap: 5px; padding: 5px 11px; border-radius: 999px;
      font: inherit; font-size: 0.78rem; font-weight: 700; cursor: pointer; text-decoration: none; border: 1.5px solid;
    }
    .ps-btn.wa { color: #15803d; border-color: #bbf7d0; background: #f0fdf4; }
    .ps-btn.wa:hover { background: #dcfce7; }
    .ps-btn.mail { color: var(--primary); border-color: var(--primary-light); background: var(--surface); }
    .ps-btn.mail:hover:not(:disabled) { background: var(--primary-light); }
    .ps-btn:disabled { opacity: 0.6; cursor: default; }
    .ps-email { font: inherit; font-size: 0.8rem; padding: 5px 10px; border: 1.5px solid var(--border); border-radius: 999px; min-width: 190px; outline: none; }
    .ps-email:focus { border-color: var(--primary); }
    .ps-to { border: none; background: var(--bg-alt); color: var(--text-muted); font: inherit; font-size: 0.76rem; padding: 4px 10px; border-radius: 999px; cursor: pointer; }
    .ps-check { display: inline-flex; align-items: center; gap: 5px; font-size: 0.78rem; color: var(--text-muted); cursor: pointer; }
    .ps-status { font-size: 0.76rem; font-weight: 700; color: var(--success-text); }
    .ps-status.err { color: var(--danger-text); }
  `,
})
export class ParentSendComponent implements OnInit {
  private svc = inject(StudentAccountService);

  classId = input.required<string>();
  studentUid = input.required<string>();
  studentName = input.required<string>();
  username = input.required<string>();
  password = input<string | null | undefined>(null);
  details = input<StudentDetails | undefined>(undefined);
  teacherName = input<string>('');
  autoCreate = input(false);

  email = signal('');
  askEmail = signal(false);
  createAccount = signal(false);
  sending = signal(false);
  status = signal<{ text: string; err?: boolean } | null>(null);

  hasEmail = computed(() => EMAIL_RE.test(this.email().trim()));

  private site = location.origin.replace(/^https?:\/\//, '');

  private message(): string {
    return credentialsMessage({
      site: this.site,
      studentName: this.studentName(),
      username: this.username(),
      password: this.password(),
      parentName: this.details()?.parentName,
      teacherName: this.teacherName(),
    });
  }

  waLink = computed(() => {
    const num = whatsappNumber(this.details()?.parentPhone);
    return `https://wa.me/${num}?text=${encodeURIComponent(this.message())}`;
  });

  ngOnInit() {
    this.email.set(this.details()?.parentEmail ?? '');
    this.createAccount.set(this.autoCreate());
  }

  async sendMail() {
    const email = this.email().trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      this.askEmail.set(true);
      this.status.set({ text: 'Veli e-postasını yazın.', err: true });
      return;
    }
    this.sending.set(true);
    this.status.set(null);
    try {
      const res = await this.svc.sendToParent({
        classId: this.classId(),
        studentUid: this.studentUid(),
        parentEmail: email,
        parentName: this.details()?.parentName,
        password: this.password() ?? undefined,
        createAccount: this.createAccount(),
      });
      const acc =
        res.parentAccount === 'created' ? ' · veli hesabı açıldı'
        : res.parentAccount === 'linked' ? ' · mevcut veli hesabına bağlandı'
        : res.parentAccount === 'other-role' ? ' · bu e-posta veli hesabı değil, bağlanmadı'
        : '';
      if (res.mailed) {
        this.status.set({ text: `✓ E-posta gönderildi${acc}` });
      } else {
        this.openMailApp(email);
        this.status.set({ text: `E-posta uygulamanız açıldı${acc}` });
      }
      this.askEmail.set(false);
    } catch (err: any) {
      const msg = String(err?.message ?? '');
      if (/not-found|Failed to fetch|internal/i.test(String(err?.code ?? '') + msg)) {
        this.openMailApp(email);
        this.status.set({ text: 'E-posta uygulamanız açıldı' });
      } else {
        this.status.set({ text: msg || 'Gönderilemedi.', err: true });
      }
    } finally {
      this.sending.set(false);
    }
  }

  private openMailApp(email: string) {
    const subject = `${this.studentName()} için Odivon giriş bilgileri`;
    location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(this.message())}`;
  }
}
