import { db } from '../db/database';
import type { BackupPayload, EqualizerPreset } from '../types/music';

/**
 * Full JSON Backup & Restore for iMusic (mirrors PixelMusic's modular backup/restore).
 * Exports tracks metadata, playlists, favorites, bookmarks, play history, cached lyrics,
 * custom EQ presets, and app preferences.
 */

export async function exportIMusicBackup(
  customEqPresets: EqualizerPreset[],
  settings: Record<string, unknown>
): Promise<BackupPayload> {
  const [tracks, playlists, bookmarks, playEvents, lyrics] = await Promise.all([
    db.tracks.toArray(),
    db.playlists.toArray(),
    db.bookmarks.toArray(),
    db.playEvents.toArray(),
    db.lyrics.toArray(),
  ]);

  return {
    version: 1,
    app: 'iMusic',
    exportedAt: Date.now(),
    tracks,
    playlists,
    bookmarks,
    playEvents,
    lyrics,
    customEqPresets,
    settings,
  };
}

export function validateBackupPayload(raw: unknown): BackupPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Backup file is not valid JSON.');
  }
  const obj = raw as Partial<BackupPayload>;
  if (obj.app !== 'iMusic' || typeof obj.version !== 'number') {
    throw new Error('File is not a recognized iMusic backup.');
  }
  return {
    version: obj.version,
    app: 'iMusic',
    exportedAt: obj.exportedAt ?? Date.now(),
    tracks: Array.isArray(obj.tracks) ? obj.tracks : [],
    playlists: Array.isArray(obj.playlists) ? obj.playlists : [],
    bookmarks: Array.isArray(obj.bookmarks) ? obj.bookmarks : [],
    playEvents: Array.isArray(obj.playEvents) ? obj.playEvents : [],
    lyrics: Array.isArray(obj.lyrics) ? obj.lyrics : [],
    customEqPresets: Array.isArray(obj.customEqPresets) ? obj.customEqPresets : [],
    settings: obj.settings && typeof obj.settings === 'object' ? obj.settings : {},
  };
}

export async function importIMusicBackup(payload: BackupPayload): Promise<{
  tracksRestored: number;
  playlistsRestored: number;
  bookmarksRestored: number;
}> {
  await db.transaction(
    'rw',
    [db.tracks, db.playlists, db.bookmarks, db.playEvents, db.lyrics],
    async () => {
      if (payload.tracks.length > 0) await db.tracks.bulkPut(payload.tracks);
      if (payload.playlists.length > 0) await db.playlists.bulkPut(payload.playlists);
      if (payload.bookmarks.length > 0) await db.bookmarks.bulkPut(payload.bookmarks);
      if (payload.playEvents.length > 0) {
        const cleanEvents = payload.playEvents.map(({ id: _ignored, ...rest }) => rest);
        await db.playEvents.bulkAdd(cleanEvents);
      }
      if (payload.lyrics.length > 0) await db.lyrics.bulkPut(payload.lyrics);
    }
  );

  return {
    tracksRestored: payload.tracks.length,
    playlistsRestored: payload.playlists.length,
    bookmarksRestored: payload.bookmarks.length,
  };
}

export function triggerJsonDownload(payload: BackupPayload): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `imusic-backup-${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
