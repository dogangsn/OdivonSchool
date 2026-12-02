/** Thin wrapper over the YouTube IFrame Player API (loaded once, on demand). */

export interface YtPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(sec: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  destroy(): void;
}

export const YT_ENDED = 0;
export const YT_PLAYING = 1;

let loading: Promise<any> | null = null;

function loadApi(): Promise<any> {
  const w = window as any;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(w.YT);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      loading = null;
      reject(new Error('YouTube yüklenemedi'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** Creates a player inside `host` (its content is replaced). */
export async function createPlayer(
  host: HTMLElement,
  videoId: string,
  start: number,
  onState?: (state: number) => void
): Promise<YtPlayer> {
  const YT = await loadApi();
  const el = document.createElement('div');
  host.replaceChildren(el);
  return new Promise((resolve) => {
    const p = new YT.Player(el, {
      videoId,
      host: 'https://www.youtube-nocookie.com',
      playerVars: { start: Math.max(0, Math.floor(start)), rel: 0, modestbranding: 1, playsinline: 1 },
      events: {
        onReady: () => resolve(p as YtPlayer),
        onStateChange: (e: { data: number }) => onState?.(e.data),
      },
    });
  });
}
