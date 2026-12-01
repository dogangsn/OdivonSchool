import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom, filter } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { PresentationService } from '../../../core/services/presentation';
import { AssistantReply, AssistantTask, TeacherAssistantService, WRITTEN_DRAFT_KEY } from '../../../core/services/teacher-assistant';
import { aiErrorMessage } from '../../../core/ai-errors';
import { SUBJECTS } from '../../../models/classroom';

interface TaskInfo {
  task: AssistantTask;
  icon: string;
  label: string;
  hint: string;
  detailsLabel: string;
  placeholder: string;
}

/** /ogretmen/asistan — AI helper for lesson plans, written questions, decks, parent messages, rubrics and activities. */
@Component({
  selector: 'app-teacher-assistant',
  imports: [FormsModule, RouterLink],
  templateUrl: './teacher-assistant.html',
  styleUrl: './teacher-assistant.scss',
})
export class TeacherAssistant {
  private svc = inject(TeacherAssistantService);
  private decks = inject(PresentationService);
  private auth = inject(AuthService);
  private router = inject(Router);

  readonly enabled = this.svc.enabled;
  readonly subjects = SUBJECTS;
  readonly grades = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  readonly tasks: TaskInfo[] = [
    { task: 'plan', icon: '🗒️', label: 'Ders planı', hint: 'Süreleriyle adım adım', detailsLabel: 'İsteğiniz (isteğe bağlı)', placeholder: 'Örn. grup çalışması ve kısa bir deney olsun.' },
    { task: 'written', icon: '✍️', label: 'Yazılı soruları', hint: 'Açık uçlu, puanlı', detailsLabel: 'İsteğiniz (isteğe bağlı)', placeholder: 'Örn. bir soru yorum gerektirsin.' },
    { task: 'deck', icon: '🖥️', label: 'Ders sunumu', hint: 'Soru ve anketli slaytlar', detailsLabel: 'İsteğiniz (isteğe bağlı)', placeholder: 'Örn. günlük hayattan örnekler.' },
    { task: 'parent', icon: '💌', label: 'Veli mesajı', hint: 'Saygılı, yapıcı taslak', detailsLabel: 'Durum', placeholder: 'Örn. son iki haftadır ödevlerini getirmiyor ama derste ilgili.' },
    { task: 'rubric', icon: '📏', label: 'Rubrik', hint: 'Performans/proje puanlama', detailsLabel: 'Görev', placeholder: 'Örn. "Geri dönüşüm" konulu afiş hazırlama.' },
    { task: 'activity', icon: '🎲', label: 'Etkinlik fikri', hint: 'Az malzemeli oyunlar', detailsLabel: 'İsteğiniz (isteğe bağlı)', placeholder: 'Örn. 30 kişilik sınıf, ders sonu 10 dakika.' },
    { task: 'chat', icon: '💬', label: 'Serbest soru', hint: 'Her türlü öğretmenlik sorusu', detailsLabel: 'Sorunuz', placeholder: 'Örn. Kesirlerde zorlanan öğrenciye nasıl yaklaşmalıyım?' },
  ];

  task = signal<AssistantTask>('plan');
  info = computed(() => this.tasks.find((t) => t.task === this.task())!);
  grade: number | null = 4;
  subject = 'Matematik';
  topic = '';
  details = '';
  minutes = 40;
  count = 5;

  busy = signal(false);
  error = signal<string | null>(null);
  reply = signal<AssistantReply | null>(null);
  copied = signal(false);

  needsTopic = computed(() => !['parent', 'chat'].includes(this.task()));

  async run() {
    if (this.busy()) return;
    if (this.needsTopic() && !this.topic.trim()) {
      this.error.set('Konuyu yazın.');
      return;
    }
    if ((this.task() === 'chat' || this.task() === 'parent' || this.task() === 'rubric') && !this.details.trim()) {
      this.error.set(`${this.info().detailsLabel} alanını doldurun.`);
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.reply.set(null);
    try {
      this.reply.set(
        await this.svc.ask({
          task: this.task(),
          grade: this.grade,
          subject: this.subject,
          topic: this.topic,
          details: this.details,
          minutes: this.minutes,
          count: this.count,
        })
      );
    } catch (err) {
      this.error.set(aiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  async copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  }

  writtenText(r: AssistantReply) {
    return (r.written ?? []).map((q, i) => `${i + 1}. ${q.prompt} (${q.points} puan)\nCevap: ${q.answer}`).join('\n\n');
  }

  useWritten(r: AssistantReply) {
    try {
      sessionStorage.setItem(WRITTEN_DRAFT_KEY, JSON.stringify({ title: this.topic, subject: this.subject, prompts: (r.written ?? []).map((q) => ({ prompt: q.prompt, points: q.points })) }));
    } catch {
      /* ignore */
    }
    this.router.navigate(['/ogretmen/odev/yeni'], { queryParams: { tur: 'yazili', taslak: 1 } });
  }

  async saveDeck(r: AssistantReply) {
    if (!r.deck?.slides.length) return;
    const u = await firstValueFrom(this.auth.appUser$.pipe(filter((x) => !!x)));
    this.busy.set(true);
    try {
      const id = await this.decks.saveDeck(u!.uid, { title: r.deck.title, subject: this.subject, grade: this.grade ?? 4, slides: r.deck.slides });
      this.router.navigate(['/ogretmen/sunum', id]);
    } catch (err: any) {
      this.error.set(`Sunum kaydedilemedi: ${err?.message ?? err}`);
    } finally {
      this.busy.set(false);
    }
  }
}
