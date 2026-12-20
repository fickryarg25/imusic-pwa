import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  CopyCheck,
  Disc,
  Download,
  Heart,
  ListMusic,
  Mic,
  Music,
  Play,
  Plus,
  Shuffle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { fetchArtistImageUrl } from '../services/metadataApi';
import { useLibraryStore } from '../stores/useLibraryStore';
import { usePlayerStore } from '../stores/usePlayerStore';
import type { Playlist, Track } from '../types/music';
import { formatDuration } from '../utils/format';
import { ArtworkImage } from '../components/common/ArtworkImage';
import { TrackRow } from '../components/library/TrackRow';

interface LibraryScreenProps {
  onOpenTrackMenu: (track: Track) => void;
  onOpenSmartPlaylist: () => void;
  onGoToStreamSources: () => void;
}

type LibraryView =
  | { kind: 'root' }
  | { kind: 'playlists' }
  | { kind: 'playlist-detail'; playlistId: string }
  | { kind: 'artists' }
  | { kind: 'artist-detail'; artistName: string }
  | { kind: 'albums' }
  | { kind: 'album-detail'; albumName: string; artistName: string }
  | { kind: 'songs' }
  | { kind: 'favorites' }
  | { kind: 'downloaded' }
  | { kind: 'bookmarks' }
  | { kind: 'duplicates' };

export function LibraryScreen({
  onOpenTrackMenu,
  onOpenSmartPlaylist,
  onGoToStreamSources,
}: LibraryScreenProps) {
  const tracks = useLibraryStore((s) => s.tracks);
  const playlists = useLibraryStore((s) => s.playlists);
  const bookmarks = useLibraryStore((s) => s.bookmarks);
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);
  const deletePlaylist = useLibraryStore((s) => s.deletePlaylist);
  const deleteBookmark = useLibraryStore((s) => s.deleteBookmark);
  const deleteTrackFromLibrary = useLibraryStore((s) => s.deleteTrackFromLibrary);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const showToast = usePlayerStore((s) => s.showToast);

  const [view, setView] = useState<LibraryView>({ kind: 'root' });
  const [newPlName, setNewPlName] = useState('');
  const [artistHeroUrl, setArtistHeroUrl] = useState<string | null>(null);

  const nonLiveTracks = useMemo(() => tracks.filter((t) => !t.isLive), [tracks]);
  const favoriteTracks = useMemo(() => tracks.filter((t) => t.isFavorite), [tracks]);
  const offlineTracks = useMemo(() => tracks.filter((t) => Boolean(t.opfsFileKey)), [tracks]);

  const albums = useMemo(() => {
    const map = new Map<string, { name: string; artist: string; tracks: Track[]; artworkUrl?: string; artworkBlobKey?: string; year?: number }>();
    for (const t of nonLiveTracks) {
      const key = `${t.album.toLowerCase()}::${(t.albumArtist || t.artist).toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        existing.tracks.push(t);
      } else {
        map.set(key, {
          name: t.album || 'Single',
          artist: t.albumArtist || t.artist,
          tracks: [t],
          artworkUrl: t.artworkUrl,
          artworkBlobKey: t.artworkBlobKey,
          year: t.year,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [nonLiveTracks]);

  const artists = useMemo(() => {
    const map = new Map<string, { name: string; tracks: Track[]; artworkUrl?: string; artworkBlobKey?: string }>();
    for (const t of nonLiveTracks) {
      const key = t.artist.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.tracks.push(t);
      } else {
        map.set(key, {
          name: t.artist,
          tracks: [t],
          artworkUrl: t.artworkUrl,
          artworkBlobKey: t.artworkBlobKey,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [nonLiveTracks]);

  const duplicateGroups = useMemo(() => {
    const map = new Map<string, Track[]>();
    for (const t of nonLiveTracks) {
      const key = `${t.title.toLowerCase().trim()}::${t.artist.toLowerCase().trim()}`;
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    return Array.from(map.values()).filter((g) => g.length > 1);
  }, [nonLiveTracks]);

  useEffect(() => {
    if (view.kind !== 'artist-detail') {
      setArtistHeroUrl(null);
      return;
    }
    let active = true;
    void fetchArtistImageUrl(view.artistName).then((url) => {
      if (active) setArtistHeroUrl(url);
    });
    return () => {
      active = false;
    };
  }, [view]);

  const playShuffled = (list: Track[]) => {
    if (list.length === 0) return;
    const shuffled = [...list].sort(() => Math.random() - 0.5);
    void playTrack(shuffled[0], shuffled);
  };

  // =========================================================================
  // ROOT APPLE MUSIC LIBRARY VIEW
  // =========================================================================
  if (view.kind === 'root') {
    const rows = [
      { label: 'Playlists', count: playlists.length, icon: ListMusic, target: { kind: 'playlists' as const } },
      { label: 'Artists', count: artists.length, icon: Mic, target: { kind: 'artists' as const } },
      { label: 'Albums', count: albums.length, icon: Disc, target: { kind: 'albums' as const } },
      { label: 'Songs', count: tracks.length, icon: Music, target: { kind: 'songs' as const } },
      { label: 'Favorites', count: favoriteTracks.length, icon: Heart, target: { kind: 'favorites' as const } },
      { label: 'Downloaded', count: offlineTracks.length, icon: Download, target: { kind: 'downloaded' as const } },
      { label: 'Audio Bookmarks', count: bookmarks.length, icon: Bookmark, target: { kind: 'bookmarks' as const } },
      { label: 'Duplicates', count: duplicateGroups.length, icon: CopyCheck, target: { kind: 'duplicates' as const } },
    ];

    return (
      <div className="space-y-6 pb-6">
        <header className="flex items-end justify-between pt-2">
          <h1 className="text-[34px] font-bold tracking-tight leading-tight">Library</h1>
          <button
            type="button"
            onClick={onOpenSmartPlaylist}
            className="text-[14px] font-semibold text-[#fa243c] flex items-center gap-1 pb-1.5 cursor-pointer"
          >
            <Sparkles size={15} /> Smart Mix
          </button>
        </header>

        {/* Classic Apple Music Grouped Menu */}
        <div className="divide-y divide-[var(--separator)] border-y border-[var(--separator)]">
          {rows.map(({ label, count, icon: Icon, target }) => (
            <button
              key={label}
              type="button"
              onClick={() => setView(target)}
              className="w-full h-[50px] flex items-center justify-between text-left active:opacity-65 transition-opacity cursor-pointer"
            >
              <div className="flex items-center gap-3.5">
                <Icon size={21} className="text-[#fa243c]" strokeWidth={1.9} />
                <span className="text-[18px] font-normal tracking-tight">{label}</span>
              </div>
              <div className="flex items-center gap-1.5 text-[var(--text-tertiary)]">
                {count > 0 && <span className="text-[14px] tabular-nums">{count}</span>}
                <ChevronRight size={18} />
              </div>
            </button>
          ))}
        </div>

        {/* Recently Added 2-Column Grid */}
        <section className="space-y-3">
          <h2 className="text-[21px] font-bold tracking-tight">Recently Added</h2>
          {tracks.length === 0 ? (
            <div className="rounded-2xl bg-[var(--bg-secondary)] p-6 text-center space-y-2.5">
              <Music size={30} className="mx-auto text-[#fa243c]" />
              <p className="text-[16px] font-semibold">Your Library is Empty</p>
              <p className="text-[13px] text-[var(--text-secondary)]">
                Favorite streaming songs, import local FLAC/MP3 files, or connect Cloudflare R2 / Navidrome / Jellyfin.
              </p>
              <button
                type="button"
                onClick={onGoToStreamSources}
                className="px-4 h-9 rounded-full bg-[#fa243c] text-white font-semibold text-[13px] cursor-pointer"
              >
                Add Music or Stream
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3.5">
              {tracks.slice(0, 12).map((track) => (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => void playTrack(track, tracks)}
                  className="text-left space-y-1.5 cursor-pointer active:opacity-80"
                >
                  <ArtworkImage
                    artworkUrl={track.artworkUrl}
                    artworkBlobKey={track.artworkBlobKey}
                    alt={track.title}
                    isLive={track.isLive}
                    className="w-full aspect-square rounded-[12px] shadow-sm"
                    iconSize={36}
                  />
                  <p className="text-[14px] font-semibold truncate">{track.title}</p>
                  <p className="text-[12px] text-[var(--text-secondary)] truncate">{track.artist}</p>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  // =========================================================================
  // SUB-VIEWS WITH APPLE MUSIC BACK BUTTON
  // =========================================================================
  const BackBar = ({ title, backTo = { kind: 'root' as const } }: { title: string; backTo?: LibraryView }) => (
    <div className="flex items-center justify-between pt-2 pb-3">
      <button
        type="button"
        onClick={() => setView(backTo)}
        className="flex items-center gap-0.5 text-[#fa243c] font-semibold text-[16px] -ml-1.5 cursor-pointer"
      >
        <ChevronLeft size={22} />
        Library
      </button>
      <span className="text-[15px] font-bold truncate max-w-[55%]">{title}</span>
      <span className="w-14" />
    </div>
  );

  if (view.kind === 'playlists') {
    return (
      <div className="space-y-4 pb-6">
        <BackBar title="Playlists" />
        <div className="flex gap-2">
          <input
            type="text"
            value={newPlName}
            onChange={(e) => setNewPlName(e.target.value)}
            placeholder="New playlist name…"
            className="flex-1 h-10 px-3.5 rounded-xl bg-[var(--bg-secondary)] text-[14px] outline-none"
          />
          <button
            type="button"
            onClick={async () => {
              if (!newPlName.trim()) return;
              await createPlaylist(newPlName);
              setNewPlName('');
              showToast('Playlist created');
            }}
            className="px-4 h-10 rounded-xl bg-[#fa243c] text-white font-semibold text-[13px] flex items-center gap-1 cursor-pointer"
          >
            <Plus size={15} /> New
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenSmartPlaylist}
          className="w-full h-11 rounded-xl bg-[var(--am-accent-soft)] text-[#fa243c] font-semibold text-[14px] flex items-center justify-center gap-2 cursor-pointer"
        >
          <Sparkles size={16} /> Create Smart Mix with Offline NLP
        </button>

        {playlists.length === 0 ? (
          <p className="text-center text-[14px] text-[var(--text-secondary)] py-10">
            No playlists yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--separator)]">
            {playlists.map((pl: Playlist) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => setView({ kind: 'playlist-detail', playlistId: pl.id })}
                className="w-full py-3 flex items-center gap-3.5 text-left cursor-pointer"
              >
                <ArtworkImage
                  artworkUrl={pl.artworkUrl}
                  alt={pl.name}
                  className="w-14 h-14 rounded-xl"
                  iconSize={22}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-semibold truncate flex items-center gap-1.5">
                    {pl.isSmart && <Sparkles size={13} className="text-[#fa243c] shrink-0" />}
                    <span className="truncate">{pl.name}</span>
                  </p>
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    {pl.trackIds.length} songs {pl.description ? `· ${pl.description}` : ''}
                  </p>
                </div>
                <ChevronRight size={18} className="text-[var(--text-tertiary)]" />
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (view.kind === 'playlist-detail') {
    const pl = playlists.find((p) => p.id === view.playlistId);
    if (!pl) return <BackBar title="Playlist" />;
    const plTracks = pl.trackIds
      .map((id) => tracks.find((t) => t.id === id))
      .filter((t): t is Track => Boolean(t));

    return (
      <div className="space-y-5 pb-6">
        <BackBar title={pl.name} backTo={{ kind: 'playlists' }} />
        <div className="flex flex-col items-center text-center space-y-3">
          <ArtworkImage
            artworkUrl={pl.artworkUrl || plTracks[0]?.artworkUrl}
            artworkBlobKey={plTracks[0]?.artworkBlobKey}
            alt={pl.name}
            className="w-52 h-52 rounded-[18px] shadow-xl"
            iconSize={56}
          />
          <div>
            <h1 className="text-[22px] font-bold tracking-tight">{pl.name}</h1>
            <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
              {pl.description || `${plTracks.length} songs`}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 w-full max-w-xs">
            <button
              type="button"
              onClick={() => plTracks[0] && void playTrack(plTracks[0], plTracks)}
              disabled={plTracks.length === 0}
              className="h-11 rounded-xl bg-[var(--bg-secondary)] text-[#fa243c] font-semibold text-[15px] flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
            >
              <Play size={17} fill="currentColor" /> Play
            </button>
            <button
              type="button"
              onClick={() => playShuffled(plTracks)}
              disabled={plTracks.length === 0}
              className="h-11 rounded-xl bg-[var(--bg-secondary)] text-[#fa243c] font-semibold text-[15px] flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
            >
              <Shuffle size={17} /> Shuffle
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-[var(--bg-secondary)]/45 px-3 py-1">
          {plTracks.map((t, i) => (
            <TrackRow
              key={t.id}
              track={t}
              index={i}
              onPlay={() => void playTrack(t, plTracks)}
              onOpenMenu={onOpenTrackMenu}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={async () => {
            await deletePlaylist(pl.id);
            showToast(`Deleted "${pl.name}"`);
            setView({ kind: 'playlists' });
          }}
          className="w-full h-11 rounded-xl bg-[var(--bg-secondary)] text-[#fa243c] font-semibold text-[14px] flex items-center justify-center gap-2 cursor-pointer"
        >
          <Trash2 size={16} /> Delete Playlist
        </button>
      </div>
    );
  }

  if (view.kind === 'albums') {
    return (
      <div className="space-y-4 pb-6">
        <BackBar title={`Albums (${albums.length})`} />
        <div className="grid grid-cols-2 gap-3.5">
          {albums.map((alb) => (
            <button
              key={`${alb.name}-${alb.artist}`}
              type="button"
              onClick={() => setView({ kind: 'album-detail', albumName: alb.name, artistName: alb.artist })}
              className="text-left space-y-1.5 cursor-pointer"
            >
              <ArtworkImage
                artworkUrl={alb.artworkUrl}
                artworkBlobKey={alb.artworkBlobKey}
                alt={alb.name}
                className="w-full aspect-square rounded-[12px] shadow-sm"
                iconSize={36}
              />
              <p className="text-[14px] font-semibold truncate">{alb.name}</p>
              <p className="text-[12px] text-[var(--text-secondary)] truncate">{alb.artist}</p>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (view.kind === 'album-detail') {
    const alb = albums.find(
      (a) => a.name === view.albumName && a.artist === view.artistName
    );
    const list = alb?.tracks ?? [];
    const hasLossless = list.some((t) => t.format?.lossless);

    return (
      <div className="space-y-5 pb-6">
        <BackBar title={view.albumName} backTo={{ kind: 'albums' }} />
        <div className="flex flex-col items-center text-center space-y-3">
          <ArtworkImage
            artworkUrl={alb?.artworkUrl}
            artworkBlobKey={alb?.artworkBlobKey}
            alt={view.albumName}
            className="w-56 h-56 rounded-[18px] shadow-2xl"
            iconSize={58}
          />
          <div>
            <h1 className="text-[22px] font-bold tracking-tight">{view.albumName}</h1>
            <button
              type="button"
              onClick={() => setView({ kind: 'artist-detail', artistName: view.artistName })}
              className="text-[17px] font-medium text-[#fa243c] mt-0.5 cursor-pointer"
            >
              {view.artistName}
            </button>
            <p className="text-[12px] font-semibold text-[var(--text-secondary)] mt-1">
              {[alb?.year, hasLossless ? 'Lossless' : null, `${list.length} songs`].filter(Boolean).join(' · ')}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 w-full max-w-xs">
            <button
              type="button"
              onClick={() => list[0] && void playTrack(list[0], list)}
              className="h-11 rounded-xl bg-[var(--bg-secondary)] text-[#fa243c] font-semibold text-[15px] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play size={17} fill="currentColor" /> Play
            </button>
            <button
              type="button"
              onClick={() => playShuffled(list)}
              className="h-11 rounded-xl bg-[var(--bg-secondary)] text-[#fa243c] font-semibold text-[15px] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Shuffle size={17} /> Shuffle
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-[var(--bg-secondary)]/45 px-3 py-1">
          {list.map((t, i) => (
            <TrackRow
              key={t.id}
              track={t}
              index={i}
              showArtwork={false}
              onPlay={() => void playTrack(t, list)}
              onOpenMenu={onOpenTrackMenu}
            />
          ))}
        </div>
      </div>
    );
  }

  if (view.kind === 'artists') {
    return (
      <div className="space-y-4 pb-6">
        <BackBar title={`Artists (${artists.length})`} />
        <div className="divide-y divide-[var(--separator)]">
          {artists.map((art) => (
            <button
              key={art.name}
              type="button"
              onClick={() => setView({ kind: 'artist-detail', artistName: art.name })}
              className="w-full py-2.5 flex items-center gap-3.5 text-left cursor-pointer"
            >
              <ArtworkImage
                artworkUrl={art.artworkUrl}
                artworkBlobKey={art.artworkBlobKey}
                alt={art.name}
                className="w-12 h-12 rounded-full"
                iconSize={18}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-semibold truncate">{art.name}</p>
                <p className="text-[12px] text-[var(--text-secondary)]">{art.tracks.length} songs</p>
              </div>
              <ChevronRight size={18} className="text-[var(--text-tertiary)]" />
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (view.kind === 'artist-detail') {
    const art = artists.find((a) => a.name === view.artistName);
    const list = art?.tracks ?? [];
    return (
      <div className="space-y-5 pb-6">
        <BackBar title={view.artistName} backTo={{ kind: 'artists' }} />
        <div className="flex flex-col items-center text-center space-y-3">
          <ArtworkImage
            artworkUrl={artistHeroUrl || art?.artworkUrl}
            artworkBlobKey={art?.artworkBlobKey}
            alt={view.artistName}
            className="w-40 h-40 rounded-full shadow-xl"
            iconSize={48}
          />
          <h1 className="text-[24px] font-bold tracking-tight">{view.artistName}</h1>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => list[0] && void playTrack(list[0], list)}
              className="px-6 h-10 rounded-full bg-[#fa243c] text-white font-semibold text-[14px] flex items-center gap-1.5 cursor-pointer"
            >
              <Play size={15} fill="currentColor" /> Play Top Songs
            </button>
            <button
              type="button"
              onClick={() => playShuffled(list)}
              className="px-5 h-10 rounded-full bg-[var(--bg-secondary)] text-[#fa243c] font-semibold text-[14px] flex items-center gap-1.5 cursor-pointer"
            >
              <Shuffle size={15} /> Shuffle
            </button>
          </div>
        </div>
        <div className="rounded-2xl bg-[var(--bg-secondary)]/45 px-3 py-1">
          {list.map((t) => (
            <TrackRow
              key={t.id}
              track={t}
              onPlay={() => void playTrack(t, list)}
              onOpenMenu={onOpenTrackMenu}
            />
          ))}
        </div>
      </div>
    );
  }

  if (view.kind === 'bookmarks') {
    return (
      <div className="space-y-4 pb-6">
        <BackBar title={`Audio Bookmarks (${bookmarks.length})`} />
        {bookmarks.length === 0 ? (
          <p className="text-center text-[14px] text-[var(--text-secondary)] py-10">
            Tap Bookmark inside Now Playing to save timestamps in songs or podcasts.
          </p>
        ) : (
          <div className="divide-y divide-[var(--separator)]">
            {bookmarks.map((bm) => (
              <div key={bm.id} className="py-3 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const found = tracks.find((t) => t.id === bm.trackId);
                    if (found) void playTrack(found, tracks, bm.positionSec);
                    else showToast('Original track not found in Library');
                  }}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <ArtworkImage artworkUrl={bm.artworkUrl} alt={bm.trackTitle} className="w-11 h-11 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold truncate">{bm.trackTitle}</p>
                    <p className="text-[12px] text-[var(--text-secondary)] truncate">
                      {bm.trackArtist} · <span className="text-[#fa243c] font-semibold tabular-nums">{formatDuration(bm.positionSec)}</span>
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void deleteBookmark(bm.id)}
                  aria-label="Delete bookmark"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[#fa243c] cursor-pointer"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (view.kind === 'duplicates') {
    return (
      <div className="space-y-4 pb-6">
        <BackBar title={`Duplicate Songs (${duplicateGroups.length})`} />
        {duplicateGroups.length === 0 ? (
          <p className="text-center text-[14px] text-[var(--text-secondary)] py-10">
            No duplicate songs found in your Library!
          </p>
        ) : (
          duplicateGroups.map((group, idx) => (
            <div key={idx} className="rounded-2xl bg-[var(--bg-secondary)] p-3 space-y-2">
              <p className="text-[13px] font-bold text-[#fa243c]">
                {group[0].title} — {group[0].artist} ({group.length} copies)
              </p>
              {group.map((t) => (
                <div key={t.id} className="flex items-center justify-between text-[13px] py-1">
                  <span className="truncate text-[var(--text-secondary)]">
                    {t.source.toUpperCase()} · {t.format?.codec || 'Audio'} {t.opfsFileKey ? '(Offline)' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteTrackFromLibrary(t.id);
                      showToast('Deleted duplicate copy');
                    }}
                    className="text-[#fa243c] font-semibold px-2 py-1 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          ))
        )}
      </div>
    );
  }

  // Songs / Favorites / Downloaded shared list view
  const list =
    view.kind === 'favorites'
      ? favoriteTracks
      : view.kind === 'downloaded'
        ? offlineTracks
        : tracks;
  const heading =
    view.kind === 'favorites'
      ? 'Favorites'
      : view.kind === 'downloaded'
        ? 'Downloaded Offline'
        : 'All Songs';

  return (
    <div className="space-y-4 pb-6">
      <BackBar title={`${heading} (${list.length})`} />
      {list.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => void playTrack(list[0], list)}
            className="h-11 rounded-xl bg-[var(--bg-secondary)] text-[#fa243c] font-semibold text-[15px] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play size={16} fill="currentColor" /> Play
          </button>
          <button
            type="button"
            onClick={() => playShuffled(list)}
            className="h-11 rounded-xl bg-[var(--bg-secondary)] text-[#fa243c] font-semibold text-[15px] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Shuffle size={16} /> Shuffle
          </button>
        </div>
      )}
      {list.length === 0 ? (
        <p className="text-center text-[14px] text-[var(--text-secondary)] py-10">
          Nothing here yet.
        </p>
      ) : (
        <div className="rounded-2xl bg-[var(--bg-secondary)]/45 px-3 py-1">
          {list.map((t) => (
            <TrackRow
              key={t.id}
              track={t}
              onPlay={() => void playTrack(t, list)}
              onOpenMenu={onOpenTrackMenu}
            />
          ))}
        </div>
      )}
    </div>
  );
}
