import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Copy,
  Disc3,
  FolderPlus,
  Headphones,
  Loader2,
  Mic2,
  Radio,
  Search,
  Server,
  Upload,
} from 'lucide-react';
import { AUDIUS_GENRES, getAudiusTrending } from '../services/audiusApi';
import { connectAndSyncJellyfin } from '../services/jellyfinApi';
import { disconnectListenBrainz, validateAndConnectListenBrainz } from '../services/listenBrainzApi';
import { importLocalAudioFiles } from '../services/localImportService';
import { connectAndSyncNavidrome } from '../services/navidromeApi';
import { SAMPLE_R2_MANIFEST, syncR2Catalog } from '../services/r2CloudApi';
import {
  fetchPodcastEpisodes,
  searchPodcastShows,
  searchRadioStations,
  type PodcastShow,
} from '../services/radioPodcastApi';
import { useLibraryStore } from '../stores/useLibraryStore';
import { usePlayerStore } from '../stores/usePlayerStore';
import type { Track } from '../types/music';
import { ArtworkImage } from '../components/common/ArtworkImage';
import { TrackRow } from '../components/library/TrackRow';

interface StreamScreenProps {
  onOpenTrackMenu: (track: Track) => void;
}

type StreamTab = 'music' | 'radio' | 'podcasts' | 'sources';

export function StreamScreen({ onOpenTrackMenu }: StreamScreenProps) {
  const audiusTrending = useLibraryStore((s) => s.audiusTrending);
  const radioStations = useLibraryStore((s) => s.radioStations);
  const radioCategory = useLibraryStore((s) => s.radioCategory);
  const cloudAccounts = useLibraryStore((s) => s.cloudAccounts);
  const loadRadioCategory = useLibraryStore((s) => s.loadRadioCategory);
  const refreshFromDb = useLibraryStore((s) => s.refreshFromDb);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const showToast = usePlayerStore((s) => s.showToast);

  const [tab, setTab] = useState<StreamTab>('music');

  // Audius Genre state
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [genreTracks, setGenreTracks] = useState<Track[]>([]);
  const [genreLoading, setGenreLoading] = useState(false);

  // Radio Search state
  const [radioQuery, setRadioQuery] = useState('');
  const [radioResults, setRadioResults] = useState<Track[] | null>(null);
  const [radioSearching, setRadioSearching] = useState(false);

  // Podcasts state
  const [podcastQuery, setPodcastQuery] = useState('');
  const [podcastShows, setPodcastShows] = useState<PodcastShow[]>([]);
  const [selectedShow, setSelectedShow] = useState<PodcastShow | null>(null);
  const [episodes, setEpisodes] = useState<Track[]>([]);
  const [podcastLoading, setPodcastLoading] = useState(false);

  // Local Import state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importProgress, setImportProgress] = useState<string | null>(null);

  // Cloud / R2 / Navidrome / Jellyfin / ListenBrainz form state
  const [r2Url, setR2Url] = useState('');
  const [r2Token, setR2Token] = useState('');
  const [naviUrl, setNaviUrl] = useState('');
  const [naviUser, setNaviUser] = useState('');
  const [naviPass, setNaviPass] = useState('');
  const [jellyUrl, setJellyUrl] = useState('');
  const [jellyUser, setJellyUser] = useState('');
  const [jellyPass, setJellyPass] = useState('');
  const [lbToken, setLbToken] = useState('');
  const [lbCustomUrl, setLbCustomUrl] = useState('');
  const [busyService, setBusyService] = useState<string | null>(null);

  const activeMusicTracks = selectedGenre === 'All' && genreTracks.length === 0 ? audiusTrending : genreTracks;

  const handleSelectGenre = async (genre: string) => {
    setSelectedGenre(genre);
    if (genre === 'All' && audiusTrending.length > 0) {
      setGenreTracks([]);
      return;
    }
    setGenreLoading(true);
    try {
      const list = await getAudiusTrending(genre, 25);
      setGenreTracks(list);
    } catch {
      showToast('Could not load genre streams right now');
    } finally {
      setGenreLoading(false);
    }
  };

  const handleRadioSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!radioQuery.trim()) {
      setRadioResults(null);
      return;
    }
    setRadioSearching(true);
    try {
      const res = await searchRadioStations(radioQuery, 25);
      setRadioResults(res);
      if (res.length === 0) showToast('No HTTPS Safari-compatible stations found');
    } catch {
      showToast('Radio search failed');
    } finally {
      setRadioSearching(false);
    }
  };

  const handlePodcastSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!podcastQuery.trim()) return;
    setPodcastLoading(true);
    setSelectedShow(null);
    setEpisodes([]);
    try {
      const shows = await searchPodcastShows(podcastQuery, 14);
      setPodcastShows(shows);
      if (shows.length === 0) showToast('No podcasts found');
    } catch {
      showToast('Podcast search unavailable (CORS proxy active on Cloudflare Pages)');
    } finally {
      setPodcastLoading(false);
    }
  };

  const handleOpenShow = async (show: PodcastShow) => {
    setSelectedShow(show);
    setPodcastLoading(true);
    try {
      const eps = await fetchPodcastEpisodes(show, 25);
      setEpisodes(eps);
      if (eps.length === 0) showToast('Could not parse audio episodes from feed');
    } catch {
      showToast('Podcast RSS feed blocked CORS (works via Cloudflare Pages /api/proxy)');
    } finally {
      setPodcastLoading(false);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setImportProgress(`Importing 0 / ${files.length}…`);
    const { imported, skipped } = await importLocalAudioFiles(files, (cur, total, name) => {
      setImportProgress(`Importing ${cur}/${total}: ${name}`);
    });
    setImportProgress(null);
    e.target.value = '';
    await refreshFromDb();
    showToast(
      `Imported ${imported.length} track(s) offline` +
        (skipped.length > 0 ? ` (${skipped.length} skipped)` : '')
    );
  };

  const handleConnectR2 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!r2Url.trim()) return;
    setBusyService('r2');
    try {
      const tracks = await syncR2Catalog(r2Url, r2Token);
      await refreshFromDb();
      showToast(`Synced ${tracks.length} tracks from Cloudflare R2`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'R2 sync failed');
    } finally {
      setBusyService(null);
    }
  };

  const handleConnectNavidrome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!naviUrl.trim() || !naviUser.trim()) return;
    setBusyService('navidrome');
    try {
      const res = await connectAndSyncNavidrome(naviUrl, naviUser, naviPass);
      await refreshFromDb();
      showToast(`Navidrome synced: ${res.trackCount} songs, ${res.playlistCount} playlists`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Navidrome connection failed');
    } finally {
      setBusyService(null);
    }
  };

  const handleConnectJellyfin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jellyUrl.trim() || !jellyUser.trim()) return;
    setBusyService('jellyfin');
    try {
      const res = await connectAndSyncJellyfin(jellyUrl, jellyUser, jellyPass);
      await refreshFromDb();
      showToast(`Jellyfin synced: ${res.trackCount} songs, ${res.playlistCount} playlists`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Jellyfin connection failed');
    } finally {
      setBusyService(null);
    }
  };

  const handleConnectListenBrainz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lbToken.trim()) return;
    setBusyService('listenbrainz');
    try {
      const { userName } = await validateAndConnectListenBrainz(lbToken, lbCustomUrl);
      await refreshFromDb();
      setLbToken('');
      showToast(`Connected ListenBrainz as ${userName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ListenBrainz validation failed');
    } finally {
      setBusyService(null);
    }
  };

  const lbAccount = cloudAccounts.find((a) => a.type === 'listenbrainz');
  const r2Account = cloudAccounts.find((a) => a.type === 'r2');
  const naviAccount = cloudAccounts.find((a) => a.type === 'navidrome');
  const jellyAccount = cloudAccounts.find((a) => a.type === 'jellyfin');

  return (
    <div className="space-y-5 pb-6">
      <header className="pt-2">
        <p className="text-[12px] font-semibold uppercase tracking-wider text-[#fa243c]">
          100% Lock-Screen Background Audio
        </p>
        <h1 className="text-[34px] font-bold tracking-tight leading-tight">Stream</h1>
      </header>

      {/* Apple Music Segmented Control */}
      <div className="grid grid-cols-4 bg-[var(--bg-secondary)] rounded-[12px] p-1 text-[12px] font-semibold">
        {(
          [
            { id: 'music', label: 'Music', icon: Disc3 },
            { id: 'radio', label: 'Radio', icon: Radio },
            { id: 'podcasts', label: 'Podcasts', icon: Mic2 },
            { id: 'sources', label: 'Sources', icon: Cloud },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`h-8 rounded-[9px] flex items-center justify-center gap-1 transition-all cursor-pointer ${
              tab === id
                ? 'bg-[var(--bg-elevated)] text-[#fa243c] shadow-sm'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Full-Track Audius Streaming */}
      {tab === 'music' && (
        <div className="space-y-4">
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
            {AUDIUS_GENRES.map((genre) => (
              <button
                key={genre}
                type="button"
                onClick={() => void handleSelectGenre(genre)}
                className={`px-3.5 h-8 rounded-full text-[13px] font-semibold shrink-0 cursor-pointer transition-colors ${
                  selectedGenre === genre
                    ? 'bg-[#fa243c] text-white'
                    : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                }`}
              >
                {genre}
              </button>
            ))}
          </div>

          {genreLoading ? (
            <div className="flex items-center justify-center py-12 text-[var(--text-secondary)] gap-2">
              <Loader2 size={20} className="animate-spin text-[#fa243c]" />
              <span>Loading {selectedGenre} streams…</span>
            </div>
          ) : (
            <div className="rounded-2xl bg-[var(--bg-secondary)]/55 px-3 py-1">
              {activeMusicTracks.map((track) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  onPlay={() => void playTrack(track, activeMusicTracks)}
                  onOpenMenu={onOpenTrackMenu}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Live Radio (45,000+ Global & Indonesian HTTPS Stations) */}
      {tab === 'radio' && (
        <div className="space-y-4">
          <form onSubmit={(e) => void handleRadioSearch(e)} className="flex gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-3 text-[var(--text-tertiary)]" />
              <input
                type="search"
                value={radioQuery}
                onChange={(e) => setRadioQuery(e.target.value)}
                placeholder="Search 45,000+ live stations (Prambors, Lo-Fi, Jazz)…"
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--bg-secondary)] text-[14px] outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-4 h-10 rounded-xl bg-[#fa243c] text-white font-semibold text-[13px] cursor-pointer"
            >
              {radioSearching ? <Loader2 size={16} className="animate-spin" /> : 'Find'}
            </button>
          </form>

          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
            {(
              [
                ['indonesia', 'Indonesia'],
                ['lofi', 'Lo-Fi'],
                ['pop', 'Pop'],
                ['jazz', 'Jazz'],
                ['chill', 'Chill'],
                ['top', 'Global Top'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setRadioResults(null);
                  void loadRadioCategory(id);
                }}
                className={`px-3.5 h-8 rounded-full text-[13px] font-semibold shrink-0 cursor-pointer ${
                  !radioResults && radioCategory === id
                    ? 'bg-[#fa243c] text-white'
                    : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="rounded-2xl bg-[var(--bg-secondary)]/55 px-3 py-1">
            {(radioResults ?? radioStations).map((st) => (
              <TrackRow
                key={st.id}
                track={st}
                onPlay={() => void playTrack(st, radioResults ?? radioStations)}
                onOpenMenu={onOpenTrackMenu}
              />
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Podcasts */}
      {tab === 'podcasts' && (
        <div className="space-y-4">
          <form onSubmit={(e) => void handlePodcastSearch(e)} className="flex gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-3 text-[var(--text-tertiary)]" />
              <input
                type="search"
                value={podcastQuery}
                onChange={(e) => setPodcastQuery(e.target.value)}
                placeholder="Search podcasts (tech, music, comedy, Indo)…"
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--bg-secondary)] text-[14px] outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-4 h-10 rounded-xl bg-[#fa243c] text-white font-semibold text-[13px] cursor-pointer"
            >
              Search
            </button>
          </form>

          {podcastLoading && (
            <div className="flex items-center justify-center py-10 gap-2 text-[var(--text-secondary)]">
              <Loader2 size={20} className="animate-spin text-[#fa243c]" />
              <span>Loading podcast feed…</span>
            </div>
          )}

          {selectedShow ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedShow(null);
                  setEpisodes([]);
                }}
                className="text-[14px] font-semibold text-[#fa243c] cursor-pointer"
              >
                ← Back to Shows
              </button>
              <div className="flex items-center gap-3.5">
                <ArtworkImage
                  artworkUrl={selectedShow.artworkUrl}
                  alt={selectedShow.title}
                  className="w-16 h-16 rounded-2xl"
                />
                <div className="min-w-0">
                  <h2 className="text-[17px] font-bold leading-snug">{selectedShow.title}</h2>
                  <p className="text-[13px] text-[var(--text-secondary)]">{selectedShow.author}</p>
                </div>
              </div>
              <div className="rounded-2xl bg-[var(--bg-secondary)]/55 px-3 py-1">
                {episodes.map((ep) => (
                  <TrackRow
                    key={ep.id}
                    track={ep}
                    onPlay={() => void playTrack(ep, episodes)}
                    onOpenMenu={onOpenTrackMenu}
                  />
                ))}
              </div>
            </div>
          ) : podcastShows.length > 0 ? (
            <div className="grid grid-cols-2 gap-3">
              {podcastShows.map((show) => (
                <button
                  key={show.id}
                  type="button"
                  onClick={() => void handleOpenShow(show)}
                  className="text-left space-y-1.5 cursor-pointer"
                >
                  <ArtworkImage
                    artworkUrl={show.artworkUrl}
                    alt={show.title}
                    className="w-full aspect-square rounded-2xl shadow-sm"
                    iconSize={36}
                  />
                  <p className="text-[14px] font-semibold leading-snug line-clamp-2">{show.title}</p>
                  <p className="text-[12px] text-[var(--text-secondary)] truncate">{show.author}</p>
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-[var(--bg-secondary)] p-6 text-center space-y-2">
              <Headphones size={30} className="mx-auto text-[#fa243c]" />
              <p className="text-[15px] font-semibold">Search Any Podcast Show</p>
              <p className="text-[13px] text-[var(--text-secondary)]">
                Stream full episodes directly in background with Lock-Screen skip controls &amp; Audio Bookmarks.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Personal Cloud (Cloudflare R2, Local Hi-Res, Navidrome, Jellyfin, ListenBrainz) */}
      {tab === 'sources' && (
        <div className="space-y-4">
          {/* 1. Local Hi-Res Files Import (iPhone Files / iCloud Drive → OPFS) */}
          <div className="rounded-2xl bg-[var(--bg-secondary)] p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#fa243c] text-white flex items-center justify-center">
                <FolderPlus size={20} />
              </div>
              <div className="flex-1">
                <h2 className="text-[16px] font-bold">Import Hi-Res Files Offline</h2>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  FLAC, ALAC, WAV, AIFF, MP3, M4A from iPhone Files / iCloud Drive
                </p>
              </div>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="audio/*,.flac,.m4a,.mp3,.wav,.aiff,.aac"
              onChange={(e) => void handleFileImport(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-11 rounded-xl bg-[#fa243c] text-white font-semibold text-[14px] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload size={16} />
              {importProgress || 'Select Audio Files'}
            </button>
          </div>

          {/* 2. Cloudflare R2 Personal Cloud (Zero-Server 10GB Free Streaming!) */}
          <form onSubmit={(e) => void handleConnectR2(e)} className="rounded-2xl bg-[var(--bg-secondary)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Cloud size={20} className="text-[#fa243c]" />
                <div>
                  <h2 className="text-[16px] font-bold">Cloudflare R2 Music Cloud</h2>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Stream your own FLAC/MP3 bucket (10 GB free, $0 egress)
                  </p>
                </div>
              </div>
              {r2Account && <CheckCircle2 size={18} className="text-[#34c759]" />}
            </div>

            <input
              type="url"
              value={r2Url}
              onChange={(e) => setR2Url(e.target.value)}
              placeholder={r2Account?.serverUrl || 'https://pub-xxxx.r2.dev/catalog.json'}
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-primary)] text-[14px] outline-none"
            />
            <input
              type="password"
              value={r2Token}
              onChange={(e) => setR2Token(e.target.value)}
              placeholder="Optional Bearer token (leave blank for public R2)"
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-primary)] text-[14px] outline-none"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busyService === 'r2'}
                className="flex-1 h-10 rounded-xl bg-[#fa243c] text-white font-semibold text-[13px] cursor-pointer"
              >
                {busyService === 'r2' ? 'Syncing…' : 'Sync R2 Catalog'}
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(SAMPLE_R2_MANIFEST);
                  showToast('Copied sample catalog.json template');
                }}
                className="px-3 h-10 rounded-xl bg-[var(--bg-elevated)] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Copy size={13} /> Sample JSON
              </button>
            </div>
          </form>

          {/* 3. Navidrome / Subsonic */}
          <form onSubmit={(e) => void handleConnectNavidrome(e)} className="rounded-2xl bg-[var(--bg-secondary)] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Server size={19} className="text-[#fa243c]" />
                <div>
                  <h2 className="text-[16px] font-bold">Navidrome / Subsonic</h2>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Optional self-hosted server (HTTPS + CORS)
                  </p>
                </div>
              </div>
              {naviAccount && <CheckCircle2 size={18} className="text-[#34c759]" />}
            </div>
            <input
              type="url"
              value={naviUrl}
              onChange={(e) => setNaviUrl(e.target.value)}
              placeholder={naviAccount?.serverUrl || 'https://music.yourdomain.com'}
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-primary)] text-[14px] outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={naviUser}
                onChange={(e) => setNaviUser(e.target.value)}
                placeholder="Username"
                className="h-10 px-3 rounded-xl bg-[var(--bg-primary)] text-[14px] outline-none"
              />
              <input
                type="password"
                value={naviPass}
                onChange={(e) => setNaviPass(e.target.value)}
                placeholder="Password"
                className="h-10 px-3 rounded-xl bg-[var(--bg-primary)] text-[14px] outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busyService === 'navidrome'}
              className="w-full h-10 rounded-xl bg-[var(--bg-elevated)] text-[#fa243c] font-semibold text-[13px] cursor-pointer"
            >
              {busyService === 'navidrome' ? 'Connecting…' : 'Connect & Sync Navidrome'}
            </button>
          </form>

          {/* 4. Jellyfin */}
          <form onSubmit={(e) => void handleConnectJellyfin(e)} className="rounded-2xl bg-[var(--bg-secondary)] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Server size={19} className="text-[#fa243c]" />
                <div>
                  <h2 className="text-[16px] font-bold">Jellyfin Server</h2>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Direct Jellyfin REST audio streaming &amp; playlists
                  </p>
                </div>
              </div>
              {jellyAccount && <CheckCircle2 size={18} className="text-[#34c759]" />}
            </div>
            <input
              type="url"
              value={jellyUrl}
              onChange={(e) => setJellyUrl(e.target.value)}
              placeholder={jellyAccount?.serverUrl || 'https://jellyfin.yourdomain.com'}
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-primary)] text-[14px] outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={jellyUser}
                onChange={(e) => setJellyUser(e.target.value)}
                placeholder="Username"
                className="h-10 px-3 rounded-xl bg-[var(--bg-primary)] text-[14px] outline-none"
              />
              <input
                type="password"
                value={jellyPass}
                onChange={(e) => setJellyPass(e.target.value)}
                placeholder="Password"
                className="h-10 px-3 rounded-xl bg-[var(--bg-primary)] text-[14px] outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busyService === 'jellyfin'}
              className="w-full h-10 rounded-xl bg-[var(--bg-elevated)] text-[#fa243c] font-semibold text-[13px] cursor-pointer"
            >
              {busyService === 'jellyfin' ? 'Connecting…' : 'Connect & Sync Jellyfin'}
            </button>
          </form>

          {/* 5. ListenBrainz / Maloja Opt-in Scrobbling */}
          <form onSubmit={(e) => void handleConnectListenBrainz(e)} className="rounded-2xl bg-[var(--bg-secondary)] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[16px] font-bold">ListenBrainz Scrobbling</h2>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  {lbAccount
                    ? `Connected as ${lbAccount.username}`
                    : 'Opt-in scrobbling with offline retry queue'}
                </p>
              </div>
              {lbAccount && (
                <button
                  type="button"
                  onClick={async () => {
                    await disconnectListenBrainz();
                    await refreshFromDb();
                    showToast('Disconnected ListenBrainz');
                  }}
                  className="text-[12px] font-semibold text-[#fa243c] cursor-pointer"
                >
                  Disconnect
                </button>
              )}
            </div>
            <input
              type="password"
              value={lbToken}
              onChange={(e) => setLbToken(e.target.value)}
              placeholder="Paste your ListenBrainz User Token"
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-primary)] text-[14px] outline-none"
            />
            <input
              type="url"
              value={lbCustomUrl}
              onChange={(e) => setLbCustomUrl(e.target.value)}
              placeholder="Optional custom endpoint (e.g. Maloja URL)"
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-primary)] text-[14px] outline-none"
            />
            <button
              type="submit"
              disabled={busyService === 'listenbrainz'}
              className="w-full h-10 rounded-xl bg-[var(--bg-elevated)] text-[#fa243c] font-semibold text-[13px] cursor-pointer"
            >
              {busyService === 'listenbrainz' ? 'Validating…' : 'Connect ListenBrainz'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
