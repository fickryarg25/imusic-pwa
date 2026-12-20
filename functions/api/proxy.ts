/**
 * Cloudflare Pages Function: Lightweight CORS proxy for safe public music metadata,
 * artist artwork (iTunes / Deezer), and Podcast RSS feeds.
 *
 * Deployed automatically at /api/proxy on Cloudflare Pages.
 * Strictly allowlists safe HTTPS media-metadata hosts so it cannot be abused as an open proxy.
 */

interface PagesContext {
  request: Request;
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

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const reqUrl = new URL(context.request.url);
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
        'User-Agent': 'iMusicPWA/1.0 (+https://imusic.pages.dev)',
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
