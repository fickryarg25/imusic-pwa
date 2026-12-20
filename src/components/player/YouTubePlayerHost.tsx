import { useEffect, useRef } from 'react';
import { usePlayerStore } from '../../stores/usePlayerStore';

/**
 * Persistent Official YouTube IFrame Host.
 *
 * Mounted once at root level so switching tabs, minimizing Now Playing, or
 * reading synced Karaoke Lyrics NEVER unmounts or reloads the YouTube iframe.
 * - Expanded Art View: framed cleanly inside Now Playing like an Apple Music Video card.
 * - Minimized / Lyrics / Queue / EQ: docks cleanly as a compact floating PiP corner video
 *   so the official player remains visible (100% YouTube API ToS & iOS Safari compliant).
 */
export function YouTubePlayerHost() {
  const hostRef = useRef<HTMLDivElement>(null);
  const currentSource = usePlayerStore((s) => s.currentTrack?.source);
  const nowPlayingOpen = usePlayerStore((s) => s.nowPlayingOpen);
  const nowPlayingPanel = usePlayerStore((s) => s.nowPlayingPanel);
  const attachYouTubeHost = usePlayerStore((s) => s.attachYouTubeHost);

  useEffect(() => {
    attachYouTubeHost(hostRef.current);
  }, [attachYouTubeHost]);

  const isYouTubeActive = currentSource === 'youtube';
  const isExpandedArt = isYouTubeActive && nowPlayingOpen && nowPlayingPanel === 'art';
  const isNowPlayingSubpanel = isYouTubeActive && nowPlayingOpen && nowPlayingPanel !== 'art';

  let containerStyle: React.CSSProperties;
  let containerClass: string;

  if (!isYouTubeActive) {
    containerClass = 'fixed pointer-events-none opacity-0 overflow-hidden';
    containerStyle = { width: 1, height: 1, left: -9999, top: -9999 };
  } else if (isExpandedArt) {
    containerClass =
      'fixed left-1/2 -translate-x-1/2 z-[60] w-[calc(100vw-48px)] max-w-[464px] aspect-video rounded-[18px] overflow-hidden bg-black shadow-[0_24px_60px_rgba(0,0,0,0.55)] border border-white/15 transition-all duration-300';
    containerStyle = {
      top: 'calc(var(--safe-top) + 74px)',
    };
  } else if (isNowPlayingSubpanel) {
    // Sleek compact PiP tucked near bottom-right above mode buttons while singing Karaoke Lyrics
    containerClass =
      'fixed right-4 z-[60] w-[136px] aspect-video rounded-[12px] overflow-hidden bg-black shadow-2xl border border-white/25 transition-all duration-300';
    containerStyle = {
      bottom: 'calc(var(--safe-bottom) + 80px)',
    };
  } else {
    // Floating mini PiP above the Glass Mini Player while browsing Home/Stream/Search
    containerClass =
      'fixed right-3 z-40 w-[148px] aspect-video rounded-[12px] overflow-hidden bg-black shadow-2xl border border-white/20 transition-all duration-300';
    containerStyle = {
      bottom: 'calc(var(--tab-bar-height) + var(--mini-player-height) + var(--safe-bottom) + 18px)',
    };
  }

  return (
    <div className={containerClass} style={containerStyle} aria-label="Official YouTube Player">
      <div ref={hostRef} className="w-full h-full" />
    </div>
  );
}
