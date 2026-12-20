import { useEffect, useRef, useState } from 'react';
import { Download, Share2 } from 'lucide-react';
import type { SyncedLyricLine, ThemePalette, Track } from '../../types/music';
import { ModalDialog } from '../common/ModalDialog';

interface ShareLyricCardModalProps {
  open: boolean;
  onClose: () => void;
  track: Track;
  artworkUrl?: string;
  palette: ThemePalette;
  lines: SyncedLyricLine[];
  activeIndex: number;
}

export function ShareLyricCardModal({
  open,
  onClose,
  track,
  artworkUrl,
  palette,
  lines,
  activeIndex,
}: ShareLyricCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selectedStart, setSelectedStart] = useState(Math.max(0, activeIndex));
  const [lineCount, setLineCount] = useState(3);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedStart(Math.max(0, activeIndex));
      setStatus(null);
    }
  }, [open, activeIndex]);

  const excerpt = lines.slice(selectedStart, selectedStart + lineCount).map((l) => l.text);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 720;
    const H = 1280;
    canvas.width = W;
    canvas.height = H;

    const drawCard = (img?: HTMLImageElement) => {
      // Liquid mesh gradient background
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, palette.dominant);
      bg.addColorStop(0.5, palette.vibrant);
      bg.addColorStop(1, palette.deep);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Soft ambient circles
      const glow = ctx.createRadialGradient(W * 0.2, H * 0.22, 20, W * 0.2, H * 0.22, 420);
      glow.addColorStop(0, 'rgba(255,255,255,0.22)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // Scrim for crisp white lyric contrast
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(0, 0, W, H);

      // Top artwork + track info card
      const pad = 64;
      const artSize = 112;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(pad, 120, artSize, artSize, 22);
      ctx.clip();
      if (img) {
        ctx.drawImage(img, pad, 120, artSize, artSize);
      } else {
        ctx.fillStyle = '#FA243C';
        ctx.fillRect(pad, 120, artSize, artSize);
      }
      ctx.restore();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 34px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(track.title.slice(0, 26), pad + artSize + 26, 168);

      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = '500 26px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(track.artist.slice(0, 32), pad + artSize + 26, 208);

      // Lyrics excerpt (wrapped nicely)
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 50px -apple-system, BlinkMacSystemFont, sans-serif';
      let y = 390;
      const maxWidth = W - pad * 2;
      const displayLines = excerpt.length > 0 ? excerpt : [track.title];

      for (const lyric of displayLines) {
        const words = lyric.split(' ');
        let current = '';
        for (const word of words) {
          const test = current ? `${current} ${word}` : word;
          if (ctx.measureText(test).width > maxWidth && current) {
            ctx.fillText(current, pad, y);
            y += 66;
            current = word;
          } else {
            current = test;
          }
        }
        if (current) {
          ctx.fillText(current, pad, y);
          y += 88;
        }
      }

      // iMusic subtle footer badge
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = '600 24px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText('♪ iMusic', pad, H - 84);
    };

    if (artworkUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => drawCard(img);
      img.onerror = () => drawCard();
      img.src = artworkUrl;
    } else {
      drawCard();
    }
  }, [open, track, artworkUrl, palette, excerpt]);

  const handleSaveOrShare = async (preferShare: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], `${track.title.replace(/\W+/g, '_')}-lyrics.png`, { type: 'image/png' });

      if (preferShare && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `${track.title} — ${track.artist}`,
          });
          setStatus('Shared!');
          return;
        } catch {
          // User cancelled or fallback to download
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus('Saved 9:16 Lyric Card PNG');
    }, 'image/png');
  };

  return (
    <ModalDialog open={open} onClose={onClose} title="Share Lyric Card" subtitle="9:16 Apple Music Story Card">
      <div className="space-y-4">
        <div className="flex justify-center">
          <canvas
            ref={canvasRef}
            className="w-[216px] h-[384px] rounded-[20px] shadow-xl border border-[var(--separator)]"
          />
        </div>

        {lines.length > 1 && (
          <div className="flex items-center justify-between gap-2 text-[13px]">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedStart((s) => Math.max(0, s - 1))}
                className="px-3 py-1.5 rounded-full bg-[var(--bg-secondary)] font-medium cursor-pointer"
              >
                Prev Line
              </button>
              <button
                type="button"
                onClick={() => setSelectedStart((s) => Math.min(Math.max(0, lines.length - 1), s + 1))}
                className="px-3 py-1.5 rounded-full bg-[var(--bg-secondary)] font-medium cursor-pointer"
              >
                Next Line
              </button>
            </div>
            <select
              aria-label="Number of lyric lines"
              value={lineCount}
              onChange={(e) => setLineCount(Number(e.target.value))}
              className="px-3 py-1.5 rounded-full bg-[var(--bg-secondary)] text-[var(--text-primary)] font-medium"
            >
              <option value={2}>2 lines</option>
              <option value={3}>3 lines</option>
              <option value={4}>4 lines</option>
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => void handleSaveOrShare(true)}
            className="h-11 rounded-[12px] bg-[#fa243c] text-white font-semibold text-[15px] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Share2 size={17} />
            Share
          </button>
          <button
            type="button"
            onClick={() => void handleSaveOrShare(false)}
            className="h-11 rounded-[12px] bg-[var(--bg-secondary)] text-[var(--text-primary)] font-semibold text-[15px] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download size={17} />
            Save PNG
          </button>
        </div>

        {status && <p className="text-center text-[13px] text-[#fa243c] font-medium">{status}</p>}
      </div>
    </ModalDialog>
  );
}
