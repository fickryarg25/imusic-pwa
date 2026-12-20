import { describe, expect, it } from 'vitest';
import { clampEqGain, replayGainDbToLinear } from '../src/audio/EqualizerGraph';
import { generateSmartPlaylist, parsePlaylistIntent } from '../src/nlp/playlistIntentEngine';
import { mapAudiusTrack } from '../src/services/audiusApi';
import { validateBackupPayload } from '../src/services/backupService';
import { buildJellyfinAuthHeader } from '../src/services/jellyfinApi';
import {
  findActiveLyricIndex,
  parseLrcLyrics,
  parseTtmlLyrics,
  romanizeText,
} from '../src/services/lrcLibApi';
import { buildSubsonicAuthParams, buildSubsonicUrl, computeBlobSha256 } from '../src/services/navidromeApi';
import { isIosSafariPlayableRadio, mapRadioStationToTrack } from '../src/services/radioPodcastApi';
import { resolveR2MediaUrl } from '../src/services/r2CloudApi';
import {
  extractYouTubeVideoId,
  mapYouTubeItemToTrack,
  parseIso8601Duration,
  parseYouTubeArtistTitle,
} from '../src/services/youtubeApi';
import { formatAudioBadge, formatDuration } from '../src/utils/format';
import type { Track } from '../src/types/music';

describe('Lyrics Parser & Romanizer', () => {
  it('parses synced LRC timestamps including multi-timestamp lines', () => {
    const lrc = `[00:12.50]First line\n[00:18.00][01:02.25]Chorus line\n[00:25.100]Third line`;
    const parsed = parseLrcLyrics(lrc);
    expect(parsed).toHaveLength(4);
    expect(parsed[0].timeSec).toBeCloseTo(12.5, 2);
    expect(parsed[1].text).toBe('Chorus line');
    expect(parsed[2].timeSec).toBeCloseTo(25.1, 2);
    expect(parsed[3].timeSec).toBeCloseTo(62.25, 2);
    expect(findActiveLyricIndex(parsed, 19.0, 0)).toBe(1);
    expect(findActiveLyricIndex(parsed, 19.0, -2000)).toBe(0);
  });

  it('parses TTML XML timed lyrics', () => {
    const ttml = `<tt><body><div><p begin="00:05.50">Hello &amp; welcome</p><p begin="12.2s">Second verse</p></div></body></tt>`;
    const parsed = parseTtmlLyrics(ttml);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].text).toBe('Hello & welcome');
    expect(parsed[0].timeSec).toBeCloseTo(5.5, 2);
    expect(parsed[1].timeSec).toBeCloseTo(12.2, 2);
  });

  it('romanizes Japanese kana, Korean Hangul, and Cyrillic while skipping plain Latin', () => {
    expect(romanizeText('Hello world')).toBeUndefined();
    expect(romanizeText('ありがとう')).toBe('arigatou');
    expect(romanizeText('사랑')).toBe('sarang');
    expect(romanizeText('привет')).toBe('privet');
  });
});

describe('Offline NLP Smart Playlist Engine', () => {
  const sampleLibrary: Track[] = [
    {
      id: '1',
      source: 'audius',
      title: 'Midnight Rain',
      artist: 'Nujabes Vibes',
      album: 'Late Hours',
      genre: 'Lo-Fi',
      year: 2022,
      durationSec: 215,
      bpm: 80,
      addedAt: 1,
    },
    {
      id: '2',
      source: 'audius',
      title: 'Gym Beast Mode',
      artist: 'Electro Rush',
      album: 'Pump 90s',
      genre: 'Electronic',
      year: 1998,
      durationSec: 180,
      bpm: 136,
      isFavorite: true,
      addedAt: 2,
    },
    {
      id: '3',
      source: 'local',
      title: 'Heartbreak Acoustic',
      artist: 'Indie Folk',
      album: 'Rainy Days',
      genre: 'Acoustic',
      year: 2021,
      durationSec: 240,
      bpm: 74,
      addedAt: 3,
    },
  ];

  it('extracts mood, decade, and BPM slots from natural language', () => {
    const intent = parsePlaylistIntent('energetic 90s workout electronic @135bpm');
    expect(intent.decadeStart).toBe(1990);
    expect(intent.targetBpm).toBe(135);
    expect(intent.moods.some((m) => m.id === 'workout')).toBe(true);
    expect(intent.genres).toContain('electronic');
  });

  it('ranks workout tracks first for gym/olahraga prompts', () => {
    const res = generateSmartPlaylist('lagu semangat olahraga @135bpm', sampleLibrary, 3);
    expect(res.tracks[0].id).toBe('2');
  });

  it('ranks chill lo-fi tracks first for late night chill prompts', () => {
    const res = generateSmartPlaylist('chill late night lofi', sampleLibrary, 3);
    expect(res.tracks[0].id).toBe('1');
  });
});

describe('Audio DSP, ReplayGain & Format Badges', () => {
  it('clamps EQ gains safely within -12 to +12 dB', () => {
    expect(clampEqGain(25)).toBe(12);
    expect(clampEqGain(-20)).toBe(-12);
    expect(clampEqGain(3.46)).toBe(3.5);
  });

  it('converts ReplayGain dB into safe linear gain', () => {
    expect(replayGainDbToLinear(undefined)).toBe(1);
    expect(replayGainDbToLinear(-6)).toBeCloseTo(0.501, 2);
    expect(replayGainDbToLinear(0)).toBeCloseTo(1, 2);
    expect(replayGainDbToLinear(20, 0, 1.8)).toBe(1.8);
  });

  it('formats Apple Music Lossless / Hi-Res / LIVE badges accurately', () => {
    expect(formatAudioBadge({ codec: 'FLAC', bitDepth: 24, sampleRateHz: 96000, lossless: true, hiRes: true }).label).toBe('Hi-Res Lossless');
    expect(formatAudioBadge({ codec: 'ALAC', bitDepth: 16, sampleRateHz: 44100, lossless: true, hiRes: false }).label).toBe('Lossless');
    expect(formatAudioBadge(undefined, true).label).toBe('LIVE');
    expect(formatDuration(3725)).toBe('1:02:05');
  });
});

describe('Cloud & Streaming API Helpers', () => {
  it('generates valid Subsonic MD5 token auth and encoded password fallback', () => {
    const tokenAuth = buildSubsonicAuthParams('secret', 'token', 'abc123');
    expect(tokenAuth.s).toBe('abc123');
    expect(tokenAuth.t).toMatch(/^[a-f0-9]{32}$/);

    const passAuth = buildSubsonicAuthParams('hi', 'password');
    expect(passAuth.p).toBe('enc:6869');

    const url = buildSubsonicUrl(
      { serverUrl: 'https://music.example.com/', username: 'alice', secret: 'secret', authMethod: 'token' },
      'ping',
      {},
      'abc123'
    );
    expect(url).toContain('https://music.example.com/rest/ping.view?');
    expect(url).toContain('v=1.16.1');
    expect(url).toContain('f=json');
  });

  it('builds Jellyfin MediaBrowser authorization header', () => {
    const header = buildJellyfinAuthHeader('tok-999');
    expect(header).toContain('Client="iMusic"');
    expect(header).toContain('Token="tok-999"');
  });

  it('filters Radio Browser stations to HTTPS Safari-playable codecs only', () => {
    expect(
      isIosSafariPlayableRadio({
        stationuuid: '1',
        name: 'Prambors',
        url_resolved: 'https://stream.example.com/live.aac',
        codec: 'AAC',
      })
    ).toBe(true);
    expect(
      isIosSafariPlayableRadio({
        stationuuid: '2',
        name: 'HttpOnly',
        url_resolved: 'http://stream.example.com/live.mp3',
        codec: 'MP3',
      })
    ).toBe(false);
    expect(
      isIosSafariPlayableRadio({
        stationuuid: '3',
        name: 'OggStream',
        url_resolved: 'https://stream.example.com/live.ogg',
        codec: 'OGG',
      })
    ).toBe(false);

    const mapped = mapRadioStationToTrack({
      stationuuid: 'id-1',
      name: 'Jakarta Lo-Fi',
      url_resolved: 'https://stream.example.com/lofi.mp3',
      country: 'Indonesia',
      tags: 'lofi,chill',
      codec: 'MP3',
      bitrate: 192,
    });
    expect(mapped.isLive).toBe(true);
    expect(mapped.id).toBe('radio:id-1');
  });

  it('maps Audius track payloads into playable iMusic tracks', () => {
    const track = mapAudiusTrack({
      id: 'trk42',
      title: 'Sunset Drive',
      duration: 210,
      genre: 'Electronic',
      user: { name: 'Neon Pulse', handle: 'neonpulse' },
    });
    expect(track.id).toBe('audius:trk42');
    expect(track.streamUrl).toContain('/v1/tracks/trk42/stream');
  });

  it('validates iMusic JSON backup payloads and rejects unknown files', () => {
    expect(() => validateBackupPayload({ app: 'OtherApp' })).toThrow();
    const ok = validateBackupPayload({ app: 'iMusic', version: 1, tracks: [], playlists: [] });
    expect(ok.app).toBe('iMusic');
    expect(ok.version).toBe(1);
  });
});

describe('Official YouTube Mode & R2 Helpers', () => {
  it('extracts video IDs from YouTube, YouTube Music, Shorts, and youtu.be URLs', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://music.youtube.com/watch?v=abcDEF123_-&si=xyz')).toBe('abcDEF123_-');
    expect(extractYouTubeVideoId('https://youtu.be/1234567890a?t=30')).toBe('1234567890a');
    expect(extractYouTubeVideoId('https://youtube.com/shorts/abcdefghijk')).toBe('abcdefghijk');
    expect(extractYouTubeVideoId('not-a-valid-link')).toBeNull();
  });

  it('parses ISO-8601 durations and cleans artist/title for LRCLIB lyrics matching', () => {
    expect(parseIso8601Duration('PT3M42S')).toBe(222);
    expect(parseIso8601Duration('PT1H2M5S')).toBe(3725);
    expect(parseIso8601Duration('PT50S')).toBe(50);

    const split = parseYouTubeArtistTitle(
      'Tulus - Hati-Hati di Jalan (Official Music Video)',
      'Tulus - Topic'
    );
    expect(split.artist).toBe('Tulus');
    expect(split.title).toBe('Hati-Hati di Jalan');

    const topicOnly = parseYouTubeArtistTitle('Monokrom (Official Audio)', 'Tulus - Topic');
    expect(topicOnly.artist).toBe('Tulus');
    expect(topicOnly.title).toBe('Monokrom');
  });

  it('maps YouTube video API payloads and resolves Worker R2 media URLs', () => {
    const track = mapYouTubeItemToTrack({
      id: 'dQw4w9WgXcQ',
      snippet: {
        title: 'Anuv Jain - Husn (Official Video)',
        channelTitle: 'Anuv Jain',
        publishedAt: '2023-12-01T00:00:00Z',
      },
      contentDetails: { duration: 'PT3M37S' },
    });
    expect(track?.id).toBe('youtube:dQw4w9WgXcQ');
    expect(track?.artist).toBe('Anuv Jain');
    expect(track?.title).toBe('Husn');
    expect(track?.durationSec).toBe(217);
    expect(formatAudioBadge(track?.format).label).toBe('YouTube · Screen-On');

    expect(resolveR2MediaUrl('audio/my song.flac', 'worker')).toBe('/api/cloud/media/audio/my%20song.flac');
    expect(resolveR2MediaUrl('audio/song.mp3', 'external', 'https://pub-123.r2.dev/catalog.json')).toBe(
      'https://pub-123.r2.dev/audio/song.mp3'
    );
  });

  it('computes deterministic SHA-256 hex digest for verified Navidrome uploads', async () => {
    const blob = new Blob(['iMusic-Lossless-Test']);
    const hex = await computeBlobSha256(blob);
    expect(hex).toMatch(/^[a-f0-9]{64}$/);
    expect(await computeBlobSha256(new Blob(['iMusic-Lossless-Test']))).toBe(hex);
  });
});
