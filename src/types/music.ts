export type TrackSource =
  | 'audius'
  | 'youtube'
  | 'radio'
  | 'podcast'
  | 'r2'
  | 'navidrome'
  | 'jellyfin'
  | 'local';

export interface AudioFormatInfo {
  codec?: string; // e.g., 'FLAC', 'ALAC', 'MP3', 'AAC', 'WAV'
  bitrateKbps?: number;
  sampleRateHz?: number; // e.g., 44100, 48000, 96000, 192000
  bitDepth?: number; // e.g., 16, 24
  lossless?: boolean;
  hiRes?: boolean; // >= 24-bit or > 48kHz lossless
  channels?: number;
}

export interface Track {
  id: string; // canonical e.g. 'audius:123', 'local:uuid', 'radio:uuid', 'navidrome:id', 'jellyfin:id', 'r2:id'
  source: TrackSource;
  title: string;
  artist: string;
  album: string;
  albumArtist?: string;
  genre?: string;
  year?: number;
  trackNumber?: number;
  durationSec: number;
  artworkUrl?: string;
  artworkBlobKey?: string; // OPFS / IDB artwork reference for local files
  streamUrl?: string; // Direct HTTPS audio stream URL
  youtubeVideoId?: string; // Official YouTube IFrame video ID (Screen-On mode)
  opfsFileKey?: string; // Local imported or offline-cached audio file key
  isLive?: boolean; // True for live radio stations
  isFavorite?: boolean;
  bpm?: number;
  replayGainTrackDb?: number;
  replayGainAlbumDb?: number;
  embeddedLyrics?: string;
  format?: AudioFormatInfo;
  sourceMeta?: Record<string, string>; // e.g. serverId, podcastFeed, radioCountry, audiusHandle
  addedAt: number;
  playCount?: number;
  lastPlayedAt?: number;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  artworkUrl?: string;
  trackIds: string[];
  isSmart?: boolean;
  smartPrompt?: string;
  source?: TrackSource | 'user';
  createdAt: number;
  updatedAt: number;
}

export interface SyncedLyricLine {
  timeSec: number;
  text: string;
  romanized?: string;
}

export interface LyricsRecord {
  trackId: string;
  title: string;
  artist: string;
  syncedLines: SyncedLyricLine[];
  plainLyrics?: string;
  source: 'embedded' | 'lrclib' | 'manual';
  offsetMs: number;
  fetchedAt: number;
}

export interface AudioBookmark {
  id: string;
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  artworkUrl?: string;
  positionSec: number;
  label: string;
  createdAt: number;
}

export interface PlayEvent {
  id?: number;
  trackId: string;
  title: string;
  artist: string;
  album: string;
  genre?: string;
  source: TrackSource;
  listenedSec: number;
  playedAt: number;
}

export interface ListenBrainzPendingItem {
  id?: number;
  trackTitle: string;
  artistName: string;
  albumName?: string;
  durationSec?: number;
  listenedAtUnix: number;
  attempts: number;
  lastError?: string;
}

export interface CloudAccountConfig {
  id: string; // 'navidrome' | 'jellyfin' | 'r2' | 'listenbrainz'
  type: 'navidrome' | 'jellyfin' | 'r2' | 'listenbrainz';
  serverUrl: string;
  username?: string;
  secret?: string; // password or API token
  userId?: string; // Jellyfin userId
  authMethod?: 'token' | 'password'; // Navidrome auth fallback
  enabled: boolean;
  lastSyncedAt?: number;
}

export interface ThemePalette {
  dominant: string;
  vibrant: string;
  muted: string;
  deep: string;
}

export type RepeatMode = 'off' | 'all' | 'one';

export interface EqualizerPreset {
  id: string;
  name: string;
  gains: number[]; // 10 bands: 32, 64, 125, 250, 500, 1k, 2k, 4k, 8k, 16k Hz (-15..+15 dB)
  bassBoostDb?: number;
  isCustom?: boolean;
}

export type TabId = 'home' | 'library' | 'search' | 'stream';

export interface BackupPayload {
  version: number;
  app: 'iMusic';
  exportedAt: number;
  tracks: Track[];
  playlists: Playlist[];
  bookmarks: AudioBookmark[];
  playEvents: PlayEvent[];
  lyrics: LyricsRecord[];
  customEqPresets: EqualizerPreset[];
  settings: Record<string, unknown>;
}
