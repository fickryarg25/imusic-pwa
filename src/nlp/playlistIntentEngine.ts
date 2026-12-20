import type { Track } from '../types/music';

/**
 * Offline NLP Smart Playlist Curator (TypeScript port of PixelMusic's PlaylistIntentEngine).
 *
 * Zero LLM API cost & 100% offline: turns natural-language prompts like
 * "chill late night jazz", "energetic 90s workout rock @130bpm", or "sad acoustic songs"
 * into ranked playlists using rule-based slot filling, mood profiles, genre super-families,
 * decade extraction, BPM Gaussian affinity, and TF-IDF term rarity weighting.
 */

interface MoodDefinition {
  id: string;
  label: string;
  triggers: string[];
  preferredGenres: string[];
  targetBpm: number;
  minEnergy: number; // 0..100
  maxEnergy: number;
  bonus: number;
  preferLonger?: boolean;
  preferFavorites?: boolean;
}

const MOOD_PROFILES: MoodDefinition[] = [
  {
    id: 'chill',
    label: 'Chill & Relax',
    triggers: ['chill', 'relax', 'calm', 'santai', 'mellow', 'unwind', 'ambient', 'downtempo', 'lofi', 'lo-fi', 'soft', 'cozy', 'peaceful'],
    preferredGenres: ['lo-fi', 'lofi', 'ambient', 'chill', 'jazz', 'acoustic', 'indie', 'r&b', 'soul'],
    targetBpm: 82,
    minEnergy: 10,
    maxEnergy: 58,
    bonus: 28,
    preferLonger: true,
  },
  {
    id: 'night',
    label: 'Late Night',
    triggers: ['night', 'midnight', 'malam', 'late', 'drive', 'neon', 'afterhours', 'nocturnal', 'sleep', 'tidur', 'insomnia'],
    preferredGenres: ['r&b', 'soul', 'lo-fi', 'lofi', 'electronic', 'synthwave', 'jazz', 'ambient', 'indie'],
    targetBpm: 90,
    minEnergy: 12,
    maxEnergy: 64,
    bonus: 26,
  },
  {
    id: 'workout',
    label: 'Workout & Gym',
    triggers: ['workout', 'gym', 'run', 'running', 'lift', 'cardio', 'olahraga', 'lari', 'pump', 'beast', 'hype', 'energetic', 'semangat', 'fast'],
    preferredGenres: ['hip-hop', 'rap', 'electronic', 'house', 'edm', 'rock', 'metal', 'drum & bass', 'pop'],
    targetBpm: 134,
    minEnergy: 62,
    maxEnergy: 100,
    bonus: 30,
    preferFavorites: true,
  },
  {
    id: 'focus',
    label: 'Deep Focus & Study',
    triggers: ['focus', 'study', 'work', 'coding', 'belajar', 'kerja', 'instrumental', 'deep', 'concentration', 'reading'],
    preferredGenres: ['lo-fi', 'lofi', 'ambient', 'classical', 'soundtrack', 'jazz', 'electronic', 'instrumental'],
    targetBpm: 88,
    minEnergy: 15,
    maxEnergy: 56,
    bonus: 28,
    preferLonger: true,
  },
  {
    id: 'party',
    label: 'Party & Dance',
    triggers: ['party', 'dance', 'club', 'disco', 'festival', 'groove', 'funk', 'upbeat', 'happy', 'ceria', 'summer'],
    preferredGenres: ['house', 'electronic', 'pop', 'dance', 'disco', 'hip-hop', 'funk', 'r&b'],
    targetBpm: 124,
    minEnergy: 60,
    maxEnergy: 100,
    bonus: 28,
  },
  {
    id: 'sad',
    label: 'Melancholy & Heartbreak',
    triggers: ['sad', 'galau', 'sedih', 'heartbreak', 'melancholy', 'cry', 'lonely', 'rain', 'hujan', 'nostalgia', 'slow', 'ballad'],
    preferredGenres: ['acoustic', 'indie', 'alternative', 'pop', 'r&b', 'soul', 'piano', 'singer-songwriter'],
    targetBpm: 76,
    minEnergy: 5,
    maxEnergy: 52,
    bonus: 28,
  },
  {
    id: 'romantic',
    label: 'Romantic & Love',
    triggers: ['love', 'romantic', 'cinta', 'date', 'romance', 'sweet', 'warm', 'intimate'],
    preferredGenres: ['r&b', 'soul', 'pop', 'jazz', 'acoustic', 'indie'],
    targetBpm: 88,
    minEnergy: 20,
    maxEnergy: 65,
    bonus: 24,
  },
  {
    id: 'roadtrip',
    label: 'Road Trip',
    triggers: ['road', 'roadtrip', 'trip', 'travel', 'highway', 'jalan', 'commute', 'cruising'],
    preferredGenres: ['rock', 'pop', 'indie', 'alternative', 'classic rock', 'hip-hop', 'electronic'],
    targetBpm: 112,
    minEnergy: 42,
    maxEnergy: 88,
    bonus: 24,
    preferFavorites: true,
  },
];

const GENRE_FAMILIES: Record<string, { family: string; energy: number }> = {
  rock: { family: 'rock', energy: 78 },
  alternative: { family: 'rock', energy: 66 },
  indie: { family: 'rock', energy: 56 },
  metal: { family: 'rock', energy: 94 },
  punk: { family: 'rock', energy: 88 },
  pop: { family: 'pop', energy: 68 },
  'k-pop': { family: 'pop', energy: 76 },
  'j-pop': { family: 'pop', energy: 74 },
  electronic: { family: 'electronic', energy: 78 },
  house: { family: 'electronic', energy: 82 },
  techno: { family: 'electronic', energy: 88 },
  edm: { family: 'electronic', energy: 90 },
  ambient: { family: 'ambient', energy: 22 },
  lofi: { family: 'ambient', energy: 30 },
  'lo-fi': { family: 'ambient', energy: 30 },
  chill: { family: 'ambient', energy: 32 },
  'hip-hop': { family: 'hiphop', energy: 76 },
  rap: { family: 'hiphop', energy: 78 },
  trap: { family: 'hiphop', energy: 80 },
  'r&b': { family: 'soul', energy: 48 },
  soul: { family: 'soul', energy: 46 },
  funk: { family: 'soul', energy: 74 },
  jazz: { family: 'jazz', energy: 40 },
  blues: { family: 'jazz', energy: 42 },
  acoustic: { family: 'acoustic', energy: 34 },
  folk: { family: 'acoustic', energy: 38 },
  classical: { family: 'classical', energy: 28 },
  soundtrack: { family: 'classical', energy: 44 },
};

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'to', 'for', 'of', 'in', 'on', 'with', 'and', 'or', 'my', 'me',
  'some', 'songs', 'song', 'tracks', 'track', 'music', 'playlist', 'mix', 'vibes', 'vibe',
  'lagu', 'musik', 'yang', 'buat', 'untuk', 'dan', 'di', 'ke',
]);

export interface ParsedPlaylistIntent {
  rawQuery: string;
  moods: MoodDefinition[];
  genres: string[];
  decadeStart?: number; // e.g., 1990 for "90s"
  targetBpm?: number;
  favoritesOnly: boolean;
  keywords: string[];
}

export function normalizeNlpText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9@&\-/\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parsePlaylistIntent(query: string): ParsedPlaylistIntent {
  const norm = normalizeNlpText(query);
  const tokens = norm.split(' ').filter(Boolean);

  // Extract decade ("80s", "90s", "2000s", "2010s", "2020s")
  let decadeStart: number | undefined;
  const decadeMatch = norm.match(/\b(19[5-9]0|20[0-2]0|[5-9]0)s\b/);
  if (decadeMatch) {
    const raw = Number.parseInt(decadeMatch[1], 10);
    decadeStart = raw < 100 ? 1900 + raw : raw;
  }

  // Extract explicit BPM ("@120bpm", "120 bpm")
  let targetBpm: number | undefined;
  const bpmMatch = norm.match(/@?(\d{2,3})\s*bpm\b/);
  if (bpmMatch) {
    const val = Number.parseInt(bpmMatch[1], 10);
    if (val >= 45 && val <= 220) targetBpm = val;
  }

  const favoritesOnly = /\b(favorite|favorites|liked|favorit|loved)\b/.test(norm);

  // Match mood profiles
  const moods = MOOD_PROFILES.filter((m) =>
    m.triggers.some((trig) => norm.includes(trig))
  );

  // Match explicit genres
  const genres = Object.keys(GENRE_FAMILIES).filter((g) => norm.includes(g));

  const keywords = tokens.filter(
    (t) =>
      t.length >= 2 &&
      !STOP_WORDS.has(t) &&
      !/^@?\d{2,3}bpm$/.test(t) &&
      !/^(19|20)?[0-9]0s$/.test(t)
  );

  return {
    rawQuery: query,
    moods,
    genres,
    decadeStart,
    targetBpm,
    favoritesOnly,
    keywords,
  };
}

function inferTrackEnergy(track: Track): number {
  const g = normalizeNlpText(track.genre || '');
  for (const [key, info] of Object.entries(GENRE_FAMILIES)) {
    if (g.includes(key)) return info.energy;
  }
  if (track.bpm) {
    return Math.max(10, Math.min(100, ((track.bpm - 60) / 100) * 100));
  }
  return 55;
}

export interface SmartPlaylistResult {
  intent: ParsedPlaylistIntent;
  suggestedTitle: string;
  tracks: Track[];
}

export function generateSmartPlaylist(
  query: string,
  library: Track[],
  maxTracks = 25
): SmartPlaylistResult {
  const intent = parsePlaylistIntent(query);
  const candidates = library.filter((t) => !t.isLive);

  if (candidates.length === 0) {
    return {
      intent,
      suggestedTitle: query.trim() || 'Smart Mix',
      tracks: [],
    };
  }

  // Compute document frequency for TF-IDF rarity weights across the library
  const docFreq = new Map<string, number>();
  const trackTokens = new Map<string, Set<string>>();

  for (const track of candidates) {
    const combined = normalizeNlpText(`${track.title} ${track.artist} ${track.album} ${track.genre || ''}`);
    const set = new Set(combined.split(' ').filter((w) => w.length >= 2));
    trackTokens.set(track.id, set);
    for (const tok of set) {
      docFreq.set(tok, (docFreq.get(tok) || 0) + 1);
    }
  }

  const totalDocs = candidates.length;
  const termWeight = (term: string) => {
    const df = docFreq.get(term) || 1;
    return Math.min(1, Math.log((totalDocs + 1) / (df + 0.5)) / Math.log(totalDocs + 2) + 0.25);
  };

  const scored = candidates.map((track) => {
    let score = 0;
    const titleNorm = normalizeNlpText(track.title);
    const artistNorm = normalizeNlpText(track.artist);
    const albumNorm = normalizeNlpText(track.album);
    const genreNorm = normalizeNlpText(track.genre || '');
    const energy = inferTrackEnergy(track);

    if (intent.favoritesOnly) {
      score += track.isFavorite ? 35 : -30;
    }

    // Decade bonus
    if (intent.decadeStart && track.year) {
      if (track.year >= intent.decadeStart && track.year < intent.decadeStart + 10) {
        score += 25;
      } else {
        score -= 8;
      }
    }

    // Explicit genre & super-family match
    for (const g of intent.genres) {
      if (genreNorm.includes(g)) {
        score += 30;
      } else {
        const targetFam = GENRE_FAMILIES[g]?.family;
        const trackFam = Object.entries(GENRE_FAMILIES).find(([k]) => genreNorm.includes(k))?.[1]?.family;
        if (targetFam && trackFam && targetFam === trackFam) {
          score += 18;
        }
      }
    }

    // Mood scoring (capped at 42 so multi-mood prompts don't swamp exact matches)
    let moodSum = 0;
    for (const mood of intent.moods) {
      if (mood.preferredGenres.some((pg) => genreNorm.includes(pg))) {
        moodSum += mood.bonus;
      }
      if (energy >= mood.minEnergy && energy <= mood.maxEnergy) {
        moodSum += 10;
      } else {
        moodSum -= 14;
      }
      if (mood.preferLonger && track.durationSec >= 200) moodSum += 3;
      if (mood.preferFavorites && (track.isFavorite || (track.playCount ?? 0) >= 3)) moodSum += 5;
    }
    score += Math.max(-25, Math.min(42, moodSum));

    // BPM affinity (explicit BPM or primary mood BPM)
    const targetBpm = intent.targetBpm ?? intent.moods[0]?.targetBpm;
    if (targetBpm && track.bpm) {
      const delta = Math.abs(track.bpm - targetBpm);
      if (delta >= 45) {
        score -= 20;
      } else {
        score += 30 * Math.exp(-(delta * delta) / (2 * 18 * 18));
      }
    }

    // TF-IDF keyword matching across artist, title, album
    for (const kw of intent.keywords) {
      const w = termWeight(kw);
      if (artistNorm === kw || artistNorm.includes(kw)) score += (artistNorm === kw ? 40 : 16) * w;
      if (titleNorm.includes(kw)) score += 12 * w;
      if (albumNorm.includes(kw)) score += 6 * w;
    }

    // Mild engagement boost for familiar tracks
    if (track.isFavorite) score += 4;
    if ((track.playCount ?? 0) > 0) score += Math.min(4, Math.log2((track.playCount ?? 0) + 1));

    return { track, score };
  });

  scored.sort((a, b) => b.score - a.score);

  const positive = scored.filter((s) => s.score > 2);
  const chosen = (positive.length >= 4 ? positive : scored).slice(0, maxTracks).map((s) => s.track);

  const suggestedTitle =
    intent.moods[0]?.label ||
    (intent.decadeStart ? `${intent.decadeStart}s Mix` : null) ||
    (intent.genres[0] ? `${intent.genres[0].toUpperCase()} Mix` : null) ||
    query
      .trim()
      .split(/\s+/)
      .slice(0, 4)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ') ||
    'Smart Mix';

  return {
    intent,
    suggestedTitle,
    tracks: chosen,
  };
}
