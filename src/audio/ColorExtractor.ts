import type { ThemePalette } from '../types/music';

const paletteCache = new Map<string, ThemePalette>();

export const DEFAULT_PALETTE: ThemePalette = {
  dominant: '#5e1428',
  vibrant: '#fa243c',
  muted: '#2e1635',
  deep: '#0e0c14',
};

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function rgbSaturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function rgbBrightness(r: number, g: number, b: number): number {
  return (r * 0.299 + g * 0.587 + b * 0.114) / 255;
}

/**
 * Deterministic rich fallback palette derived from track metadata when an external
 * artwork host omits CORS pixel readback headers.
 */
export function fallbackPaletteFromSeed(seed: string): ThemePalette {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const h1 = Math.abs(hash) % 360;
  const h2 = (h1 + 38) % 360;
  const h3 = (h1 + 205) % 360;
  return {
    dominant: `hsl(${h1}, 58%, 28%)`,
    vibrant: `hsl(${h2}, 72%, 44%)`,
    muted: `hsl(${h3}, 44%, 22%)`,
    deep: `hsl(${h1}, 36%, 10%)`,
  };
}

/**
 * Extracts a 4-color Liquid Mesh palette from album artwork using a lightweight
 * 24×24 offscreen canvas bucket quantifier. Keeps text readability high by clamping
 * overly bright colors into rich Apple Music dark-surface tones.
 */
export async function extractPaletteFromArtwork(
  imageUrl: string | undefined,
  seed: string
): Promise<ThemePalette> {
  const cacheKey = imageUrl || `seed:${seed}`;
  const cached = paletteCache.get(cacheKey);
  if (cached) return cached;

  if (!imageUrl || typeof document === 'undefined') {
    const fallback = fallbackPaletteFromSeed(seed);
    paletteCache.set(cacheKey, fallback);
    return fallback;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    const finishFallback = () => {
      const fb = fallbackPaletteFromSeed(seed);
      paletteCache.set(cacheKey, fb);
      resolve(fb);
    };

    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return finishFallback();

        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Quantize RGB into 32-level buckets
        const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const key = `${r >> 5},${g >> 5},${b >> 5}`;
          const existing = buckets.get(key);
          if (existing) {
            existing.r += r;
            existing.g += g;
            existing.b += b;
            existing.count += 1;
          } else {
            buckets.set(key, { r, g, b, count: 1 });
          }
        }

        const swatches = Array.from(buckets.values())
          .map((bk) => {
            const r = bk.r / bk.count;
            const g = bk.g / bk.count;
            const b = bk.b / bk.count;
            return {
              r,
              g,
              b,
              count: bk.count,
              sat: rgbSaturation(r, g, b),
              lum: rgbBrightness(r, g, b),
            };
          })
          .sort((a, b) => b.count - a.count);

        if (swatches.length === 0) return finishFallback();

        const capBright = (s: { r: number; g: number; b: number; lum: number }, maxLum = 0.56) => {
          const scale = s.lum > maxLum ? maxLum / Math.max(0.01, s.lum) : 1;
          return rgbToHex(s.r * scale, s.g * scale, s.b * scale);
        };

        const dominantSwatch = swatches[0];
        const vibrantSwatch =
          [...swatches]
            .filter((s) => s.lum > 0.14 && s.lum < 0.88)
            .sort((a, b) => b.sat * Math.sqrt(b.count) - a.sat * Math.sqrt(a.count))[0] ??
          dominantSwatch;

        const secondarySwatch =
          swatches.find(
            (s) =>
              Math.abs(s.r - vibrantSwatch.r) +
                Math.abs(s.g - vibrantSwatch.g) +
                Math.abs(s.b - vibrantSwatch.b) >
              120
          ) ?? swatches[Math.min(2, swatches.length - 1)];

        const deepSwatch = {
          r: dominantSwatch.r * 0.24,
          g: dominantSwatch.g * 0.24,
          b: dominantSwatch.b * 0.24,
          lum: dominantSwatch.lum * 0.24,
        };

        const palette: ThemePalette = {
          dominant: capBright(dominantSwatch, 0.45),
          vibrant: capBright(vibrantSwatch, 0.58),
          muted: capBright(secondarySwatch, 0.42),
          deep: rgbToHex(deepSwatch.r, deepSwatch.g, deepSwatch.b),
        };

        paletteCache.set(cacheKey, palette);
        resolve(palette);
      } catch {
        finishFallback();
      }
    };

    img.onerror = finishFallback;
    img.src = imageUrl;
  });
}
