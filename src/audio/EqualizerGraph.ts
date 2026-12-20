import type { EqualizerPreset } from '../types/music';

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_LABELS = ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'] as const;

export const MIN_EQ_DB = -12;
export const MAX_EQ_DB = 12;

export const BUILTIN_EQ_PRESETS: EqualizerPreset[] = [
  { id: 'flat', name: 'Flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], bassBoostDb: 0 },
  { id: 'bass-boost', name: 'Bass Booster', gains: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0], bassBoostDb: 4 },
  { id: 'late-night', name: 'Late Night', gains: [3, 2, 0, -1, 1, 2, 1, 0, -1, -2], bassBoostDb: 1 },
  { id: 'acoustic', name: 'Acoustic', gains: [3, 2, 1, 0, 1, 1, 2, 3, 2, 1], bassBoostDb: 0 },
  { id: 'electronic', name: 'Electronic', gains: [5, 4, 1, 0, -2, 1, 2, 4, 5, 4], bassBoostDb: 3 },
  { id: 'hip-hop', name: 'Hip-Hop', gains: [5, 4, 2, 1, -1, -1, 1, 0, 2, 3], bassBoostDb: 3 },
  { id: 'jazz', name: 'Jazz', gains: [3, 2, 1, 2, -1, -1, 0, 2, 3, 3], bassBoostDb: 0 },
  { id: 'pop', name: 'Pop', gains: [-1, 1, 3, 4, 3, 0, -1, 1, 2, 3], bassBoostDb: 1 },
  { id: 'rock', name: 'Rock', gains: [4, 3, 2, 0, -1, 0, 2, 3, 4, 4], bassBoostDb: 2 },
  { id: 'vocal', name: 'Vocal Booster', gains: [-2, -2, -1, 1, 4, 5, 4, 2, 0, -1], bassBoostDb: 0 },
  { id: 'rnb', name: 'R&B', gains: [4, 6, 3, 1, -1, 1, 2, 2, 3, 3], bassBoostDb: 2 },
];

export function clampEqGain(db: number): number {
  if (!Number.isFinite(db)) return 0;
  return Math.max(MIN_EQ_DB, Math.min(MAX_EQ_DB, Math.round(db * 10) / 10));
}

/**
 * Converts ReplayGain dB adjustment + optional preamp dB into a safe linear gain factor.
 * Prevents digital clipping while normalizing perceived loudness across tracks.
 */
export function replayGainDbToLinear(
  gainDb: number | undefined,
  preampDb = 0,
  maxLinear = 1.8
): number {
  if (gainDb === undefined || !Number.isFinite(gainDb)) return 1.0;
  const totalDb = Math.max(-18, Math.min(9, gainDb + preampDb));
  const linear = Math.pow(10, totalDb / 20);
  return Math.max(0.1, Math.min(maxLinear, linear));
}

/**
 * Web Audio 10-band equalizer + bass shelf + ReplayGain + soft compressor graph.
 * Attaches lazily only when Studio EQ Mode is enabled by the user.
 */
export class EqualizerGraph {
  private ctx: AudioContext | null = null;
  private filters: BiquadFilterNode[] = [];
  private bassNode: BiquadFilterNode | null = null;
  private replayGainNode: GainNode | null = null;
  private masterGainNode: GainNode | null = null;
  private compressorNode: DynamicsCompressorNode | null = null;
  private connectedElements = new WeakMap<HTMLAudioElement, MediaElementAudioSourceNode>();

  private eqEnabled = false;
  private gains: number[] = Array(10).fill(0);
  private bassBoostDb = 0;
  private replayGainLinear = 1.0;

  ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.buildChain(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private buildChain(ctx: AudioContext): void {
    this.replayGainNode = ctx.createGain();
    this.replayGainNode.gain.value = this.replayGainLinear;

    this.bassNode = ctx.createBiquadFilter();
    this.bassNode.type = 'lowshelf';
    this.bassNode.frequency.value = 90;
    this.bassNode.gain.value = this.eqEnabled ? this.bassBoostDb : 0;

    this.filters = EQ_FREQUENCIES.map((freq, idx) => {
      const filter = ctx.createBiquadFilter();
      if (idx === 0) filter.type = 'lowshelf';
      else if (idx === EQ_FREQUENCIES.length - 1) filter.type = 'highshelf';
      else filter.type = 'peaking';
      filter.frequency.value = freq;
      filter.Q.value = 1.4;
      filter.gain.value = this.eqEnabled ? this.gains[idx] : 0;
      return filter;
    });

    this.compressorNode = ctx.createDynamicsCompressor();
    this.compressorNode.threshold.value = -2;
    this.compressorNode.knee.value = 12;
    this.compressorNode.ratio.value = 4;
    this.compressorNode.attack.value = 0.005;
    this.compressorNode.release.value = 0.15;

    this.masterGainNode = ctx.createGain();
    this.masterGainNode.gain.value = 1.0;

    let cursor: AudioNode = this.replayGainNode;
    cursor.connect(this.bassNode);
    cursor = this.bassNode;
    for (const f of this.filters) {
      cursor.connect(f);
      cursor = f;
    }
    cursor.connect(this.compressorNode);
    this.compressorNode.connect(this.masterGainNode);
    this.masterGainNode.connect(ctx.destination);
  }

  attachElement(el: HTMLAudioElement): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.replayGainNode) return false;
    if (this.connectedElements.has(el)) return true;

    try {
      const source = ctx.createMediaElementSource(el);
      source.connect(this.replayGainNode);
      this.connectedElements.set(el, source);
      return true;
    } catch {
      return false;
    }
  }

  isAttached(el: HTMLAudioElement): boolean {
    return this.connectedElements.has(el);
  }

  setEnabled(enabled: boolean): void {
    this.eqEnabled = enabled;
    this.applyFilterValues();
  }

  setBandGains(gains: number[]): void {
    this.gains = EQ_FREQUENCIES.map((_, i) => clampEqGain(gains[i] ?? 0));
    this.applyFilterValues();
  }

  setBassBoost(db: number): void {
    this.bassBoostDb = Math.max(0, Math.min(10, db));
    this.applyFilterValues();
  }

  setReplayGainLinear(linear: number): void {
    this.replayGainLinear = linear;
    if (this.replayGainNode && this.ctx) {
      this.replayGainNode.gain.setTargetAtTime(linear, this.ctx.currentTime, 0.04);
    }
  }

  private applyFilterValues(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.filters.forEach((f, idx) => {
      const target = this.eqEnabled ? this.gains[idx] : 0;
      f.gain.setTargetAtTime(target, now, 0.025);
    });
    if (this.bassNode) {
      this.bassNode.gain.setTargetAtTime(this.eqEnabled ? this.bassBoostDb : 0, now, 0.025);
    }
  }

  resumeIfNeeded(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }
}
