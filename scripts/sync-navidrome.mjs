#!/usr/bin/env node
/**
 * iMusic Automated Navidrome Uploader & Folder Watcher for macOS.
 *
 * Usage:
 *   npm run sync:navidrome                  # One-shot upload + auto-delete local copies after SHA-256 verify
 *   npm run watch:navidrome                 # Watch folder continuously & auto-upload + auto-delete new files
 *   node scripts/sync-navidrome.mjs --keep  # Upload without deleting local files
 *   node scripts/sync-navidrome.mjs --dry-run
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { parseFile } from 'music-metadata';

const AUDIO_EXTS = new Set(['.flac', '.m4a', '.alac', '.mp3', '.wav', '.aiff', '.aif', '.aac', '.caf', '.opus', '.ogg']);
const IGNORED_DIRS = new Set(['Music', 'iTunes', 'GarageBand', 'Logic', 'Audio Music Apps', 'TV']);
const IGNORED_DIR_SUFFIXES = ['.musiclibrary', '.ituneslibrary', '.band', '.logicx', '.app', '.bundle'];

function isProtectedMacDir(name) {
  if (IGNORED_DIRS.has(name)) return true;
  const lower = name.toLowerCase();
  return IGNORED_DIR_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

function expandHome(p) {
  if (!p) return p;
  return p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p;
}

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadDotEnv(path.resolve(process.cwd(), '.env.navidrome'));

const args = new Set(process.argv.slice(2));
const WATCH_MODE = args.has('--watch');
const KEEP_LOCAL = args.has('--keep');
const DRY_RUN = args.has('--dry-run');

const dirFlagIdx = process.argv.indexOf('--dir');
const customDir = dirFlagIdx > -1 ? process.argv[dirFlagIdx + 1] : undefined;

const NAVIDROME_URL = (process.env.NAVIDROME_URL || '').trim().replace(/\/+$/, '');
const UPLOAD_KEY = (process.env.UPLOAD_KEY || '').trim();
const NAVIDROME_USER = (process.env.NAVIDROME_USER || '').trim();
const NAVIDROME_PASS = (process.env.NAVIDROME_PASS || '').trim();
const WATCH_DIR = path.resolve(expandHome(customDir || process.env.NAVIDROME_WATCH_DIR || '~/Music'));

async function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function collectAudioFiles(dir) {
  const out = [];
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (isProtectedMacDir(entry.name)) continue;
      out.push(...(await collectAudioFiles(full)));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (AUDIO_EXTS.has(ext)) out.push(full);
    }
  }
  return out;
}

async function pruneEmptyDirs(dir, rootDir) {
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (isProtectedMacDir(entry.name)) continue;
      await pruneEmptyDirs(path.join(dir, entry.name), rootDir);
    }
  }

  if (path.resolve(dir) === path.resolve(rootDir)) return;
  const remaining = (await fsp.readdir(dir)).filter((n) => n !== '.DS_Store');
  if (remaining.length === 0) {
    try {
      await fsp.rm(dir, { recursive: true, force: true });
    } catch {
      // Ignore
    }
  }
}

async function waitForFileStability(filePath, checks = 2, intervalMs = 600) {
  let lastSize = -1;
  for (let i = 0; i < checks; i++) {
    const stat = await fsp.stat(filePath);
    if (stat.size === lastSize && stat.size > 0) return stat.size;
    lastSize = stat.size;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  const finalStat = await fsp.stat(filePath);
  return finalStat.size;
}

async function triggerNavidromeScan() {
  if (!NAVIDROME_URL || !NAVIDROME_USER || !NAVIDROME_PASS) return;
  try {
    const salt = crypto.randomBytes(6).toString('hex');
    const token = crypto.createHash('md5').update(NAVIDROME_PASS + salt).digest('hex');
    const url = new URL(`${NAVIDROME_URL}/rest/startScan.view`);
    url.searchParams.set('u', NAVIDROME_USER);
    url.searchParams.set('t', token);
    url.searchParams.set('s', salt);
    url.searchParams.set('v', '1.16.1');
    url.searchParams.set('c', 'iMusicSync');
    url.searchParams.set('f', 'json');
    const res = await fetch(url.toString());
    if (res.ok) {
      console.log('✓ Triggered Navidrome library scan');
    }
  } catch {
    console.warn('! Could not trigger Navidrome startScan (Navidrome will auto-scan on schedule)');
  }
}

async function uploadSingleFile(filePath) {
  const fileName = path.basename(filePath);
  const sizeBytes = await waitForFileStability(filePath);
  if (sizeBytes === 0) {
    console.warn(`- Skipping empty file: ${fileName}`);
    return false;
  }

  let artist = 'Uploads';
  let album = '';
  try {
    const meta = await parseFile(filePath, { duration: false, skipCovers: true });
    if (meta.common.albumartist?.trim()) artist = meta.common.albumartist.trim();
    else if (meta.common.artist?.trim()) artist = meta.common.artist.trim();
    if (meta.common.album?.trim()) album = meta.common.album.trim();
  } catch {
    // Use parent folder as fallback if available
    const rel = path.relative(WATCH_DIR, path.dirname(filePath));
    if (rel && !rel.startsWith('..')) {
      const parts = rel.split(path.sep).filter(Boolean);
      if (parts[0]) artist = parts[0];
      if (parts[1]) album = parts[1];
    }
  }

  const expectedSha256 = await sha256File(filePath);
  const mb = (sizeBytes / (1024 * 1024)).toFixed(1);

  if (DRY_RUN) {
    console.log(`[dry-run] Would upload "${fileName}" (${mb} MB) → ${artist}/${album || ''}`);
    if (!KEEP_LOCAL) console.log(`          Then delete local: ${filePath}`);
    return true;
  }

  console.log(`↑ Uploading "${fileName}" (${mb} MB) → ${artist}${album ? ` / ${album}` : ''}…`);

  const nodeStream = fs.createReadStream(filePath);
  const webStream = Readable.toWeb(nodeStream);

  const res = await fetch(`${NAVIDROME_URL}/upload`, {
    method: 'PUT',
    duplex: 'half',
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(sizeBytes),
      'X-Upload-Key': UPLOAD_KEY,
      'X-File-Name': encodeURIComponent(fileName),
      'X-Track-Artist': encodeURIComponent(artist),
      'X-Track-Album': encodeURIComponent(album),
      'X-Content-SHA256': expectedSha256,
    },
    body: webStream,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.ok) {
    throw new Error(payload.error || `HTTP ${res.status}`);
  }

  if (payload.sha256 !== expectedSha256 || payload.bytesWritten !== sizeBytes) {
    throw new Error('Server integrity verification failed — keeping local file safe!');
  }

  console.log(`✓ Uploaded & SHA-256 verified: ${payload.path}`);

  if (!KEEP_LOCAL) {
    await fsp.unlink(filePath);
    console.log(`🗑 Deleted local file: ${fileName}`);
  }

  return true;
}

let running = false;
let pendingRerun = false;

async function syncOnce() {
  if (running) {
    pendingRerun = true;
    return;
  }
  running = true;
  let uploadedCount = 0;

  try {
    const files = await collectAudioFiles(WATCH_DIR);
    if (files.length === 0) {
      if (!WATCH_MODE) console.log(`No audio files found in ${WATCH_DIR}`);
      return;
    }

    for (const file of files) {
      try {
        const ok = await uploadSingleFile(file);
        if (ok) uploadedCount++;
      } catch (err) {
        console.error(`✗ Failed "${path.basename(file)}": ${err instanceof Error ? err.message : err}`);
      }
    }

    if (uploadedCount > 0 && !DRY_RUN) {
      if (!KEEP_LOCAL) {
        await pruneEmptyDirs(WATCH_DIR, WATCH_DIR);
      }
      await triggerNavidromeScan();
    }
  } finally {
    running = false;
    if (pendingRerun) {
      pendingRerun = false;
      setTimeout(() => void syncOnce(), 800);
    }
  }
}

async function main() {
  if (!DRY_RUN && (!NAVIDROME_URL || !UPLOAD_KEY)) {
    console.error('Missing NAVIDROME_URL or UPLOAD_KEY.');
    console.error('Copy .env.navidrome.example to .env.navidrome and fill in your server details.');
    process.exit(1);
  }

  await fsp.mkdir(WATCH_DIR, { recursive: true });
  console.log(`iMusic Navidrome Sync`);
  console.log(`  Watch folder : ${WATCH_DIR}`);
  console.log(`  Target server: ${NAVIDROME_URL || '(dry-run)'}`);
  console.log(`  Auto-delete  : ${KEEP_LOCAL ? 'OFF (--keep)' : 'ON (after SHA-256 verify)'}`);

  await syncOnce();

  if (WATCH_MODE) {
    console.log(`\n👀 Watching ${WATCH_DIR} for new audio files (Ctrl+C to stop)…`);
    let debounceTimer = null;
    fs.watch(WATCH_DIR, { recursive: true }, (_eventType, filename) => {
      if (!filename || path.basename(filename).startsWith('.')) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void syncOnce();
      }, 1500);
    });
  }
}

void main();
