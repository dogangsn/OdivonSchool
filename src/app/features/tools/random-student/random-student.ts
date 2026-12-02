import { Component, ElementRef, computed, effect, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClassListEditor } from '../class-list-editor/class-list-editor';
import { loadClassList } from '../../../tools/class-list';
import { PickerState, freshPicker, pick, syncPicker } from '../../../tools/classroom';
import { toggleFullscreen } from '../tool-fullscreen';
import { sfx } from '../../../games/sound';

const KEY = 'odivon_random_student';

/** Rastgele öğrenci: herkes bir kez seçilmeden kimse ikinci kez gelmez. */
@Component({
  selector: 'app-random-student',
  imports: [RouterLink, ClassListEditor],
  templateUrl: './random-student.html',
  styleUrl: './random-student.scss',
})
export class RandomStudent {
  stage = viewChild<ElementRef<HTMLElement>>('stage');

  names = signal<string[]>(loadClassList());
  state = signal<PickerState>(this.load());
  noRepeat = signal(true);
  count = signal(1);
  rolling = signal(false);
  shown = signal<string[]>([]);
  newRound = signal(false);

  left = computed(() => (this.noRepeat() ? this.state().remaining.length : this.names().length));

  constructor() {
    effect(() => {
      const names = this.names();
      const s = syncPicker(this.state(), names);
      if (JSON.stringify(s) !== JSON.stringify(this.state())) this.state.set(s);
    });
    effect(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.state()));
      } catch {
        /* private mode */
      }
    });
  }

  private load(): PickerState {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (Array.isArray(s?.remaining) && Array.isArray(s?.history)) return s;
    } catch {
      /* ignore */
    }
    return freshPicker(loadClassList());
  }

  roll() {
    const names = this.names();
    if (!names.length || this.rolling()) return;
    const result = pick(this.state(), names, this.count(), this.noRepeat());
    this.rolling.set(true);
    this.newRound.set(false);
    let i = 0;
    const steps = 14;
    const tick = () => {
      if (i < steps) {
        this.shown.set(Array.from({ length: result.picked.length }, () => names[Math.floor(Math.random() * names.length)]));
        sfx.flip();
        i++;
        setTimeout(tick, 50 + i * 12);
        return;
      }
      this.shown.set(result.picked);
      this.state.set(result.state);
      this.newRound.set(result.newRound);
      this.rolling.set(false);
      sfx.correct();
    };
    tick();
  }

  restart() {
    this.state.set(freshPicker(this.names()));
    this.shown.set([]);
    this.newRound.set(false);
  }

  fullscreen() {
    toggleFullscreen(this.stage()?.nativeElement);
  }
}
