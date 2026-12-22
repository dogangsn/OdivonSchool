import { Injectable, inject, signal } from '@angular/core';
import { Functions, httpsCallableFromURL } from '@angular/fire/functions';
import { aiErrorMessage } from '../ai-errors';
import { apiUrl } from '../utils/api-url';
import { environment } from '../../../environments/environment';

export interface OdiQuestionContext {
  prompt: string;
  options: string[];
  correctIndex?: number | null;
  explanation?: string | null;
}

export interface OdiContext {
  subject?: string;
  topic?: string;
  question?: OdiQuestionContext | null;
  pickedIndex?: number | null;
  notes?: string | null;
  /** First message to send right away (e.g. "Neden yanlış?"). */
  starter?: string;
}

export interface OdiMessage {
  role: 'student' | 'odi';
  text: string;
  error?: boolean;
}

/** Yapay zekâ öğretmen "Odi": one chat panel for the whole app. */
@Injectable({ providedIn: 'root' })
export class OdiService {
  private functions = inject(Functions);

  /** False until the AI functions are deployed (environment.aiEnabled). */
  readonly enabled = environment.aiEnabled;
  readonly isOpen = signal(false);
  readonly context = signal<OdiContext | null>(null);
  readonly messages = signal<OdiMessage[]>([]);
  readonly busy = signal(false);
  readonly usage = signal<{ used: number; limit: number } | null>(null);

  open(context: OdiContext | null = null) {
    const same = JSON.stringify(context?.question ?? null) === JSON.stringify(this.context()?.question ?? null);
    if (!same || !this.messages().length) {
      this.context.set(context);
      this.messages.set([
        {
          role: 'odi',
          text: context?.question
            ? 'Merhaba, ben Odi! 👋 Bu soruyu birlikte düşünelim. Sence soru bizden ne istiyor?'
            : 'Merhaba, ben Odi! 👋 Hangi konuda yardım istersin? Bir soru yazabilir ya da bir konuyu anlatmamı isteyebilirsin.',
        },
      ]);
    }
    this.isOpen.set(true);
    if (context?.starter) void this.send(context.starter);
  }

  close() {
    this.isOpen.set(false);
  }

  reset() {
    this.messages.set([]);
    this.open(this.context());
  }

  async send(text: string) {
    const message = text.trim().slice(0, 1000);
    if (!message || this.busy()) return;
    const history = this.messages().filter((m) => !m.error).map(({ role, text }) => ({ role, text }));
    this.messages.update((m) => [...m, { role: 'student', text: message }]);
    this.busy.set(true);
    try {
      const { starter, ...context } = this.context() ?? {};
      const call = httpsCallableFromURL<unknown, { reply: string; used: number; limit: number }>(
        this.functions,
        apiUrl('askOdi'),
        { timeout: 60_000 },
      );
      const res = await call({ context, history, message });
      this.messages.update((m) => [...m, { role: 'odi', text: res.data.reply }]);
      this.usage.set({ used: res.data.used, limit: res.data.limit });
    } catch (err) {
      this.messages.update((m) => [...m, { role: 'odi', text: aiErrorMessage(err), error: true }]);
    } finally {
      this.busy.set(false);
    }
  }
}
