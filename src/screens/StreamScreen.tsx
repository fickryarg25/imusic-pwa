import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Copy,
  Disc3,
  FolderPlus,
  Headphones,
  KeyRound,
  Loader2,
  Mic2,
  PlaySquare,
  Radio,
  Search,
  Server,
  Sun,
  Upload,
} from 'lucide-react';
import { AUDIUS_GENRES, getAudiusTrending } from '../services/audiusApi';
import { connectAndSyncJellyfin } from '../services/jellyfinApi';
import { disconnectListenBrainz, validateAndConnectListenBrainz } from '../services/listenBrainzApi';
import { importLocalAudioFiles } from '../services/localImportService';
import {
  connectAndSyncNavidrome,
  offloadLocalTracksToNavidrome,
  uploadFilesToNavidrome,
} from '../services/navidromeApi';
import { SAMPLE_R2_MANIFEST, syncR2Catalog } from '../services/r2CloudApi';
import {
  fetchPodcastEpisodes,
  searchPodcastShows,
  searchRadioStations,
  type PodcastShow,
} from '../services/radioPodcastApi';
import {
  getYouTubeMusicCharts,
  searchYouTubeMusic,
} from '../services/youtubeApi';
import { useLibraryStore } from '../stores/useLibraryStore';
import { usePlayerStore } from '../stores/usePlayerStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import type { Track } from '../types/music';
import { ArtworkImage } from '../components/common/ArtworkImage';
import { TrackRow } from '../components/library/TrackRow';

interface StreamScreenProps {
  onOpenTrackMenu: (track: Track) => void;
}

type StreamTab = 'youtube' | 'music' | 'radio' | 'podcasts' | 'sources';

export function StreamScreen({ onOpenTrackMenu }: StreamScreenProps) {
  const audiusTrending = useLibraryStore((s) => s.audiusTrending);
  const libraryTracks = useLibraryStore((s) => s.tracks);
  const radioStations = useLibraryStore((s) => s.radioStations);
  const radioCategory = useLibraryStore((s) => s.radioCategory);
  const cloudAccounts = useLibraryStore((s) => s.cloudAccounts);
  const builtInCloudBound = useLibraryStore((s) => s.builtInCloudBound);
  const syncBuiltInCloud = useLibraryStore((s) => s.syncBuiltInCloud);
  const loadRadioCategory = useLibraryStore((s) => s.loadRadioCategory);
  const refreshFromDb = useLibraryStore((s) => s.refreshFromDb);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const showToast = usePlayerStore((s) => s.showToast);
  const syncAudioSettings = usePlayerStore((s) => s.syncAudioSettings);

  const youtubeApiKey = useSettingsStore((s) => s.youtubeApiKey);
  const setYoutubeApiKey = useSettingsStore((s) => s.setYoutubeApiKey);
  const keepScreenAwakeYouTube = useSettingsStore((s) => s.keepScreenAwakeYouTube);
  const setKeepScreenAwakeYouTube = useSettingsStore((s) => s.setKeepScreenAwakeYouTube);
  const navidromeUploadKey = useSettingsStore((s) => s.navidromeUploadKey);
  const setNavidromeUploadKey = useSettingsStore((s) => s.setNavidromeUploadKey);

  const [tab, setTab] = useState<StreamTab>('youtube');

  // YouTube (Official) state
  const [ytKeyDraft, setYtKeyDraft] = useState(youtubeApiKey);
  const [ytShowKeyBox, setYtShowKeyBox] = useState(!youtubeApiKey);
  const [ytQuery, setYtQuery] = useState('');
  const [ytRegion, setYtRegion] = useState<'ID' | 'US' | 'JP' | 'KR'>('ID');
  const [ytTracks, setYtTracks] = useState<Track[]>([]);
  const [ytLoading, setYtLoading] = useState(false);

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

  // Local Import & Navidrome Direct Upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const naviUploadInputRef = useRef<HTMLInputElement>(null);
  const [importProgress, setImportProgress] = useState<string | null>(null);
  const [naviUploadProgress, setNaviUploadProgress] = useState<string | null>(null);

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

  useEffect(() => {
    if (tab !== 'youtube' || !youtubeApiKey || ytTracks.length > 0) return;
    let active = true;
    setYtLoading(true);
    void getYouTubeMusicCharts(youtubeApiKey, ytRegion, 16)
      .then((list) => {
        if (active) setYtTracks(list);
      })
      .catch(() => {
        // User can retry or search
      })
      .finally(() => {
        if (active) setYtLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tab, youtubeApiKey, ytRegion, ytTracks.length]);

  const handleLoadYouTubeCharts = async (region: 'ID' | 'US' | 'JP' | 'KR') => {
    setYtRegion(region);
    if (!youtubeApiKey) return;
    setYtLoading(true);
    try {
      const list = await getYouTubeMusicCharts(youtubeApiKey, region, 16);
      setYtTracks(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load YouTube Music charts');
    } finally {
      setYtLoading(false);
    }
  };

  const handleYouTubeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytQuery.trim()) return;
    if (!youtubeApiKey) {
      setYtShowKeyBox(true);
      showToast('Paste your free Google Cloud YouTube API v3 key to search');
      return;
    }
    setYtLoading(true);
    try {
      const res = await searchYouTubeMusic(ytQuery, youtubeApiKey, 18);
      setYtTracks(res);
      if (res.length === 0) showToast('No embeddable music videos found');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'YouTube search failed');
    } finally {
      setYtLoading(false);
    }
  };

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
  const localOpfsTrackCount = libraryTracks.filter((t) => t.source === 'local' && Boolean(t.opfsFileKey)).length;

  const handleNavidromeDirectUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (!navidromeUploadKey.trim()) {
      showToast('Enter your Navidrome Upload Key first');
      e.target.value = '';
      return;
    }
    setBusyService('navidrome-upload');
    setNaviUploadProgress(`Uploading 0 / ${files.length}…`);
    try {
      const res = await uploadFilesToNavidrome(files, navidromeUploadKey, (cur, total, name) => {
        setNaviUploadProgress(`Uploading ${cur}/${total}: ${name}`);
      });
      await refreshFromDb();
      showToast(
        `Uploaded ${res.uploaded} track(s) to Navidrome & started scan` +
          (res.failed.length > 0 ? ` (${res.failed.length} failed)` : '')
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Navidrome upload failed');
    } finally {
      setNaviUploadProgress(null);
      setBusyService(null);
      e.target.value = '';
    }
  };

  const handleOffloadLocalToNavidrome = async () => {
    if (!navidromeUploadKey.trim()) {
      showToast('Enter your Navidrome Upload Key first');
      return;
    }
    setBusyService('navidrome-offload');
    setNaviUploadProgress('Offloading local tracks…');
    try {
      const res = await offloadLocalTracksToNavidrome(navidromeUploadKey, (cur, total, title) => {
        setNaviUploadProgress(`Moving ${cur}/${total}: ${title}`);
      });
      await refreshFromDb();
      showToast(
        `Moved ${res.moved} track(s) to Navidrome & deleted local copies` +
          (res.failed.length > 0 ? ` (${res.failed.length} preserved)` : '')
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Offload failed');
    } finally {
      setNaviUploadProgress(null);
      setBusyService(null);
    }
  };

  return (
    <div className="space-y-5 pb-6">
      <header className="pt-2">
        <p className="text-[12px] font-semibold uppercase tracking-wider text-[#fa243c]">
          {tab === 'youtube' ? 'Official YouTube · Screen-On Mode' : '100% Lock-Screen Background Audio'}
        </p>
        <h1 className="text-[34px] font-bold tracking-tight leading-tight">Stream</h1>
      </header>

      {/* Apple Music Segmented Control */}
      <div className="grid grid-cols-5 bg-[var(--bg-secondary)] rounded-[12px] p-1 text-[11px] font-semibold">
        {(
          [
            { id: 'youtube', label: 'YouTube', icon: PlaySquare },
            { id: 'music', label: 'Audius', icon: Disc3 },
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
            <Icon size={13} />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 0: Official YouTube Mode (Screen-On + Wake Lock + LRCLIB Lyrics) */}
      {tab === 'youtube' && (
        <div className="space-y-4">
          {/* Screen-On Banner + Wake Lock Toggle + Key Toggle */}
          <div className="rounded-2xl bg-[var(--bg-secondary)] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sun size={16} className="text-[#fa243c] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[13px] font-bold truncate">Official YouTube · Screen-On</p>
                  <p className="text-[11px] text-[var(--text-secondary)] truncate">
                    Keep screen awake for continuous queue &amp; karaoke lyrics
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const next = !keepScreenAwakeYouTube;
                    setKeepScreenAwakeYouTube(next);
                    setTimeout(() => syncAudioSettings(), 0);
                    showToast(next ? 'Keep Screen Awake ON' : 'Keep Screen Awake OFF');
                  }}
                  className={`px-2.5 h-7 rounded-full text-[11px] font-semibold cursor-pointer ${
                    keepScreenAwakeYouTube
                      ? 'bg-[#fa243c] text-white'
                      : 'bg-[var(--bg-primary)] text-[var(--text-secondary)]'
                  }`}
                >
                  {keepScreenAwakeYouTube ? 'Awake ON' : 'Awake OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => setYtShowKeyBox((v) => !v)}
                  aria-label="Configure YouTube API Key"
                  className="w-7 h-7 rounded-full bg-[var(--bg-primary)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
                >
                  <KeyRound size={13} />
                </button>
              </div>
            </div>

            {ytShowKeyBox && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setYoutubeApiKey(ytKeyDraft);
                  setYtShowKeyBox(false);
                  setYtTracks([]);
                  showToast(ytKeyDraft.trim() ? 'YouTube Data API v3 key saved locally' : 'YouTube API key cleared');
                }}
                className="pt-2 border-t border-[var(--separator)] space-y-2"
              >
                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  Enable <strong>YouTube Data API v3</strong> in Google Cloud Console (free 10,000 units/day) and paste your API key below to unlock search &amp; Top Indonesia Music Charts. Stored locally on your device only.
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={ytKeyDraft}
                    onChange={(e) => setYtKeyDraft(e.target.value)}
                    placeholder="AIzaSy… (YouTube Data API v3 Key)"
                    className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg-primary)] text-[13px] outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3.5 h-9 rounded-xl bg-[#fa243c] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Official YouTube Music Search */}
          <form onSubmit={(e) => void handleYouTubeSearch(e)} className="flex gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-3 text-[var(--text-tertiary)]" />
              <input
                type="search"
                value={ytQuery}
                onChange={(e) => setYtQuery(e.target.value)}
                placeholder="Search any song (Tulus, Bernadya, Coldplay, Taylor)…"
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--bg-secondary)] text-[14px] outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-4 h-10 rounded-xl bg-[#fa243c] text-white font-semibold text-[13px] cursor-pointer shrink-0"
            >
              Search
            </button>
          </form>

          {/* Chart Region Chips */}
          {youtubeApiKey && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
              {(
                [
                  ['ID', 'Top Indonesia'],
                  ['US', 'Top Global / US'],
                  ['KR', 'Top Korea'],
                  ['JP', 'Top Japan'],
                ] as const
              ).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => void handleLoadYouTubeCharts(code)}
                  className={`px-3.5 h-8 rounded-full text-[13px] font-semibold shrink-0 cursor-pointer ${
                    ytRegion === code
                      ? 'bg-[#fa243c] text-white'
                      : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {ytLoading ? (
            <div className="flex items-center justify-center py-10 gap-2 text-[var(--text-secondary)]">
              <Loader2 size={20} className="animate-spin text-[#fa243c]" />
              <span>Loading YouTube Music…</span>
            </div>
          ) : ytTracks.length > 0 ? (
            <div className="rounded-2xl bg-[var(--bg-secondary)]/55 px-3 py-1">
              {ytTracks.map((track) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  onPlay={() => void playTrack(track, ytTracks)}
                  onOpenMenu={onOpenTrackMenu}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-[var(--bg-secondary)] p-6 text-center space-y-2">
              <PlaySquare size={30} className="mx-auto text-[#fa243c]" />
              <p className="text-[15px] font-semibold">Stream Mainstream Songs Officially</p>
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Add your free Google Cloud YouTube Data API v3 key above to browse Top Indonesia charts &amp; search any song with synced LRCLIB lyrics.
              </p>
            </div>
          )}
        </div>
      )}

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

          {/* 2. Cloudflare R2 Personal Cloud (Built-in Worker Binding + External URL Fallback) */}
          <form onSubmit={(e) => void handleConnectR2(e)} className="rounded-2xl bg-[var(--bg-secondary)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Cloud size={20} className="text-[#fa243c]" />
                <div>
                  <h2 className="text-[16px] font-bold">Cloudflare R2 Music Cloud</h2>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    {builtInCloudBound
                      ? 'Built-in R2 bucket connected — auto-syncs on launch'
                      : 'Stream your own FLAC/MP3 bucket (10 GB free, $0 egress)'}
                  </p>
                </div>
              </div>
              {(builtInCloudBound || r2Account) && <CheckCircle2 size={18} className="text-[#34c759]" />}
            </div>

            {builtInCloudBound && (
              <button
                type="button"
                disabled={busyService === 'r2-builtin'}
                onClick={async () => {
                  setBusyService('r2-builtin');
                  const res = await syncBuiltInCloud();
                  setBusyService(null);
                  showToast(`Synced ${res.count} Personal Cloud track(s)`);
                }}
                className="w-full h-11 rounded-xl bg-[#fa243c] text-white font-semibold text-[14px] cursor-pointer"
              >
                {busyService === 'r2-builtin' ? 'Syncing R2 Cloud…' : 'Sync Built-in R2 Cloud Now'}
              </button>
            )}

            <input
              type="url"
              value={r2Url}
              onChange={(e) => setR2Url(e.target.value)}
              placeholder={
                r2Account?.serverUrl && r2Account.serverUrl !== '/api/cloud/catalog'
                  ? r2Account.serverUrl
                  : 'Or paste external https://pub-xxxx.r2.dev/catalog.json'
              }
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
                className={`flex-1 h-10 rounded-xl font-semibold text-[13px] cursor-pointer ${
                  builtInCloudBound
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    : 'bg-[#fa243c] text-white'
                }`}
              >
                {busyService === 'r2' ? 'Syncing…' : 'Sync External R2 URL'}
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

            {/* Direct Navidrome Auto-Upload + Verified Local Offload */}
            {naviAccount && (
              <div className="pt-3 mt-1 border-t border-[var(--separator)] space-y-2.5">
                <p className="text-[12px] font-bold text-[var(--text-primary)]">
                  Auto-Upload to Navidrome VM
                </p>
                <input
                  type="password"
                  value={navidromeUploadKey}
                  onChange={(e) => setNavidromeUploadKey(e.target.value)}
                  placeholder="UPLOAD_KEY from your VM .env"
                  className="w-full h-9 px-3 rounded-xl bg-[var(--bg-primary)] text-[13px] outline-none"
                />
                <input
                  ref={naviUploadInputRef}
                  type="file"
                  multiple
                  accept="audio/*,.flac,.m4a,.mp3,.wav,.aiff,.aac,.opus,.ogg"
                  onChange={(e) => void handleNavidromeDirectUpload(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={busyService === 'navidrome-upload' || busyService === 'navidrome-offload'}
                  onClick={() => naviUploadInputRef.current?.click()}
                  className="w-full h-10 rounded-xl bg-[#fa243c] text-white font-semibold text-[13px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Upload size={15} />
                  {naviUploadProgress || 'Upload Files to Navidrome'}
                </button>

                {localOpfsTrackCount > 0 && (
                  <button
                    type="button"
                    disabled={busyService === 'navidrome-upload' || busyService === 'navidrome-offload'}
                    onClick={() => void handleOffloadLocalToNavidrome()}
                    className="w-full h-10 rounded-xl bg-[var(--am-accent-soft)] text-[#fa243c] font-semibold text-[12px] cursor-pointer disabled:opacity-50"
                  >
                    Move {localOpfsTrackCount} Local Track(s) → Navidrome &amp; Delete Local
                  </button>
                )}

                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  Uploads are SHA-256 verified before triggering Navidrome scan. Local OPFS offload deletes the iPhone copy automatically; on Mac use <code>npm run watch:navidrome</code> to auto-delete uploaded folder files.
                </p>
              </div>
            )}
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
