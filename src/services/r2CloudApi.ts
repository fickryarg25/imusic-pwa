import { db } from '../db/database';
import { saveMediaBlob } from '../db/opfsStorage';
import type { CloudAccountConfig, Track } from '../types/music';

/**
 * Cloudflare R2 Personal Cloud Provider.
 *
 * Supports TWO zero-server setups:
 * 1. Built-in Worker Binding (Recommended): `/api/cloud/catalog` + `/api/cloud/media/<key>`
 *    served directly by your own iMusic Cloudflare Worker (zero CORS setup, automatic sync on iPhone!).
 * 2. External R2 Bucket URL: any public or bearer-protected `https://pub-xxxx.r2.dev/catalog.json`.
 */

export interface R2CatalogEntry {
  id?: string;
  title: string;
  artist: string;
  album?: string;
  albumArtist?: string;
  genre?: string;
  year?: number;
  trackNumber?: number;
  durationSec?: number;
  url: string; // Relative R2 key (e.g. "audio/hash-song.flac") or full HTTPS URL
  artworkUrl?: string; // Relative R2 key (e.g. "covers/hash.jpg") or full HTTPS URL
  codec?: string;
  bitrateKbps?: number;
  sampleRateHz?: number;
  bitDepth?: number;
  lossless?: boolean;
  bpm?: number;
  replayGainTrackDb?: number;
  replayGainAlbumDb?: number;
  embeddedLyrics?: string;
  addedAt?: number;
}

export interface R2CatalogManifest {
  name?: string;
  updatedAt?: number;
  tracks: R2CatalogEntry[];
}

function encodeR2Path(path: string): string {
  return path
    .replace(/^\/+/, '')
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

export function resolveR2MediaUrl(
  path: string,
  mode: 'worker' | 'external',
  externalManifestUrl?: string
): string {
  if (/^https?:\/\//i.test(path) || path.startsWith('/api/')) {
    return path;
  }
  if (mode === 'worker') {
    return `/api/cloud/media/${encodeR2Path(path)}`;
  }
  const baseUrl = externalManifestUrl || '';
  const base = baseUrl.endsWith('.json')
    ? baseUrl.slice(0, baseUrl.lastIndexOf('/') + 1)
    : `${baseUrl.replace(/\/+$/, '')}/`;
  return new URL(path.replace(/^\/+/, ''), base).toString();
}

export function mapR2ManifestToTracks(
  manifest: R2CatalogManifest,
  mode: 'worker' | 'external',
  manifestSource: string
): Track[] {
  return manifest.tracks.map((entry, idx) => {
    const streamUrl = resolveR2MediaUrl(entry.url, mode, manifestSource);
    const artworkUrl = entry.artworkUrl
      ? resolveR2MediaUrl(entry.artworkUrl, mode, manifestSource)
      : undefined;
    const codec = (entry.codec || entry.url.split('.').pop() || 'MP3').toUpperCase();
    const lossless = entry.lossless ?? ['FLAC', 'ALAC', 'WAV', 'AIFF'].includes(codec);
    const hiRes =
      lossless &&
      ((entry.bitDepth !== undefined && entry.bitDepth >= 24) ||
        (entry.sampleRateHz !== undefined && entry.sampleRateHz > 48000));

    return {
      id: `r2:${entry.id || `${idx}-${entry.title.toLowerCase().replace(/\W+/g, '-')}`}`,
      source: 'r2',
      title: entry.title,
      artist: entry.artist || 'Unknown Artist',
      album: entry.album || manifest.name || 'Personal Cloud',
      albumArtist: entry.albumArtist,
      genre: entry.genre,
      year: entry.year,
      trackNumber: entry.trackNumber,
      durationSec: entry.durationSec ?? 0,
      artworkUrl,
      streamUrl,
      isLive: false,
      bpm: entry.bpm,
      replayGainTrackDb: entry.replayGainTrackDb,
      replayGainAlbumDb: entry.replayGainAlbumDb,
      embeddedLyrics: entry.embeddedLyrics,
      format: {
        codec,
        bitrateKbps: entry.bitrateKbps,
        sampleRateHz: entry.sampleRateHz,
        bitDepth: entry.bitDepth,
        lossless,
        hiRes,
      },
      sourceMeta: { manifestUrl: manifestSource },
      addedAt: entry.addedAt ?? Date.now(),
    };
  });
}

async function mergeR2TracksPreservingLocalState(incoming: Track[]): Promise<Track[]> {
  const existingRows = await db.tracks.where('source').equals('r2').toArray();
  const existingMap = new Map(existingRows.map((t) => [t.id, t]));

  const merged = incoming.map((track) => {
    const prev = existingMap.get(track.id);
    if (!prev) return track;
    return {
      ...track,
      isFavorite: prev.isFavorite,
      opfsFileKey: prev.opfsFileKey,
      playCount: prev.playCount,
      lastPlayedAt: prev.lastPlayedAt,
      addedAt: prev.addedAt,
    };
  });

  if (merged.length > 0) {
    await db.tracks.bulkPut(merged);
  }
  return merged;
}

export async function checkBuiltInCloudStatus(): Promise<{ bound: boolean }> {
  try {
    const res = await fetch('/api/cloud/status', { headers: { Accept: 'application/json' } });
    if (!res.ok) return { bound: false };
    const data = (await res.json()) as { bound?: boolean };
    return { bound: Boolean(data.bound) };
  } catch {
    return { bound: false };
  }
}

export async function syncBuiltInR2Cloud(): Promise<{ bound: boolean; tracks: Track[] }> {
  const status = await checkBuiltInCloudStatus();
  if (!status.bound) {
    return { bound: false, tracks: [] };
  }

  const res = await fetch('/api/cloud/catalog', {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Personal Cloud catalog failed (HTTP ${res.status})`);
  }

  const manifest = (await res.json()) as R2CatalogManifest;
  if (!Array.isArray(manifest.tracks)) {
    throw new Error('Invalid R2 catalog.json format');
  }

  const mapped = mapR2ManifestToTracks(manifest, 'worker', '/api/cloud/catalog');
  const merged = await mergeR2TracksPreservingLocalState(mapped);

  const account: CloudAccountConfig = {
    id: 'r2',
    type: 'r2',
    serverUrl: '/api/cloud/catalog',
    enabled: true,
    lastSyncedAt: Date.now(),
  };
  await db.cloudAccounts.put(account);

  return { bound: true, tracks: merged };
}

export async function syncR2Catalog(manifestUrl: string, authToken?: string): Promise<Track[]> {
  const normalizedUrl = manifestUrl.trim().endsWith('.json')
    ? manifestUrl.trim()
    : `${manifestUrl.trim().replace(/\/+$/, '')}/catalog.json`;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (authToken?.trim()) {
    headers.Authorization = `Bearer ${authToken.trim()}`;
  }

  const res = await fetch(normalizedUrl, { headers, cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Could not load R2 catalog (HTTP ${res.status})`);
  }

  const manifest = (await res.json()) as R2CatalogManifest;
  if (!Array.isArray(manifest.tracks)) {
    throw new Error('Invalid R2 catalog.json: missing "tracks" array.');
  }

  const mapped = mapR2ManifestToTracks(manifest, 'external', normalizedUrl);
  const merged = await mergeR2TracksPreservingLocalState(mapped);

  const account: CloudAccountConfig = {
    id: 'r2',
    type: 'r2',
    serverUrl: normalizedUrl,
    secret: authToken?.trim() || undefined,
    enabled: true,
    lastSyncedAt: Date.now(),
  };
  await db.cloudAccounts.put(account);

  return merged;
}

export async function downloadTrackOffline(track: Track): Promise<Track> {
  if (track.opfsFileKey || !track.streamUrl || track.isLive) {
    return track;
  }

  const res = await fetch(track.streamUrl);
  if (!res.ok) {
    throw new Error(`Download failed (HTTP ${res.status})`);
  }

  const blob = await res.blob();
  const key = await saveMediaBlob(`offline_${track.id}`, blob);
  const updated: Track = { ...track, opfsFileKey: key };
  await db.tracks.put(updated);
  return updated;
}

export const SAMPLE_R2_MANIFEST = JSON.stringify(
  {
    name: 'My iMusic Cloud',
    tracks: [
      {
        id: 'track-01',
        title: 'Midnight City (Hi-Res)',
        artist: 'Your Artist',
        album: 'Personal Vault',
        genre: 'Electronic',
        year: 2025,
        durationSec: 243,
        url: 'audio/midnight-city.flac',
        artworkUrl: 'covers/midnight-city.jpg',
        codec: 'FLAC',
        sampleRateHz: 96000,
        bitDepth: 24,
        lossless: true,
      },
    ],
  },
  null,
  2
);
