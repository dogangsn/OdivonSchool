import { Signal, WritableSignal, computed, signal } from '@angular/core';

/** Task list whose items stay ticked once the student reached them. */
export function stickyTasks(defs: { text: string; test: () => boolean }[]): { text: string; done: Signal<boolean> }[] {
  const seen: WritableSignal<Set<number>> = signal(new Set());
  return defs.map((d, i) => ({
    text: d.text,
    done: computed(() => {
      const now = d.test();
      if (now && !seen().has(i)) queueMicrotask(() => seen.update((s) => new Set(s).add(i)));
      return now || seen().has(i);
    }),
  }));
}
