import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { Classmate, FriendsService } from '../../../core/services/friends';
import { duelErrorText } from '../../../core/services/duel-live';
import { Avatar } from '../../shared/avatar/avatar';
import { FriendEntry } from '../../../models/duel-live';

/**
 * /arkadaslar — arkadaş kodu, istekler, arkadaş listesi, sınıf arkadaşları ve
 * engellenenler. İsimle arama ve mesajlaşma bilerek yok (çocuk güvenliği).
 */
@Component({
  selector: 'app-friends-page',
  imports: [RouterLink, FormsModule, Avatar],
  templateUrl: './friends-page.html',
  styleUrl: './friends-page.scss',
})
export class FriendsPage {
  private auth = inject(AuthService);
  private svc = inject(FriendsService);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  private uid$ = this.auth.appUser$;
  friends = toSignal(this.uid$.pipe(switchMap((u) => (u ? this.svc.friends(u.uid) : of([])))), { initialValue: [] as FriendEntry[] });
  incoming = toSignal(this.uid$.pipe(switchMap((u) => (u ? this.svc.incoming(u.uid) : of([])))), { initialValue: [] });
  outgoing = toSignal(this.uid$.pipe(switchMap((u) => (u ? this.svc.outgoing(u.uid) : of([])))), { initialValue: [] });
  blocks = toSignal(this.uid$.pipe(switchMap((u) => (u ? this.svc.blocks(u.uid) : of([])))), { initialValue: [] });

  myCode = signal<string | null>(null);
  codeInput = signal('');
  busy = signal<string | null>(null);
  message = signal<{ ok: boolean; text: string } | null>(null);
  copied = signal(false);
  classmates = signal<Classmate[]>([]);

  addableClassmates = computed(() => {
    const taken = new Set([
      ...this.friends().map((f) => f.uid),
      ...this.outgoing().map((r) => r.to),
      ...this.incoming().map((r) => r.from),
      ...this.blocks().map((b) => b.uid),
    ]);
    return this.classmates().filter((c) => !taken.has(c.uid));
  });

  constructor() {
    void this.svc.myCode().then((c) => this.myCode.set(c)).catch(() => this.myCode.set(null));
    void this.svc.classmates().then((c) => this.classmates.set(c));
  }

  private async run(key: string, fn: () => Promise<string | void>) {
    if (this.busy()) return;
    this.busy.set(key);
    this.message.set(null);
    try {
      const text = await fn();
      if (text) this.message.set({ ok: true, text });
    } catch (err) {
      this.message.set({ ok: false, text: duelErrorText(err) });
    } finally {
      this.busy.set(null);
    }
  }

  addByCode() {
    const code = this.codeInput().trim();
    if (!code) return;
    void this.run('code', async () => {
      const r = await this.svc.add({ code });
      this.codeInput.set('');
      return r === 'friends' ? 'Artık arkadaşsınız! 🎉' : 'İstek gönderildi. Kabul edince arkadaş olacaksınız.';
    });
  }

  addClassmate(c: Classmate) {
    void this.run(c.uid, async () => {
      const r = await this.svc.add({ uid: c.uid });
      return r === 'friends' ? `${c.name} ile artık arkadaşsınız! 🎉` : `${c.name} kişisine istek gönderildi.`;
    });
  }

  respond(from: string, accept: boolean) {
    void this.run(from, async () => {
      await this.svc.respond(from, accept);
      return accept ? 'Arkadaş eklendi! 🎉' : '';
    });
  }

  remove(f: FriendEntry, block: boolean) {
    const q = block ? `${f.name} engellensin mi? Sana istek ve davet gönderemez.` : `${f.name} arkadaş listenden çıkarılsın mı?`;
    if (!confirm(q)) return;
    void this.run(f.uid, async () => {
      await this.svc.remove(f.uid, block);
      return block ? 'Engellendi.' : 'Arkadaş listenden çıkarıldı.';
    });
  }

  unblock(uid: string) {
    void this.run(uid, async () => {
      await this.svc.unblock(uid);
      return 'Engel kaldırıldı.';
    });
  }

  async copyCode() {
    const c = this.myCode();
    if (!c) return;
    try {
      await navigator.clipboard.writeText(c);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      prompt('Arkadaş kodun:', c);
    }
  }

  record(f: FriendEntry): string {
    const w = f.wins ?? 0;
    const l = f.losses ?? 0;
    const d = f.draws ?? 0;
    if (!w && !l && !d) return 'Henüz düello yok';
    return `Sen ${w} – ${l} ${f.name}${d ? ` · ${d} berabere` : ''}`;
  }
}
