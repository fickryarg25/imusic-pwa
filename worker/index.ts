/**
 * Cloudflare Worker entrypoint for iMusic.
 * Static PWA assets in ./dist are served directly by Cloudflare Static Assets (unlimited free).
 * Only /api/* routes invoke this Worker (via run_worker_first = ["/api/*"]).
 */

interface WorkerEnv {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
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
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
      },
    });
  }

  if (request.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }

  const reqUrl = new URL(request.url);
  const targetParam = reqUrl.searchParams.get('url');
  const mode = reqUrl.searchParams.get('mode') || 'meta';

  if (!targetParam) {
    return new Response(JSON.stringify({ error: 'Missing url parameter' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }

  const target = isAllowedTarget(targetParam, mode === 'rss');
  if (!target) {
    return new Response(JSON.stringify({ error: 'Target host not allowed' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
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
      return new Response(JSON.stringify({ error: 'Upstream is not an RSS/XML feed' }), {
        status: 415,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }

    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: {
        'Content-Type': contentType,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=1800',
      },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Upstream fetch failed' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/proxy') {
      return handleProxy(request);
    }
    return env.ASSETS.fetch(request);
  },
};
