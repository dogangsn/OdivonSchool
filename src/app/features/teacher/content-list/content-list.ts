import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom, of, switchMap } from 'rxjs';
import { SharedLibraryService } from '../../../core/services/shared-library';
import { sharedId } from '../../../core/shared-library';
import { AuthService } from '../../../core/services/auth';
import { ClassroomService } from '../../../core/services/classroom';
import { TeacherContent } from '../../../models/classroom';

/** /ogretmen/icerik — the teacher's own tests and matching sets. */
@Component({
  selector: 'app-content-list',
  imports: [RouterLink, DatePipe],
  templateUrl: './content-list.html',
  styleUrl: './content-list.scss',
})
export class ContentList {
  private auth = inject(AuthService);
  private classroom = inject(ClassroomService);
  private library = inject(SharedLibraryService);

  shared = signal<Set<string>>(new Set());
  notice = signal<string | null>(null);

  constructor() {
    firstValueFrom(this.auth.appUser$.pipe(filter((u) => !!u)))
      .then((u) => this.library.mine(u!.uid))
      .then((list) => this.shared.set(new Set(list.map((x) => x.id))))
      .catch(() => undefined);
  }

  isShared(c: TeacherContent) {
    return this.shared().has(sharedId(c.type, c.id));
  }

  async share(c: TeacherContent) {
    const desc = prompt(
      `"${c.title}" öğretmen kütüphanesinde paylaşılsın mı? Diğer öğretmenler görüp kopyalayabilir.\n\nKısa bir açıklama yazın (isteğe bağlı):`,
      ''
    );
    if (desc === null) return;
    const u = await firstValueFrom(this.auth.appUser$.pipe(filter((x) => !!x)));
    try {
      await this.library.share(u!, { kind: c.type, content: c }, desc);
      this.shared.update((s) => new Set([...s, sharedId(c.type, c.id)]));
      this.notice.set(`"${c.title}" kütüphanede paylaşıldı.`);
    } catch (err: any) {
      this.notice.set(`Paylaşılamadı: ${err?.message ?? err}`);
    }
  }

  content = toSignal(
    this.auth.appUser$.pipe(switchMap((u) => (u ? this.classroom.myContent(u.uid) : of([]))))
  );

  async remove(c: TeacherContent) {
    if (!confirm(`"${c.title}" silinsin mi? Daha önce verilen ödevler etkilenmez.`)) return;
    await this.classroom.deleteContent(c.id);
  }
}
