import { ArtworkImage } from '../ui/ArtworkImage';

interface CircularArtworkProps {
  src: string;
  alt: string;
  size?: number;
  isPlaying?: boolean;
}

export function CircularArtwork({ src, alt, size = 204, isPlaying = false }: CircularArtworkProps) {
  return (
    <div
      style={{
        position: 'relative',
        width: size,
        height: size,
        borderRadius: '50%',
        padding: 3,
        background:
          'linear-gradient(145deg, rgba(255, 224, 216, 0.82), rgba(239, 54, 70, 0.55) 55%, rgba(255, 255, 255, 0.25))',
        boxShadow: isPlaying
          ? '0 0 48px var(--v-glow), 0 18px 42px rgba(0, 0, 0, 0.55)'
          : '0 14px 36px rgba(0, 0, 0, 0.48)',
        transition: 'box-shadow 300ms var(--v-ease-standard), transform 300ms var(--v-ease-standard)',
        transform: isPlaying ? 'scale(1.015)' : 'scale(1)',
        flexShrink: 0,
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: '50%',
          overflow: 'hidden',
          backgroundColor: 'var(--v-surface-solid)',
        }}
      >
        <ArtworkImage
          src={src}
          alt={alt}
          circular
          eager
          style={{
            width: '100%',
            height: '100%',
            transition: 'opacity 260ms var(--v-ease-standard)',
          }}
        />
      </div>
    </div>
  );
}
