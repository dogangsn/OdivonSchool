import { Component, computed, input } from '@angular/core';
import { AppUser } from '../../../models/user';
import { AvatarChoice, resolveAvatar } from '../../../core/avatar';

const TRUSTED = { xp: Number.MAX_SAFE_INTEGER, role: 'teacher' } as AppUser;

/** Round avatar (animal on a background, optional frame). */
@Component({
  selector: 'app-avatar',
  template: `<span class="av" [style.width.px]="size()" [style.height.px]="size()" [style.font-size.px]="size() * 0.58"
    [style.background]="r().bg.css" [style.box-shadow]="r().frame.css === 'none' ? null : r().frame.css" [attr.aria-label]="r().animal.label" role="img">{{ r().animal.emoji }}</span>`,
  styles: `.av { display: inline-grid; place-items: center; border-radius: 50%; line-height: 1; flex-shrink: 0; }`,
})
export class Avatar {
  user = input<AppUser | null>(null);
  /** Preview a choice that is not saved yet. */
  choice = input<AvatarChoice | null>(null);
  size = input(36);
  /** Başka birinin seçimi (düello rakibi): kilit kontrolü yapılmaz, seçtiği gibi görünür. */
  trusted = input(false);
  r = computed(() =>
    resolveAvatar(this.choice() ?? this.user()?.avatar ?? null, this.trusted() ? TRUSTED : this.user())
  );
}
