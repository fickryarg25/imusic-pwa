/**
 * Official YouTube IFrame Player API Bridge + Screen Wake Lock Controller.
 *
 * Complies strictly with YouTube API Terms of Service:
 * - Uses official https://www.youtube.com/iframe_api
 * - Renders the official player visibly & unobstructed inside YouTubePlayerHost
 * - Uses native iOS Safari Screen Wake Lock API (`navigator.wakeLock`) when
 *   "Keep Screen Awake" is enabled so desk/car playback flows uninterrupted.
 */

export interface YouTubeBridgeCallbacks {
  onTimeUpdate: (currentSec: number, durationSec: number) => void;
  onPlayStateChange: (isPlaying: boolean, isBuffering: boolean) => void;
  onEnded: () => void;
  onError: (message: string) => void;
}

interface YTPlayerInstance {
  loadVideoById(options: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  setVolume(volumePercent: number): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  destroy(): void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    config: {
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiLoadPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (apiLoadPromise) return apiLoadPromise;

  apiLoadPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error('YouTube IFrame API failed to initialize'));
    };

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => reject(new Error('Could not load YouTube IFrame API'));
      document.head.appendChild(script);
    }
  });

  return apiLoadPromise;
}

// =========================================================================
// Screen Wake Lock Manager (keeps iPhone screen awake during YouTube mode)
// =========================================================================

interface WakeLockSentinelLike {
  released: boolean;
  release(): Promise<void>;
}

class WakeLockController {
  private sentinel: WakeLockSentinelLike | null = null;
  private desired = false;
  private listenerAttached = false;

  private ensureVisibilityListener(): void {
    if (this.listenerAttached || typeof document === 'undefined') return;
    this.listenerAttached = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.desired) {
        void this.acquire();
      }
    });
  }

  async setActive(active: boolean): Promise<void> {
    this.desired = active;
    this.ensureVisibilityListener();
    if (active) {
      await this.acquire();
    } else {
      await this.release();
    }
  }

  private async acquire(): Promise<void> {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
      };
      if (!nav.wakeLock || (this.sentinel && !this.sentinel.released)) return;
      this.sentinel = await nav.wakeLock.request('screen');
    } catch {
      // Unsupported or low-battery OS refusal
    }
  }

  private async release(): Promise<void> {
    try {
      if (this.sentinel && !this.sentinel.released) {
        await this.sentinel.release();
      }
    } catch {
      // Ignore
    } finally {
      this.sentinel = null;
    }
  }
}

export class YouTubePlayerBridge {
  private callbacks: YouTubeBridgeCallbacks;
  private hostElement: HTMLElement | null = null;
  private player: YTPlayerInstance | null = null;
  private ready = false;
  private pendingLoad: { videoId: string; startSec: number } | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private volumePercent = 100;
  private wakeLock = new WakeLockController();
  private keepScreenAwake = true;

  constructor(callbacks: YouTubeBridgeCallbacks) {
    this.callbacks = callbacks;
  }

  attachHost(el: HTMLElement | null): void {
    this.hostElement = el;
    if (el && this.pendingLoad && !this.player) {
      void this.initAndLoad(this.pendingLoad.videoId, this.pendingLoad.startSec);
    }
  }

  setKeepScreenAwake(enabled: boolean): void {
    this.keepScreenAwake = enabled;
    if (!enabled) {
      void this.wakeLock.setActive(false);
    } else if (this.player && this.ready) {
      try {
        const playing = this.player.getPlayerState() === 1;
        void this.wakeLock.setActive(playing);
      } catch {
        // Ignore
      }
    }
  }

  async loadVideo(videoId: string, startSec = 0): Promise<void> {
    this.pendingLoad = { videoId, startSec };
    this.callbacks.onPlayStateChange(true, true);

    if (this.player && this.ready) {
      try {
        this.player.setVolume(this.volumePercent);
        this.player.loadVideoById({ videoId, startSeconds: Math.floor(startSec) });
        this.startPolling();
        return;
      } catch {
        // Re-init below
      }
    }

    if (this.hostElement) {
      await this.initAndLoad(videoId, startSec);
    }
  }

  private async initAndLoad(videoId: string, startSec: number): Promise<void> {
    if (!this.hostElement) return;
    try {
      const YT = await loadYouTubeIframeApi();
      if (this.player) {
        if (this.ready) {
          this.player.loadVideoById({ videoId, startSeconds: Math.floor(startSec) });
          this.startPolling();
        }
        return;
      }

      // Create dedicated inner mount node so React never reconciles the iframe directly
      this.hostElement.innerHTML = '';
      const targetDiv = document.createElement('div');
      this.hostElement.appendChild(targetDiv);

      this.player = new YT.Player(targetDiv, {
        width: '100%',
        height: '100%',
        videoId,
        playerVars: {
          autoplay: 1,
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          controls: 1,
          fs: 0,
          start: Math.floor(startSec),
        },
        events: {
          onReady: () => {
            this.ready = true;
            this.player?.setVolume(this.volumePercent);
            if (this.pendingLoad && this.pendingLoad.videoId !== videoId) {
              this.player?.loadVideoById({
                videoId: this.pendingLoad.videoId,
                startSeconds: Math.floor(this.pendingLoad.startSec),
              });
            } else {
              this.player?.playVideo();
            }
            this.startPolling();
          },
          onStateChange: (event) => {
            const state = event.data;
            if (state === 1) {
              // PLAYING
              this.callbacks.onPlayStateChange(true, false);
              this.startPolling();
              if (this.keepScreenAwake) void this.wakeLock.setActive(true);
            } else if (state === 3) {
              // BUFFERING
              this.callbacks.onPlayStateChange(true, true);
            } else if (state === 2) {
              // PAUSED
              this.callbacks.onPlayStateChange(false, false);
              this.stopPolling();
              void this.wakeLock.setActive(false);
            } else if (state === 0) {
              // ENDED
              this.callbacks.onPlayStateChange(false, false);
              this.stopPolling();
              void this.wakeLock.setActive(false);
              this.callbacks.onEnded();
            }
          },
          onError: (event) => {
            this.stopPolling();
            void this.wakeLock.setActive(false);
            const code = event.data;
            const msg =
              code === 101 || code === 150
                ? 'This YouTube video owner disabled embedded playback. Try another version!'
                : 'YouTube video could not be played.';
            this.callbacks.onPlayStateChange(false, false);
            this.callbacks.onError(msg);
          },
        },
      });
    } catch {
      this.callbacks.onPlayStateChange(false, false);
      this.callbacks.onError('Could not initialize Official YouTube Player.');
    }
  }

  private startPolling(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      if (!this.player || !this.ready) return;
      try {
        const cur = this.player.getCurrentTime();
        const dur = this.player.getDuration();
        if (Number.isFinite(cur)) {
          this.callbacks.onTimeUpdate(cur, Number.isFinite(dur) ? dur : 0);
        }
      } catch {
        // Ignore transient iframe errors
      }
    }, 250);
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  play(): void {
    if (this.player && this.ready) {
      this.player.playVideo();
    }
  }

  pause(): void {
    this.stopPolling();
    void this.wakeLock.setActive(false);
    if (this.player && this.ready) {
      try {
        this.player.pauseVideo();
      } catch {
        // Ignore
      }
    }
  }

  stop(): void {
    this.stopPolling();
    this.pendingLoad = null;
    void this.wakeLock.setActive(false);
    if (this.player && this.ready) {
      try {
        this.player.stopVideo();
      } catch {
        // Ignore
      }
    }
  }

  seek(seconds: number): void {
    if (this.player && this.ready) {
      try {
        this.player.seekTo(Math.max(0, seconds), true);
        const dur = this.player.getDuration();
        this.callbacks.onTimeUpdate(Math.max(0, seconds), Number.isFinite(dur) ? dur : 0);
      } catch {
        // Ignore
      }
    }
  }

  setVolume(volume0to1: number): void {
    this.volumePercent = Math.round(Math.max(0, Math.min(1, volume0to1)) * 100);
    if (this.player && this.ready) {
      try {
        this.player.setVolume(this.volumePercent);
      } catch {
        // Ignore
      }
    }
  }
}
