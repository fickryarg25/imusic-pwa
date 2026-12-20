import SparkMD5 from 'spark-md5';
import { parseBlob } from 'music-metadata';
import { db } from '../db/database';
import { deleteMediaBlob, readMediaBlob } from '../db/opfsStorage';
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
    // iPhone Safari does not natively decode OGG/OPUS/WMA — ask Navidrome to transcode those on the fly to MP3
    const needsSafariTranscode = ['OPUS', 'OGG', 'OGA', 'WMA', 'APE'].includes(codec);
    const streamParams: Record<string, string> = needsSafariTranscode
      ? { id: s.id, format: 'mp3', maxBitRate: '256' }
      : { id: s.id };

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
      streamUrl: buildSubsonicUrl(config, 'stream', streamParams),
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

// =========================================================================
// Automated Navidrome Upload & Verified Local Offload (SHA-256 Checked)
// =========================================================================

export async function computeBlobSha256(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function triggerNavidromeScan(config?: CloudAccountConfig): Promise<boolean> {
  const active = config ?? (await db.cloudAccounts.get('navidrome'));
  if (!active) return false;
  try {
    await subsonicRequest(active, 'startScan');
    return true;
  } catch {
    return false;
  }
}

export async function uploadBlobToNavidromeServer(
  serverUrl: string,
  uploadKey: string,
  blob: Blob,
  meta: { fileName: string; artist?: string; album?: string }
): Promise<{ path: string; sha256: string; bytesWritten: number }> {
  const base = serverUrl.trim().replace(/\/+$/, '');
  const key = uploadKey.trim();
  if (!base || !key) {
    throw new Error('Configure Navidrome server URL and Upload Key first.');
  }

  const expectedSha256 = await computeBlobSha256(blob);

  const res = await fetch(`${base}/upload`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Upload-Key': key,
      'X-File-Name': encodeURIComponent(meta.fileName),
      'X-Track-Artist': encodeURIComponent(meta.artist || 'Uploads'),
      'X-Track-Album': encodeURIComponent(meta.album || ''),
      'X-Content-SHA256': expectedSha256,
    },
    body: blob,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    path?: string;
    sha256?: string;
    bytesWritten?: number;
  };

  if (!res.ok || !payload.ok) {
    throw new Error(payload.error || `Upload failed (HTTP ${res.status})`);
  }

  if (payload.sha256 !== expectedSha256 || payload.bytesWritten !== blob.size) {
    throw new Error('Server SHA-256 verification mismatch — local copy preserved.');
  }

  return {
    path: payload.path || meta.fileName,
    sha256: payload.sha256,
    bytesWritten: payload.bytesWritten,
  };
}

export async function uploadFilesToNavidrome(
  files: FileList | File[],
  uploadKey: string,
  onProgress?: (current: number, total: number, fileName: string) => void
): Promise<{ uploaded: number; failed: string[] }> {
  const config = await db.cloudAccounts.get('navidrome');
  if (!config?.serverUrl) {
    throw new Error('Connect your Navidrome server first.');
  }

  const list = Array.from(files);
  let uploaded = 0;
  const failed: string[] = [];

  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    onProgress?.(i + 1, list.length, file.name);
    try {
      let artist = 'Uploads';
      let album = '';
      try {
        const parsed = await parseBlob(file, { duration: false, skipCovers: true });
        if (parsed.common.albumartist?.trim()) artist = parsed.common.albumartist.trim();
        else if (parsed.common.artist?.trim()) artist = parsed.common.artist.trim();
        if (parsed.common.album?.trim()) album = parsed.common.album.trim();
      } catch {
        // Fallback to Uploads/
      }

      await uploadBlobToNavidromeServer(config.serverUrl, uploadKey, file, {
        fileName: file.name,
        artist,
        album,
      });
      uploaded++;
    } catch {
      failed.push(file.name);
    }
  }

  if (uploaded > 0) {
    await triggerNavidromeScan(config);
  }

  return { uploaded, failed };
}

/**
 * Offloads local on-device OPFS tracks from iMusic to the user's Navidrome VM,
 * verifies SHA-256 integrity on the server, and automatically deletes each local
 * OPFS binary + local DB entry to free iPhone storage.
 */
export async function offloadLocalTracksToNavidrome(
  uploadKey: string,
  onProgress?: (current: number, total: number, title: string) => void
): Promise<{ moved: number; failed: string[] }> {
  const config = await db.cloudAccounts.get('navidrome');
  if (!config?.serverUrl) {
    throw new Error('Connect your Navidrome server first.');
  }

  const localTracks = (await db.tracks.where('source').equals('local').toArray()).filter((t) =>
    Boolean(t.opfsFileKey)
  );
  let moved = 0;
  const failed: string[] = [];

  for (let i = 0; i < localTracks.length; i++) {
    const track = localTracks[i];
    onProgress?.(i + 1, localTracks.length, track.title);
    try {
      const blob = track.opfsFileKey ? await readMediaBlob(track.opfsFileKey) : null;
      if (!blob) {
        failed.push(track.title);
        continue;
      }

      const ext = (track.format?.codec || 'mp3').toLowerCase().replace('aac', 'm4a');
      const fileName = track.sourceMeta?.fileName || `${track.title}.${ext}`;

      await uploadBlobToNavidromeServer(config.serverUrl, uploadKey, blob, {
        fileName,
        artist: track.albumArtist || track.artist,
        album: track.album,
      });

      // Delete local OPFS audio + artwork + local record ONLY after verified SHA-256 success
      if (track.opfsFileKey) await deleteMediaBlob(track.opfsFileKey);
      if (track.artworkBlobKey) await deleteMediaBlob(track.artworkBlobKey);
      await db.tracks.delete(track.id);
      moved++;
    } catch {
      failed.push(track.title);
    }
  }

  if (moved > 0) {
    await triggerNavidromeScan(config);
    // Give Navidrome a moment to index, then re-sync if credentials are available
    if (config.username && config.secret) {
      await new Promise((r) => setTimeout(r, 1800));
      try {
        await connectAndSyncNavidrome(config.serverUrl, config.username, config.secret);
      } catch {
        // Non-fatal; user can tap Sync anytime
      }
    }
  }

  return { moved, failed };
}
