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
  /** Optional short initials (1-2 chars) shown inside the neutral placeholder when no verified image exists. */
  initials?: string;
}

export function ArtworkImage({
  src,
  alt,
  className = '',
  style,
  eager = false,
  circular = false,
  aspectRatio = '1 / 1',
  initials,
}: ArtworkImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = src.trim();
  const failed = !cleanSrc || failedSrc === cleanSrc;

  if (failed) {
    const badgeText = initials?.trim().slice(0, 2).toUpperCase() ?? '';
    return (
      <div
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
        aria-hidden={!alt ? true : undefined}
        className={className}
        style={{
          aspectRatio,
          borderRadius: circular ? '50%' : undefined,
          background: 'var(--v-surface-solid)',
          border: '1px solid var(--v-border)',
          display: 'grid',
          placeItems: 'center',
          color: 'var(--v-text-muted)',
          fontWeight: 600,
          fontSize: 13,
          letterSpacing: '0.04em',
          userSelect: 'none',
          ...style,
        }}
      >
        {badgeText ? <span aria-hidden="true">{badgeText}</span> : <Disc3 size={22} aria-hidden="true" />}
      </div>
    );
  }

  return (
    <img
      src={cleanSrc}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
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
