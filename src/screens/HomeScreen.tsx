import {
  BarChart3,
  Cloud,
  Play,
  Radio,
  RefreshCw,
  Settings,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { useLibraryStore } from '../stores/useLibraryStore';
import { usePlayerStore } from '../stores/usePlayerStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import type { Track } from '../types/music';
import { getGreeting } from '../utils/format';
import { ArtworkImage } from '../components/common/ArtworkImage';
import { TrackRow } from '../components/library/TrackRow';

interface HomeScreenProps {
  onOpenSettings: () => void;
  onOpenStats: () => void;
  onOpenSmartPlaylist: () => void;
  onOpenTrackMenu: (track: Track) => void;
  onGoToStream: () => void;
}

const RADIO_PILLS: Array<{ id: 'indonesia' | 'lofi' | 'pop' | 'jazz' | 'chill' | 'top'; label: string }> = [
  { id: 'indonesia', label: 'Indonesia' },
  { id: 'lofi', label: 'Lo-Fi' },
  { id: 'pop', label: 'Pop' },
  { id: 'jazz', label: 'Jazz' },
  { id: 'chill', label: 'Chill' },
  { id: 'top', label: 'Global Top' },
];

export function HomeScreen({
  onOpenSettings,
  onOpenStats,
  onOpenSmartPlaylist,
  onOpenTrackMenu,
  onGoToStream,
}: HomeScreenProps) {
  const tracks = useLibraryStore((s) => s.tracks);
  const builtInCloudBound = useLibraryStore((s) => s.builtInCloudBound);
  const syncBuiltInCloud = useLibraryStore((s) => s.syncBuiltInCloud);
  const audiusTrending = useLibraryStore((s) => s.audiusTrending);
  const audiusUnderground = useLibraryStore((s) => s.audiusUnderground);
  const radioStations = useLibraryStore((s) => s.radioStations);
  const radioCategory = useLibraryStore((s) => s.radioCategory);
  const streamsLoading = useLibraryStore((s) => s.streamsLoading);
  const streamError = useLibraryStore((s) => s.streamError);
  const loadHomeStreams = useLibraryStore((s) => s.loadHomeStreams);
  const loadRadioCategory = useLibraryStore((s) => s.loadRadioCategory);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const userName = useSettingsStore((s) => s.userName);

  const recentlyPlayed = [...tracks]
    .filter((t) => (t.lastPlayedAt ?? 0) > 0)
    .sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
    .slice(0, 10);

  const favorites = tracks.filter((t) => t.isFavorite);
  const cloudTracks = tracks.filter((t) => t.source === 'r2');
  const topPicks = audiusTrending.slice(0, 8);

  return (
    <div className="space-y-7 pb-6">
      {/* Apple Music Large Title Header */}
      <header className="flex items-end justify-between pt-2">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-wider text-[#fa243c]">
            {getGreeting()}{userName ? `, ${userName}` : ''}
          </p>
          <h1 className="text-[34px] font-bold tracking-tight leading-tight">Home</h1>
        </div>
        <div className="flex items-center gap-2 pb-1">
          <button
            type="button"
            onClick={onOpenStats}
            aria-label="Replay Listening Stats"
            className="w-9 h-9 rounded-full bg-[var(--bg-secondary)] flex items-center justify-center text-[#fa243c] cursor-pointer"
          >
            <BarChart3 size={18} />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="w-9 h-9 rounded-full bg-[var(--bg-secondary)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
          >
            <Settings size={18} />
          </button>
        </div>
      </header>

      {/* Offline / Stream Status Banner */}
      {streamError && (
        <div className="rounded-2xl bg-[var(--bg-secondary)] p-3.5 flex items-center justify-between gap-3 text-[13px]">
          <div className="flex items-center gap-2.5 text-[var(--text-secondary)]">
            <WifiOff size={16} className="text-[#fa243c] shrink-0" />
            <span>{streamError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadHomeStreams(true)}
            className="px-3 py-1.5 rounded-full bg-[#fa243c] text-white font-semibold text-[12px] shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Personal Cloudflare R2 Cloud Library Shelf (Front & Center Once Songs Are Uploaded!) */}
      {cloudTracks.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[21px] font-bold tracking-tight flex items-center gap-2">
              <Cloud size={19} className="text-[#fa243c]" />
              My Cloud Library
            </h2>
            {builtInCloudBound && (
              <button
                type="button"
                onClick={() => void syncBuiltInCloud()}
                className="text-[13px] font-semibold text-[#fa243c] flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw size={13} /> Sync
              </button>
            )}
          </div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
            {cloudTracks.slice(0, 12).map((track) => (
              <button
                key={track.id}
                type="button"
                onClick={() => void playTrack(track, cloudTracks)}
                className="w-[144px] shrink-0 text-left space-y-1.5 cursor-pointer active:opacity-80"
              >
                <div className="relative">
                  <ArtworkImage
                    artworkUrl={track.artworkUrl}
                    artworkBlobKey={track.artworkBlobKey}
                    alt={track.title}
                    className="w-[144px] h-[144px] rounded-[12px] shadow-sm"
                    iconSize={34}
                  />
                  {track.format?.lossless && (
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/70 text-[10px] font-bold text-white tracking-wide">
                      {track.format.hiRes ? 'HI-RES' : 'LOSSLESS'}
                    </span>
                  )}
                </div>
                <p className="text-[13px] font-semibold truncate">{track.title}</p>
                <p className="text-[12px] text-[var(--text-secondary)] truncate">{track.artist}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Apple Music Editorial "Top Picks for You" Horizontal Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[21px] font-bold tracking-tight">Top Picks for You</h2>
          <button
            type="button"
            onClick={() => void loadHomeStreams(true)}
            aria-label="Refresh trending streams"
            className="text-[13px] font-semibold text-[#fa243c] flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw size={13} className={streamsLoading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>

        {streamsLoading && topPicks.length === 0 ? (
          <div className="flex gap-3.5 overflow-x-auto no-scrollbar -mx-4 px-4">
            {[0, 1, 2].map((n) => (
              <div
                key={n}
                className="w-[244px] h-[304px] rounded-[16px] bg-[var(--bg-secondary)] animate-pulse shrink-0"
              />
            ))}
          </div>
        ) : topPicks.length > 0 ? (
          <div className="flex gap-3.5 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
            {topPicks.map((track) => (
              <div key={track.id} className="w-[244px] shrink-0 space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] truncate">
                  {track.genre || 'Trending Stream'}
                </p>
                <div className="relative rounded-[16px] overflow-hidden shadow-[0_10px_28px_rgba(0,0,0,0.18)] group">
                  <button
                    type="button"
                    onClick={() => void playTrack(track, audiusTrending)}
                    className="block w-full text-left cursor-pointer"
                  >
                    <ArtworkImage
                      artworkUrl={track.artworkUrl}
                      artworkBlobKey={track.artworkBlobKey}
                      alt={track.title}
                      className="w-[244px] h-[244px] rounded-none"
                      iconSize={48}
                    />
                    <div className="absolute inset-x-0 bottom-0 p-3.5 pr-14 bg-gradient-to-t from-black/90 via-black/55 to-transparent text-white">
                      <p className="text-[15px] font-bold leading-snug line-clamp-1">{track.title}</p>
                      <p className="text-[12px] text-white/75 truncate mt-0.5">{track.artist}</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void playTrack(track, audiusTrending)}
                    aria-label={`Play ${track.title}`}
                    className="absolute bottom-3 right-3 w-9 h-9 rounded-full bg-white/90 text-black flex items-center justify-center shadow-md active:scale-90 transition-transform cursor-pointer"
                  >
                    <Play size={16} fill="currentColor" className="translate-x-[1px]" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl bg-[var(--bg-secondary)] p-5 text-center space-y-2">
            <p className="text-[15px] font-semibold">Ready to Stream or Play Local Hi-Res</p>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Explore live radio, podcasts, or import FLAC/MP3 files from the Stream tab.
            </p>
            <button
              type="button"
              onClick={onGoToStream}
              className="mt-1 px-4 h-9 rounded-full bg-[#fa243c] text-white font-semibold text-[13px] cursor-pointer"
            >
              Open Stream Hub
            </button>
          </div>
        )}
      </section>

      {/* Quick Action Cards: Smart Mix Curator + Favorites Mix */}
      <section className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onOpenSmartPlaylist}
          className="rounded-[18px] p-4 text-left bg-gradient-to-br from-[#ff5e7e] via-[#fa243c] to-[#be123c] text-white shadow-md active:scale-[0.98] transition-transform cursor-pointer"
        >
          <Sparkles size={22} className="mb-2" />
          <p className="text-[16px] font-bold leading-tight">Smart Mix</p>
          <p className="text-[12px] text-white/80 mt-1">Offline NLP mood curator</p>
        </button>

        <button
          type="button"
          onClick={() => {
            const pool = favorites.length > 0 ? favorites : audiusTrending;
            if (pool.length > 0) void playTrack(pool[0], pool);
            else onGoToStream();
          }}
          className="rounded-[18px] p-4 text-left bg-gradient-to-br from-[#27272a] to-[#111113] text-white shadow-md active:scale-[0.98] transition-transform cursor-pointer border border-white/10"
        >
          <Play size={22} fill="currentColor" className="mb-2 text-[#fa243c]" />
          <p className="text-[16px] font-bold leading-tight">
            {favorites.length > 0 ? 'Favorites Mix' : 'Instant Station'}
          </p>
          <p className="text-[12px] text-white/70 mt-1">
            {favorites.length > 0 ? `${favorites.length} loved songs` : 'Shuffle trending tracks'}
          </p>
        </button>
      </section>

      {/* Live Radio Shelf (100% Lock-Screen Background Playable!) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[21px] font-bold tracking-tight flex items-center gap-2">
            <Radio size={19} className="text-[#fa243c]" />
            Live Radio
          </h2>
          <button
            type="button"
            onClick={onGoToStream}
            className="text-[14px] font-medium text-[#fa243c] cursor-pointer"
          >
            See All
          </button>
        </div>

        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
          {RADIO_PILLS.map((pill) => {
            const active = radioCategory === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => void loadRadioCategory(pill.id)}
                className={`px-3.5 h-8 rounded-full text-[13px] font-semibold shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#fa243c] text-white'
                    : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        <div className="flex gap-3 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
          {radioStations.slice(0, 10).map((station) => (
            <button
              key={station.id}
              type="button"
              onClick={() => void playTrack(station, radioStations)}
              className="w-[132px] shrink-0 text-left space-y-1.5 cursor-pointer active:opacity-80"
            >
              <div className="relative">
                <ArtworkImage
                  artworkUrl={station.artworkUrl}
                  alt={station.title}
                  isLive
                  className="w-[132px] h-[132px] rounded-[14px] shadow-sm"
                  iconSize={32}
                />
                <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/70 text-[10px] font-bold text-[#ff5a6e] tracking-wide">
                  LIVE
                </span>
              </div>
              <p className="text-[13px] font-semibold leading-snug truncate">{station.title}</p>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">{station.genre || station.artist}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Recently Played */}
      {recentlyPlayed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[21px] font-bold tracking-tight">Recently Played</h2>
          <div className="flex gap-3 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
            {recentlyPlayed.map((track) => (
              <button
                key={track.id}
                type="button"
                onClick={() => void playTrack(track, recentlyPlayed)}
                className="w-[138px] shrink-0 text-left space-y-1.5 cursor-pointer"
              >
                <ArtworkImage
                  artworkUrl={track.artworkUrl}
                  artworkBlobKey={track.artworkBlobKey}
                  alt={track.title}
                  isLive={track.isLive}
                  className="w-[138px] h-[138px] rounded-[12px] shadow-sm"
                  iconSize={32}
                />
                <p className="text-[13px] font-semibold truncate">{track.title}</p>
                <p className="text-[12px] text-[var(--text-secondary)] truncate">{track.artist}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Underground Rising Tracks */}
      {audiusUnderground.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[21px] font-bold tracking-tight">New &amp; Rising Streams</h2>
          <div className="rounded-2xl bg-[var(--bg-secondary)]/55 px-3 py-1">
            {audiusUnderground.slice(0, 6).map((track) => (
              <TrackRow
                key={track.id}
                track={track}
                onPlay={() => void playTrack(track, audiusUnderground)}
                onOpenMenu={onOpenTrackMenu}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
