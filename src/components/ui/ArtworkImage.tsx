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
  eager = false,
  circular = false,
  aspectRatio = '1 / 1',
}: ArtworkImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = failedSrc === src;

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={className}
        style={{
          aspectRatio,
          borderRadius: circular ? '50%' : undefined,
          background:
            'radial-gradient(circle at 35% 30%, var(--v-burgundy-wash), var(--v-surface-solid) 75%)',
          border: '1px solid var(--v-border)',
          display: 'grid',
          placeItems: 'center',
          color: 'var(--v-text-muted)',
          fontSize: 12,
          fontWeight: 600,
          letterSpacing: '0.16em',
          ...style,
        }}
      >
        VELORA
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailedSrc(src)}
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
