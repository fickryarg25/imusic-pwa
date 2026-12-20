import { db } from './database';

/**
 * Offline Binary Storage (OPFS primary with transparent IndexedDB fallback).
 * Stores imported local FLAC/ALAC/MP3 files, offline cached cloud streams,
 * and extracted cover art blobs cleanly across iOS Safari & desktop browsers.
 */

const OPFS_DIR = 'imusic-media';
const objectUrlCache = new Map<string, string>();

function sanitizeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function getOpfsDir(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
      return null;
    }
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_DIR, { create: true });
  } catch {
    return null;
  }
}

export async function saveMediaBlob(key: string, blob: Blob): Promise<string> {
  const safeKey = sanitizeKey(key);
  const dir = await getOpfsDir();

  if (dir) {
    try {
      const handle = await dir.getFileHandle(safeKey, { create: true });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return safeKey;
    } catch {
      // Fallback to IndexedDB (older iOS Safari OPFS writable quirks)
    }
  }

  await db.binaryBlobs.put({
    key: safeKey,
    blob,
    mimeType: blob.type || 'application/octet-stream',
    sizeBytes: blob.size,
    savedAt: Date.now(),
  });
  return safeKey;
}

export async function readMediaBlob(key: string): Promise<Blob | null> {
  const safeKey = sanitizeKey(key);
  const dir = await getOpfsDir();

  if (dir) {
    try {
      const handle = await dir.getFileHandle(safeKey);
      return await handle.getFile();
    } catch {
      // Check IDB fallback
    }
  }

  const record = await db.binaryBlobs.get(safeKey);
  return record?.blob ?? null;
}

export async function getMediaObjectUrl(key: string): Promise<string | null> {
  const safeKey = sanitizeKey(key);
  const cached = objectUrlCache.get(safeKey);
  if (cached) return cached;

  const blob = await readMediaBlob(safeKey);
  if (!blob) return null;

  const url = URL.createObjectURL(blob);
  objectUrlCache.set(safeKey, url);
  return url;
}

export async function deleteMediaBlob(key: string): Promise<void> {
  const safeKey = sanitizeKey(key);
  const cached = objectUrlCache.get(safeKey);
  if (cached) {
    URL.revokeObjectURL(cached);
    objectUrlCache.delete(safeKey);
  }

  const dir = await getOpfsDir();
  if (dir) {
    try {
      await dir.removeEntry(safeKey);
    } catch {
      // Not present in OPFS
    }
  }
  await db.binaryBlobs.delete(safeKey);
}

export async function clearAllOfflineBlobs(): Promise<void> {
  for (const url of objectUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  objectUrlCache.clear();

  const dir = await getOpfsDir();
  if (dir) {
    try {
      const root = await navigator.storage.getDirectory();
      await root.removeEntry(OPFS_DIR, { recursive: true });
    } catch {
      // Ignore
    }
  }
  await db.binaryBlobs.clear();
}
