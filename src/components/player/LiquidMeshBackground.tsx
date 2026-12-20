import type { ThemePalette } from '../../types/music';

interface LiquidMeshBackgroundProps {
  palette: ThemePalette;
}

export function LiquidMeshBackground({ palette }: LiquidMeshBackgroundProps) {
  return (
    <div className="liquid-mesh-container" aria-hidden="true">
      <div
        className="absolute inset-0 transition-colors duration-1000"
        style={{ backgroundColor: palette.deep }}
      />
      <div
        className="liquid-blob liquid-blob-1"
        style={{ backgroundColor: palette.dominant }}
      />
      <div
        className="liquid-blob liquid-blob-2"
        style={{ backgroundColor: palette.vibrant }}
      />
      <div
        className="liquid-blob liquid-blob-3"
        style={{ backgroundColor: palette.muted }}
      />
      <div
        className="liquid-blob liquid-blob-4"
        style={{ backgroundColor: palette.vibrant }}
      />
      {/* Subtle Apple Music contrast scrim so white text & icons remain >= 4.5:1 */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.34) 55%, rgba(0,0,0,0.56) 100%)',
        }}
      />
    </div>
  );
}
