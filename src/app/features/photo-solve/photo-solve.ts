import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Functions, httpsCallableFromURL } from '@angular/fire/functions';
import { resizeImage } from '../../core/image-resize';
import { aiErrorMessage } from '../../core/ai-errors';
import { apiUrl } from '../../core/utils/api-url';
import { OdiService } from '../../core/services/odi';
import { environment } from '../../../environments/environment';

interface PhotoSolution {
  readable: boolean;
  subject: string;
  question: string;
  hint: string;
  steps: string[];
  answer: string;
  topic: string;
}

/** /soru-coz — fotoğrafını çek, ipucu ve adım adım çözüm. Fotoğraf saklanmaz. */
@Component({
  selector: 'app-photo-solve',
  imports: [RouterLink],
  templateUrl: './photo-solve.html',
  styleUrl: './photo-solve.scss',
})
export class PhotoSolve {
  private functions = inject(Functions);
  private odi = inject(OdiService);
  readonly aiEnabled = environment.aiEnabled;

  preview = signal<string | null>(null);
  private image: { base64: string; mimeType: string } | null = null;
  busy = signal(false);
  error = signal<string | null>(null);
  solution = signal<PhotoSolution | null>(null);
  showSteps = signal(false);
  usage = signal<{ used: number; limit: number } | null>(null);

  async onFile(ev: Event) {
    const file = (ev.target as HTMLInputElement).files?.[0];
    (ev.target as HTMLInputElement).value = '';
    if (!file) return;
    this.error.set(null);
    this.solution.set(null);
    this.showSteps.set(false);
    if (!file.type.startsWith('image/')) {
      this.error.set('Lütfen bir fotoğraf seç.');
      return;
    }
    try {
      const img = await resizeImage(file);
      this.image = img;
      this.preview.set(img.dataUrl);
    } catch (err: any) {
      this.error.set(err?.message ?? 'Fotoğraf açılamadı.');
    }
  }

  async solve() {
    if (!this.image) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const call = httpsCallableFromURL<unknown, { solution: PhotoSolution; used: number; limit: number }>(
        this.functions,
        apiUrl('solvePhoto'),
        { timeout: 90_000 },
      );
      const res = await call({ image: this.image.base64, mimeType: this.image.mimeType, hintOnly: true });
      this.solution.set(res.data.solution);
      this.usage.set({ used: res.data.used, limit: res.data.limit });
      if (!res.data.solution.readable) this.error.set('Soruyu okuyamadım. Daha net, düz ve aydınlık bir fotoğraf dener misin?');
    } catch (err) {
      this.error.set(aiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  askOdi() {
    const s = this.solution();
    if (!s) return;
    this.odi.open({ subject: s.subject, topic: s.topic, notes: `Fotoğraftaki soru: ${s.question}\nÇözüm adımları: ${s.steps.join(' | ')}` });
  }

  reset() {
    this.image = null;
    this.preview.set(null);
    this.solution.set(null);
    this.error.set(null);
    this.showSteps.set(false);
  }
}
