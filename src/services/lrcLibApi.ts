import { db } from '../db/database';
import type { LyricsRecord, SyncedLyricLine, Track } from '../types/music';

/**
 * LRCLIB Synchronized Lyrics Client + LRC / TTML Parser + Built-in Client-Side Romanizer.
 * Direct CORS support from https://lrclib.net (zero API keys, zero backend required).
 */

const LRCLIB_BASE = 'https://lrclib.net/api';

interface LrcLibResponse {
  id: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

// =========================================================================
// Lightweight Zero-Dependency Romanization (Japanese Kana, Korean Hangul, Cyrillic)
// =========================================================================

const KANA_DIGRAPHS: Record<string, string> = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo', しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho', にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo', みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo', ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo', びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
  キャ: 'kya', キュ: 'kyu', キョ: 'kyo', シャ: 'sha', シュ: 'shu', ショ: 'sho',
  チャ: 'cha', チュ: 'chu', チョ: 'cho', ニャ: 'nya', ニュ: 'nyu', ニョ: 'nyo',
  ヒャ: 'hya', ヒュ: 'hyu', ヒョ: 'hyo', ミャ: 'mya', ミュ: 'myu', ミョ: 'myo',
  リャ: 'rya', リュ: 'ryu', リョ: 'ryo', ギャ: 'gya', ギュ: 'gyu', ギョ: 'gyo',
  ジャ: 'ja', ジュ: 'ju', ジョ: 'jo', ビャ: 'bya', ビュ: 'byu', ビョ: 'byo',
  ピャ: 'pya', ピュ: 'pyu', ピョ: 'pyo',
};

const KANA_MAP: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'wo', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ア: 'a', イ: 'i', ウ: 'u', エ: 'e', オ: 'o',
  カ: 'ka', キ: 'ki', ク: 'ku', ケ: 'ke', コ: 'ko',
  サ: 'sa', シ: 'shi', ス: 'su', セ: 'se', ソ: 'so',
  タ: 'ta', チ: 'chi', ツ: 'tsu', テ: 'te', ト: 'to',
  ナ: 'na', ニ: 'ni', ヌ: 'nu', ネ: 'ne', ノ: 'no',
  ハ: 'ha', ヒ: 'hi', フ: 'fu', ヘ: 'he', ホ: 'ho',
  マ: 'ma', ミ: 'mi', ム: 'mu', メ: 'me', モ: 'mo',
  ヤ: 'ya', ユ: 'yu', ヨ: 'yo',
  ラ: 'ra', リ: 'ri', ル: 'ru', レ: 're', ロ: 'ro',
  ワ: 'wa', ヲ: 'wo', ン: 'n',
  ガ: 'ga', ギ: 'gi', グ: 'gu', ゲ: 'ge', ゴ: 'go',
  ザ: 'za', ジ: 'ji', ズ: 'zu', ゼ: 'ze', ゾ: 'zo',
  ダ: 'da', ヂ: 'ji', ヅ: 'zu', デ: 'de', ド: 'do',
  バ: 'ba', ビ: 'bi', ブ: 'bu', ベ: 'be', ボ: 'bo',
  パ: 'pa', ピ: 'pi', プ: 'pu', ペ: 'pe', ポ: 'po',
  ー: '-',
};

const HANGUL_INITIAL = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const HANGUL_MEDIAL = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
const HANGUL_FINAL = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'p', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];

const CYRILLIC_MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

export function romanizeText(text: string): string | undefined {
  // Only produce romanization if non-Latin scripts are detected
  if (!/[\u3040-\u30FF\uAC00-\uD7AF\u0400-\u04FF]/.test(text)) {
    return undefined;
  }

  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const code = ch.charCodeAt(0);

    // Hangul syllables
    if (code >= 0xac00 && code <= 0xd7a3) {
      const s = code - 0xac00;
      const ini = Math.floor(s / 588);
      const med = Math.floor((s % 588) / 28);
      const fin = s % 28;
      out += HANGUL_INITIAL[ini] + HANGUL_MEDIAL[med] + HANGUL_FINAL[fin];
      continue;
    }

    // Small tsu gemination
    if ((ch === 'っ' || ch === 'ッ') && i + 1 < text.length) {
      const next = KANA_DIGRAPHS[text.slice(i + 1, i + 3)] || KANA_MAP[text[i + 1]];
      if (next && next[0]) {
        out += next[0];
        continue;
      }
    }

    // Kana digraphs
    const pair = text.slice(i, i + 2);
    if (KANA_DIGRAPHS[pair]) {
      out += KANA_DIGRAPHS[pair];
      i++;
      continue;
    }

    if (KANA_MAP[ch]) {
      out += KANA_MAP[ch];
      continue;
    }

    // Cyrillic
    const lower = ch.toLowerCase();
    if (CYRILLIC_MAP[lower] !== undefined) {
      const mapped = CYRILLIC_MAP[lower];
      out += ch !== lower && mapped ? mapped[0].toUpperCase() + mapped.slice(1) : mapped;
      continue;
    }

    out += ch;
  }

  const cleaned = out.trim();
  return cleaned && cleaned !== text.trim() ? cleaned : undefined;
}

// =========================================================================
// LRC & TTML Parsers
// =========================================================================

const LRC_TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

export function parseLrcLyrics(raw: string): SyncedLyricLine[] {
  const lines: SyncedLyricLine[] = [];
  const rawLines = raw.split(/\r?\n/);

  for (const rawLine of rawLines) {
    const timestamps: number[] = [];
    LRC_TIMESTAMP_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = LRC_TIMESTAMP_RE.exec(rawLine)) !== null) {
      const min = Number.parseInt(match[1], 10);
      const sec = Number.parseInt(match[2], 10);
      const fracRaw = match[3] || '0';
      const frac = fracRaw.length === 3 ? Number.parseInt(fracRaw, 10) / 1000 : Number.parseInt(fracRaw, 10) / 100;
      timestamps.push(min * 60 + sec + frac);
    }

    if (timestamps.length === 0) continue;

    const text = rawLine.replace(LRC_TIMESTAMP_RE, '').trim();
    if (!text) continue;

    const romanized = romanizeText(text);
    for (const timeSec of timestamps) {
      lines.push({ timeSec, text, romanized });
    }
  }

  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

function parseTtmlTime(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.endsWith('s')) {
    const num = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(num) ? num : null;
  }
  const parts = trimmed.split(':').map(Number.parseFloat);
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] ?? null;
}

export function parseTtmlLyrics(xml: string): SyncedLyricLine[] {
  if (!xml.includes('<tt') && !xml.includes('<p')) return [];
  const lines: SyncedLyricLine[] = [];
  const pRegex = /<p\b[^>]*begin=["']([^"']+)["'][^>]*>([\s\S]*?)<\/p>/gi;
  let match: RegExpExecArray | null;
  while ((match = pRegex.exec(xml)) !== null) {
    const timeSec = parseTtmlTime(match[1]);
    if (timeSec === null) continue;
    const text = match[2]
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    lines.push({ timeSec, text, romanized: romanizeText(text) });
  }
  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

export function parseAnyLyricsText(raw: string): { syncedLines: SyncedLyricLine[]; plainLyrics?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { syncedLines: [] };

  if (trimmed.includes('<tt') || trimmed.includes('begin=')) {
    const ttml = parseTtmlLyrics(trimmed);
    if (ttml.length > 0) return { syncedLines: ttml };
  }

  const lrc = parseLrcLyrics(trimmed);
  if (lrc.length > 0) return { syncedLines: lrc };

  return { syncedLines: [], plainLyrics: trimmed };
}

export function findActiveLyricIndex(lines: SyncedLyricLine[], currentSec: number, offsetMs = 0): number {
  if (lines.length === 0) return -1;
  const adjusted = currentSec + offsetMs / 1000;
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].timeSec <= adjusted + 0.08) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

// =========================================================================
// LRCLIB Fetcher + Local Cache
// =========================================================================

function cleanTrackTitleForSearch(title: string): string {
  return title
    .replace(/\s*[\(\[](?:feat\.?|ft\.?|official|remastered|deluxe|bonus|explicit|live|radio edit|audio|lyric)[^\)\]]*[\)\]]/gi, '')
    .replace(/\s*-\s*(?:remastered|single version|radio edit|live).*$/i, '')
    .trim();
}

export async function fetchLyricsForTrack(track: Track, forceRefresh = false): Promise<LyricsRecord | null> {
  if (track.isLive) return null;

  if (!forceRefresh) {
    const cached = await db.lyrics.get(track.id);
    if (cached) return cached;
  }

  // 1. Check embedded lyrics in local file tags first
  if (track.embeddedLyrics && !forceRefresh) {
    const parsed = parseAnyLyricsText(track.embeddedLyrics);
    if (parsed.syncedLines.length > 0 || parsed.plainLyrics) {
      const record: LyricsRecord = {
        trackId: track.id,
        title: track.title,
        artist: track.artist,
        syncedLines: parsed.syncedLines,
        plainLyrics: parsed.plainLyrics,
        source: 'embedded',
        offsetMs: 0,
        fetchedAt: Date.now(),
      };
      await db.lyrics.put(record);
      return record;
    }
  }

  const cleanTitle = cleanTrackTitleForSearch(track.title);
  const cleanArtist = track.artist.split(/[,&]|feat\.?|ft\.?/i)[0].trim();

  // 2. Exact LRCLIB /api/get lookup
  try {
    const getUrl = new URL(`${LRCLIB_BASE}/get`);
    getUrl.searchParams.set('track_name', cleanTitle);
    getUrl.searchParams.set('artist_name', cleanArtist);
    if (track.album && !track.album.includes('Audius')) {
      getUrl.searchParams.set('album_name', track.album);
    }
    if (track.durationSec > 10) {
      getUrl.searchParams.set('duration', String(Math.round(track.durationSec)));
    }

    const res = await fetch(getUrl.toString());
    if (res.ok) {
      const data = (await res.json()) as LrcLibResponse;
      const built = buildRecordFromLrcLib(track, data);
      if (built) {
        await db.lyrics.put(built);
        return built;
      }
    }
  } catch {
    // Fall through to flexible search
  }

  // 3. Flexible LRCLIB /api/search lookup with duration-aware scoring
  try {
    const searchUrl = new URL(`${LRCLIB_BASE}/search`);
    searchUrl.searchParams.set('track_name', cleanTitle);
    searchUrl.searchParams.set('artist_name', cleanArtist);

    const res = await fetch(searchUrl.toString());
    if (res.ok) {
      const candidates = (await res.json()) as LrcLibResponse[];
      const best = pickBestCandidate(candidates, track.durationSec);
      if (best) {
        const built = buildRecordFromLrcLib(track, best);
        if (built) {
          await db.lyrics.put(built);
          return built;
        }
      }
    }
  } catch {
    // Offline or network error
  }

  return null;
}

function pickBestCandidate(candidates: LrcLibResponse[], expectedDurationSec: number): LrcLibResponse | null {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const scored = candidates
    .filter((c) => c.syncedLyrics || c.plainLyrics)
    .map((c) => {
      let score = c.syncedLyrics ? 50 : 10;
      if (expectedDurationSec > 0 && typeof c.duration === 'number') {
        const delta = Math.abs(c.duration - expectedDurationSec);
        if (delta <= 3) score += 30;
        else if (delta <= 8) score += 15;
        else if (delta >= 30) score -= 25;
      }
      return { c, score };
    })
    .sort((a, b) => b.score - a.score);

  return scored[0]?.c ?? null;
}

function buildRecordFromLrcLib(track: Track, data: LrcLibResponse): LyricsRecord | null {
  const syncedLines = data.syncedLyrics ? parseLrcLyrics(data.syncedLyrics) : [];
  const plainLyrics = data.plainLyrics?.trim() || undefined;
  if (syncedLines.length === 0 && !plainLyrics) return null;

  return {
    trackId: track.id,
    title: track.title,
    artist: track.artist,
    syncedLines,
    plainLyrics,
    source: 'lrclib',
    offsetMs: 0,
    fetchedAt: Date.now(),
  };
}

export async function updateLyricsOffset(trackId: string, offsetMs: number): Promise<void> {
  await db.lyrics.update(trackId, { offsetMs });
}
