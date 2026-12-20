import { db } from '../db/database';
import type { CloudAccountConfig, Playlist, Track } from '../types/music';

/**
 * Jellyfin REST API Client.
 * Authenticates via /Users/AuthenticateByName and syncs music tracks & playlists.
 */

const CLIENT_NAME = 'iMusic';
const CLIENT_VERSION = '1.0.0';
const DEVICE_NAME = 'iPhone PWA';
const DEVICE_ID = 'imusic-pwa-web';

export function buildJellyfinAuthHeader(accessToken?: string): string {
  const tokenPart = accessToken ? `, Token="${accessToken}"` : '';
  return `MediaBrowser Client="${CLIENT_NAME}", Device="${DEVICE_NAME}", DeviceId="${DEVICE_ID}", Version="${CLIENT_VERSION}"${tokenPart}`;
}

interface JellyfinAudioItem {
  Id: string;
  Name?: string;
  Artists?: string[];
  AlbumArtist?: string;
  Album?: string;
  Genres?: string[];
  ProductionYear?: number;
  IndexNumber?: number;
  RunTimeTicks?: number;
  Container?: string;
  Bitrate?: number;
  MediaSources?: Array<{
    Container?: string;
    Bitrate?: number;
    MediaStreams?: Array<{
      Type?: string;
      Codec?: string;
      SampleRate?: number;
      BitDepth?: number;
      Channels?: number;
    }>;
  }>;
  ImageTags?: { Primary?: string };
  AlbumId?: string;
  AlbumPrimaryImageTag?: string;
}

export async function connectAndSyncJellyfin(
  serverUrl: string,
  username: string,
  password: string
): Promise<{ trackCount: number; playlistCount: number }> {
  const base = serverUrl.trim().replace(/\/+$/, '');

  const authRes = await fetch(`${base}/Users/AuthenticateByName`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: buildJellyfinAuthHeader(),
    },
    body: JSON.stringify({ Username: username.trim(), Pw: password }),
  });

  if (!authRes.ok) {
    throw new Error(`Jellyfin authentication failed (HTTP ${authRes.status})`);
  }

  const authJson = (await authRes.json()) as {
    AccessToken?: string;
    User?: { Id?: string };
  };
  const accessToken = authJson.AccessToken;
  const userId = authJson.User?.Id;
  if (!accessToken || !userId) {
    throw new Error('Jellyfin returned invalid credentials payload');
  }

  const headers = {
    Accept: 'application/json',
    Authorization: buildJellyfinAuthHeader(accessToken),
  };

  const itemsUrl = new URL(`${base}/Users/${encodeURIComponent(userId)}/Items`);
  itemsUrl.searchParams.set('IncludeItemTypes', 'Audio');
  itemsUrl.searchParams.set('Recursive', 'true');
  itemsUrl.searchParams.set('Fields', 'MediaSources,Genres,ProductionYear');
  itemsUrl.searchParams.set('Limit', '500');

  const itemsRes = await fetch(itemsUrl.toString(), { headers });
  if (!itemsRes.ok) {
    throw new Error(`Jellyfin library fetch failed (HTTP ${itemsRes.status})`);
  }

  const itemsJson = (await itemsRes.json()) as { Items?: JellyfinAudioItem[] };
  const rawItems = itemsJson.Items ?? [];

  const mapItem = (item: JellyfinAudioItem): Track => {
    const audioStream = item.MediaSources?.[0]?.MediaStreams?.find((s) => s.Type === 'Audio');
    const codec = (audioStream?.Codec || item.Container || 'AAC').toUpperCase();
    const lossless = ['FLAC', 'ALAC', 'WAV', 'PCM', 'AIFF'].includes(codec);
    const sampleRateHz = audioStream?.SampleRate;
    const bitDepth = audioStream?.BitDepth;
    const hiRes =
      lossless && ((bitDepth !== undefined && bitDepth >= 24) || (sampleRateHz !== undefined && sampleRateHz > 48000));

    const artId = item.ImageTags?.Primary ? item.Id : item.AlbumId;
    const artworkUrl = artId
      ? `${base}/Items/${encodeURIComponent(artId)}/Images/Primary?maxWidth=600&api_key=${encodeURIComponent(accessToken)}`
      : undefined;

    const streamUrl = `${base}/Audio/${encodeURIComponent(item.Id)}/stream?static=true&api_key=${encodeURIComponent(accessToken)}`;

    return {
      id: `jellyfin:${item.Id}`,
      source: 'jellyfin',
      title: item.Name?.trim() || 'Untitled',
      artist: item.Artists?.join(', ') || item.AlbumArtist || 'Unknown Artist',
      album: item.Album || 'Jellyfin Library',
      albumArtist: item.AlbumArtist,
      genre: item.Genres?.[0],
      year: item.ProductionYear,
      trackNumber: item.IndexNumber,
      durationSec: item.RunTimeTicks ? Math.round(item.RunTimeTicks / 10_000_000) : 0,
      artworkUrl,
      streamUrl,
      isLive: false,
      format: {
        codec,
        bitrateKbps: item.Bitrate ? Math.round(item.Bitrate / 1000) : undefined,
        sampleRateHz,
        bitDepth,
        lossless,
        hiRes,
        channels: audioStream?.Channels,
      },
      sourceMeta: { serverItemId: item.Id },
      addedAt: Date.now(),
    };
  };

  const tracks = rawItems.map(mapItem);
  if (tracks.length > 0) {
    await db.tracks.bulkPut(tracks);
  }

  // Sync playlists
  let playlistCount = 0;
  try {
    const plUrl = new URL(`${base}/Users/${encodeURIComponent(userId)}/Items`);
    plUrl.searchParams.set('IncludeItemTypes', 'Playlist');
    plUrl.searchParams.set('Recursive', 'true');
    const plRes = await fetch(plUrl.toString(), { headers });
    if (plRes.ok) {
      const plJson = (await plRes.json()) as { Items?: Array<{ Id: string; Name: string }> };
      for (const pl of plJson.Items ?? []) {
        const epRes = await fetch(
          `${base}/Playlists/${encodeURIComponent(pl.Id)}/Items?UserId=${encodeURIComponent(userId)}`,
          { headers }
        );
        if (!epRes.ok) continue;
        const epJson = (await epRes.json()) as { Items?: JellyfinAudioItem[] };
        const plTracks = (epJson.Items ?? []).map(mapItem);
        if (plTracks.length > 0) await db.tracks.bulkPut(plTracks);

        const playlistObj: Playlist = {
          id: `jellyfin-pl:${pl.Id}`,
          name: pl.Name,
          artworkUrl: plTracks[0]?.artworkUrl,
          trackIds: plTracks.map((t) => t.id),
          source: 'jellyfin',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        await db.playlists.put(playlistObj);
        playlistCount++;
      }
    }
  } catch {
    // Playlist sync optional
  }

  const config: CloudAccountConfig = {
    id: 'jellyfin',
    type: 'jellyfin',
    serverUrl: base,
    username: username.trim(),
    secret: accessToken,
    userId,
    enabled: true,
    lastSyncedAt: Date.now(),
  };
  await db.cloudAccounts.put(config);

  return { trackCount: tracks.length, playlistCount };
}
