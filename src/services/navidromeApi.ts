import SparkMD5 from 'spark-md5';
import { db } from '../db/database';
import type { CloudAccountConfig, Playlist, Track } from '../types/music';

/**
 * Navidrome / Subsonic API v1.16.1 Client.
 * Supports salted MD5 token auth with automatic fallback to password auth for
 * servers that disable token auth (compatible with Navidrome, Gonic, Airsonic, Nextcloud Music).
 */

const SUBSONIC_API_VERSION = '1.16.1';
const CLIENT_NAME = 'iMusic';

export function buildSubsonicAuthParams(
  password: string,
  authMethod: 'token' | 'password' = 'token',
  fixedSalt?: string
): Record<string, string> {
  if (authMethod === 'password') {
    const hex = Array.from(new TextEncoder().encode(password))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return { p: `enc:${hex}` };
  }
  const salt = fixedSalt || Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const token = SparkMD5.hash(password + salt);
  return { t: token, s: salt };
}

export function buildSubsonicUrl(
  config: Pick<CloudAccountConfig, 'serverUrl' | 'username' | 'secret' | 'authMethod'>,
  endpoint: string,
  extraParams: Record<string, string> = {},
  fixedSalt?: string
): string {
  const base = config.serverUrl.trim().replace(/\/+$/, '');
  const url = new URL(`${base}/rest/${endpoint}.view`);
  url.searchParams.set('u', config.username || '');
  const auth = buildSubsonicAuthParams(config.secret || '', config.authMethod || 'token', fixedSalt);
  Object.entries(auth).forEach(([k, v]) => url.searchParams.set(k, v));
  url.searchParams.set('v', SUBSONIC_API_VERSION);
  url.searchParams.set('c', CLIENT_NAME);
  url.searchParams.set('f', 'json');
  Object.entries(extraParams).forEach(([k, v]) => url.searchParams.set(k, v));
  return url.toString();
}

interface SubsonicSongRaw {
  id: string;
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  year?: number;
  track?: number;
  duration?: number;
  coverArt?: string;
  suffix?: string;
  bitRate?: number;
  samplingRate?: number;
  bitDepth?: number;
  bpm?: number;
  replayGain?: {
    trackGain?: number;
    albumGain?: number;
  };
}

interface SubsonicResponse {
  'subsonic-response'?: {
    status: 'ok' | 'failed';
    error?: { code: number; message: string };
    albumList2?: { album?: Array<{ id: string }> };
    album?: { song?: SubsonicSongRaw[] };
    playlists?: { playlist?: Array<{ id: string; name: string; comment?: string; coverArt?: string }> };
    playlist?: { entry?: SubsonicSongRaw[] };
  };
}

async function subsonicRequest(
  config: CloudAccountConfig,
  endpoint: string,
  params: Record<string, string> = {}
): Promise<NonNullable<SubsonicResponse['subsonic-response']>> {
  const url = buildSubsonicUrl(config, endpoint, params);
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Navidrome server returned HTTP ${res.status}`);
  const data = (await res.json()) as SubsonicResponse;
  const inner = data['subsonic-response'];
  if (!inner) throw new Error('Invalid Subsonic JSON response');
  if (inner.status !== 'ok') {
    throw new Error(inner.error?.message || `Subsonic error ${inner.error?.code ?? ''}`);
  }
  return inner;
}

export async function connectAndSyncNavidrome(
  serverUrl: string,
  username: string,
  password: string
): Promise<{ trackCount: number; playlistCount: number }> {
  const normalizedUrl = serverUrl.trim().replace(/\/+$/, '');
  const config: CloudAccountConfig = {
    id: 'navidrome',
    type: 'navidrome',
    serverUrl: normalizedUrl,
    username: username.trim(),
    secret: password,
    authMethod: 'token',
    enabled: true,
  };

  // Ping with token auth first, fallback to encoded password if server rejects token auth
  try {
    await subsonicRequest(config, 'ping');
  } catch {
    config.authMethod = 'password';
    await subsonicRequest(config, 'ping');
  }

  const mapSong = (s: SubsonicSongRaw): Track => {
    const codec = (s.suffix || 'MP3').toUpperCase();
    const lossless = ['FLAC', 'ALAC', 'WAV', 'AIFF'].includes(codec);
    const hiRes =
      lossless && ((s.bitDepth !== undefined && s.bitDepth >= 24) || (s.samplingRate !== undefined && s.samplingRate > 48000));

    return {
      id: `navidrome:${s.id}`,
      source: 'navidrome',
      title: s.title?.trim() || 'Untitled',
      artist: s.artist?.trim() || 'Unknown Artist',
      album: s.album?.trim() || 'Unknown Album',
      genre: s.genre,
      year: s.year,
      trackNumber: s.track,
      durationSec: s.duration ?? 0,
      artworkUrl: s.coverArt
        ? buildSubsonicUrl(config, 'getCoverArt', { id: s.coverArt, size: '600' })
        : undefined,
      streamUrl: buildSubsonicUrl(config, 'stream', { id: s.id }),
      isLive: false,
      bpm: s.bpm,
      replayGainTrackDb: s.replayGain?.trackGain,
      replayGainAlbumDb: s.replayGain?.albumGain,
      format: {
        codec,
        bitrateKbps: s.bitRate,
        sampleRateHz: s.samplingRate,
        bitDepth: s.bitDepth,
        lossless,
        hiRes,
      },
      sourceMeta: { serverSongId: s.id },
      addedAt: Date.now(),
    };
  };

  // Sync albums (up to 150 newest/alphabetical albums)
  const albumListResp = await subsonicRequest(config, 'getAlbumList2', {
    type: 'newest',
    size: '100',
  });
  const albums = albumListResp.albumList2?.album ?? [];
  const tracks: Track[] = [];

  for (const alb of albums) {
    try {
      const detail = await subsonicRequest(config, 'getAlbum', { id: alb.id });
      const songs = detail.album?.song ?? [];
      tracks.push(...songs.map(mapSong));
    } catch {
      // Continue syncing remaining albums
    }
  }

  if (tracks.length > 0) {
    await db.tracks.bulkPut(tracks);
  }

  // Sync playlists
  let playlistCount = 0;
  try {
    const plResp = await subsonicRequest(config, 'getPlaylists');
    const playlistsRaw = plResp.playlists?.playlist ?? [];
    for (const pl of playlistsRaw) {
      const plDetail = await subsonicRequest(config, 'getPlaylist', { id: pl.id });
      const entries = plDetail.playlist?.entry ?? [];
      const mappedEntries = entries.map(mapSong);
      if (mappedEntries.length > 0) {
        await db.tracks.bulkPut(mappedEntries);
      }
      const playlistObj: Playlist = {
        id: `navidrome-pl:${pl.id}`,
        name: pl.name,
        description: pl.comment,
        artworkUrl: pl.coverArt
          ? buildSubsonicUrl(config, 'getCoverArt', { id: pl.coverArt, size: '600' })
          : mappedEntries[0]?.artworkUrl,
        trackIds: mappedEntries.map((t) => t.id),
        source: 'navidrome',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await db.playlists.put(playlistObj);
      playlistCount++;
    }
  } catch {
    // Playlist sync optional
  }

  config.lastSyncedAt = Date.now();
  await db.cloudAccounts.put(config);

  return { trackCount: tracks.length, playlistCount };
}
