import { create } from 'zustand';
import { AudioEngine } from '../audio/AudioEngine';
import { DEFAULT_PALETTE, extractPaletteFromArtwork } from '../audio/ColorExtractor';
import {
  registerMediaSessionHandlers,
  updateMediaSessionMetadata,
  updateMediaSessionPlaybackState,
} from '../audio/MediaSessionBridge';
import { getMediaObjectUrl } from '../db/opfsStorage';
import { fetchLyricsForTrack, updateLyricsOffset } from '../services/lrcLibApi';
import { enqueueScrobble, sendPlayingNow } from '../services/listenBrainzApi';
import { useLibraryStore } from './useLibraryStore';
import { useSettingsStore } from './useSettingsStore';
import type { LyricsRecord, RepeatMode, ThemePalette, Track } from '../types/music';

export type NowPlayingPanel = 'art' | 'lyrics' | 'queue' | 'eq';

interface PlayerState {
  currentTrack: Track | null;
  resolvedArtworkUrl: string | undefined;
  palette: ThemePalette;
  queue: Track[];
  queueIndex: number;
  history: Track[];

  isPlaying: boolean;
  isBuffering: boolean;
  currentTimeSec: number;
  durationSec: number;
  volume: number;

  shuffle: boolean;
  repeatMode: RepeatMode;
  nowPlayingOpen: boolean;
  nowPlayingPanel: NowPlayingPanel;
  sleepTimerEndsAt: number | null;

  lyrics: LyricsRecord | null;
  lyricsLoading: boolean;
  toastMessage: string | null;

  playTrack: (track: Track, queue?: Track[], startSec?: number) => Promise<void>;
  togglePlay: () => Promise<void>;
  nextTrack: () => Promise<void>;
  previousTrack: () => Promise<void>;
  seek: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;

  playNext: (track: Track) => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  jumpToQueueIndex: (index: number) => Promise<void>;

  setNowPlayingOpen: (open: boolean) => void;
  setNowPlayingPanel: (panel: NowPlayingPanel) => void;
  setSleepTimerMinutes: (minutes: number | null) => void;
  loadLyrics: (forceRefresh?: boolean) => Promise<void>;
  nudgeLyricsOffset: (deltaMs: number) => Promise<void>;
  syncAudioSettings: () => void;
  showToast: (message: string) => void;
  clearToast: () => void;
}

let engineInstance: AudioEngine | null = null;
let sleepTimeoutId: ReturnType<typeof setTimeout> | null = null;
let toastTimeoutId: ReturnType<typeof setTimeout> | null = null;
let scrobbledTrackId: string | null = null;
let mediaSessionBooted = false;

function getEngine(): AudioEngine {
  if (!engineInstance) {
    engineInstance = new AudioEngine({
      onTimeUpdate: (currentSec, durationSec) => {
        const state = usePlayerStore.getState();
        usePlayerStore.setState({ currentTimeSec: currentSec, durationSec });

        if (state.currentTrack) {
          updateMediaSessionPlaybackState(
            state.isPlaying,
            currentSec,
            durationSec,
            Boolean(state.currentTrack.isLive)
          );

          // Scrobble + Replay stats after 45% or 90 seconds listened
          const threshold = Math.min(90, Math.max(18, durationSec * 0.45));
          if (
            !state.currentTrack.isLive &&
            scrobbledTrackId !== state.currentTrack.id &&
            currentSec >= threshold
          ) {
            scrobbledTrackId = state.currentTrack.id;
            void useLibraryStore.getState().recordPlayEvent(state.currentTrack, Math.max(currentSec, durationSec || currentSec));
            void enqueueScrobble(state.currentTrack);
          }
        }
      },
      onPlayStateChange: (isPlaying, isBuffering) => {
        const state = usePlayerStore.getState();
        usePlayerStore.setState({ isPlaying, isBuffering });
        if (state.currentTrack) {
          updateMediaSessionPlaybackState(
            isPlaying,
            state.currentTimeSec,
            state.durationSec,
            Boolean(state.currentTrack.isLive)
          );
        }
      },
      onTrackEnded: () => {
        void usePlayerStore.getState().nextTrack();
      },
      onError: (msg) => {
        usePlayerStore.getState().showToast(msg);
      },
      onCrossfadeTrigger: () => {
        const st = usePlayerStore.getState();
        const nextIdx = computeNextIndex(st.queue, st.queueIndex, st.shuffle, st.repeatMode);
        if (nextIdx === null || !st.queue[nextIdx]) return null;
        const next = st.queue[nextIdx];
        usePlayerStore.setState({
          currentTrack: next,
          queueIndex: nextIdx,
          history: st.currentTrack ? [st.currentTrack, ...st.history].slice(0, 40) : st.history,
        });
        void hydrateTrackVisualsAndLyrics(next);
        return next;
      },
    });

    if (!mediaSessionBooted) {
      mediaSessionBooted = true;
      registerMediaSessionHandlers({
        onPlay: () => void usePlayerStore.getState().togglePlay(),
        onPause: () => void usePlayerStore.getState().togglePlay(),
        onNext: () => void usePlayerStore.getState().nextTrack(),
        onPrevious: () => void usePlayerStore.getState().previousTrack(),
        onSeekTo: (sec) => usePlayerStore.getState().seek(sec),
        onSeekOffset: (delta) => {
          const cur = usePlayerStore.getState().currentTimeSec;
          usePlayerStore.getState().seek(cur + delta);
        },
      });
    }
  }
  return engineInstance;
}

function computeNextIndex(
  queue: Track[],
  currentIndex: number,
  shuffle: boolean,
  repeatMode: RepeatMode
): number | null {
  if (queue.length === 0) return null;
  if (repeatMode === 'one') return currentIndex;
  if (shuffle && queue.length > 1) {
    let pick = currentIndex;
    for (let attempt = 0; attempt < 6 && pick === currentIndex; attempt++) {
      pick = Math.floor(Math.random() * queue.length);
    }
    return pick;
  }
  if (currentIndex + 1 < queue.length) return currentIndex + 1;
  if (repeatMode === 'all') return 0;
  return null;
}

async function hydrateTrackVisualsAndLyrics(track: Track): Promise<void> {
  let artUrl = track.artworkUrl;
  if (!artUrl && track.artworkBlobKey) {
    artUrl = (await getMediaObjectUrl(track.artworkBlobKey)) || undefined;
  }

  usePlayerStore.setState({ resolvedArtworkUrl: artUrl });
  updateMediaSessionMetadata(track, artUrl);

  const palette = await extractPaletteFromArtwork(artUrl, `${track.title}-${track.artist}`);
  if (usePlayerStore.getState().currentTrack?.id === track.id) {
    usePlayerStore.setState({ palette });
  }

  void sendPlayingNow(track);
  void usePlayerStore.getState().loadLyrics(false);
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentTrack: null,
  resolvedArtworkUrl: undefined,
  palette: DEFAULT_PALETTE,
  queue: [],
  queueIndex: -1,
  history: [],

  isPlaying: false,
  isBuffering: false,
  currentTimeSec: 0,
  durationSec: 0,
  volume: 1,

  shuffle: false,
  repeatMode: 'off',
  nowPlayingOpen: false,
  nowPlayingPanel: 'art',
  sleepTimerEndsAt: null,

  lyrics: null,
  lyricsLoading: false,
  toastMessage: null,

  syncAudioSettings: () => {
    const eng = getEngine();
    const s = useSettingsStore.getState();
    eng.setCrossfadeSeconds(s.crossfadeSec);
    eng.setReplayGainConfig(s.replayGainEnabled, s.replayGainAlbumMode);
    eng.setStudioDspMode(s.studioDspMode);
    eng.updateEqualizer(s.eqEnabled, s.eqGains, s.bassBoostDb);
  },

  playTrack: async (track, incomingQueue, startSec = 0) => {
    const prev = get().currentTrack;
    const queue = incomingQueue && incomingQueue.length > 0 ? incomingQueue : [track];
    let idx = queue.findIndex((t) => t.id === track.id);
    const finalQueue = idx >= 0 ? queue : [track, ...queue];
    if (idx < 0) idx = 0;

    scrobbledTrackId = null;

    set((s) => ({
      currentTrack: track,
      resolvedArtworkUrl: track.artworkUrl,
      queue: finalQueue,
      queueIndex: idx,
      currentTimeSec: startSec,
      durationSec: track.durationSec || 0,
      lyrics: null,
      history: prev && prev.id !== track.id ? [prev, ...s.history].slice(0, 40) : s.history,
    }));

    get().syncAudioSettings();
    const eng = getEngine();
    void hydrateTrackVisualsAndLyrics(track);

    if (track.isLive) {
      // Live radio records a quick play event immediately
      void useLibraryStore.getState().recordPlayEvent(track, 30);
    }

    await eng.loadAndPlay(track, startSec);
  },

  togglePlay: async () => {
    const { currentTrack, isPlaying } = get();
    if (!currentTrack) return;
    const eng = getEngine();
    if (isPlaying) {
      eng.pause();
    } else {
      await eng.play();
    }
  },

  nextTrack: async () => {
    const { queue, queueIndex, shuffle, repeatMode, currentTrack } = get();
    let nextIdx = computeNextIndex(queue, queueIndex, shuffle, repeatMode);

    // Smart Autoplay if queue ends and autoplay is enabled
    if (nextIdx === null && useSettingsStore.getState().autoplayEnabled) {
      const lib = useLibraryStore.getState();
      const pool = [...lib.tracks, ...lib.audiusTrending].filter(
        (t) => !t.isLive && t.id !== currentTrack?.id
      );
      if (pool.length > 0) {
        const pick = pool[Math.floor(Math.random() * pool.length)];
        const extended = [...queue, pick];
        set({ queue: extended });
        nextIdx = extended.length - 1;
      }
    }

    if (nextIdx === null || !queue[nextIdx]) {
      getEngine().pause();
      return;
    }

    const target = get().queue[nextIdx];
    scrobbledTrackId = null;
    set((s) => ({
      currentTrack: target,
      queueIndex: nextIdx!,
      currentTimeSec: 0,
      durationSec: target.durationSec || 0,
      lyrics: null,
      history: currentTrack && currentTrack.id !== target.id ? [currentTrack, ...s.history].slice(0, 40) : s.history,
    }));

    void hydrateTrackVisualsAndLyrics(target);
    await getEngine().loadAndPlay(target, 0);
  },

  previousTrack: async () => {
    const { currentTimeSec, queue, queueIndex, currentTrack } = get();
    if (currentTimeSec > 3.5 && !currentTrack?.isLive) {
      get().seek(0);
      return;
    }
    if (queue.length === 0) return;
    const prevIdx = queueIndex > 0 ? queueIndex - 1 : queue.length - 1;
    const target = queue[prevIdx];
    if (!target) return;

    scrobbledTrackId = null;
    set({
      currentTrack: target,
      queueIndex: prevIdx,
      currentTimeSec: 0,
      durationSec: target.durationSec || 0,
      lyrics: null,
    });
    void hydrateTrackVisualsAndLyrics(target);
    await getEngine().loadAndPlay(target, 0);
  },

  seek: (seconds) => {
    getEngine().seek(seconds);
  },

  setVolume: (vol) => {
    const clamped = Math.max(0, Math.min(1, vol));
    set({ volume: clamped });
    getEngine().setVolume(clamped);
  },

  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),

  cycleRepeat: () =>
    set((s) => ({
      repeatMode: s.repeatMode === 'off' ? 'all' : s.repeatMode === 'all' ? 'one' : 'off',
    })),

  playNext: (track) => {
    set((s) => {
      if (!s.currentTrack) return { queue: [track], queueIndex: -1 };
      const next = [...s.queue];
      next.splice(s.queueIndex + 1, 0, track);
      return { queue: next };
    });
    get().showToast(`Playing "${track.title}" next`);
  },

  addToQueue: (track) => {
    set((s) => ({ queue: [...s.queue, track] }));
    get().showToast(`Added "${track.title}" to queue`);
  },

  removeFromQueue: (index) => {
    set((s) => {
      if (index === s.queueIndex) return s;
      const next = s.queue.filter((_, i) => i !== index);
      const nextIdx = index < s.queueIndex ? s.queueIndex - 1 : s.queueIndex;
      return { queue: next, queueIndex: nextIdx };
    });
  },

  moveQueueItem: (fromIndex, toIndex) => {
    set((s) => {
      if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || toIndex >= s.queue.length) return s;
      const next = [...s.queue];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      let nextIdx = s.queueIndex;
      if (s.queueIndex === fromIndex) nextIdx = toIndex;
      else if (fromIndex < s.queueIndex && toIndex >= s.queueIndex) nextIdx -= 1;
      else if (fromIndex > s.queueIndex && toIndex <= s.queueIndex) nextIdx += 1;
      return { queue: next, queueIndex: nextIdx };
    });
  },

  jumpToQueueIndex: async (index) => {
    const target = get().queue[index];
    if (!target) return;
    scrobbledTrackId = null;
    set({
      currentTrack: target,
      queueIndex: index,
      currentTimeSec: 0,
      durationSec: target.durationSec || 0,
      lyrics: null,
    });
    void hydrateTrackVisualsAndLyrics(target);
    await getEngine().loadAndPlay(target, 0);
  },

  setNowPlayingOpen: (open) => set({ nowPlayingOpen: open }),
  setNowPlayingPanel: (panel) => set({ nowPlayingPanel: panel }),

  setSleepTimerMinutes: (minutes) => {
    if (sleepTimeoutId) {
      clearTimeout(sleepTimeoutId);
      sleepTimeoutId = null;
    }
    if (!minutes || minutes <= 0) {
      set({ sleepTimerEndsAt: null });
      get().showToast('Sleep timer cancelled');
      return;
    }
    const endsAt = Date.now() + minutes * 60_000;
    set({ sleepTimerEndsAt: endsAt });
    get().showToast(`Sleep timer set for ${minutes} min`);
    sleepTimeoutId = setTimeout(() => {
      getEngine().pause();
      set({ sleepTimerEndsAt: null });
      get().showToast('Sleep timer ended playback');
    }, minutes * 60_000);
  },

  loadLyrics: async (forceRefresh = false) => {
    const track = get().currentTrack;
    if (!track || track.isLive) {
      set({ lyrics: null, lyricsLoading: false });
      return;
    }
    set({ lyricsLoading: true });
    try {
      const rec = await fetchLyricsForTrack(track, forceRefresh);
      if (get().currentTrack?.id === track.id) {
        set({ lyrics: rec, lyricsLoading: false });
      }
    } catch {
      if (get().currentTrack?.id === track.id) {
        set({ lyricsLoading: false });
      }
    }
  },

  nudgeLyricsOffset: async (deltaMs) => {
    const current = get().lyrics;
    if (!current) return;
    const nextOffset = Math.max(-5000, Math.min(5000, current.offsetMs + deltaMs));
    set({ lyrics: { ...current, offsetMs: nextOffset } });
    await updateLyricsOffset(current.trackId, nextOffset);
  },

  showToast: (message) => {
    if (toastTimeoutId) clearTimeout(toastTimeoutId);
    set({ toastMessage: message });
    toastTimeoutId = setTimeout(() => {
      set({ toastMessage: null });
    }, 3200);
  },

  clearToast: () => set({ toastMessage: null }),
}));
