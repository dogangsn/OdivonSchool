import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { DAILY_MINUTE_CHOICES, MINIK_ACTIVITIES, MinikActivityId, MinikAge, parentGate } from '../../core/minik';
import { MinikService } from '../../core/services/minik';
import { AuthService } from '../../core/services/auth';
import { isMinik } from '../../models/user';

/** /minik — okul öncesi ana ekranı: büyük etkinlik kartları, yıldızlar, veli köşesi. */
@Component({
  selector: 'app-minik-home',
  imports: [RouterLink],
  templateUrl: './minik-home.html',
  styleUrl: './minik-home.scss',
})
export class MinikHome implements OnInit {
  minik = inject(MinikService);
  private auth = inject(AuthService);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  isChild = computed(() => isMinik(this.user()));
  readonly acts = MINIK_ACTIVITIES;
  readonly minuteChoices = DAILY_MINUTE_CHOICES;

  age = signal<MinikAge | null>(null);
  loading = signal(true);
  remaining = signal(Infinity);

  // Veli köşesi
  gate = signal<{ q: string; a: number } | null>(null);
  gateAnswer = signal('');
  gateError = signal(false);
  parentOpen = signal(false);

  stars = computed(() => this.minik.progress().stars);
  minutesLeft = computed(() => {
    const r = this.remaining();
    return r === Infinity ? null : Math.ceil(r / 60);
  });

  async ngOnInit() {
    await this.minik.load();
    this.age.set(await this.minik.age());
    this.remaining.set(this.minik.remaining());
    this.loading.set(false);
    if (this.age()) this.minik.speak('Merhaba! Bugün hangi oyunu oynamak istersin?');
  }

  chooseAge(a: MinikAge) {
    this.minik.saveSettings({ age: a });
    this.age.set(a);
    this.minik.speak('Harika! Haydi oynayalım. Bir oyun seç.');
  }

  starsOf(id: string): number {
    return this.minik.progress().acts[id as MinikActivityId]?.best ?? 0;
  }

  say(text: string) {
    this.minik.speak(text);
  }

  // --- veli köşesi (simple adult check) ---
  openParent() {
    this.gate.set(parentGate());
    this.gateAnswer.set('');
    this.gateError.set(false);
  }

  checkGate() {
    const g = this.gate();
    if (!g) return;
    if (Number(this.gateAnswer().trim()) === g.a) {
      this.gate.set(null);
      this.parentOpen.set(true);
    } else {
      this.gateError.set(true);
    }
  }

  setLimit(m: number) {
    this.minik.saveSettings({ dailyMinutes: m });
    this.remaining.set(this.minik.remaining());
  }

  addTime(m: number) {
    this.minik.grantBonus(m);
    this.remaining.set(this.minik.remaining());
  }

  toggleSound() {
    this.minik.saveSettings({ sound: !this.minik.settings().sound });
  }

  setGuestAge(a: MinikAge) {
    this.minik.saveSettings({ age: a });
    if (!this.isChild()) this.age.set(a);
  }
}
