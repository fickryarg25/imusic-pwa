import type { Track } from '../types/music';

/**
 * Official YouTube Data API v3 & YouTube oEmbed Client.
 *
 * 100% official Google/YouTube APIs (zero scraping, zero InnerTube):
 * - Search & Top Music Charts use the user's own free YouTube Data API v3 key
 *   stored locally in browser storage (10,000 free quota units/day).
 * - Direct YouTube / YouTube Music URL pasting works even with NO API key via official oEmbed.
 * - Playback uses the official YouTube IFrame Player API (Screen-On mode on iPhone Safari).
 */

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Bare 11-character YouTube video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '');

    if (host === 'youtu.be') {
      const seg = url.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
    }

    if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

      const pathMatch = url.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
      if (pathMatch) return pathMatch[1];
    }
  } catch {
    return null;
  }

  return null;
}

export function parseIso8601Duration(iso?: string): number {
  if (!iso) return 0;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  const hours = Number.parseInt(match[1] || '0', 10);
  const minutes = Number.parseInt(match[2] || '0', 10);
  const seconds = Number.parseInt(match[3] || '0', 10);
  return hours * 3600 + minutes * 60 + seconds;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/**
 * Splits YouTube titles like "Tulus - Hati-Hati di Jalan (Official Music Video)"
 * into clean { artist, title } so LRCLIB synced lyrics match accurately.
 */
export function parseYouTubeArtistTitle(
  rawTitle: string,
  channelTitle: string
): { title: string; artist: string } {
  const cleanChannel = decodeHtmlEntities(channelTitle || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .trim();

  const decoded = decodeHtmlEntities(rawTitle || '').trim();
  const strippedNoise = decoded
    .replace(
      /\s*[\(\[](?:official\s*(?:music\s*)?video|official\s*audio|official\s*lyric\s*video|lyric\s*video|lyrics?|mv|m\/v|hd|4k|audio|visualizer|live\s*performance)[^\)\]]*[\)\]]/gi,
      ''
    )
    .trim();

  // Check common "Artist - Song Title" separator
  const dashMatch = strippedNoise.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dashMatch) {
    const left = dashMatch[1].trim();
    const right = dashMatch[2].trim();
    if (left.length >= 2 && right.length >= 2) {
      return { artist: left, title: right };
    }
  }

  return {
    title: strippedNoise || decoded || 'YouTube Video',
    artist: cleanChannel || 'YouTube',
  };
}

interface YouTubeSnippet {
  title?: string;
  channelTitle?: string;
  publishedAt?: string;
  thumbnails?: {
    maxres?: { url: string };
    standard?: { url: string };
    high?: { url: string };
    medium?: { url: string };
  };
}

interface YouTubeVideoItem {
  id: string | { videoId?: string };
  snippet?: YouTubeSnippet;
  contentDetails?: {
    duration?: string;
  };
}

export function mapYouTubeItemToTrack(item: YouTubeVideoItem, durationOverride?: number): Track | null {
  const videoId = typeof item.id === 'string' ? item.id : item.id?.videoId;
  if (!videoId) return null;

  const snippet = item.snippet;
  const { title, artist } = parseYouTubeArtistTitle(
    snippet?.title || 'YouTube Music',
    snippet?.channelTitle || 'YouTube'
  );
  const thumbs = snippet?.thumbnails;
  const artworkUrl =
    thumbs?.maxres?.url ||
    thumbs?.standard?.url ||
    thumbs?.high?.url ||
    thumbs?.medium?.url ||
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  const durationSec = durationOverride ?? parseIso8601Duration(item.contentDetails?.duration);
  const year = snippet?.publishedAt
    ? Number.parseInt(snippet.publishedAt.slice(0, 4), 10) || undefined
    : undefined;

  return {
    id: `youtube:${videoId}`,
    source: 'youtube',
    youtubeVideoId: videoId,
    title,
    artist,
    album: 'YouTube Official',
    genre: 'YouTube Music',
    year,
    durationSec,
    artworkUrl,
    isLive: false,
    format: {
      codec: 'YouTube',
      lossless: false,
      hiRes: false,
    },
    sourceMeta: {
      videoId,
      channel: snippet?.channelTitle || '',
    },
    addedAt: Date.now(),
  };
}

async function fetchYouTubeApiError(res: Response): Promise<string> {
  try {
    const json = (await res.json()) as { error?: { message?: string } };
    return json.error?.message || `YouTube API returned HTTP ${res.status}`;
  } catch {
    return `YouTube API returned HTTP ${res.status}`;
  }
}

export async function searchYouTubeMusic(
  query: string,
  apiKey: string,
  limit = 16
): Promise<Track[]> {
  const key = apiKey.trim();
  const q = query.trim();
  if (!key) throw new Error('Enter your free YouTube Data API v3 key first.');
  if (!q) return [];

  const searchUrl = new URL(`${YT_API_BASE}/search`);
  searchUrl.searchParams.set('part', 'snippet');
  searchUrl.searchParams.set('type', 'video');
  searchUrl.searchParams.set('videoCategoryId', '10'); // Music category
  searchUrl.searchParams.set('videoEmbeddable', 'true');
  searchUrl.searchParams.set('maxResults', String(Math.min(25, limit)));
  searchUrl.searchParams.set('q', q);
  searchUrl.searchParams.set('key', key);

  const searchRes = await fetch(searchUrl.toString());
  if (!searchRes.ok) {
    throw new Error(await fetchYouTubeApiError(searchRes));
  }

  const searchData = (await searchRes.json()) as { items?: YouTubeVideoItem[] };
  const searchItems = searchData.items ?? [];
  const ids = searchItems
    .map((it) => (typeof it.id === 'string' ? it.id : it.id?.videoId))
    .filter((id): id is string => Boolean(id));

  if (ids.length === 0) return [];

  // Single batched /videos call (1 quota unit) to fetch exact durations & HD thumbnails
  const durationMap = new Map<string, YouTubeVideoItem>();
  try {
    const detailUrl = new URL(`${YT_API_BASE}/videos`);
    detailUrl.searchParams.set('part', 'snippet,contentDetails');
    detailUrl.searchParams.set('id', ids.join(','));
    detailUrl.searchParams.set('key', key);
    const detailRes = await fetch(detailUrl.toString());
    if (detailRes.ok) {
      const detailData = (await detailRes.json()) as { items?: YouTubeVideoItem[] };
      for (const item of detailData.items ?? []) {
        if (typeof item.id === 'string') durationMap.set(item.id, item);
      }
    }
  } catch {
    // Keep search snippet metadata if detail call fails
  }

  return ids
    .map((id) => {
      const detailed = durationMap.get(id);
      if (detailed) return mapYouTubeItemToTrack(detailed);
      const fallback = searchItems.find(
        (it) => (typeof it.id === 'string' ? it.id : it.id?.videoId) === id
      );
      return fallback ? mapYouTubeItemToTrack(fallback) : null;
    })
    .filter((t): t is Track => Boolean(t));
}

export async function getYouTubeMusicCharts(
  apiKey: string,
  regionCode: 'ID' | 'US' | 'JP' | 'KR' = 'ID',
  limit = 16
): Promise<Track[]> {
  const key = apiKey.trim();
  if (!key) return [];

  const url = new URL(`${YT_API_BASE}/videos`);
  url.searchParams.set('part', 'snippet,contentDetails');
  url.searchParams.set('chart', 'mostPopular');
  url.searchParams.set('videoCategoryId', '10'); // Music
  url.searchParams.set('regionCode', regionCode);
  url.searchParams.set('maxResults', String(Math.min(25, limit)));
  url.searchParams.set('key', key);

  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(await fetchYouTubeApiError(res));
  }

  const data = (await res.json()) as { items?: YouTubeVideoItem[] };
  return (data.items ?? [])
    .map((item) => mapYouTubeItemToTrack(item))
    .filter((t): t is Track => Boolean(t));
}

/**
 * Resolves any pasted YouTube or YouTube Music URL into a playable Track.
 * Works with ZERO API key using official YouTube oEmbed (enriches duration if API key exists).
 */
export async function resolveYouTubeTrackByUrl(
  urlOrId: string,
  apiKey?: string
): Promise<Track> {
  const videoId = extractYouTubeVideoId(urlOrId);
  if (!videoId) {
    throw new Error('Invalid YouTube or YouTube Music link.');
  }

  // If API key is configured, fetch full metadata + exact duration
  if (apiKey?.trim()) {
    try {
      const detailUrl = new URL(`${YT_API_BASE}/videos`);
      detailUrl.searchParams.set('part', 'snippet,contentDetails');
      detailUrl.searchParams.set('id', videoId);
      detailUrl.searchParams.set('key', apiKey.trim());
      const res = await fetch(detailUrl.toString());
      if (res.ok) {
        const data = (await res.json()) as { items?: YouTubeVideoItem[] };
        const mapped = data.items?.[0] ? mapYouTubeItemToTrack(data.items[0]) : null;
        if (mapped) return mapped;
      }
    } catch {
      // Fallback to oEmbed below
    }
  }

  // Official YouTube oEmbed (supports browser CORS, no API key needed!)
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const res = await fetch(oembedUrl);
    if (res.ok) {
      const data = (await res.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      const { title, artist } = parseYouTubeArtistTitle(
        data.title || 'YouTube Track',
        data.author_name || 'YouTube'
      );
      return {
        id: `youtube:${videoId}`,
        source: 'youtube',
        youtubeVideoId: videoId,
        title,
        artist,
        album: 'YouTube Official',
        genre: 'YouTube Music',
        durationSec: 0,
        artworkUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        isLive: false,
        format: { codec: 'YouTube', lossless: false },
        sourceMeta: { videoId },
        addedAt: Date.now(),
      };
    }
  } catch {
    // Basic fallback metadata
  }

  return {
    id: `youtube:${videoId}`,
    source: 'youtube',
    youtubeVideoId: videoId,
    title: `YouTube Video (${videoId})`,
    artist: 'YouTube Official',
    album: 'YouTube Official',
    durationSec: 0,
    artworkUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    isLive: false,
    format: { codec: 'YouTube', lossless: false },
    sourceMeta: { videoId },
    addedAt: Date.now(),
  };
}
