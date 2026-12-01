import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, filter } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { SharedLibraryService } from '../../../core/services/shared-library';
import { SHARED_KIND_LABEL, filterLibrary, LibraryFilter } from '../../../core/shared-library';
import { SUBJECTS } from '../../../models/classroom';
import { SharedContent, SharedKind } from '../../../models/shared-content';

/** /ogretmen/kutuphane — tests, matching sets and decks other teachers shared. */
@Component({
  selector: 'app-shared-library',
  imports: [FormsModule, RouterLink, DatePipe],
  templateUrl: './shared-library.html',
  styleUrl: './shared-library.scss',
})
export class SharedLibrary implements OnInit {
  private auth = inject(AuthService);
  private svc = inject(SharedLibraryService);
  private router = inject(Router);

  readonly subjects = SUBJECTS;
  readonly grades = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  readonly kindLabel = SHARED_KIND_LABEL;
  readonly kinds = Object.keys(SHARED_KIND_LABEL) as SharedKind[];
  readonly letters = ['A', 'B', 'C', 'D', 'E', 'F'];

  user = toSignal(this.auth.appUser$, { initialValue: null });
  all = signal<SharedContent[] | null>(null);
  f = signal<LibraryFilter>({ text: '', subject: '', grade: 0, kind: '', sort: 'yeni' });
  onlyMine = signal(false);
  list = computed(() => {
    const uid = this.user()?.uid;
    const base = (this.all() ?? []).filter((c) => !this.onlyMine() || c.ownerId === uid);
    return filterLibrary(base, this.f());
  });
  open = signal<SharedContent | null>(null);
  busy = signal(false);
  error = signal<string | null>(null);

  async ngOnInit() {
    try {
      this.all.set(await this.svc.latest());
    } catch (err: any) {
      this.all.set([]);
      this.error.set(`Kütüphane yüklenemedi: ${err?.message ?? err}`);
    }
  }

  patch(p: Partial<LibraryFilter>) {
    this.f.update((x) => ({ ...x, ...p }));
  }

  async copy(item: SharedContent) {
    const u = await firstValueFrom(this.auth.appUser$.pipe(filter((x) => !!x)));
    this.busy.set(true);
    this.error.set(null);
    try {
      const r = await this.svc.copy(u!, item);
      if (r.kind === 'deck') this.router.navigate(['/ogretmen/sunum', r.id]);
      else this.router.navigate(['/ogretmen/icerik', r.id]);
    } catch (err: any) {
      this.error.set(`Kopyalanamadı: ${err?.message ?? err}`);
    } finally {
      this.busy.set(false);
    }
  }

  async unshare(item: SharedContent) {
    if (!confirm(`"${item.title}" kütüphaneden kaldırılsın mı? Sizdeki asıl içerik silinmez.`)) return;
    await this.svc.unshare(item.id);
    this.all.update((l) => (l ?? []).filter((x) => x.id !== item.id));
    this.open.set(null);
  }
}
