import { useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  BookmarkPlus,
  ChevronDown,
  Heart,
  ListMusic,
  Loader2,
  MessageSquareQuote,
  MoreHorizontal,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sliders,
  Sun,
  Volume1,
  Volume2,
} from 'lucide-react';
import { useLibraryStore } from '../../stores/useLibraryStore';
import { usePlayerStore } from '../../stores/usePlayerStore';
import { useSettingsStore } from '../../stores/useSettingsStore';
import { formatAudioBadge, formatDuration } from '../../utils/format';
import { ArtworkImage } from '../common/ArtworkImage';
import { EqualizerPanel } from './EqualizerPanel';
import { LiquidMeshBackground } from './LiquidMeshBackground';
import { LyricsPanel } from './LyricsPanel';
import { QueuePanel } from './QueuePanel';

interface NowPlayingSheetProps {
  onOpenTrackMenu: () => void;
}

export function NowPlayingSheet({ onOpenTrackMenu }: NowPlayingSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const swipeStartY = useRef<number | null>(null);

  const open = usePlayerStore((s) => s.nowPlayingOpen);
  const setOpen = usePlayerStore((s) => s.setNowPlayingOpen);
  const panel = usePlayerStore((s) => s.nowPlayingPanel);
  const setPanel = usePlayerStore((s) => s.setNowPlayingPanel);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const resolvedArtworkUrl = usePlayerStore((s) => s.resolvedArtworkUrl);
  const palette = usePlayerStore((s) => s.palette);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isBuffering = usePlayerStore((s) => s.isBuffering);
  const currentTimeSec = usePlayerStore((s) => s.currentTimeSec);
  const durationSec = usePlayerStore((s) => s.durationSec);
  const volume = usePlayerStore((s) => s.volume);

  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const previousTrack = usePlayerStore((s) => s.previousTrack);
  const seek = usePlayerStore((s) => s.seek);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const showToast = usePlayerStore((s) => s.showToast);

  const libraryTracks = useLibraryStore((s) => s.tracks);
  const toggleFavorite = useLibraryStore((s) => s.toggleFavorite);
  const addBookmark = useLibraryStore((s) => s.addBookmark);
  const studioDspMode = useSettingsStore((s) => s.studioDspMode);
  const keepScreenAwakeYouTube = useSettingsStore((s) => s.keepScreenAwakeYouTube);
  const setKeepScreenAwakeYouTube = useSettingsStore((s) => s.setKeepScreenAwakeYouTube);
  const syncAudioSettings = usePlayerStore((s) => s.syncAudioSettings);

  const [draggingTime, setDraggingTime] = useState<number | null>(null);
  const [showAudioChain, setShowAudioChain] = useState(false);

  const isYouTube = currentTrack?.source === 'youtube';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!isYouTube && open && currentTrack && !dialog.open) {
      dialog.showModal();
    } else if ((isYouTube || !open || !currentTrack) && dialog.open) {
      dialog.close();
    }
  }, [open, currentTrack, isYouTube]);

  useEffect(() => {
    if (!isYouTube || !open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isYouTube, open, setOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      setOpen(false);
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [setOpen]);

  if (!currentTrack) return null;

  const storedTrack = libraryTracks.find((t) => t.id === currentTrack.id);
  const isFavorite = storedTrack?.isFavorite ?? currentTrack.isFavorite ?? false;

  const displayTime = draggingTime ?? currentTimeSec;
  const maxDur = durationSec > 0 ? durationSec : currentTrack.durationSec || 1;
  const remainingSec = Math.max(0, maxDur - displayTime);
  const badge = formatAudioBadge(currentTrack.format, currentTrack.isLive);

  const handleBookmark = async () => {
    if (currentTrack.isLive) {
      showToast('Bookmarks are for on-demand tracks');
      return;
    }
    await addBookmark(currentTrack, currentTimeSec);
    showToast(`Bookmarked at ${formatDuration(currentTimeSec)}`);
  };

  const sheetContent = (
    <>
      <LiquidMeshBackground palette={palette} />

      <div
        className="relative z-10 flex flex-col flex-1 min-h-0 max-w-lg w-full mx-auto px-6"
        style={{
          paddingTop: 'calc(var(--safe-top) + 10px)',
          paddingBottom: 'calc(var(--safe-bottom) + 18px)',
        }}
      >
        {/* Top Grab Handle / Dismiss Row */}
        <div className="flex items-center justify-between pb-3 shrink-0">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Minimize Now Playing"
            className="w-9 h-9 rounded-full bg-white/12 flex items-center justify-center text-white/90 cursor-pointer"
          >
            <ChevronDown size={22} />
          </button>

          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Drag down to close"
            className="py-2 px-6 cursor-pointer"
          >
            <span className="block w-10 h-1.5 rounded-full bg-white/35" />
          </button>

          <button
            type="button"
            onClick={onOpenTrackMenu}
            aria-label="More track options"
            className="w-9 h-9 rounded-full bg-white/12 flex items-center justify-center text-white/90 cursor-pointer"
          >
            <MoreHorizontal size={20} />
          </button>
        </div>

        {/* Compact Track Header when viewing Lyrics / Queue / EQ */}
        {panel !== 'art' && (
          <div className="flex items-center gap-3 pb-4 shrink-0">
            <button
              type="button"
              onClick={() => setPanel('art')}
              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
            >
              <ArtworkImage
                artworkUrl={resolvedArtworkUrl || currentTrack.artworkUrl}
                artworkBlobKey={currentTrack.artworkBlobKey}
                alt={currentTrack.title}
                isLive={currentTrack.isLive}
                className="w-12 h-12 rounded-[10px] shadow-lg"
                iconSize={20}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-bold truncate text-white">{currentTrack.title}</p>
                <p className="text-[14px] text-white/70 truncate">{currentTrack.artist}</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => void toggleFavorite(currentTrack)}
              aria-label={isFavorite ? 'Remove favorite' : 'Favorite track'}
              className="w-9 h-9 rounded-full bg-white/12 flex items-center justify-center cursor-pointer"
            >
              <Heart
                size={18}
                className={isFavorite ? 'text-[#fa243c]' : 'text-white/85'}
                fill={isFavorite ? '#fa243c' : 'none'}
              />
            </button>
          </div>
        )}

        {/* Dynamic Center Body */}
        {panel === 'art' && (
          <div className="flex flex-col flex-1 justify-evenly min-h-0">
            {/* Artwork Slot OR Reserved 16:9 Slot for Persistent Official YouTube Player */}
            {isYouTube ? (
              <div className="w-full aspect-video rounded-[18px] shrink-0" aria-hidden="true" />
            ) : (
              <div className="flex items-center justify-center py-2">
                <div
                  className={`w-[78vw] max-w-[330px] aspect-square rounded-[18px] overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isPlaying
                      ? 'scale-100 shadow-[0_26px_60px_rgba(0,0,0,0.52)]'
                      : 'scale-[0.87] shadow-[0_12px_28px_rgba(0,0,0,0.36)]'
                  }`}
                >
                  <ArtworkImage
                    artworkUrl={resolvedArtworkUrl || currentTrack.artworkUrl}
                    artworkBlobKey={currentTrack.artworkBlobKey}
                    alt={`${currentTrack.title} cover art`}
                    isLive={currentTrack.isLive}
                    className="w-full h-full rounded-[18px]"
                    iconSize={68}
                  />
                </div>
              </div>
            )}

            {/* Title, Artist, Favorite */}
            <div className="flex items-center justify-between gap-3 pt-2">
              <div className="min-w-0 flex-1">
                <h1 className="text-[22px] font-bold tracking-tight leading-snug truncate text-white">
                  {currentTrack.title}
                </h1>
                <p className="text-[17px] text-white/75 truncate mt-0.5">{currentTrack.artist}</p>
              </div>
              <button
                type="button"
                onClick={() => void toggleFavorite(currentTrack)}
                aria-label={isFavorite ? 'Unfavorite song' : 'Favorite song'}
                className="w-10 h-10 rounded-full bg-white/14 flex items-center justify-center shrink-0 active:scale-90 transition-transform cursor-pointer"
              >
                <Heart
                  size={20}
                  className={isFavorite ? 'text-[#fa243c]' : 'text-white'}
                  fill={isFavorite ? '#fa243c' : 'none'}
                />
              </button>
            </div>

            {/* Scrubber & Lossless / YouTube Screen-On Badge */}
            <div className="space-y-1">
              {currentTrack.isLive ? (
                <div className="flex items-center justify-center gap-2 py-3">
                  <span className="w-2 h-2 rounded-full bg-[#fa243c] animate-pulse" />
                  <span className="text-[13px] font-bold uppercase tracking-widest text-white/90">
                    Live Broadcast
                  </span>
                </div>
              ) : (
                <>
                  <input
                    type="range"
                    min={0}
                    max={maxDur}
                    step={0.25}
                    value={displayTime}
                    aria-label="Playback progress"
                    aria-valuetext={`${formatDuration(displayTime)} of ${formatDuration(maxDur)}`}
                    style={
                      {
                        '--attr-min': 0,
                        '--attr-max': maxDur,
                        '--control-value': displayTime,
                      } as React.CSSProperties
                    }
                    onChange={(e) => setDraggingTime(Number(e.target.value))}
                    onPointerUp={(e) => {
                      const val = Number((e.target as HTMLInputElement).value);
                      setDraggingTime(null);
                      seek(val);
                    }}
                    onKeyUp={(e) => {
                      const val = Number((e.target as HTMLInputElement).value);
                      setDraggingTime(null);
                      seek(val);
                    }}
                    className="am-slider"
                  />
                  <div className="flex items-center justify-between text-[12px] font-semibold tabular-nums text-white/65 -mt-2 gap-1.5">
                    <span>{formatDuration(displayTime)}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowAudioChain((v) => !v)}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-white/14 text-white/90 text-[11px] font-semibold tracking-tight hover:bg-white/22 cursor-pointer"
                      >
                        <AudioLines size={12} />
                        {badge.label}
                      </button>
                      {isYouTube && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = !keepScreenAwakeYouTube;
                            setKeepScreenAwakeYouTube(next);
                            setTimeout(() => syncAudioSettings(), 0);
                            showToast(
                              next ? 'Keep Screen Awake ON (YouTube Mode)' : 'Keep Screen Awake OFF'
                            );
                          }}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                            keepScreenAwakeYouTube
                              ? 'bg-[#fa243c] text-white'
                              : 'bg-white/14 text-white/75'
                          }`}
                          title="Keep iPhone screen awake while playing YouTube"
                        >
                          <Sun size={11} />
                          {keepScreenAwakeYouTube ? 'Awake' : 'Auto-Lock'}
                        </button>
                      )}
                    </div>
                    <span>-{formatDuration(remainingSec)}</span>
                  </div>
                </>
              )}

              {showAudioChain && (
                <div className="mt-2 rounded-xl bg-black/45 border border-white/15 px-3.5 py-2.5 text-[12px] text-white/85 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-white">{badge.detail || badge.label}</p>
                    <p className="text-[11px] text-white/65 mt-0.5">
                      {isYouTube
                        ? 'YouTube Official IFrame · Keep screen on for continuous playback'
                        : `Source: ${currentTrack.source.toUpperCase()}${currentTrack.opfsFileKey ? ' (Offline Cached)' : ''} · ${
                            studioDspMode ? 'Studio 10-Band EQ DSP' : 'Direct iOS Audio Session'
                          }`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAudioChain(false)}
                    className="text-[11px] font-semibold text-white/70 px-2 py-1 cursor-pointer"
                  >
                    Hide
                  </button>
                </div>
              )}
            </div>

            {/* Transport Controls */}
            <div className="flex items-center justify-center gap-10 py-1">
              <button
                type="button"
                onClick={() => void previousTrack()}
                aria-label="Previous track"
                className="w-14 h-14 rounded-full flex items-center justify-center text-white active:scale-90 transition-transform cursor-pointer"
              >
                <SkipBack size={34} fill="currentColor" />
              </button>

              <button
                type="button"
                onClick={() => void togglePlay()}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-[74px] h-[74px] rounded-full bg-white/16 hover:bg-white/22 flex items-center justify-center text-white active:scale-92 transition-transform cursor-pointer"
              >
                {isBuffering ? (
                  <Loader2 size={34} className="animate-spin" />
                ) : isPlaying ? (
                  <Pause size={36} fill="currentColor" />
                ) : (
                  <Play size={36} fill="currentColor" className="translate-x-[2px]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void nextTrack()}
                aria-label="Next track"
                className="w-14 h-14 rounded-full flex items-center justify-center text-white active:scale-90 transition-transform cursor-pointer"
              >
                <SkipForward size={34} fill="currentColor" />
              </button>
            </div>

            {/* Volume Slider */}
            <div className="flex items-center gap-3 text-white/65">
              <Volume1 size={16} />
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={volume}
                aria-label="Volume"
                style={
                  {
                    '--attr-min': 0,
                    '--attr-max': 1,
                    '--control-value': volume,
                  } as React.CSSProperties
                }
                onChange={(e) => setVolume(Number(e.target.value))}
                className="am-slider flex-1"
              />
              <Volume2 size={16} />
            </div>
          </div>
        )}

        {panel === 'lyrics' && <LyricsPanel />}
        {panel === 'queue' && <QueuePanel />}
        {panel === 'eq' && <EqualizerPanel />}

        {/* Bottom Apple Music Mode Bar: Lyrics | EQ | Bookmark | Queue */}
        <div className="grid grid-cols-4 gap-2 pt-3 shrink-0">
          <button
            type="button"
            onClick={() => setPanel(panel === 'lyrics' ? 'art' : 'lyrics')}
            aria-pressed={panel === 'lyrics'}
            className={`h-11 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              panel === 'lyrics' ? 'bg-white text-black' : 'bg-white/12 text-white/85 hover:bg-white/20'
            }`}
          >
            <MessageSquareQuote size={18} />
            <span className="text-[10px] font-semibold">Lyrics</span>
          </button>

          <button
            type="button"
            onClick={() => setPanel(panel === 'eq' ? 'art' : 'eq')}
            aria-pressed={panel === 'eq'}
            className={`h-11 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              panel === 'eq' ? 'bg-white text-black' : 'bg-white/12 text-white/85 hover:bg-white/20'
            }`}
          >
            <Sliders size={18} />
            <span className="text-[10px] font-semibold">EQ</span>
          </button>

          <button
            type="button"
            onClick={() => void handleBookmark()}
            className="h-11 rounded-2xl bg-white/12 hover:bg-white/20 text-white/85 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer"
          >
            <BookmarkPlus size={18} />
            <span className="text-[10px] font-semibold">Bookmark</span>
          </button>

          <button
            type="button"
            onClick={() => setPanel(panel === 'queue' ? 'art' : 'queue')}
            aria-pressed={panel === 'queue'}
            className={`h-11 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
              panel === 'queue' ? 'bg-white text-black' : 'bg-white/12 text-white/85 hover:bg-white/20'
            }`}
          >
            <ListMusic size={18} />
            <span className="text-[10px] font-semibold">Up Next</span>
          </button>
        </div>
      </div>
    </>
  );

  // For YouTube Official mode, render a fixed full-screen layer below YouTubePlayerHost (z-[60])
  // so the persistent official YouTube iframe stays visible & never reloads when switching panels.
  if (isYouTube) {
    if (!open) return null;
    return (
      <div
        role="region"
        aria-label="Now Playing"
        className="fixed inset-0 z-50 flex flex-col bg-[#0a0a0c] text-white overscroll-contain"
        style={{ colorScheme: 'only dark' }}
        onTouchStart={(e) => {
          if (panel === 'art' && e.touches.length === 1) {
            swipeStartY.current = e.touches[0].clientY;
          }
        }}
        onTouchEnd={(e) => {
          if (swipeStartY.current !== null && e.changedTouches.length === 1) {
            const delta = e.changedTouches[0].clientY - swipeStartY.current;
            if (delta > 95) setOpen(false);
          }
          swipeStartY.current = null;
        }}
      >
        {sheetContent}
      </div>
    );
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Now Playing"
      className="am-fullscreen-dialog"
      onTouchStart={(e) => {
        if (panel === 'art' && e.touches.length === 1) {
          swipeStartY.current = e.touches[0].clientY;
        }
      }}
      onTouchEnd={(e) => {
        if (swipeStartY.current !== null && e.changedTouches.length === 1) {
          const delta = e.changedTouches[0].clientY - swipeStartY.current;
          if (delta > 95) setOpen(false);
        }
        swipeStartY.current = null;
      }}
    >
      {sheetContent}
    </dialog>
  );
}
