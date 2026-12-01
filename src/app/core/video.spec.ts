import { cleanQuizItem, embedUrl, parseTime, parseYouTube, validateVideoQuiz } from './video';

describe('video', () => {
  it('parses YouTube links', () => {
    expect(parseYouTube('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s')).toEqual({ id: 'dQw4w9WgXcQ', start: 90 });
    expect(parseYouTube('https://youtu.be/dQw4w9WgXcQ?t=42')).toEqual({ id: 'dQw4w9WgXcQ', start: 42 });
    expect(parseYouTube('youtube.com/shorts/dQw4w9WgXcQ')?.id).toBe('dQw4w9WgXcQ');
    expect(parseYouTube('https://m.youtube.com/embed/dQw4w9WgXcQ')?.id).toBe('dQw4w9WgXcQ');
    expect(parseYouTube('dQw4w9WgXcQ')?.id).toBe('dQw4w9WgXcQ');
    expect(parseYouTube('https://vimeo.com/123')).toBeNull();
    expect(parseYouTube('https://youtube.com/watch?v=bad"id')).toBeNull();
    expect(parseTime('1h2m3s')).toBe(3723);
  });
  it('builds a nocookie embed url', () => {
    expect(embedUrl({ id: 'dQw4w9WgXcQ', start: 90 })).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1&start=90');
    expect(embedUrl({ id: '<script>', start: 0 })).toBe('');
  });
  it('validates and cleans questions', () => {
    const q = { prompt: 'Videoda ne anlatıldı?', options: ['A', '', 'C'], correctIndex: 2, explanation: '' };
    expect(validateVideoQuiz({ id: 'dQw4w9WgXcQ', start: 0 }, [q])).toEqual([]);
    expect(validateVideoQuiz(null, []).length).toBe(2);
    expect(cleanQuizItem(q)).toEqual({ prompt: 'Videoda ne anlatıldı?', options: ['A', 'C'], correctIndex: 1, explanation: '' });
  });
});
