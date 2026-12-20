import { useEffect, useRef, useState } from 'react';
import { Languages, Loader2, Minus, Plus, RefreshCw, Share2 } from 'lucide-react';
import { findActiveLyricIndex } from '../../services/lrcLibApi';
import { usePlayerStore } from '../../stores/usePlayerStore';
import { useSettingsStore } from '../../stores/useSettingsStore';
import { ShareLyricCardModal } from './ShareLyricCardModal';

export function LyricsPanel() {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const resolvedArtworkUrl = usePlayerStore((s) => s.resolvedArtworkUrl);
  const palette = usePlayerStore((s) => s.palette);
  const currentTimeSec = usePlayerStore((s) => s.currentTimeSec);
  const lyrics = usePlayerStore((s) => s.lyrics);
  const lyricsLoading = usePlayerStore((s) => s.lyricsLoading);
  const seek = usePlayerStore((s) => s.seek);
  const loadLyrics = usePlayerStore((s) => s.loadLyrics);
  const nudgeLyricsOffset = usePlayerStore((s) => s.nudgeLyricsOffset);

  const showRomanized = useSettingsStore((s) => s.showRomanizedLyrics);
  const setShowRomanized = useSettingsStore((s) => s.setShowRomanizedLyrics);

  const [shareOpen, setShareOpen] = useState(false);
  const activeLineRef = useRef<HTMLButtonElement>(null);

  const syncedLines = lyrics?.syncedLines ?? [];
  const activeIdx = findActiveLyricIndex(syncedLines, currentTimeSec, lyrics?.offsetMs ?? 0);

  useEffect(() => {
    if (activeIdx >= 0 && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIdx]);

  if (!currentTrack) return null;

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Compact Lyrics Controls Strip */}
      <div className="flex items-center justify-between gap-2 pb-3 flex-wrap">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowRomanized(!showRomanized)}
            className={`px-2.5 h-8 rounded-full text-[12px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              showRomanized ? 'bg-white text-black' : 'bg-white/15 text-white/85'
            }`}
            title="Toggle Japanese/Korean/Cyrillic Romanization"
          >
            <Languages size={14} />
            Romanize
          </button>

          {lyrics && syncedLines.length > 0 && (
            <div className="flex items-center bg-white/15 rounded-full h-8 px-1 gap-0.5 text-[11px] font-semibold tabular-nums text-white">
              <button
                type="button"
                onClick={() => void nudgeLyricsOffset(-200)}
                aria-label="Shift lyrics earlier by 200ms"
                className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
              >
                <Minus size={12} />
              </button>
              <span className="px-1">
                {lyrics.offsetMs === 0 ? 'Sync' : `${lyrics.offsetMs > 0 ? '+' : ''}${(lyrics.offsetMs / 1000).toFixed(1)}s`}
              </span>
              <button
                type="button"
                onClick={() => void nudgeLyricsOffset(200)}
                aria-label="Shift lyrics later by 200ms"
                className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
              >
                <Plus size={12} />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {syncedLines.length > 0 && (
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="px-2.5 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 size={13} />
              Card
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadLyrics(true)}
            aria-label="Refresh lyrics from LRCLIB"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <RefreshCw size={14} className={lyricsLoading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Main Karaoke Scroll Area */}
      <div className="flex-1 overflow-y-auto no-scrollbar py-8 space-y-5 pr-1">
        {lyricsLoading && !lyrics ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-white/75">
            <Loader2 size={28} className="animate-spin" />
            <p className="text-[14px] font-medium">Searching LRCLIB synced lyrics…</p>
          </div>
        ) : currentTrack.isLive ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 text-white/75">
            <p className="text-[18px] font-semibold text-white">Live Radio Broadcast</p>
            <p className="text-[14px] mt-1">Synchronized lyrics are available for on-demand songs.</p>
          </div>
        ) : syncedLines.length > 0 ? (
          syncedLines.map((line, idx) => {
            const isActive = idx === activeIdx;
            const isPast = activeIdx >= 0 && idx < activeIdx;
            return (
              <button
                key={`${line.timeSec}-${idx}`}
                ref={isActive ? activeLineRef : undefined}
                type="button"
                onClick={() => seek(Math.max(0, line.timeSec - (lyrics?.offsetMs ?? 0) / 1000))}
                className={`block w-full text-left cursor-pointer lyric-line ${
                  isActive
                    ? 'lyric-line-active'
                    : isPast
                      ? 'lyric-line-past'
                      : 'lyric-line-inactive'
                }`}
              >
                <span className="block text-[25px] sm:text-[28px] font-bold leading-[1.24] tracking-tight text-white">
                  {line.text}
                </span>
                {showRomanized && line.romanized && (
                  <span className="block text-[14px] font-medium text-white/75 mt-1">
                    {line.romanized}
                  </span>
                )}
              </button>
            );
          })
        ) : lyrics?.plainLyrics ? (
          <div className="space-y-3 text-white/90 text-[20px] font-semibold leading-relaxed whitespace-pre-line">
            {lyrics.plainLyrics}
          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 text-white/75 gap-3">
            <p className="text-[18px] font-semibold text-white">No Lyrics Found</p>
            <p className="text-[14px] leading-relaxed">
              LRCLIB didn&apos;t have synced lyrics for &ldquo;{currentTrack.title}&rdquo;.
              You can tap refresh or check if embedded lyrics are tagged in your audio file.
            </p>
          </div>
        )}
      </div>

      {lyrics && (
        <p className="text-[11px] text-white/50 text-center pt-2">
          Source: {lyrics.source === 'embedded' ? 'Embedded Audio Tag' : 'LRCLIB'}
        </p>
      )}

      <ShareLyricCardModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        track={currentTrack}
        artworkUrl={resolvedArtworkUrl || currentTrack.artworkUrl}
        palette={palette}
        lines={syncedLines}
        activeIndex={activeIdx}
      />
    </div>
  );
}
