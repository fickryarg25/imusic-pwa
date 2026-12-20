import { create } from 'zustand';
import { db, requestPersistentStorage, type SearchHistoryItem } from '../db/database';
import { deleteMediaBlob } from '../db/opfsStorage';
import { getAudiusTrending, getAudiusUndergroundTrending } from '../services/audiusApi';
import { getFeaturedRadioStations } from '../services/radioPodcastApi';
import { downloadTrackOffline, syncBuiltInR2Cloud } from '../services/r2CloudApi';
import { flushListenBrainzQueue } from '../services/listenBrainzApi';
import type {
  AudioBookmark,
  CloudAccountConfig,
  PlayEvent,
  Playlist,
  Track,
} from '../types/music';

interface LibraryState {
  hydrated: boolean;
  tracks: Track[];
  playlists: Playlist[];
  bookmarks: AudioBookmark[];
  playEvents: PlayEvent[];
  cloudAccounts: CloudAccountConfig[];
  searchHistory: SearchHistoryItem[];

  // Live streaming shelves (loaded immediately for streaming-first UX)
  audiusTrending: Track[];
  audiusUnderground: Track[];
  radioStations: Track[];
  radioCategory: 'indonesia' | 'lofi' | 'pop' | 'jazz' | 'chill' | 'top';
  streamsLoading: boolean;
  streamError: string | null;
  builtInCloudBound: boolean;

  hydrate: () => Promise<void>;
  syncBuiltInCloud: () => Promise<{ bound: boolean; count: number }>;
  loadHomeStreams: (force?: boolean) => Promise<void>;
  loadRadioCategory: (cat: 'indonesia' | 'lofi' | 'pop' | 'jazz' | 'chill' | 'top') => Promise<void>;

  saveTrackToLibrary: (track: Track) => Promise<void>;
  toggleFavorite: (track: Track) => Promise<boolean>;
  deleteTrackFromLibrary: (trackId: string) => Promise<void>;
  cacheTrackOffline: (track: Track) => Promise<Track>;
  removeOfflineCopy: (trackId: string) => Promise<void>;
  updateTrackMetadata: (
    trackId: string,
    patch: Partial<Pick<Track, 'title' | 'artist' | 'album' | 'genre' | 'year' | 'bpm'>>
  ) => Promise<void>;

  createPlaylist: (name: string, trackIds?: string[], options?: { description?: string; isSmart?: boolean; smartPrompt?: string; artworkUrl?: string }) => Promise<Playlist>;
  addTrackToPlaylist: (playlistId: string, track: Track) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;

  addBookmark: (track: Track, positionSec: number, label?: string) => Promise<AudioBookmark>;
  deleteBookmark: (id: string) => Promise<void>;

  recordPlayEvent: (track: Track, listenedSec: number) => Promise<void>;
  addSearchHistory: (query: string) => Promise<void>;
  clearSearchHistory: () => Promise<void>;
  refreshFromDb: () => Promise<void>;
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  hydrated: false,
  tracks: [],
  playlists: [],
  bookmarks: [],
  playEvents: [],
  cloudAccounts: [],
  searchHistory: [],

  audiusTrending: [],
  audiusUnderground: [],
  radioStations: [],
  radioCategory: 'indonesia',
  streamsLoading: false,
  streamError: null,
  builtInCloudBound: false,

  hydrate: async () => {
    void requestPersistentStorage();
    await get().refreshFromDb();
    set({ hydrated: true });
    void flushListenBrainzQueue();
    void get().syncBuiltInCloud();
    void get().loadHomeStreams();
  },

  syncBuiltInCloud: async () => {
    try {
      const res = await syncBuiltInR2Cloud();
      set({ builtInCloudBound: res.bound });
      if (res.bound) {
        await get().refreshFromDb();
      }
      return { bound: res.bound, count: res.tracks.length };
    } catch {
      return { bound: false, count: 0 };
    }
  },

  refreshFromDb: async () => {
    const [tracks, playlists, bookmarks, playEvents, cloudAccounts, searchHistory] = await Promise.all([
      db.tracks.orderBy('addedAt').reverse().toArray(),
      db.playlists.orderBy('updatedAt').reverse().toArray(),
      db.bookmarks.orderBy('createdAt').reverse().toArray(),
      db.playEvents.orderBy('playedAt').reverse().limit(1500).toArray(),
      db.cloudAccounts.toArray(),
      db.searchHistory.orderBy('searchedAt').reverse().limit(15).toArray(),
    ]);
    set({ tracks, playlists, bookmarks, playEvents, cloudAccounts, searchHistory });
  },

  loadHomeStreams: async (force = false) => {
    if (!force && (get().streamsLoading || get().audiusTrending.length > 0)) return;
    set({ streamsLoading: true, streamError: null });

    const results = await Promise.allSettled([
      getAudiusTrending('All', 24),
      getAudiusUndergroundTrending(16),
      getFeaturedRadioStations(get().radioCategory),
    ]);

    const audiusTrending = results[0].status === 'fulfilled' ? results[0].value : get().audiusTrending;
    const audiusUnderground = results[1].status === 'fulfilled' ? results[1].value : get().audiusUnderground;
    const radioStations = results[2].status === 'fulfilled' ? results[2].value : get().radioStations;

    const allFailed = results.every((r) => r.status === 'rejected');
    set({
      audiusTrending,
      audiusUnderground,
      radioStations,
      streamsLoading: false,
      streamError: allFailed ? 'Offline or streaming servers unreachable. Your Library & offline tracks remain ready.' : null,
    });
  },

  loadRadioCategory: async (cat) => {
    set({ radioCategory: cat });
    try {
      const stations = await getFeaturedRadioStations(cat);
      set({ radioStations: stations });
    } catch {
      // Keep existing list
    }
  },

  saveTrackToLibrary: async (track) => {
    const existing = await db.tracks.get(track.id);
    const merged: Track = {
      ...track,
      ...existing,
      streamUrl: track.streamUrl || existing?.streamUrl,
      artworkUrl: track.artworkUrl || existing?.artworkUrl,
      addedAt: existing?.addedAt ?? Date.now(),
    };
    await db.tracks.put(merged);
    await get().refreshFromDb();
  },

  toggleFavorite: async (track) => {
    const existing = await db.tracks.get(track.id);
    const nextFav = !(existing?.isFavorite ?? track.isFavorite ?? false);
    const updated: Track = {
      ...(existing ?? track),
      isFavorite: nextFav,
      addedAt: existing?.addedAt ?? Date.now(),
    };
    await db.tracks.put(updated);
    await get().refreshFromDb();
    return nextFav;
  },

  deleteTrackFromLibrary: async (trackId) => {
    const existing = await db.tracks.get(trackId);
    if (existing?.opfsFileKey) await deleteMediaBlob(existing.opfsFileKey);
    if (existing?.artworkBlobKey) await deleteMediaBlob(existing.artworkBlobKey);
    await db.tracks.delete(trackId);
    await get().refreshFromDb();
  },

  cacheTrackOffline: async (track) => {
    const saved = await downloadTrackOffline(track);
    await get().refreshFromDb();
    return saved;
  },

  removeOfflineCopy: async (trackId) => {
    const existing = await db.tracks.get(trackId);
    if (!existing?.opfsFileKey) return;
    await deleteMediaBlob(existing.opfsFileKey);
    if (existing.source === 'local') {
      await db.tracks.delete(trackId);
    } else {
      await db.tracks.update(trackId, { opfsFileKey: undefined });
    }
    await get().refreshFromDb();
  },

  updateTrackMetadata: async (trackId, patch) => {
    await db.tracks.update(trackId, patch);
    await get().refreshFromDb();
  },

  createPlaylist: async (name, trackIds = [], options = {}) => {
    const now = Date.now();
    const firstTrack = trackIds.length > 0 ? get().tracks.find((t) => t.id === trackIds[0]) : undefined;
    const pl: Playlist = {
      id: `pl:${crypto.randomUUID()}`,
      name: name.trim() || 'Untitled Playlist',
      description: options.description,
      artworkUrl: options.artworkUrl || firstTrack?.artworkUrl,
      trackIds,
      isSmart: options.isSmart,
      smartPrompt: options.smartPrompt,
      source: 'user',
      createdAt: now,
      updatedAt: now,
    };
    await db.playlists.put(pl);
    await get().refreshFromDb();
    return pl;
  },

  addTrackToPlaylist: async (playlistId, track) => {
    await get().saveTrackToLibrary(track);
    const pl = await db.playlists.get(playlistId);
    if (!pl) return;
    if (!pl.trackIds.includes(track.id)) {
      await db.playlists.update(playlistId, {
        trackIds: [...pl.trackIds, track.id],
        artworkUrl: pl.artworkUrl || track.artworkUrl,
        updatedAt: Date.now(),
      });
      await get().refreshFromDb();
    }
  },

  removeTrackFromPlaylist: async (playlistId, trackId) => {
    const pl = await db.playlists.get(playlistId);
    if (!pl) return;
    await db.playlists.update(playlistId, {
      trackIds: pl.trackIds.filter((id) => id !== trackId),
      updatedAt: Date.now(),
    });
    await get().refreshFromDb();
  },

  deletePlaylist: async (playlistId) => {
    await db.playlists.delete(playlistId);
    await get().refreshFromDb();
  },

  addBookmark: async (track, positionSec, label) => {
    await get().saveTrackToLibrary(track);
    const bm: AudioBookmark = {
      id: `bm:${crypto.randomUUID()}`,
      trackId: track.id,
      trackTitle: track.title,
      trackArtist: track.artist,
      artworkUrl: track.artworkUrl,
      positionSec: Math.max(0, Math.floor(positionSec)),
      label: label?.trim() || `Saved at ${Math.floor(positionSec / 60)}:${String(Math.floor(positionSec % 60)).padStart(2, '0')}`,
      createdAt: Date.now(),
    };
    await db.bookmarks.put(bm);
    await get().refreshFromDb();
    return bm;
  },

  deleteBookmark: async (id) => {
    await db.bookmarks.delete(id);
    await get().refreshFromDb();
  },

  recordPlayEvent: async (track, listenedSec) => {
    const existing = await db.tracks.get(track.id);
    const now = Date.now();
    if (existing) {
      await db.tracks.update(track.id, {
        playCount: (existing.playCount ?? 0) + 1,
        lastPlayedAt: now,
      });
    } else {
      await db.tracks.put({
        ...track,
        playCount: 1,
        lastPlayedAt: now,
        addedAt: now,
      });
    }

    await db.playEvents.add({
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      genre: track.genre,
      source: track.source,
      listenedSec: Math.max(1, Math.round(listenedSec)),
      playedAt: now,
    });
    await get().refreshFromDb();
  },

  addSearchHistory: async (query) => {
    const clean = query.trim();
    if (!clean) return;
    const existing = await db.searchHistory.where('query').equals(clean).first();
    if (existing?.id) {
      await db.searchHistory.update(existing.id, { searchedAt: Date.now() });
    } else {
      await db.searchHistory.add({ query: clean, searchedAt: Date.now() });
    }
    await get().refreshFromDb();
  },

  clearSearchHistory: async () => {
    await db.searchHistory.clear();
    await get().refreshFromDb();
  },
}));
