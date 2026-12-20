import type { AudioFormatInfo } from '../types/music';

export function formatDuration(seconds: number | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatAudioBadge(format?: AudioFormatInfo, isLive?: boolean): {
  label: string;
  detail: string;
  tier: 'hires' | 'lossless' | 'live' | 'standard';
} {
  if (isLive) {
    return {
      label: 'LIVE',
      detail: [format?.codec, format?.bitrateKbps ? `${format.bitrateKbps} kbps` : ''].filter(Boolean).join(' · ') || 'Live Stream',
      tier: 'live',
    };
  }
  if (format?.hiRes) {
    const khz = format.sampleRateHz ? `${(format.sampleRateHz / 1000).toFixed(format.sampleRateHz % 1000 === 0 ? 0 : 1)} kHz` : '';
    const bits = format.bitDepth ? `${format.bitDepth}-bit` : '';
    return {
      label: 'Hi-Res Lossless',
      detail: [bits, khz, format.codec].filter(Boolean).join(' / '),
      tier: 'hires',
    };
  }
  if (format?.lossless) {
    const khz = format.sampleRateHz ? `${(format.sampleRateHz / 1000).toFixed(1)} kHz` : '';
    const bits = format.bitDepth ? `${format.bitDepth}-bit` : '16-bit';
    return {
      label: 'Lossless',
      detail: [bits, khz, format.codec].filter(Boolean).join(' / '),
      tier: 'lossless',
    };
  }
  if (format?.codec === 'YouTube') {
    return {
      label: 'YouTube · Screen-On',
      detail: 'Official YouTube IFrame Player (Screen-On Mode)',
      tier: 'standard',
    };
  }
  const codec = format?.codec || 'AAC';
  const kbps = format?.bitrateKbps ? `${format.bitrateKbps} kbps` : '';
  return {
    label: codec,
    detail: [codec, kbps].filter(Boolean).join(' · '),
    tier: 'standard',
  };
}

export function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 18) return 'Good Afternoon';
  return 'Good Evening';
}
