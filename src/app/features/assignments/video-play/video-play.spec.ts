import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { VideoPlay } from './video-play';
import { GameProgressService } from '../../../core/services/game-progress';
import { Assignment } from '../../../models/classroom';

/** Fake YouTube player whose clock the test moves by hand. */
class FakePlayer {
  static last: FakePlayer;
  time = 0;
  playing = true;
  constructor(_el: unknown, opts: any) {
    FakePlayer.last = this;
    this.time = opts.playerVars.start;
    setTimeout(() => opts.events.onReady());
  }
  playVideo() { this.playing = true; }
  pauseVideo() { this.playing = false; }
  seekTo(t: number) { this.time = t; }
  getCurrentTime() { return this.time; }
  getDuration() { return 300; }
  getPlayerState() { return this.playing ? 1 : 2; }
  destroy() {}
}

describe('VideoPlay (videoda duran sorular)', () => {
  const complete = jasmine.createSpy('complete').and.resolveTo({ xpGained: 30, submitted: true });
  const item = (prompt: string) => ({ prompt, options: ['a', 'b', 'c'], correctIndex: 1, explanation: '' });
  const a = {
    id: 'a1', classId: 'c1', title: 'Su döngüsü', subject: 'Fen', kind: 'video',
    video: { id: 'dQw4w9WgXcQ', start: 0 }, videoStops: [30, 0, 10],
    quizItems: [item('Q1'), item('Q2'), item('Q3')],
  } as unknown as Assignment;

  beforeEach(() => {
    (window as any).YT = { Player: FakePlayer };
    TestBed.configureTestingModule({
      imports: [VideoPlay],
      providers: [provideRouter([]), { provide: GameProgressService, useValue: { complete } }],
    });
  });
  afterEach(() => delete (window as any).YT);

  it('pauses at each stop, blocks skipping ahead, then asks the rest and submits', async () => {
    const f = TestBed.createComponent(VideoPlay);
    f.componentRef.setInput('assignment', a);
    f.componentRef.setInput('ref', { classId: 'c1', assignmentId: 'a1' });
    f.detectChanges();
    await new Promise((r) => setTimeout(r, 20));
    const c = f.componentInstance;
    const p = FakePlayer.last;
    expect(c.interactive()).toBeTrue();

    // student jumps to 0:50: rewinds to the first stop (0:10)
    p.time = 50;
    (c as any).check();
    expect(c.current()).toBe(2);
    expect(p.time).toBe(10);
    expect(p.playing).toBeFalse();
    f.detectChanges();
    expect(f.nativeElement.querySelector('.vp-overlay')?.textContent).toContain('Q3');

    c.choose(1); // right
    c.next();
    expect(p.playing).toBeTrue();
    p.time = 31;
    (c as any).check();
    expect(c.current()).toBe(0);
    c.choose(0); // wrong
    c.next();

    c.toQuestions();
    expect(c.phase()).toBe('after');
    expect(c.current()).toBe(1);
    c.choose(1);
    c.next();
    await new Promise((r) => setTimeout(r));
    expect(c.phase()).toBe('done');
    expect(c.correctCount()).toBe(2);
    const outcome = complete.calls.mostRecent().args[0];
    expect(outcome.correct).toBe(2);
    expect(outcome.total).toBe(3);
    expect(outcome.mistakes[0].prompt).toBe('Q1');
    f.destroy();
  });
});
