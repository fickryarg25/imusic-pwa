import Dexie, { type Table } from 'dexie';
import type {
  AudioBookmark,
  CloudAccountConfig,
  ListenBrainzPendingItem,
  LyricsRecord,
  PlayEvent,
  Playlist,
  Track,
} from '../types/music';

export interface SearchHistoryItem {
  id?: number;
  query: string;
  searchedAt: number;
}

export interface ArtistArtRecord {
  artistKey: string;
  artistName: string;
  imageUrl: string;
  fetchedAt: number;
}

export interface BinaryBlobRecord {
  key: string;
  blob: Blob;
  mimeType: string;
  sizeBytes: number;
  savedAt: number;
}

class IMusicDatabase extends Dexie {
  tracks!: Table<Track, string>;
  playlists!: Table<Playlist, string>;
  lyrics!: Table<LyricsRecord, string>;
  bookmarks!: Table<AudioBookmark, string>;
  playEvents!: Table<PlayEvent, number>;
  searchHistory!: Table<SearchHistoryItem, number>;
  listenBrainzQueue!: Table<ListenBrainzPendingItem, number>;
  cloudAccounts!: Table<CloudAccountConfig, string>;
  artistArt!: Table<ArtistArtRecord, string>;
  binaryBlobs!: Table<BinaryBlobRecord, string>;

  constructor() {
    super('iMusicDB');
    this.version(1).stores({
      tracks: 'id, source, title, artist, album, genre, year, isFavorite, addedAt, playCount, lastPlayedAt',
      playlists: 'id, name, isSmart, updatedAt',
      lyrics: 'trackId, fetchedAt',
      bookmarks: 'id, trackId, createdAt',
      playEvents: '++id, trackId, artist, playedAt',
      searchHistory: '++id, &query, searchedAt',
      listenBrainzQueue: '++id, listenedAtUnix',
      cloudAccounts: 'id, type, enabled',
      artistArt: 'artistKey, fetchedAt',
      binaryBlobs: 'key, savedAt',
    });
  }
}

export const db = new IMusicDatabase();

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore on unsupported browsers
  }
  return false;
}

export async function getStorageUsageSummary(): Promise<{
  usedBytes: number;
  quotaBytes: number;
  persisted: boolean;
}> {
  let usedBytes = 0;
  let quotaBytes = 0;
  let persisted = false;
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      usedBytes = est.usage ?? 0;
      quotaBytes = est.quota ?? 0;
    }
    if (navigator.storage?.persisted) {
      persisted = await navigator.storage.persisted();
    }
  } catch {
    // Fallback
  }
  return { usedBytes, quotaBytes, persisted };
}
