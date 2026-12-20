import type { Track } from '../types/music';

/**
 * Audius Open Streaming API Client (100% free, zero API key, CORS-enabled,
 * full-length tracks with direct HTTPS audio streams that work in iPhone Lock-Screen background).
 */

const AUDIUS_API_BASE = 'https://api.audius.co/v1';
const APP_NAME = 'iMusic';

interface AudiusArtwork {
  '150x150'?: string;
  '480x480'?: string;
  '1000x1000'?: string;
}

interface AudiusTrackRaw {
  id: string;
  title?: string;
  duration?: number;
  genre?: string;
  mood?: string;
  release_date?: string;
  artwork?: AudiusArtwork;
  user?: {
    name?: string;
    handle?: string;
  };
  is_streamable?: boolean;
}

export function mapAudiusTrack(raw: AudiusTrackRaw): Track {
  const artworkUrl =
    raw.artwork?.['1000x1000'] || raw.artwork?.['480x480'] || raw.artwork?.['150x150'];
  const year = raw.release_date ? Number.parseInt(raw.release_date.slice(0, 4), 10) || undefined : undefined;

  return {
    id: `audius:${raw.id}`,
    source: 'audius',
    title: raw.title?.trim() || 'Untitled Track',
    artist: raw.user?.name?.trim() || raw.user?.handle || 'Unknown Artist',
    album: raw.genre ? `${raw.genre} on Audius` : 'Audius Stream',
    genre: raw.genre || raw.mood || undefined,
    year,
    durationSec: typeof raw.duration === 'number' && raw.duration > 0 ? raw.duration : 0,
    artworkUrl,
    streamUrl: `${AUDIUS_API_BASE}/tracks/${encodeURIComponent(raw.id)}/stream?app_name=${APP_NAME}`,
    isLive: false,
    format: {
      codec: 'MP3',
      bitrateKbps: 320,
      sampleRateHz: 44100,
      lossless: false,
      hiRes: false,
    },
    sourceMeta: {
      audiusId: raw.id,
      handle: raw.user?.handle || '',
      mood: raw.mood || '',
    },
    addedAt: Date.now(),
  };
}

async function fetchAudiusJson<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(`${AUDIUS_API_BASE}${path}`);
  url.searchParams.set('app_name', APP_NAME);
  Object.entries(params).forEach(([k, v]) => {
    if (v) url.searchParams.set(k, v);
  });

  const res = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Audius API returned HTTP ${res.status}`);
  }
  const json = (await res.json()) as { data?: T };
  if (!json.data) {
    throw new Error('Audius API returned empty payload');
  }
  return json.data;
}

export async function getAudiusTrending(genre?: string, limit = 24): Promise<Track[]> {
  const params: Record<string, string> = { limit: String(limit) };
  if (genre && genre !== 'All') params.genre = genre;
  const rows = await fetchAudiusJson<AudiusTrackRaw[]>('/tracks/trending', params);
  return rows
    .filter((r) => r.id && r.is_streamable !== false)
    .map(mapAudiusTrack);
}

export async function getAudiusUndergroundTrending(limit = 16): Promise<Track[]> {
  const rows = await fetchAudiusJson<AudiusTrackRaw[]>('/tracks/trending/underground', {
    limit: String(limit),
  });
  return rows
    .filter((r) => r.id && r.is_streamable !== false)
    .map(mapAudiusTrack);
}

export async function searchAudiusTracks(query: string, limit = 25): Promise<Track[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const rows = await fetchAudiusJson<AudiusTrackRaw[]>('/tracks/search', {
    query: trimmed,
    limit: String(limit),
  });
  return rows
    .filter((r) => r.id && r.is_streamable !== false)
    .map(mapAudiusTrack);
}

export const AUDIUS_GENRES = [
  'All',
  'Electronic',
  'Pop',
  'Hip-Hop/Rap',
  'R&B/Soul',
  'Lo-Fi',
  'House',
  'Jazz',
  'Rock',
  'Alternative',
  'Ambient',
  'Acoustic',
  'Soundtrack',
] as const;
