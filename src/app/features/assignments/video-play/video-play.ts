import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Quiz } from '../../games/quiz/quiz';
import { Assignment, AssignmentRef } from '../../../models/classroom';
import { embedUrl } from '../../../core/video';
import { quizItemsToQuestions } from '../../../games/teacher-games';

/** Öğrenci: önce videoyu izler, sonra öğretmenin sorularını çözer. */
@Component({
  selector: 'app-video-play',
  imports: [RouterLink, Quiz],
  templateUrl: './video-play.html',
  styleUrl: './video-play.scss',
})
export class VideoPlay {
  private sanitizer = inject(DomSanitizer);

  assignment = input.required<Assignment>();
  ref = input.required<AssignmentRef>();

  phase = signal<'watch' | 'quiz'>('watch');
  embed = computed<SafeResourceUrl | null>(() => {
    const v = this.assignment().video;
    const url = v ? embedUrl(v) : '';
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });
  questions = computed(() => {
    const a = this.assignment();
    return quizItemsToQuestions(a.quizItems ?? [], a.subject, a.id);
  });
}
