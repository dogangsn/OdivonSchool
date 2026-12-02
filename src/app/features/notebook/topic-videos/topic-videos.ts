import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../core/services/auth';
import { TopicVideoService } from '../../../core/services/topic-videos';
import { embedUrl } from '../../../core/video';
import {
  TOPIC_VIDEOS_MAX,
  TopicVideo,
  TopicVideoSuggestion,
  addVideo,
  moveVideo,
  toTopicVideo,
  youtubeSearchUrl,
} from '../../../core/topic-videos';
import { isTeacher } from '../../../models/user';

/** Defter Notu sayfasında "Konu anlatım videoları": seçilmiş videolar, öğretmen önerisi, yönetici düzenlemesi. */
@Component({
  selector: 'app-topic-videos',
  imports: [FormsModule],
  templateUrl: './topic-videos.html',
  styleUrl: './topic-videos.scss',
})
export class TopicVideos {
  slug = input.required<string>();
  grade = input.required<number>();
  subject = input.required<string>();
  title = input.required<string>();

  private svc = inject(TopicVideoService);
  private auth = inject(AuthService);
  private sanitizer = inject(DomSanitizer);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  isAdmin = computed(() => this.user()?.role === 'admin');
  canSuggest = computed(() => isTeacher(this.user()));

  videos = signal<TopicVideo[]>([]);
  current = signal(0);
  loaded = signal(false);
  suggestions = signal<TopicVideoSuggestion[]>([]);

  formOpen = signal(false);
  link = signal('');
  vTitle = signal('');
  channel = signal('');
  note = signal('');
  msg = signal<{ type: 'success' | 'danger'; text: string } | null>(null);
  busy = signal(false);

  readonly max = TOPIC_VIDEOS_MAX;
  searchUrl = computed(() => youtubeSearchUrl(this.grade(), this.subject(), this.title()));
  src = computed<SafeResourceUrl | null>(() => {
    const v = this.videos()[this.current()];
    return v ? this.sanitizer.bypassSecurityTrustResourceUrl(embedUrl(v)) : null;
  });

  constructor() {
    effect(() => {
      const slug = this.slug();
      const admin = this.isAdmin();
      untracked(() => this.load(slug, admin));
    });
  }

  private async load(slug: string, admin: boolean) {
    this.current.set(0);
    this.videos.set(await this.svc.videos(slug).catch(() => []));
    this.loaded.set(true);
    if (admin) this.suggestions.set(await this.svc.suggestions(slug).catch(() => []));
  }

  async submit() {
    const u = this.user();
    if (!u) return;
    const v = toTopicVideo(this.link(), this.vTitle(), this.channel());
    if (typeof v === 'string') {
      this.msg.set({ type: 'danger', text: v });
      return;
    }
    this.busy.set(true);
    try {
      if (this.isAdmin()) {
        const next = addVideo(this.videos(), v);
        await this.svc.save(this.slug(), next);
        this.videos.set(next);
        this.msg.set({ type: 'success', text: 'Video eklendi.' });
      } else {
        await this.svc.suggest(this.slug(), v, this.note(), u.uid, u.displayName);
        this.msg.set({ type: 'success', text: 'Öneriniz alındı, onaylanınca bu konuda görünecek. Teşekkürler!' });
      }
      this.link.set('');
      this.vTitle.set('');
      this.channel.set('');
      this.note.set('');
      this.formOpen.set(false);
    } catch (err: any) {
      this.msg.set({ type: 'danger', text: `Kaydedilemedi: ${err?.message ?? err}` });
    } finally {
      this.busy.set(false);
    }
  }

  async remove(i: number) {
    if (!confirm('Bu video konudan kaldırılsın mı?')) return;
    const next = this.videos().filter((_, j) => j !== i);
    await this.svc.save(this.slug(), next);
    this.videos.set(next);
    this.current.set(0);
  }

  async move(i: number, dir: -1 | 1) {
    const next = moveVideo(this.videos(), i, dir);
    await this.svc.save(this.slug(), next);
    this.videos.set(next);
  }

  async approve(s: TopicVideoSuggestion) {
    const next = addVideo(this.videos(), s.video);
    await this.svc.save(this.slug(), next);
    await this.svc.dismiss(s.id);
    this.videos.set(next);
    this.suggestions.update((l) => l.filter((x) => x.id !== s.id));
  }

  async reject(s: TopicVideoSuggestion) {
    await this.svc.dismiss(s.id);
    this.suggestions.update((l) => l.filter((x) => x.id !== s.id));
  }
}
