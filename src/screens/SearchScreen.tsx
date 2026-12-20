import { useMemo, useState } from 'react';
import { Clock, Loader2, Search, X } from 'lucide-react';
import { searchAudiusTracks } from '../services/audiusApi';
import { searchRadioStations } from '../services/radioPodcastApi';
import { searchYouTubeMusic } from '../services/youtubeApi';
import { useLibraryStore } from '../stores/useLibraryStore';
import { usePlayerStore } from '../stores/usePlayerStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import type { Track } from '../types/music';
import { TrackRow } from '../components/library/TrackRow';

interface SearchScreenProps {
  onOpenTrackMenu: (track: Track) => void;
}

const BROWSE_CATEGORIES = [
  { id: 'Lo-Fi', label: 'Lo-Fi & Chill', query: 'lofi chill', gradient: 'from-[#6366f1] to-[#312e81]' },
  { id: 'Electronic', label: 'Electronic', query: 'electronic house', gradient: 'from-[#ec4899] to-[#be185d]' },
  { id: 'Pop', label: 'Pop Hits', query: 'pop', gradient: 'from-[#fa243c] to-[#b91c1c]' },
  { id: 'Hip-Hop', label: 'Hip-Hop & Rap', query: 'hip hop', gradient: 'from-[#f59e0b] to-[#b45309]' },
  { id: 'R&B', label: 'R&B & Soul', query: 'r&b soul', gradient: 'from-[#8b5cf6] to-[#4c1d95]' },
  { id: 'Jazz', label: 'Late Night Jazz', query: 'jazz', gradient: 'from-[#0ea5e9] to-[#0369a1]' },
  { id: 'Acoustic', label: 'Acoustic', query: 'acoustic indie', gradient: 'from-[#10b981] to-[#047857]' },
  { id: 'Indonesia', label: 'Indo Radio', query: 'indonesia', isRadio: true, gradient: 'from-[#ef4444] to-[#7f1d1d]' },
];

export function SearchScreen({ onOpenTrackMenu }: SearchScreenProps) {
  const libraryTracks = useLibraryStore((s) => s.tracks);
  const searchHistory = useLibraryStore((s) => s.searchHistory);
  const addSearchHistory = useLibraryStore((s) => s.addSearchHistory);
  const clearSearchHistory = useLibraryStore((s) => s.clearSearchHistory);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const showToast = usePlayerStore((s) => s.showToast);
  const youtubeApiKey = useSettingsStore((s) => s.youtubeApiKey);

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | 'youtube' | 'library' | 'radio'>('all');
  const [streamResults, setStreamResults] = useState<Track[]>([]);
  const [youtubeResults, setYoutubeResults] = useState<Track[]>([]);
  const [radioResults, setRadioResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);

  const localMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return libraryTracks
      .filter((t) =>
        `${t.title} ${t.artist} ${t.album} ${t.genre || ''}`.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [query, libraryTracks]);

  const runSearch = async (text: string, targetScope: 'all' | 'youtube' | 'library' | 'radio' = scope) => {
    const clean = text.trim();
    setQuery(text);
    if (!clean) {
      setStreamResults([]);
      setYoutubeResults([]);
      setRadioResults([]);
      return;
    }

    void addSearchHistory(clean);
    if (targetScope === 'library') return;

    setLoading(true);
    try {
      if (targetScope === 'youtube') {
        if (!youtubeApiKey) {
          showToast('Add your free YouTube API key in Stream → YouTube or Settings');
          setYoutubeResults([]);
        } else {
          const yt = await searchYouTubeMusic(clean, youtubeApiKey, 18);
          setYoutubeResults(yt);
        }
        setStreamResults([]);
        setRadioResults([]);
      } else if (targetScope === 'radio') {
        const radios = await searchRadioStations(clean, 20);
        setRadioResults(radios);
        setStreamResults([]);
        setYoutubeResults([]);
      } else {
        const [aud, rad, yt] = await Promise.allSettled([
          searchAudiusTracks(clean, 20),
          searchRadioStations(clean, 8),
          youtubeApiKey ? searchYouTubeMusic(clean, youtubeApiKey, 12) : Promise.resolve([]),
        ]);
        setStreamResults(aud.status === 'fulfilled' ? aud.value : []);
        setRadioResults(rad.status === 'fulfilled' ? rad.value : []);
        setYoutubeResults(yt.status === 'fulfilled' ? yt.value : []);
      }
    } catch {
      showToast('Streaming search failed (showing Library results)');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5 pb-6">
      <header className="pt-2">
        <h1 className="text-[34px] font-bold tracking-tight leading-tight">Search</h1>
      </header>

      {/* Apple Music Search Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(query);
        }}
        className="space-y-3"
      >
        <div className="relative flex items-center">
          <Search size={17} className="absolute left-3.5 text-[var(--text-tertiary)] pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Artists, Songs, Radio, Genres"
            className="w-full h-11 pl-10 pr-10 rounded-[12px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setStreamResults([]);
                setYoutubeResults([]);
                setRadioResults([]);
              }}
              aria-label="Clear search"
              className="absolute right-3 w-5 h-5 rounded-full bg-[var(--text-tertiary)]/30 flex items-center justify-center cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* Scope Toggle */}
        <div className="grid grid-cols-4 bg-[var(--bg-secondary)] rounded-[10px] p-0.5 text-[11px] font-semibold">
          {(
            [
              ['all', 'All'],
              ['youtube', 'YouTube'],
              ['library', 'Library'],
              ['radio', 'Radio'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setScope(id);
                if (query.trim()) void runSearch(query, id);
              }}
              className={`h-7 rounded-[8px] transition-all cursor-pointer ${
                scope === id ? 'bg-[var(--bg-elevated)] text-[#fa243c] shadow-sm' : 'text-[var(--text-secondary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </form>

      {/* Empty Query State: Recent Searches + Apple Music Browse Category Grid */}
      {!query.trim() ? (
        <div className="space-y-6">
          {searchHistory.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[16px] font-bold">Recent Searches</h2>
                <button
                  type="button"
                  onClick={() => void clearSearchHistory()}
                  className="text-[13px] font-semibold text-[#fa243c] cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {searchHistory.map((item) => (
                  <button
                    key={item.id ?? item.query}
                    type="button"
                    onClick={() => void runSearch(item.query)}
                    className="px-3 py-1.5 rounded-full bg-[var(--bg-secondary)] text-[13px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Clock size={12} className="text-[var(--text-tertiary)]" />
                    {item.query}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <h2 className="text-[20px] font-bold tracking-tight">Browse Categories</h2>
            <div className="grid grid-cols-2 gap-3">
              {BROWSE_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    const nextScope = cat.isRadio ? 'radio' : 'all';
                    setScope(nextScope);
                    void runSearch(cat.query, nextScope);
                  }}
                  className={`h-[96px] rounded-[16px] p-3.5 text-left flex flex-col justify-end bg-gradient-to-br ${cat.gradient} text-white shadow-sm active:scale-[0.98] transition-transform cursor-pointer`}
                >
                  <span className="text-[16px] font-bold tracking-tight leading-snug">{cat.label}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-5">
          {loading && (
            <div className="flex items-center justify-center py-6 gap-2 text-[var(--text-secondary)]">
              <Loader2 size={18} className="animate-spin text-[#fa243c]" />
              <span className="text-[14px]">Searching streams…</span>
            </div>
          )}

          {localMatches.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[17px] font-bold">In Your Library ({localMatches.length})</h2>
              <div className="rounded-2xl bg-[var(--bg-secondary)]/55 px-3 py-1">
                {localMatches.map((track) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    onPlay={() => void playTrack(track, localMatches)}
                    onOpenMenu={onOpenTrackMenu}
                  />
                ))}
              </div>
            </section>
          )}

          {scope !== 'library' && youtubeResults.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[17px] font-bold flex items-center gap-2">
                YouTube Music ({youtubeResults.length})
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--am-accent-soft)] text-[#fa243c]">
                  Screen-On
                </span>
              </h2>
              <div className="rounded-2xl bg-[var(--bg-secondary)]/55 px-3 py-1">
                {youtubeResults.map((track) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    onPlay={() => void playTrack(track, youtubeResults)}
                    onOpenMenu={onOpenTrackMenu}
                  />
                ))}
              </div>
            </section>
          )}

          {scope !== 'library' && streamResults.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[17px] font-bold">Streaming Songs ({streamResults.length})</h2>
              <div className="rounded-2xl bg-[var(--bg-secondary)]/55 px-3 py-1">
                {streamResults.map((track) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    onPlay={() => void playTrack(track, streamResults)}
                    onOpenMenu={onOpenTrackMenu}
                  />
                ))}
              </div>
            </section>
          )}

          {scope !== 'library' && radioResults.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[17px] font-bold">Live Radio ({radioResults.length})</h2>
              <div className="rounded-2xl bg-[var(--bg-secondary)]/55 px-3 py-1">
                {radioResults.map((st) => (
                  <TrackRow
                    key={st.id}
                    track={st}
                    onPlay={() => void playTrack(st, radioResults)}
                    onOpenMenu={onOpenTrackMenu}
                  />
                ))}
              </div>
            </section>
          )}

          {!loading && localMatches.length === 0 && youtubeResults.length === 0 && streamResults.length === 0 && radioResults.length === 0 && (
            <div className="py-12 text-center space-y-2">
              <p className="text-[16px] font-semibold">No Results for &ldquo;{query}&rdquo;</p>
              <p className="text-[13px] text-[var(--text-secondary)]">
                Press Enter / Search to query live Audius tracks &amp; Radio stations.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
