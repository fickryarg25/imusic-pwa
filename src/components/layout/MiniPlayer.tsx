import { Loader2, Pause, Play, SkipForward } from 'lucide-react';
import { usePlayerStore } from '../../stores/usePlayerStore';
import { ArtworkImage } from '../common/ArtworkImage';

export function MiniPlayer() {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const resolvedArtworkUrl = usePlayerStore((s) => s.resolvedArtworkUrl);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const currentTimeSec = usePlayerStore((s) => s.currentTimeSec);
  const durationSec = usePlayerStore((s) => s.durationSec);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const setNowPlayingOpen = usePlayerStore((s) => s.setNowPlayingOpen);

  if (!currentTrack) return null;

  const pct =
    !currentTrack.isLive && durationSec > 0
      ? Math.min(100, Math.max(0, (currentTimeSec / durationSec) * 100))
      : currentTrack.isLive && isPlaying
        ? 100
        : 0;

  return (
    <div
      className="fixed inset-x-0 z-30 px-3 pointer-events-none"
      style={{ bottom: 'calc(var(--tab-bar-height) + var(--safe-bottom) + 8px)' }}
    >
      <div className="max-w-lg mx-auto pointer-events-auto">
        <div
          className="relative overflow-hidden am-glass rounded-[14px] shadow-[0_8px_28px_rgba(0,0,0,0.22)] flex items-center gap-3 px-2.5 h-[58px]"
        >
          <button
            type="button"
            onClick={() => setNowPlayingOpen(true)}
            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer py-1"
            aria-label={`Open Now Playing: ${currentTrack.title} by ${currentTrack.artist}`}
          >
            <ArtworkImage
              artworkUrl={resolvedArtworkUrl || currentTrack.artworkUrl}
              artworkBlobKey={currentTrack.artworkBlobKey}
              alt={currentTrack.title}
              isLive={currentTrack.isLive}
              className="w-10 h-10 rounded-[8px] shadow-sm"
              iconSize={18}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold leading-tight truncate text-[var(--text-primary)]">
                {currentTrack.title}
              </p>
              <p className="text-[12px] text-[var(--text-secondary)] truncate mt-0.5 flex items-center gap-1.5">
                {currentTrack.isLive && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[#fa243c]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#fa243c] animate-pulse" />
                    LIVE
                  </span>
                )}
                {currentTrack.source === 'youtube' && (
                  <span className="inline-flex items-center px-1.5 py-0.2 rounded bg-[#fa243c]/15 text-[10px] font-bold uppercase text-[#fa243c] shrink-0">
                    YT · Screen-On
                  </span>
                )}
                <span className="truncate">{currentTrack.artist}</span>
              </p>
            </div>
          </button>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => void togglePlay()}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--text-primary)] active:scale-90 transition-transform cursor-pointer"
            >
              {isBuffering ? (
                <Loader2 size={21} className="animate-spin text-[#fa243c]" />
              ) : isPlaying ? (
                <Pause size={21} fill="currentColor" />
              ) : (
                <Play size={21} fill="currentColor" className="translate-x-[1px]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void nextTrack()}
              aria-label="Next track"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--text-primary)] active:scale-90 transition-transform cursor-pointer"
            >
              <SkipForward size={20} fill="currentColor" />
            </button>
          </div>

          {/* Subtle progress hairline along bottom edge */}
          <div className="absolute bottom-0 inset-x-0 h-[2px] bg-[var(--separator)]">
            <div
              className="h-full bg-[#fa243c] transition-[width] duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
