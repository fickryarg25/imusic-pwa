import { parseBlob } from 'music-metadata';
import { db } from '../db/database';
import { saveMediaBlob } from '../db/opfsStorage';
import type { AudioFormatInfo, Track } from '../types/music';

/**
 * Local Hi-Res Audio Importer (FLAC, ALAC, WAV, AIFF, MP3, AAC/M4A).
 * Parses embedded tags, sample rate, bit depth, ReplayGain, BPM, embedded lyrics,
 * and cover art directly on the user's iPhone and persists binaries to OPFS.
 */

const LOSSLESS_CODECS = new Set(['FLAC', 'ALAC', 'WAV', 'PCM', 'AIFF', 'APPLE LOSSLESS']);

function inferCodec(fileName: string, container?: string, codec?: string): string {
  const combined = `${codec || ''} ${container || ''}`.toUpperCase();
  if (combined.includes('FLAC')) return 'FLAC';
  if (combined.includes('ALAC') || combined.includes('APPLE LOSSLESS')) return 'ALAC';
  if (combined.includes('PCM') || combined.includes('WAVE') || fileName.toLowerCase().endsWith('.wav')) return 'WAV';
  if (combined.includes('AIFF') || fileName.toLowerCase().endsWith('.aif')) return 'AIFF';
  if (combined.includes('AAC') || combined.includes('MPEG-4') || fileName.toLowerCase().endsWith('.m4a')) return 'AAC';
  if (combined.includes('MPEG') || fileName.toLowerCase().endsWith('.mp3')) return 'MP3';
  return (codec || fileName.split('.').pop() || 'AUDIO').toUpperCase();
}

function cleanFileNameTitle(fileName: string): string {
  return fileName
    .replace(/\.[^/.]+$/, '')
    .replace(/^\d{1,3}\s*[-._]\s*/, '')
    .trim();
}

function parseReplayGainDb(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'object' && val !== null && 'dB' in val) {
    const dbVal = (val as { dB?: number }).dB;
    if (typeof dbVal === 'number' && Number.isFinite(dbVal)) return dbVal;
  }
  if (typeof val === 'string') {
    const parsed = Number.parseFloat(val.replace(/dB/i, '').trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

export async function importLocalAudioFiles(
  files: FileList | File[],
  onProgress?: (current: number, total: number, fileName: string) => void
): Promise<{ imported: Track[]; skipped: string[] }> {
  const list = Array.from(files);
  const imported: Track[] = [];
  const skipped: string[] = [];

  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    onProgress?.(i + 1, list.length, file.name);

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (['ogg', 'opus', 'ape', 'wma'].includes(ext)) {
      skipped.push(`${file.name} (${ext.toUpperCase()} is not natively supported by iOS Safari)`);
      continue;
    }

    try {
      const id = `local:${crypto.randomUUID()}`;
      let title = cleanFileNameTitle(file.name);
      let artist = 'Unknown Artist';
      let album = 'Local Library';
      let albumArtist: string | undefined;
      let genre: string | undefined;
      let year: number | undefined;
      let trackNumber: number | undefined;
      let durationSec = 0;
      let bpm: number | undefined;
      let replayGainTrackDb: number | undefined;
      let replayGainAlbumDb: number | undefined;
      let embeddedLyrics: string | undefined;
      let artworkBlobKey: string | undefined;
      let format: AudioFormatInfo = {
        codec: inferCodec(file.name),
      };

      try {
        const meta = await parseBlob(file);
        const { common, format: fmt } = meta;

        if (common.title?.trim()) title = common.title.trim();
        if (common.artist?.trim()) artist = common.artist.trim();
        if (common.album?.trim()) album = common.album.trim();
        if (common.albumartist?.trim()) albumArtist = common.albumartist.trim();
        if (common.genre?.[0]) genre = common.genre[0];
        if (common.year) year = common.year;
        if (common.track?.no) trackNumber = common.track.no;
        if (common.bpm) bpm = common.bpm;
        if (fmt.duration && fmt.duration > 0) durationSec = fmt.duration;

        replayGainTrackDb = parseReplayGainDb(common.replaygain_track_gain);
        replayGainAlbumDb = parseReplayGainDb(common.replaygain_album_gain);

        // Extract embedded synced/plain lyrics if present
        if (common.lyrics && common.lyrics.length > 0) {
          const first = common.lyrics[0];
          if (typeof first === 'string') {
            embeddedLyrics = first;
          } else if (first && typeof first === 'object') {
            if (Array.isArray(first.syncText) && first.syncText.length > 0) {
              embeddedLyrics = first.syncText
                .map((s) => {
                  const sec = (s.timestamp ?? 0) / 1000;
                  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
                  const ss = (sec % 60).toFixed(2).padStart(5, '0');
                  return `[${mm}:${ss}]${s.text}`;
                })
                .join('\n');
            } else if (first.text) {
              embeddedLyrics = first.text;
            }
          }
        }

        // Save embedded album art to OPFS/IDB
        const pic = common.picture?.[0];
        if (pic && pic.data?.length) {
          const picBytes = new Uint8Array(pic.data);
          const artBlob = new Blob([picBytes], { type: pic.format || 'image/jpeg' });
          artworkBlobKey = await saveMediaBlob(`art_${id}`, artBlob);
        }

        const resolvedCodec = inferCodec(file.name, fmt.container, fmt.codec);
        const isLossless = Boolean(fmt.lossless) || LOSSLESS_CODECS.has(resolvedCodec);
        const sampleRateHz = fmt.sampleRate;
        const bitDepth = fmt.bitsPerSample;
        const hiRes =
          isLossless && ((bitDepth !== undefined && bitDepth >= 24) || (sampleRateHz !== undefined && sampleRateHz > 48000));

        format = {
          codec: resolvedCodec,
          bitrateKbps: fmt.bitrate ? Math.round(fmt.bitrate / 1000) : undefined,
          sampleRateHz,
          bitDepth,
          lossless: isLossless,
          hiRes,
          channels: fmt.numberOfChannels,
        };
      } catch {
        // Fallback: keep basic file metadata if tag parser fails
      }

      const opfsFileKey = await saveMediaBlob(`audio_${id}`, file);

      const track: Track = {
        id,
        source: 'local',
        title,
        artist,
        album,
        albumArtist,
        genre,
        year,
        trackNumber,
        durationSec,
        artworkBlobKey,
        opfsFileKey,
        isLive: false,
        bpm,
        replayGainTrackDb,
        replayGainAlbumDb,
        embeddedLyrics,
        format,
        sourceMeta: {
          fileName: file.name,
          sizeBytes: String(file.size),
        },
        addedAt: Date.now(),
      };

      await db.tracks.put(track);
      imported.push(track);
    } catch {
      skipped.push(file.name);
    }
  }

  return { imported, skipped };
}
