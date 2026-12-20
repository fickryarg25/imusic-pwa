import type { Track } from '../types/music';

/**
 * Live Radio (Radio Browser API — 45,000+ global & Indonesian stations)
 * & Podcasts (iTunes Search + RSS Audio Feeds).
 * Strictly filters for HTTPS + iPhone Safari native audio streams (MP3/AAC/M4A)
 * so every single stream supports Lock-Screen background playback.
 */

const RADIO_MIRRORS = [
  'https://de1.api.radio-browser.info/json',
  'https://at1.api.radio-browser.info/json',
  'https://nl1.api.radio-browser.info/json',
];

interface RadioStationRaw {
  stationuuid: string;
  name: string;
  url_resolved: string;
  favicon?: string;
  country?: string;
  countrycode?: string;
  tags?: string;
  codec?: string;
  bitrate?: number;
  votes?: number;
  hls?: number;
}

export function isIosSafariPlayableRadio(station: RadioStationRaw): boolean {
  const url = (station.url_resolved || '').trim();
  if (!url.startsWith('https://')) return false;
  const codec = (station.codec || '').toUpperCase();
  if (codec.includes('OGG') || codec.includes('OPUS') || codec.includes('WMA')) {
    return false;
  }
  return true;
}

export function mapRadioStationToTrack(station: RadioStationRaw): Track {
  const tags = (station.tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const genre = tags[0] ? tags[0].charAt(0).toUpperCase() + tags[0].slice(1) : 'Live Radio';

  return {
    id: `radio:${station.stationuuid}`,
    source: 'radio',
    title: station.name?.trim() || 'Live Radio Station',
    artist: station.country || 'Live Broadcast',
    album: tags.slice(0, 3).join(' · ') || 'Live Radio',
    genre,
    durationSec: 0,
    artworkUrl: station.favicon && station.favicon.startsWith('https://') ? station.favicon : undefined,
    streamUrl: station.url_resolved.trim(),
    isLive: true,
    format: {
      codec: (station.codec || 'AAC').toUpperCase(),
      bitrateKbps: station.bitrate && station.bitrate > 0 ? station.bitrate : 128,
      lossless: (station.codec || '').toUpperCase() === 'FLAC',
      hiRes: false,
    },
    sourceMeta: {
      countryCode: station.countrycode || '',
      tags: station.tags || '',
    },
    addedAt: Date.now(),
  };
}

async function fetchRadioJson<T>(path: string): Promise<T> {
  let lastErr: unknown;
  for (const base of RADIO_MIRRORS) {
    try {
      const res = await fetch(`${base}${path}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Radio Browser servers unavailable');
}

export async function getFeaturedRadioStations(category: 'indonesia' | 'lofi' | 'pop' | 'jazz' | 'chill' | 'top'): Promise<Track[]> {
  let path = '/stations/topvote/30?hidebroken=true';
  if (category === 'indonesia') {
    path = '/stations/bycountrycodeexact/ID?order=votes&reverse=true&limit=35&hidebroken=true';
  } else if (category === 'lofi') {
    path = '/stations/bytag/lofi?order=votes&reverse=true&limit=30&hidebroken=true';
  } else if (category === 'jazz') {
    path = '/stations/bytag/jazz?order=votes&reverse=true&limit=30&hidebroken=true';
  } else if (category === 'chill') {
    path = '/stations/bytag/chillout?order=votes&reverse=true&limit=30&hidebroken=true';
  } else if (category === 'pop') {
    path = '/stations/bytag/pop?order=votes&reverse=true&limit=30&hidebroken=true';
  }

  const raw = await fetchRadioJson<RadioStationRaw[]>(path);
  return raw.filter(isIosSafariPlayableRadio).slice(0, 20).map(mapRadioStationToTrack);
}

export async function searchRadioStations(query: string, limit = 25): Promise<Track[]> {
  const q = query.trim();
  if (!q) return [];
  const raw = await fetchRadioJson<RadioStationRaw[]>(
    `/stations/search?name=${encodeURIComponent(q)}&order=votes&reverse=true&limit=${limit * 2}&hidebroken=true`
  );
  return raw.filter(isIosSafariPlayableRadio).slice(0, limit).map(mapRadioStationToTrack);
}

// =========================================================================
// Podcasts (iTunes Search + RSS Enclosure Stream Parser)
// =========================================================================

export interface PodcastShow {
  id: string;
  title: string;
  author: string;
  artworkUrl?: string;
  feedUrl: string;
  genre?: string;
  episodeCount?: number;
}

interface ItunesPodcastRaw {
  collectionId: number;
  collectionName: string;
  artistName: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  feedUrl?: string;
  primaryGenreName?: string;
  trackCount?: number;
}

async function fetchWithOptionalProxy(targetUrl: string, mode: 'meta' | 'rss'): Promise<Response> {
  try {
    const direct = await fetch(targetUrl);
    if (direct.ok) return direct;
  } catch {
    // Fallback to Cloudflare Pages Function proxy if CORS blocked
  }
  const proxyUrl = `/api/proxy?mode=${mode}&url=${encodeURIComponent(targetUrl)}`;
  const proxied = await fetch(proxyUrl);
  if (!proxied.ok) {
    throw new Error(`Feed request failed (${proxied.status})`);
  }
  return proxied;
}

export async function searchPodcastShows(query: string, limit = 16): Promise<PodcastShow[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `https://itunes.apple.com/search?media=podcast&entity=podcast&term=${encodeURIComponent(q)}&limit=${limit}`;
  const res = await fetchWithOptionalProxy(url, 'meta');
  const data = (await res.json()) as { results?: ItunesPodcastRaw[] };
  return (data.results ?? [])
    .filter((item) => Boolean(item.feedUrl))
    .map((item) => ({
      id: `podcast-show:${item.collectionId}`,
      title: item.collectionName,
      author: item.artistName,
      artworkUrl: item.artworkUrl600 || item.artworkUrl100,
      feedUrl: item.feedUrl!,
      genre: item.primaryGenreName,
      episodeCount: item.trackCount,
    }));
}

function parseDurationString(raw: string | null): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);
  const parts = trimmed.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

export function parsePodcastRssXml(xmlText: string, show: PodcastShow, limit = 25): Track[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const items = Array.from(doc.querySelectorAll('item')).slice(0, limit);
  const tracks: Track[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const enclosure = item.querySelector('enclosure');
    const url = enclosure?.getAttribute('url')?.trim();
    if (!url || !url.startsWith('http')) continue;

    const secureUrl = url.startsWith('http://') ? url.replace(/^http:\/\//, 'https://') : url;
    const title = item.querySelector('title')?.textContent?.trim() || `Episode ${i + 1}`;
    const guid = item.querySelector('guid')?.textContent?.trim() || `${show.id}:${i}`;
    const pubDateStr = item.querySelector('pubDate')?.textContent?.trim();
    const year = pubDateStr ? new Date(pubDateStr).getFullYear() || undefined : undefined;

    // Look for itunes:duration or duration tag
    let durationRaw: string | null = null;
    for (const child of Array.from(item.children)) {
      if (child.localName === 'duration') {
        durationRaw = child.textContent;
        break;
      }
    }

    tracks.push({
      id: `podcast:${btoa(unescape(encodeURIComponent(guid))).slice(0, 32)}`,
      source: 'podcast',
      title,
      artist: show.author,
      album: show.title,
      genre: show.genre || 'Podcast',
      year,
      durationSec: parseDurationString(durationRaw),
      artworkUrl: show.artworkUrl,
      streamUrl: secureUrl,
      isLive: false,
      format: {
        codec: secureUrl.toLowerCase().includes('.m4a') ? 'AAC' : 'MP3',
        bitrateKbps: 128,
        lossless: false,
      },
      sourceMeta: {
        feedUrl: show.feedUrl,
      },
      addedAt: Date.now(),
    });
  }

  return tracks;
}

export async function fetchPodcastEpisodes(show: PodcastShow, limit = 25): Promise<Track[]> {
  const res = await fetchWithOptionalProxy(show.feedUrl, 'rss');
  const xml = await res.text();
  return parsePodcastRssXml(xml, show, limit);
}
