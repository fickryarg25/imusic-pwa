import { db } from '../db/database';
import type { CloudAccountConfig, ListenBrainzPendingItem, Track } from '../types/music';

/**
 * Opt-in ListenBrainz (and custom Maloja-compatible endpoint) Scrobbling Client.
 * Queues listens locally in IndexedDB whenever offline and flushes automatically on reconnect.
 */

export const DEFAULT_LISTENBRAINZ_URL = 'https://api.listenbrainz.org';

function normalizeEndpoint(url?: string): string {
  const raw = (url || DEFAULT_LISTENBRAINZ_URL).trim().replace(/\/+$/, '');
  return raw.startsWith('http') ? raw : `https://${raw}`;
}

export async function validateAndConnectListenBrainz(
  token: string,
  customServerUrl?: string
): Promise<{ userName: string }> {
  const base = normalizeEndpoint(customServerUrl);
  const res = await fetch(`${base}/1/validate-token`, {
    headers: {
      Authorization: `Token ${token.trim()}`,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    throw new Error(`ListenBrainz token validation failed (HTTP ${res.status})`);
  }

  const json = (await res.json()) as { valid?: boolean; user_name?: string; message?: string };
  if (!json.valid || !json.user_name) {
    throw new Error(json.message || 'Invalid ListenBrainz user token');
  }

  const config: CloudAccountConfig = {
    id: 'listenbrainz',
    type: 'listenbrainz',
    serverUrl: base,
    username: json.user_name,
    secret: token.trim(),
    enabled: true,
    lastSyncedAt: Date.now(),
  };
  await db.cloudAccounts.put(config);
  return { userName: json.user_name };
}

export async function disconnectListenBrainz(): Promise<void> {
  await db.cloudAccounts.delete('listenbrainz');
  await db.listenBrainzQueue.clear();
}

export async function sendPlayingNow(track: Track): Promise<void> {
  if (track.isLive) return;
  const cfg = await db.cloudAccounts.get('listenbrainz');
  if (!cfg?.enabled || !cfg.secret) return;

  try {
    await fetch(`${normalizeEndpoint(cfg.serverUrl)}/1/submit-listens`, {
      method: 'POST',
      headers: {
        Authorization: `Token ${cfg.secret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        listen_type: 'playing_now',
        payload: [
          {
            track_metadata: {
              artist_name: track.artist,
              track_name: track.title,
              release_name: track.album,
            },
          },
        ],
      }),
    });
  } catch {
    // Non-critical if offline
  }
}

export async function enqueueScrobble(track: Track): Promise<void> {
  if (track.isLive) return;
  const cfg = await db.cloudAccounts.get('listenbrainz');
  if (!cfg?.enabled || !cfg.secret) return;

  const item: ListenBrainzPendingItem = {
    trackTitle: track.title,
    artistName: track.artist,
    albumName: track.album,
    durationSec: track.durationSec > 0 ? Math.round(track.durationSec) : undefined,
    listenedAtUnix: Math.floor(Date.now() / 1000),
    attempts: 0,
  };
  await db.listenBrainzQueue.add(item);
  void flushListenBrainzQueue();
}

export async function flushListenBrainzQueue(): Promise<number> {
  const cfg = await db.cloudAccounts.get('listenbrainz');
  if (!cfg?.enabled || !cfg.secret) return 0;

  const pending = await db.listenBrainzQueue.limit(50).toArray();
  if (pending.length === 0) return 0;

  const payload = pending.map((item) => ({
    listened_at: item.listenedAtUnix,
    track_metadata: {
      artist_name: item.artistName,
      track_name: item.trackTitle,
      release_name: item.albumName,
      additional_info: item.durationSec ? { duration: item.durationSec } : undefined,
    },
  }));

  try {
    const res = await fetch(`${normalizeEndpoint(cfg.serverUrl)}/1/submit-listens`, {
      method: 'POST',
      headers: {
        Authorization: `Token ${cfg.secret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        listen_type: pending.length === 1 ? 'single' : 'import',
        payload,
      }),
    });

    if (res.ok) {
      const ids = pending.map((p) => p.id).filter((id): id is number => id !== undefined);
      await db.listenBrainzQueue.bulkDelete(ids);
      return ids.length;
    }
  } catch {
    // Keep queued for next reconnect
  }
  return 0;
}
