import { useMemo } from 'react';
import { Disc3, Flame, Headphones, Play, Trophy } from 'lucide-react';
import { useLibraryStore } from '../stores/useLibraryStore';
import { usePlayerStore } from '../stores/usePlayerStore';
import { ModalDialog } from '../components/common/ModalDialog';
import { ArtworkImage } from '../components/common/ArtworkImage';

interface StatsReplayScreenProps {
  open: boolean;
  onClose: () => void;
}

export function StatsReplayScreen({ open, onClose }: StatsReplayScreenProps) {
  const playEvents = useLibraryStore((s) => s.playEvents);
  const tracks = useLibraryStore((s) => s.tracks);
  const playTrack = usePlayerStore((s) => s.playTrack);

  const stats = useMemo(() => {
    const totalMinutes = Math.round(
      playEvents.reduce((acc, ev) => acc + (ev.listenedSec || 0), 0) / 60
    );

    const songCounts = new Map<string, { title: string; artist: string; count: number; trackId: string }>();
    const artistCounts = new Map<string, number>();

    for (const ev of playEvents) {
      const s = songCounts.get(ev.trackId);
      if (s) s.count += 1;
      else songCounts.set(ev.trackId, { title: ev.title, artist: ev.artist, count: 1, trackId: ev.trackId });

      artistCounts.set(ev.artist, (artistCounts.get(ev.artist) || 0) + 1);
    }

    const topSongs = Array.from(songCounts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const topArtists = Array.from(artistCounts.entries())
      .map(([name, plays]) => ({ name, plays }))
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 5);

    return {
      totalMinutes,
      totalPlays: playEvents.length,
      uniqueArtists: artistCounts.size,
      topSongs,
      topArtists,
    };
  }, [playEvents]);

  const handlePlayReplayMix = () => {
    const mixTracks = stats.topSongs
      .map((s) => tracks.find((t) => t.id === s.trackId))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));
    if (mixTracks.length > 0) {
      void playTrack(mixTracks[0], mixTracks);
      onClose();
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="iMusic Replay"
      subtitle="Your on-device listening milestones"
    >
      <div className="space-y-5">
        {/* Hero Replay Gradient Card */}
        <div className="rounded-[22px] p-5 bg-gradient-to-br from-[#ff5e7e] via-[#fa243c] to-[#7f1024] text-white space-y-4 shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-bold uppercase tracking-widest text-white/80">
              Replay Summary
            </span>
            <Trophy size={18} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <p className="text-[28px] font-extrabold tabular-nums leading-none">{stats.totalMinutes}</p>
              <p className="text-[12px] text-white/80 mt-1">Minutes</p>
            </div>
            <div>
              <p className="text-[28px] font-extrabold tabular-nums leading-none">{stats.totalPlays}</p>
              <p className="text-[12px] text-white/80 mt-1">Plays</p>
            </div>
            <div>
              <p className="text-[28px] font-extrabold tabular-nums leading-none">{stats.uniqueArtists}</p>
              <p className="text-[12px] text-white/80 mt-1">Artists</p>
            </div>
          </div>

          {stats.topSongs.length > 0 && (
            <button
              type="button"
              onClick={handlePlayReplayMix}
              className="w-full h-10 rounded-xl bg-white text-[#fa243c] font-bold text-[14px] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play size={15} fill="currentColor" /> Play Your Replay Mix
            </button>
          )}
        </div>

        {stats.topSongs.length === 0 ? (
          <div className="py-8 text-center space-y-2 text-[var(--text-secondary)]">
            <Headphones size={28} className="mx-auto text-[#fa243c]" />
            <p className="text-[15px] font-semibold text-[var(--text-primary)]">Start Listening to Unlock Replay</p>
            <p className="text-[13px]">Your play history stays 100% private inside IndexedDB on your iPhone.</p>
          </div>
        ) : (
          <>
            <section className="space-y-2">
              <h2 className="text-[15px] font-bold flex items-center gap-1.5">
                <Flame size={15} className="text-[#fa243c]" /> Top Songs
              </h2>
              <div className="divide-y divide-[var(--separator)] rounded-2xl bg-[var(--bg-secondary)] px-3">
                {stats.topSongs.map((song, idx) => {
                  const track = tracks.find((t) => t.id === song.trackId);
                  return (
                    <div key={song.trackId} className="py-2.5 flex items-center gap-3">
                      <span className="w-5 text-[13px] font-bold tabular-nums text-[var(--text-tertiary)]">
                        {idx + 1}
                      </span>
                      <ArtworkImage
                        artworkUrl={track?.artworkUrl}
                        artworkBlobKey={track?.artworkBlobKey}
                        alt={song.title}
                        className="w-10 h-10 rounded-lg"
                        iconSize={15}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-semibold truncate">{song.title}</p>
                        <p className="text-[12px] text-[var(--text-secondary)] truncate">{song.artist}</p>
                      </div>
                      <span className="text-[12px] font-semibold text-[#fa243c] tabular-nums">
                        {song.count}×
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="space-y-2">
              <h2 className="text-[15px] font-bold flex items-center gap-1.5">
                <Disc3 size={15} className="text-[#fa243c]" /> Top Artists
              </h2>
              <div className="divide-y divide-[var(--separator)] rounded-2xl bg-[var(--bg-secondary)] px-3">
                {stats.topArtists.map((art, idx) => (
                  <div key={art.name} className="py-2.5 flex items-center justify-between text-[14px]">
                    <span className="font-semibold truncate">
                      {idx + 1}. {art.name}
                    </span>
                    <span className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                      {art.plays} plays
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </ModalDialog>
  );
}
