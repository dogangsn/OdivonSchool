import { Component, ElementRef, HostListener, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { NotificationService } from '../../../core/services/notifications';
import { PushService } from '../../../core/services/push';
import { AuthService } from '../../../core/services/auth';
import { isStudent } from '../../../models/user';

/** Header bell: admin announcements, teacher notes and new questions in the student's sınıf. */
@Component({
  selector: 'app-notification-bell',
  imports: [RouterLink, DatePipe],
  templateUrl: './notification-bell.html',
  styleUrl: './notification-bell.scss',
})
export class NotificationBell {
  notifications = inject(NotificationService);
  push = inject(PushService);
  private host = inject(ElementRef<HTMLElement>);
  private user = toSignal(inject(AuthService).appUser$, { initialValue: null });

  open = signal(false);
  pushError = signal<string | null>(null);
  student = computed(() => isStudent(this.user()));

  async enablePush() {
    this.pushError.set(null);
    try {
      await this.push.enable();
    } catch (err) {
      this.pushError.set((err as Error)?.message || 'Bildirimler açılamadı.');
    }
  }

  toggle() {
    const next = !this.open();
    this.open.set(next);
    if (!next) this.markSeen();
  }

  close() {
    if (!this.open()) return;
    this.open.set(false);
    this.markSeen();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(e: MouseEvent) {
    if (!this.host.nativeElement.contains(e.target as Node)) this.close();
  }

  private markSeen() {
    this.notifications.markAllSeen().catch((err) => console.warn('[NotificationBell] markAllSeen failed:', err));
  }
}
