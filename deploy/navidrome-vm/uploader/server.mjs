/**
 * Ultra-lightweight Zero-Dependency Streaming Audio Uploader for Navidrome VM (e2-micro friendly).
 *
 * - Runs on node:22-alpine (~18 MB RAM)
 * - Streams uploads directly to disk while computing SHA-256 on the fly (handles 200MB+ FLAC on 1 GB RAM)
 * - Verifies X-Content-SHA256 checksum before atomically committing file into /music/<Artist>/<Album>/
 * - Protected by constant-time X-Upload-Key header authentication
 */

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const PORT = Number.parseInt(process.env.PORT || '3001', 10);
const MUSIC_ROOT = process.env.MUSIC_DIR || '/music';
const UPLOAD_KEY = (process.env.UPLOAD_KEY || '').trim();
const MAX_BYTES = Number.parseInt(process.env.MAX_UPLOAD_MB || '512', 10) * 1024 * 1024;

const ALLOWED_EXTENSIONS = new Set(['.flac', '.m4a', '.alac', '.mp3', '.wav', '.aiff', '.aif', '.aac', '.caf', '.ogg', '.opus']);

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function isAuthorized(req) {
  if (!UPLOAD_KEY) return false;
  const provided = String(req.headers['x-upload-key'] || '').trim();
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(UPLOAD_KEY, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sanitizeSegment(raw, fallback) {
  const decoded = (() => {
    try {
      return decodeURIComponent(String(raw || ''));
    } catch {
      return String(raw || '');
    }
  })();
  const cleaned = decoded
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

function sanitizeFileName(raw) {
  const decoded = (() => {
    try {
      return decodeURIComponent(String(raw || ''));
    } catch {
      return String(raw || '');
    }
  })();
  const base = path.basename(decoded);
  const ext = path.extname(base).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) return null;
  const stem = sanitizeSegment(base.slice(0, -ext.length), `track-${Date.now()}`);
  return `${stem}${ext}`;
}

async function handleUpload(req, res) {
  if (!UPLOAD_KEY) {
    return sendJson(res, 503, { error: 'Server UPLOAD_KEY is not configured in .env' });
  }
  if (!isAuthorized(req)) {
    return sendJson(res, 401, { error: 'Invalid X-Upload-Key' });
  }

  const rawName = req.headers['x-file-name'];
  const safeFile = sanitizeFileName(rawName);
  if (!safeFile) {
    return sendJson(res, 400, {
      error: 'Missing or unsupported audio filename in X-File-Name header',
    });
  }

  const artistDir = sanitizeSegment(req.headers['x-track-artist'], 'Uploads');
  const albumDir = sanitizeSegment(req.headers['x-track-album'], '');
  const expectedSha256 = String(req.headers['x-content-sha256'] || '').trim().toLowerCase();

  const targetDir = albumDir
    ? path.join(MUSIC_ROOT, artistDir, albumDir)
    : path.join(MUSIC_ROOT, artistDir);

  // Guard against escaping MUSIC_ROOT
  const resolvedRoot = path.resolve(MUSIC_ROOT);
  const resolvedDir = path.resolve(targetDir);
  if (!resolvedDir.startsWith(resolvedRoot)) {
    return sendJson(res, 400, { error: 'Invalid target path' });
  }

  await fsp.mkdir(resolvedDir, { recursive: true });
  const finalPath = path.join(resolvedDir, safeFile);
  const tmpPath = path.join(resolvedDir, `.${safeFile}.${crypto.randomBytes(6).toString('hex')}.tmp`);

  const hash = crypto.createHash('sha256');
  const writer = fs.createWriteStream(tmpPath);
  let bytesWritten = 0;
  let aborted = false;

  const cleanupTmp = async () => {
    try {
      await fsp.unlink(tmpPath);
    } catch {
      // Ignore
    }
  };

  req.on('data', (chunk) => {
    if (aborted) return;
    bytesWritten += chunk.length;
    if (bytesWritten > MAX_BYTES) {
      aborted = true;
      writer.destroy();
      void cleanupTmp();
      sendJson(res, 413, { error: 'File exceeds maximum upload limit' });
      req.resume();
      return;
    }
    hash.update(chunk);
    if (!writer.write(chunk)) {
      req.pause();
      writer.once('drain', () => req.resume());
    }
  });

  req.on('aborted', () => {
    aborted = true;
    writer.destroy();
    void cleanupTmp();
  });

  req.on('error', () => {
    aborted = true;
    writer.destroy();
    void cleanupTmp();
  });

  req.on('end', () => {
    if (aborted) return;
    writer.end(async () => {
      try {
        if (bytesWritten === 0) {
          await cleanupTmp();
          return sendJson(res, 400, { error: 'Empty upload body' });
        }

        const actualSha256 = hash.digest('hex');
        if (expectedSha256 && expectedSha256 !== actualSha256) {
          await cleanupTmp();
          return sendJson(res, 422, {
            error: 'SHA-256 checksum mismatch; upload corrupted, local file preserved',
            expectedSha256,
            actualSha256,
          });
        }

        await fsp.rename(tmpPath, finalPath);
        const relativePath = path.relative(resolvedRoot, finalPath);
        return sendJson(res, 200, {
          ok: true,
          path: relativePath,
          bytesWritten,
          sha256: actualSha256,
        });
      } catch (err) {
        await cleanupTmp();
        return sendJson(res, 500, { error: err instanceof Error ? err.message : 'Write failed' });
      }
    });
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/upload/health') {
    return sendJson(res, 200, { ok: true, service: 'imusic-navidrome-uploader' });
  }

  if ((req.method === 'POST' || req.method === 'PUT') && url.pathname === '/upload') {
    void handleUpload(req, res);
    return;
  }

  return sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[imusic-uploader] Listening on :${PORT}, writing to ${MUSIC_ROOT}`);
});
