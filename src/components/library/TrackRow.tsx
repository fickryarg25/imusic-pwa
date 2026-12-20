import { AudioLines, CheckCircle2, MoreHorizontal } from 'lucide-react';
import { usePlayerStore } from '../../stores/usePlayerStore';
import type { Track } from '../../types/music';
import { formatDuration } from '../../utils/format';
import { ArtworkImage } from '../common/ArtworkImage';

interface TrackRowProps {
  track: Track;
  index?: number;
  showArtwork?: boolean;
  onPlay: () => void;
  onOpenMenu: (track: Track) => void;
}

export function TrackRow({
  track,
  index,
  showArtwork = true,
  onPlay,
  onOpenMenu,
}: TrackRowProps) {
  const currentTrackId = usePlayerStore((s) => s.currentTrack?.id);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isCurrent = currentTrackId === track.id;

  return (
    <div className="flex items-center gap-3 py-2 px-1 border-b border-[var(--separator)] last:border-b-0">
      <button
        type="button"
        onClick={onPlay}
        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer active:opacity-70 transition-opacity"
      >
        {showArtwork ? (
          <div className="relative shrink-0">
            <ArtworkImage
              artworkUrl={track.artworkUrl}
              artworkBlobKey={track.artworkBlobKey}
              alt={track.title}
              isLive={track.isLive}
              className="w-12 h-12 rounded-[8px]"
              iconSize={18}
            />
            {isCurrent && (
              <div className="absolute inset-0 rounded-[8px] bg-black/45 flex items-center justify-center text-white">
                <AudioLines size={18} className={isPlaying ? 'animate-pulse' : ''} />
              </div>
            )}
          </div>
        ) : (
          <div className="w-7 text-center shrink-0 text-[14px] tabular-nums font-medium text-[var(--text-secondary)]">
            {isCurrent ? (
              <AudioLines size={16} className={`mx-auto text-[#fa243c] ${isPlaying ? 'animate-pulse' : ''}`} />
            ) : (
              index !== undefined ? index + 1 : '•'
            )}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <p
            className={`text-[15px] font-medium leading-snug truncate ${
              isCurrent ? 'text-[#fa243c] font-semibold' : 'text-[var(--text-primary)]'
            }`}
          >
            {track.title}
          </p>
          <p className="text-[13px] text-[var(--text-secondary)] truncate flex items-center gap-1.5 mt-0.5">
            {track.isLive && (
              <span className="text-[10px] font-bold uppercase text-[#fa243c]">LIVE</span>
            )}
            {track.format?.lossless && (
              <span className="text-[10px] font-bold uppercase px-1.5 py-0.2 rounded bg-[var(--bg-secondary)] text-[var(--text-secondary)]">
                {track.format.hiRes ? 'Hi-Res' : 'Lossless'}
              </span>
            )}
            {track.opfsFileKey && (
              <CheckCircle2 size={12} className="text-[#fa243c] shrink-0" aria-label="Available offline" />
            )}
            <span className="truncate">{track.artist}</span>
          </p>
        </div>

        {!track.isLive && track.durationSec > 0 && (
          <span className="text-[12px] text-[var(--text-tertiary)] tabular-nums shrink-0 pr-1">
            {formatDuration(track.durationSec)}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={() => onOpenMenu(track)}
        aria-label={`More options for ${track.title}`}
        className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer"
      >
        <MoreHorizontal size={18} />
      </button>
    </div>
  );
}
