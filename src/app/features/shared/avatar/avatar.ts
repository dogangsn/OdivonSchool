import { Component, computed, input } from '@angular/core';
import { AppUser } from '../../../models/user';
import { AvatarChoice, resolveAvatar } from '../../../core/avatar';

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
  r = computed(() => resolveAvatar(this.choice() ?? this.user()?.avatar ?? null, this.user()));
}
