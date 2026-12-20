import type { Track } from '../types/music';

export interface MediaSessionHandlers {
  onPlay: () => void;
  onPause: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSeekTo: (seconds: number) => void;
  onSeekOffset: (deltaSeconds: number) => void;
}

/**
 * Integrates iMusic with iPhone Lock Screen, Dynamic Island Now Playing pill,
 * Control Center, CarPlay Bluetooth display, and AirPods gestures.
 */
export function registerMediaSessionHandlers(handlers: MediaSessionHandlers): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

  const ms = navigator.mediaSession;
  const safeSet = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(action, fn);
    } catch {
      // Some actions may not be supported on older iOS versions
    }
  };

  safeSet('play', () => handlers.onPlay());
  safeSet('pause', () => handlers.onPause());
  safeSet('previoustrack', () => handlers.onPrevious());
  safeSet('nexttrack', () => handlers.onNext());
  safeSet('seekto', (details) => {
    if (typeof details.seekTime === 'number') {
      handlers.onSeekTo(details.seekTime);
    }
  });
  safeSet('seekbackward', (details) => {
    handlers.onSeekOffset(-(details.seekOffset ?? 15));
  });
  safeSet('seekforward', (details) => {
    handlers.onSeekOffset(details.seekOffset ?? 15);
  });
}

export function updateMediaSessionMetadata(track: Track | null, artworkSrc?: string): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  if (!track) {
    navigator.mediaSession.metadata = null;
    return;
  }

  const art = artworkSrc || track.artworkUrl || '/icons/icon-512.png';
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album || 'iMusic',
      artwork: [
        { src: art, sizes: '192x192', type: 'image/png' },
        { src: art, sizes: '512x512', type: 'image/png' },
      ],
    });
  } catch {
    // Ignore metadata assignment errors
  }
}

export function updateMediaSessionPlaybackState(
  isPlaying: boolean,
  positionSec: number,
  durationSec: number,
  isLive = false
): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

  try {
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    if (!isLive && typeof navigator.mediaSession.setPositionState === 'function' && durationSec > 0) {
      navigator.mediaSession.setPositionState({
        duration: durationSec,
        playbackRate: isPlaying ? 1 : 0,
        position: Math.max(0, Math.min(durationSec, positionSec)),
      });
    }
  } catch {
    // Ignore out-of-range duration states on Safari
  }
}
