/**
 * Cloudflare Worker entrypoint for iMusic.
 * Static PWA assets in ./dist are served directly by Cloudflare Static Assets (unlimited free).
 * Only /api/* routes invoke this Worker (via run_worker_first = ["/api/*"]).
 *
 * Endpoints:
 *   GET  /api/proxy                — Safe allowlisted CORS proxy for Podcast RSS & artwork
 *   GET  /api/cloud/status         — Checks whether the R2 MUSIC_BUCKET binding is active
 *   GET  /api/cloud/catalog        — Returns catalog.json from R2 MUSIC_BUCKET
 *   GET|HEAD /api/cloud/media/:key — Streams Hi-Res audio & covers from R2 with full iOS Safari HTTP Range (206) support
 */

interface R2HttpMetadata {
  contentType?: string;
  contentDisposition?: string;
  cacheControl?: string;
}

interface R2RangeOffset {
  offset?: number;
  length?: number;
  suffix?: number;
}

interface R2ObjectHead {
  key: string;
  size: number;
  etag: string;
  httpEtag: string;
  httpMetadata?: R2HttpMetadata;
  writeHttpMetadata(headers: Headers): void;
}

interface R2ObjectBody extends R2ObjectHead {
  body: ReadableStream;
  range?: R2RangeOffset;
  text(): Promise<string>;
}

interface R2BucketBinding {
  head(key: string): Promise<R2ObjectHead | null>;
  get(key: string, options?: { range?: Headers; onlyIf?: Headers }): Promise<R2ObjectBody | null>;
}

interface WorkerEnv {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  MUSIC_BUCKET?: R2BucketBinding;
}

const ALLOWED_HOSTS = new Set([
  'itunes.apple.com',
  'api.deezer.com',
  'feeds.megaphone.fm',
  'feeds.simplecast.com',
  'feeds.npr.org',
  'feeds.transistor.fm',
  'feeds.buzzsprout.com',
  'anchor.fm',
  'feeds.acast.com',
  'feeds.fireside.fm',
  'rss.art19.com',
  'feeds.soundcloud.com',
  'feeds.podtrac.com',
]);

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Range, If-None-Match, If-Range, Authorization',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, ETag',
};

function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function inferContentType(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.aiff') || lower.endsWith('.aif')) return 'audio/aiff';
  if (lower.endsWith('.aac')) return 'audio/aac';
  if (lower.endsWith('.caf')) return 'audio/x-caf';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.json')) return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

function sanitizeR2Key(rawPath: string): string | null {
  try {
    const decoded = decodeURIComponent(rawPath).replace(/^\/+/, '');
    if (!decoded || decoded.includes('..') || decoded.includes('\0') || decoded.startsWith('/')) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function isAllowedTarget(rawUrl: string, allowAnyRss: boolean): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname.startsWith('127.') ||
      parsed.hostname.startsWith('10.') ||
      parsed.hostname.startsWith('192.168.') ||
      parsed.hostname.endsWith('.local')
    ) {
      return null;
    }
    if (ALLOWED_HOSTS.has(parsed.hostname)) return parsed;
    if (allowAnyRss) return parsed;
    return null;
  } catch {
    return null;
  }
}

async function handleProxy(request: Request): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const reqUrl = new URL(request.url);
  const targetParam = reqUrl.searchParams.get('url');
  const mode = reqUrl.searchParams.get('mode') || 'meta';

  if (!targetParam) {
    return jsonResponse({ error: 'Missing url parameter' }, 400);
  }

  const target = isAllowedTarget(targetParam, mode === 'rss');
  if (!target) {
    return jsonResponse({ error: 'Target host not allowed' }, 403);
  }

  try {
    const upstream = await fetch(target.toString(), {
      headers: {
        'User-Agent': 'iMusicPWA/1.0 (+https://imusic.fickry-argeta18.workers.dev)',
        Accept: mode === 'rss' ? 'application/rss+xml, application/xml, text/xml' : 'application/json',
      },
      redirect: 'follow',
    });

    const contentType = upstream.headers.get('Content-Type') || 'application/octet-stream';
    if (mode === 'rss' && !/(xml|rss|atom|text)/i.test(contentType)) {
      return jsonResponse({ error: 'Upstream is not an RSS/XML feed' }, 415);
    }

    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: {
        'Content-Type': contentType,
        ...CORS_HEADERS,
        'Cache-Control': 'public, max-age=1800',
      },
    });
  } catch {
    return jsonResponse({ error: 'Upstream fetch failed' }, 502);
  }
}

async function handleCloudCatalog(env: WorkerEnv): Promise<Response> {
  if (!env.MUSIC_BUCKET) {
    return jsonResponse(
      {
        error: 'Cloudflare R2 bucket MUSIC_BUCKET is not bound yet.',
        bound: false,
      },
      503
    );
  }

  const obj = await env.MUSIC_BUCKET.get('catalog.json');
  if (!obj) {
    return jsonResponse(
      { name: 'My iMusic Cloud', updatedAt: Date.now(), tracks: [] },
      200,
      { 'Cache-Control': 'no-cache' }
    );
  }

  const text = await obj.text();
  return new Response(text, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      'Cache-Control': 'no-cache',
      ETag: obj.httpEtag,
    },
  });
}

async function handleCloudMedia(request: Request, env: WorkerEnv, rawKey: string): Promise<Response> {
  if (!env.MUSIC_BUCKET) {
    return jsonResponse({ error: 'R2 MUSIC_BUCKET is not bound.' }, 503);
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: { Allow: 'GET, HEAD, OPTIONS', ...CORS_HEADERS },
    });
  }

  const key = sanitizeR2Key(rawKey);
  if (!key) {
    return jsonResponse({ error: 'Invalid media key' }, 400);
  }

  // HEAD request (used by iOS Safari audio probes)
  if (request.method === 'HEAD') {
    const head = await env.MUSIC_BUCKET.head(key);
    if (!head) return new Response('Not Found', { status: 404, headers: CORS_HEADERS });

    const headers = new Headers(CORS_HEADERS);
    head.writeHttpMetadata(headers);
    if (!headers.has('Content-Type')) headers.set('Content-Type', inferContentType(key));
    headers.set('ETag', head.httpEtag);
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Content-Length', String(head.size));
    return new Response(null, { status: 200, headers });
  }

  const hasRangeHeader = request.headers.has('Range');
  const rangeHeaders = request.headers.has('If-Range') ? undefined : request.headers;

  let object: R2ObjectBody | null;
  try {
    object = await env.MUSIC_BUCKET.get(key, hasRangeHeader ? { range: rangeHeaders } : undefined);
  } catch (err) {
    if (err instanceof Error && err.message.endsWith('(10039)')) {
      const head = await env.MUSIC_BUCKET.head(key);
      if (!head) return new Response('Not Found', { status: 404, headers: CORS_HEADERS });
      return new Response('Range Not Satisfiable', {
        status: 416,
        headers: {
          ...CORS_HEADERS,
          'Content-Range': `bytes */${head.size}`,
        },
      });
    }
    throw err;
  }

  if (!object) {
    return new Response('Not Found', { status: 404, headers: CORS_HEADERS });
  }

  const headers = new Headers(CORS_HEADERS);
  object.writeHttpMetadata(headers);
  if (!headers.has('Content-Type')) headers.set('Content-Type', inferContentType(key));
  headers.set('ETag', object.httpEtag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set(
    'Cache-Control',
    key.startsWith('covers/') ? 'public, max-age=2592000, immutable' : 'public, max-age=86400'
  );

  // iOS Safari strictly expects 206 Partial Content + Content-Range whenever Range was requested
  const r = object.range;
  if (
    hasRangeHeader &&
    r &&
    typeof r.offset === 'number' &&
    typeof r.length === 'number' &&
    r.length > 0
  ) {
    const end = r.offset + r.length - 1;
    headers.set('Content-Range', `bytes ${r.offset}-${end}/${object.size}`);
    headers.set('Content-Length', String(r.length));
    return new Response(object.body, { status: 206, headers });
  }

  headers.set('Content-Length', String(object.size));
  return new Response(object.body, { status: 200, headers });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (url.pathname === '/api/proxy') {
      return handleProxy(request);
    }

    if (url.pathname === '/api/cloud/status') {
      return jsonResponse(
        {
          bound: Boolean(env.MUSIC_BUCKET),
          catalogEndpoint: '/api/cloud/catalog',
        },
        200,
        { 'Cache-Control': 'no-cache' }
      );
    }

    if (url.pathname === '/api/cloud/catalog') {
      return handleCloudCatalog(env);
    }

    if (url.pathname.startsWith('/api/cloud/media/')) {
      const rawKey = url.pathname.slice('/api/cloud/media/'.length);
      return handleCloudMedia(request, env, rawKey);
    }

    return env.ASSETS.fetch(request);
  },
};
