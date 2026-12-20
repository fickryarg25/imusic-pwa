import { useEffect, useState } from 'react';
import { Music2, Radio } from 'lucide-react';
import { getMediaObjectUrl } from '../../db/opfsStorage';

interface ArtworkImageProps {
  artworkUrl?: string;
  artworkBlobKey?: string;
  alt: string;
  className?: string;
  isLive?: boolean;
  iconSize?: number;
}

export function ArtworkImage({
  artworkUrl,
  artworkBlobKey,
  alt,
  className = 'w-12 h-12 rounded-lg',
  isLive = false,
  iconSize = 20,
}: ArtworkImageProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (artworkUrl || !artworkBlobKey) {
      setBlobUrl(null);
      return;
    }
    let active = true;
    void getMediaObjectUrl(artworkBlobKey).then((url) => {
      if (active) setBlobUrl(url);
    });
    return () => {
      active = false;
    };
  }, [artworkUrl, artworkBlobKey]);

  const src = artworkUrl || blobUrl;

  if (!src || failed) {
    return (
      <div
        aria-label={alt}
        className={`${className} flex items-center justify-center shrink-0 overflow-hidden bg-gradient-to-br from-[#ff5e7e] via-[#fa243c] to-[#b5122b] text-white/90 select-none`}
      >
        {isLive ? <Radio size={iconSize} /> : <Music2 size={iconSize} />}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`${className} object-cover shrink-0 bg-neutral-800/40 select-none`}
    />
  );
}
