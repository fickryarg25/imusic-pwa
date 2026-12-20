import type { Track } from '../types/music';
import { getMediaObjectUrl } from '../db/opfsStorage';
import { EqualizerGraph, replayGainDbToLinear } from './EqualizerGraph';

export interface AudioEngineCallbacks {
  onTimeUpdate: (currentSec: number, durationSec: number) => void;
  onPlayStateChange: (isPlaying: boolean, isBuffering: boolean) => void;
  onTrackEnded: () => void;
  onError: (message: string) => void;
  onCrossfadeTrigger?: () => Track | null;
}

/**
 * Dual-Deck iPhone Background-Safe Audio Engine.
 *
 * iOS Safari PWA Engineering Strategy:
 * 1. Configures `navigator.audioSession.type = 'playback'` where available (iOS 17+)
 *    so audio continues cleanly even if the hardware silent switch is on.
 * 2. When the iPhone screen is locked (`document.hidden === true`), always reuses
 *    the ALREADY-UNLOCKED active `<audio>` deck on `ended` to advance tracks without
 *    triggering Safari's background autoplay block.
 * 3. When foregrounded and crossfade > 0, fades between Deck A and Deck B with
 *    equal-power cosine curves.
 * 4. Default mode plays directly through HTMLAudioElement (zero CORS audio-muting risk);
 *    optional Studio EQ Mode routes through Web Audio `EqualizerGraph` (10-band EQ + ReplayGain).
 */
export class AudioEngine {
  private decks: [HTMLAudioElement, HTMLAudioElement];
  private activeDeckIndex: 0 | 1 = 0;
  private eqGraph = new EqualizerGraph();
  private callbacks: AudioEngineCallbacks;

  private userVolume = 1.0;
  private studioDspMode = false;
  private replayGainEnabled = true;
  private replayGainAlbumMode = false;
  private crossfadeSec = 0;

  private currentTrack: Track | null = null;
  private crossfadeInProgress = false;
  private crossfadeRafId: number | null = null;
  private crossfadeTriggeredForTrackId: string | null = null;

  constructor(callbacks: AudioEngineCallbacks) {
    this.callbacks = callbacks;
    this.configureIosAudioSession();
    this.decks = [this.createAudioElement(), this.createAudioElement()];
    this.bindDeckEvents(0);
    this.bindDeckEvents(1);
  }

  private configureIosAudioSession(): void {
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Older Safari or non-WebKit
    }
  }

  private createAudioElement(): HTMLAudioElement {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.setAttribute('playsinline', 'true');
    audio.setAttribute('webkit-playsinline', 'true');
    return audio;
  }

  private get activeDeck(): HTMLAudioElement {
    return this.decks[this.activeDeckIndex];
  }

  private get standbyDeck(): HTMLAudioElement {
    return this.decks[this.activeDeckIndex === 0 ? 1 : 0];
  }

  private bindDeckEvents(index: 0 | 1): void {
    const deck = this.decks[index];

    deck.addEventListener('timeupdate', () => {
      if (index !== this.activeDeckIndex) return;
      const current = Number.isFinite(deck.currentTime) ? deck.currentTime : 0;
      const dur =
        Number.isFinite(deck.duration) && deck.duration > 0
          ? deck.duration
          : this.currentTrack?.durationSec ?? 0;

      this.callbacks.onTimeUpdate(current, dur);

      // Foreground crossfade trigger
      if (
        !document.hidden &&
        !this.currentTrack?.isLive &&
        this.crossfadeSec > 0 &&
        dur > this.crossfadeSec + 3 &&
        !this.crossfadeInProgress &&
        this.crossfadeTriggeredForTrackId !== this.currentTrack?.id &&
        dur - current <= this.crossfadeSec
      ) {
        const nextTrack = this.callbacks.onCrossfadeTrigger?.();
        if (nextTrack) {
          this.crossfadeTriggeredForTrackId = this.currentTrack?.id ?? null;
          void this.performCrossfadeTo(nextTrack);
        }
      }
    });

    deck.addEventListener('play', () => {
      if (index !== this.activeDeckIndex) return;
      this.callbacks.onPlayStateChange(true, false);
    });

    deck.addEventListener('playing', () => {
      if (index !== this.activeDeckIndex) return;
      this.callbacks.onPlayStateChange(true, false);
    });

    deck.addEventListener('waiting', () => {
      if (index !== this.activeDeckIndex) return;
      this.callbacks.onPlayStateChange(!deck.paused, true);
    });

    deck.addEventListener('pause', () => {
      if (index !== this.activeDeckIndex) return;
      if (!this.crossfadeInProgress) {
        this.callbacks.onPlayStateChange(false, false);
      }
    });

    deck.addEventListener('ended', () => {
      if (index !== this.activeDeckIndex) return;
      if (!this.crossfadeInProgress) {
        this.callbacks.onTrackEnded();
      }
    });

    deck.addEventListener('error', () => {
      if (index !== this.activeDeckIndex) return;
      const errCode = deck.error?.code;
      const msg =
        errCode === 4
          ? 'Audio format or stream URL could not be loaded on this device.'
          : 'Playback stream interrupted. Try again or check connection.';
      this.callbacks.onPlayStateChange(false, false);
      this.callbacks.onError(msg);
    });
  }

  private async resolvePlayableUrl(track: Track): Promise<{ url: string; isLocalBlob: boolean } | null> {
    if (track.opfsFileKey) {
      const objUrl = await getMediaObjectUrl(track.opfsFileKey);
      if (objUrl) return { url: objUrl, isLocalBlob: true };
    }
    if (track.streamUrl) {
      return { url: track.streamUrl, isLocalBlob: false };
    }
    return null;
  }

  private applyReplayGain(track: Track, deck: HTMLAudioElement): void {
    const gainDb = this.replayGainEnabled
      ? this.replayGainAlbumMode
        ? track.replayGainAlbumDb ?? track.replayGainTrackDb
        : track.replayGainTrackDb ?? track.replayGainAlbumDb
      : undefined;

    const linear = replayGainDbToLinear(gainDb, 0, this.studioDspMode ? 1.8 : 1.0);
    if (this.studioDspMode && this.eqGraph.isAttached(deck)) {
      this.eqGraph.setReplayGainLinear(linear);
      deck.volume = this.userVolume;
    } else {
      deck.volume = Math.max(0, Math.min(1, this.userVolume * Math.min(1, linear)));
    }
  }

  async loadAndPlay(track: Track, startSec = 0): Promise<boolean> {
    this.cancelCrossfade();
    this.standbyDeck.pause();

    const resolved = await this.resolvePlayableUrl(track);
    if (!resolved) {
      this.callbacks.onError('No playable stream or offline audio file found for this track.');
      return false;
    }

    this.currentTrack = track;
    this.crossfadeTriggeredForTrackId = null;

    const deck = this.activeDeck;

    // Only set anonymous CORS if Studio DSP mode is requested AND deck is not already attached
    if (this.studioDspMode) {
      if (resolved.isLocalBlob) {
        deck.removeAttribute('crossorigin');
      } else {
        deck.crossOrigin = 'anonymous';
      }
      this.eqGraph.attachElement(deck);
      this.eqGraph.resumeIfNeeded();
    } else if (!this.eqGraph.isAttached(deck)) {
      deck.removeAttribute('crossorigin');
    }

    deck.src = resolved.url;
    this.applyReplayGain(track, deck);
    deck.load();

    if (startSec > 0 && !track.isLive) {
      const seekOnce = () => {
        try {
          deck.currentTime = startSec;
        } catch {
          // Ignore seek errors on streaming media
        }
        deck.removeEventListener('loadedmetadata', seekOnce);
      };
      deck.addEventListener('loadedmetadata', seekOnce);
    }

    this.callbacks.onPlayStateChange(true, true);

    try {
      await deck.play();
      return true;
    } catch {
      // If CORS blocked a remote stream while Studio EQ was active, retry cleanly without CORS on standby deck
      if (this.studioDspMode && !resolved.isLocalBlob) {
        const fallbackIdx: 0 | 1 = this.activeDeckIndex === 0 ? 1 : 0;
        const fallbackDeck = this.decks[fallbackIdx];
        if (!this.eqGraph.isAttached(fallbackDeck)) {
          this.activeDeckIndex = fallbackIdx;
          fallbackDeck.removeAttribute('crossorigin');
          fallbackDeck.src = resolved.url;
          fallbackDeck.volume = this.userVolume;
          fallbackDeck.load();
          try {
            await fallbackDeck.play();
            return true;
          } catch {
            // Fall through to error
          }
        }
      }
      this.callbacks.onPlayStateChange(false, false);
      this.callbacks.onError('Tap Play to start audio (iOS requires a direct tap for the first track).');
      return false;
    }
  }

  private async performCrossfadeTo(nextTrack: Track): Promise<void> {
    const resolved = await this.resolvePlayableUrl(nextTrack);
    if (!resolved) return;

    this.crossfadeInProgress = true;
    const outgoing = this.activeDeck;
    const incomingIdx: 0 | 1 = this.activeDeckIndex === 0 ? 1 : 0;
    const incoming = this.decks[incomingIdx];

    if (this.studioDspMode) {
      if (!resolved.isLocalBlob) incoming.crossOrigin = 'anonymous';
      this.eqGraph.attachElement(incoming);
    } else if (!this.eqGraph.isAttached(incoming)) {
      incoming.removeAttribute('crossorigin');
    }

    incoming.src = resolved.url;
    incoming.volume = 0;
    incoming.load();

    try {
      await incoming.play();
    } catch {
      this.crossfadeInProgress = false;
      return;
    }

    const durationMs = Math.max(800, this.crossfadeSec * 1000);
    const startTime = performance.now();
    const startVol = outgoing.volume;
    const targetVol = this.userVolume;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      // Equal-power cosine/sine curve for smooth studio transition
      const outGain = Math.cos(progress * Math.PI * 0.5);
      const inGain = Math.sin(progress * Math.PI * 0.5);

      outgoing.volume = Math.max(0, Math.min(1, startVol * outGain));
      incoming.volume = Math.max(0, Math.min(1, targetVol * inGain));

      if (progress < 1) {
        this.crossfadeRafId = requestAnimationFrame(step);
      } else {
        outgoing.pause();
        outgoing.volume = targetVol;
        this.activeDeckIndex = incomingIdx;
        this.currentTrack = nextTrack;
        this.crossfadeInProgress = false;
        this.crossfadeRafId = null;
        this.applyReplayGain(nextTrack, incoming);
      }
    };

    this.crossfadeRafId = requestAnimationFrame(step);
  }

  private cancelCrossfade(): void {
    if (this.crossfadeRafId !== null) {
      cancelAnimationFrame(this.crossfadeRafId);
      this.crossfadeRafId = null;
    }
    this.crossfadeInProgress = false;
  }

  async play(): Promise<void> {
    this.eqGraph.resumeIfNeeded();
    try {
      await this.activeDeck.play();
    } catch {
      this.callbacks.onError('Unable to resume playback.');
    }
  }

  pause(): void {
    this.cancelCrossfade();
    this.activeDeck.pause();
    this.standbyDeck.pause();
  }

  seek(seconds: number): void {
    if (this.currentTrack?.isLive) return;
    const deck = this.activeDeck;
    const dur = Number.isFinite(deck.duration) ? deck.duration : this.currentTrack?.durationSec ?? 0;
    const clamped = Math.max(0, Math.min(dur || seconds, seconds));
    try {
      deck.currentTime = clamped;
      this.callbacks.onTimeUpdate(clamped, dur);
    } catch {
      // Ignore if media not seekable yet
    }
  }

  setVolume(volume: number): void {
    this.userVolume = Math.max(0, Math.min(1, volume));
    if (this.currentTrack) {
      this.applyReplayGain(this.currentTrack, this.activeDeck);
    } else {
      this.activeDeck.volume = this.userVolume;
    }
  }

  setCrossfadeSeconds(seconds: number): void {
    this.crossfadeSec = Math.max(0, Math.min(12, seconds));
  }

  setReplayGainConfig(enabled: boolean, albumMode: boolean): void {
    this.replayGainEnabled = enabled;
    this.replayGainAlbumMode = albumMode;
    if (this.currentTrack) {
      this.applyReplayGain(this.currentTrack, this.activeDeck);
    }
  }

  setStudioDspMode(enabled: boolean): void {
    this.studioDspMode = enabled;
    if (enabled) {
      this.eqGraph.attachElement(this.activeDeck);
    }
    this.eqGraph.setEnabled(enabled);
  }

  updateEqualizer(enabled: boolean, gains: number[], bassBoostDb: number): void {
    this.eqGraph.setBandGains(gains);
    this.eqGraph.setBassBoost(bassBoostDb);
    if (enabled && this.studioDspMode) {
      this.eqGraph.attachElement(this.activeDeck);
      this.eqGraph.setEnabled(true);
    } else {
      this.eqGraph.setEnabled(false);
    }
  }

  getCurrentTime(): number {
    return Number.isFinite(this.activeDeck.currentTime) ? this.activeDeck.currentTime : 0;
  }

  getDuration(): number {
    const d = this.activeDeck.duration;
    return Number.isFinite(d) && d > 0 ? d : this.currentTrack?.durationSec ?? 0;
  }
}
