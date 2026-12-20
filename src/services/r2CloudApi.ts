import { db } from '../db/database';
import { saveMediaBlob } from '../db/opfsStorage';
import type { CloudAccountConfig, Track } from '../types/music';

/**
 * Cloudflare R2 / Personal Cloud Catalog Provider.
 *
 * Lets you upload your own FLAC/ALAC/MP3 music files to Cloudflare R2 (10 GB free, $0 egress!)
 * alongside a lightweight `catalog.json` manifest — giving instant Hi-Res streaming on iPhone
 * without maintaining a Navidrome or Jellyfin server.
 */

export interface R2CatalogEntry {
  id?: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  year?: number;
  durationSec?: number;
  url: string; // Relative path in R2 bucket or full HTTPS URL
  artworkUrl?: string;
  codec?: string;
  sampleRateHz?: number;
  bitDepth?: number;
  lossless?: boolean;
  bpm?: number;
  replayGainTrackDb?: number;
}

export interface R2CatalogManifest {
  name?: string;
  tracks: R2CatalogEntry[];
}

function resolveRelativeUrl(baseUrl: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = baseUrl.endsWith('.json') ? baseUrl.slice(0, baseUrl.lastIndexOf('/') + 1) : `${baseUrl.replace(/\/+$/, '')}/`;
  return new URL(path.replace(/^\/+/, ''), base).toString();
}

export async function syncR2Catalog(manifestUrl: string, authToken?: string): Promise<Track[]> {
  const normalizedUrl = manifestUrl.trim().endsWith('.json')
    ? manifestUrl.trim()
    : `${manifestUrl.trim().replace(/\/+$/, '')}/catalog.json`;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (authToken?.trim()) {
    headers.Authorization = `Bearer ${authToken.trim()}`;
  }

  const res = await fetch(normalizedUrl, { headers });
  if (!res.ok) {
    throw new Error(`Could not load R2 catalog (HTTP ${res.status})`);
  }

  const manifest = (await res.json()) as R2CatalogManifest;
  if (!Array.isArray(manifest.tracks)) {
    throw new Error('Invalid R2 catalog.json: missing "tracks" array.');
  }

  const synced: Track[] = manifest.tracks.map((entry, idx) => {
    const streamUrl = resolveRelativeUrl(normalizedUrl, entry.url);
    const artworkUrl = entry.artworkUrl ? resolveRelativeUrl(normalizedUrl, entry.artworkUrl) : undefined;
    const codec = (entry.codec || streamUrl.split('.').pop() || 'MP3').toUpperCase();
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
      genre: entry.genre,
      year: entry.year,
      durationSec: entry.durationSec ?? 0,
      artworkUrl,
      streamUrl,
      isLive: false,
      bpm: entry.bpm,
      replayGainTrackDb: entry.replayGainTrackDb,
      format: {
        codec,
        sampleRateHz: entry.sampleRateHz,
        bitDepth: entry.bitDepth,
        lossless,
        hiRes,
      },
      sourceMeta: { manifestUrl: normalizedUrl },
      addedAt: Date.now(),
    };
  });

  await db.tracks.bulkPut(synced);
  const account: CloudAccountConfig = {
    id: 'r2',
    type: 'r2',
    serverUrl: normalizedUrl,
    secret: authToken?.trim() || undefined,
    enabled: true,
    lastSyncedAt: Date.now(),
  };
  await db.cloudAccounts.put(account);

  return synced;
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
