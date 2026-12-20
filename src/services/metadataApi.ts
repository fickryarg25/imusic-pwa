import { db } from '../db/database';

/**
 * MusicBrainz Recording Metadata Matcher (ported from PixelMusic MusicBrainzApiService)
 * + Artist Portrait Lookup (iTunes Search / Cover Art Archive with local IndexedDB cache).
 */

export interface MusicBrainzMatch {
  recordingId: string;
  releaseId?: string;
  title: string;
  artist: string;
  album: string;
  year?: number;
  durationSec?: number;
  score: number;
}

const LUCENE_SPECIAL = new Set([
  '+', '-', '&', '|', '!', '(', ')', '{', '}', '[', ']', '^', '"', '~', '*', '?', ':', '\\', '/',
]);

function escapeLucene(value: string): string {
  let out = '';
  for (const ch of value.trim()) {
    if (LUCENE_SPECIAL.has(ch)) out += '\\';
    out += ch;
  }
  return out;
}

function normalizeCmp(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

let lastMusicBrainzCallAt = 0;

export async function searchMusicBrainzRecording(
  title: string,
  artist: string,
  album?: string,
  durationSec?: number
): Promise<MusicBrainzMatch[]> {
  // Enforce MusicBrainz polite 1 req / 1.1s rate limit
  const now = Date.now();
  const waitMs = 1100 - (now - lastMusicBrainzCallAt);
  if (waitMs > 0) {
    await new Promise((r) => setTimeout(r, waitMs));
  }
  lastMusicBrainzCallAt = Date.now();

  const terms = [`recording:"${escapeLucene(title)}"`, `artist:"${escapeLucene(artist)}"`];
  if (album && album.trim() && !/unknown album|local library|audius/i.test(album)) {
    terms.push(`release:"${escapeLucene(album)}"`);
  }

  const url = new URL('https://musicbrainz.org/ws/2/recording');
  url.searchParams.set('query', terms.join(' AND '));
  url.searchParams.set('fmt', 'json');
  url.searchParams.set('limit', '8');

  const res = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`MusicBrainz returned HTTP ${res.status}`);

  const json = (await res.json()) as {
    recordings?: Array<{
      id: string;
      title?: string;
      score?: number;
      length?: number;
      'first-release-date'?: string;
      'artist-credit'?: Array<{ name?: string; joinphrase?: string; artist?: { name?: string } }>;
      releases?: Array<{ id?: string; title?: string; status?: string; date?: string }>;
    }>;
  };

  const expectedTitleNorm = normalizeCmp(title);
  const expectedArtistNorm = normalizeCmp(artist);
  const expectedAlbumNorm = normalizeCmp(album || '');

  return (json.recordings ?? [])
    .filter((r) => r.id && r.title)
    .map((r) => {
      const creditArtist =
        (r['artist-credit'] ?? [])
          .map((c) => `${c.name || c.artist?.name || ''}${c.joinphrase || ''}`)
          .join('')
          .trim() || 'Unknown Artist';

      const release = r.releases?.[0];
      const recAlbum = release?.title || album || '';
      const dateStr = r['first-release-date'] || release?.date || '';
      const year = dateStr.length >= 4 ? Number.parseInt(dateStr.slice(0, 4), 10) || undefined : undefined;
      const recDurSec = typeof r.length === 'number' ? Math.round(r.length / 1000) : undefined;

      let score = r.score ?? 0;
      if (normalizeCmp(r.title!) === expectedTitleNorm) score += 8;
      if (normalizeCmp(creditArtist) === expectedArtistNorm) score += 8;
      if (expectedAlbumNorm && normalizeCmp(recAlbum) === expectedAlbumNorm) score += 6;
      if (recDurSec && durationSec) {
        const diff = Math.abs(recDurSec - durationSec);
        if (diff <= 2) score += 8;
        else if (diff <= 5) score += 4;
        else if (diff >= 30) score -= 12;
      }

      return {
        recordingId: r.id,
        releaseId: release?.id,
        title: r.title!,
        artist: creditArtist,
        album: recAlbum,
        year,
        durationSec: recDurSec,
        score: Math.max(0, Math.min(100, score)),
      };
    })
    .sort((a, b) => b.score - a.score);
}

/**
 * Fetches high-resolution artist/album artwork using iTunes Search API (via direct or
 * Cloudflare Pages proxy) with IndexedDB caching.
 */
export async function fetchArtistImageUrl(artistName: string): Promise<string | null> {
  const key = artistName.trim().toLowerCase();
  if (!key || key === 'unknown artist') return null;

  const cached = await db.artistArt.get(key);
  if (cached && Date.now() - cached.fetchedAt < 1000 * 60 * 60 * 24 * 14) {
    return cached.imageUrl;
  }

  const target = `https://itunes.apple.com/search?term=${encodeURIComponent(artistName)}&entity=song&limit=1`;
  let json: { results?: Array<{ artworkUrl100?: string }> } | null = null;

  try {
    const res = await fetch(target);
    if (res.ok) json = (await res.json()) as { results?: Array<{ artworkUrl100?: string }> };
  } catch {
    try {
      const proxied = await fetch(`/api/proxy?mode=meta&url=${encodeURIComponent(target)}`);
      if (proxied.ok) json = (await proxied.json()) as { results?: Array<{ artworkUrl100?: string }> };
    } catch {
      return null;
    }
  }

  const art100 = json?.results?.[0]?.artworkUrl100;
  if (!art100) return null;

  const highRes = art100.replace('100x100bb', '600x600bb');
  await db.artistArt.put({
    artistKey: key,
    artistName,
    imageUrl: highRes,
    fetchedAt: Date.now(),
  });
  return highRes;
}
