import { Disc3 } from 'lucide-react';
import { useState, type CSSProperties } from 'react';

interface ArtworkImageProps {
  src: string;
  alt: string;
  className?: string;
  style?: CSSProperties;
  eager?: boolean;
  circular?: boolean;
  aspectRatio?: string;
}

export function ArtworkImage({
  src,
  alt,
  className = '',
  style,
  eager: _eager = false,
  circular = false,
  aspectRatio = '1 / 1',
}: ArtworkImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = src.trim();
  const failed = !cleanSrc || failedSrc === cleanSrc;

  if (failed) {
    return (
      <div
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        aria-hidden={!alt ? true : undefined}
        className={className}
        style={{
          aspectRatio,
          borderRadius: circular ? '50%' : undefined,
          background:
            'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.08), var(--v-surface-solid) 75%)',
          border: '1px solid var(--v-border)',
          display: 'grid',
          placeItems: 'center',
          color: 'var(--v-text-muted)',
          ...style,
        }}
      >
        <Disc3 size={22} aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={cleanSrc}
      alt={alt}
      loading={_eager ? 'eager' : 'eager'}
      decoding="async"
      onError={() => setFailedSrc(cleanSrc)}
      className={className}
      style={{
        aspectRatio,
        objectFit: 'cover',
        borderRadius: circular ? '50%' : undefined,
        backgroundColor: 'var(--v-surface-solid)',
        ...style,
      }}
    />
  );
}
