import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Firestore, doc, updateDoc } from '@angular/fire/firestore';
import { AuthService } from '../../../core/services/auth';
import { ANIMALS, AvatarChoice, AvatarItem, BACKGROUNDS, DEFAULT_AVATAR, FRAMES, isUnlocked, resolveAvatar } from '../../../core/avatar';
import { levelForXp } from '../../../games/scoring';
import { Avatar } from '../../shared/avatar/avatar';

type Slot = 'a' | 'bg' | 'f';

/** Profil → Avatarım: pick animal, background and frame; locked ones show what opens them. */
@Component({
  selector: 'app-avatar-picker',
  imports: [Avatar],
  template: `
    <div class="card form-card avatar-picker">
      <h2 class="card-title">🎨 Avatarım</h2>
      <p class="card-desc">Seviye atladıkça yeni hayvanlar, renkler ve çerçeveler açılır. Şu an <b>Seviye {{ level() }}</b>.</p>
      <div class="preview">
        <app-avatar [user]="user() ?? null" [choice]="draft()" [size]="88" />
      </div>

      @for (g of groups; track g.slot) {
        <h3>{{ g.title }}</h3>
        <div class="grid">
          @for (it of g.items; track it.id) {
            <button type="button" class="opt" [class.on]="draft()[g.slot] === it.id" [class.locked]="!open(it)"
              [disabled]="!open(it)" (click)="set(g.slot, it.id)" [attr.aria-label]="it.label"
              [title]="open(it) ? it.label : lockText(it)">
              @if (g.slot === 'a') { <span class="emo">{{ $any(it).emoji }}</span> }
              @else if (g.slot === 'bg') { <span class="sw" [style.background]="$any(it).css"></span> }
              @else { <span class="sw fr" [style.box-shadow]="$any(it).css === 'none' ? null : $any(it).css"></span> }
              <small>{{ open(it) ? it.label : lockText(it) }}</small>
            </button>
          }
        </div>
      }

      <div class="form-actions">
        <button type="button" class="btn primary" [disabled]="saving() || !dirty()" (click)="save()">
          {{ saving() ? 'Kaydediliyor…' : saved() ? 'Kaydedildi ✓' : 'Avatarı kaydet' }}
        </button>
      </div>
      @if (error()) { <div class="t-alert danger">{{ error() }}</div> }
    </div>
  `,
  styles: `
    .preview { display: flex; justify-content: center; margin: 8px 0 12px; }
    h3 { font-size: 0.95rem; margin: 14px 0 8px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 8px; }
    .opt { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 4px; border-radius: 12px;
      border: 2px solid var(--border, #e2e8f0); background: var(--surface, #fff); cursor: pointer; color: inherit; }
    .opt.on { border-color: #6366f1; background: rgba(99, 102, 241, 0.08); }
    .opt.locked { opacity: 0.5; cursor: not-allowed; }
    .opt small { font-size: 0.7rem; text-align: center; line-height: 1.2; }
    .emo { font-size: 1.8rem; line-height: 1; }
    .sw { width: 32px; height: 32px; border-radius: 50%; display: block; }
    .sw.fr { background: #e2e8f0; }
  `,
})
export class AvatarPicker {
  private auth = inject(AuthService);
  private fs = inject(Firestore);
  user = toSignal(this.auth.appUser$, { initialValue: null });
  level = computed(() => levelForXp(this.user()?.xp ?? 0));
  draft = signal<AvatarChoice>({ ...DEFAULT_AVATAR });
  saving = signal(false);
  saved = signal(false);
  error = signal('');

  groups: { slot: Slot; title: string; items: AvatarItem[] }[] = [
    { slot: 'a', title: 'Karakter', items: ANIMALS },
    { slot: 'bg', title: 'Arka plan', items: BACKGROUNDS },
    { slot: 'f', title: 'Çerçeve', items: FRAMES },
  ];

  private current = computed<AvatarChoice>(() => {
    const r = resolveAvatar(this.user()?.avatar ?? null, this.user());
    return { a: r.animal.id, bg: r.bg.id, f: r.frame.id };
  });
  dirty = computed(() => {
    const c = this.current(), d = this.draft();
    return c.a !== d.a || c.bg !== d.bg || c.f !== d.f;
  });

  constructor() {
    effect(() => this.draft.set({ ...this.current() }));
  }

  open(it: AvatarItem) {
    return isUnlocked(it, this.user());
  }
  lockText(it: AvatarItem) {
    return it.premium ? '🔒 Pro' : `🔒 Seviye ${it.level}`;
  }
  set(slot: Slot, id: string) {
    this.saved.set(false);
    this.draft.update((d) => ({ ...d, [slot]: id }));
  }
  async save() {
    const u = this.user();
    if (!u) return;
    this.saving.set(true);
    this.error.set('');
    try {
      await updateDoc(doc(this.fs, 'users', u.uid), { avatar: { ...this.draft() } });
      this.saved.set(true);
    } catch {
      this.error.set('Kaydedilemedi, tekrar dene.');
    } finally {
      this.saving.set(false);
    }
  }
}
