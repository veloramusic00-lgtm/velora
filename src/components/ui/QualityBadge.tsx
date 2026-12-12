import type { QualityBadgeType } from '../../types/velora';

interface QualityBadgeProps {
  badge: QualityBadgeType | 'Demo';
}

export function QualityBadge({ badge }: QualityBadgeProps) {
  const cls =
    badge === 'High Resolution' ||
    badge === 'High-Res Container' ||
    badge === 'FLAC' ||
    badge === 'ALAC' ||
    badge === 'WAV'
      ? 'v-badge v-badge--hires'
      : badge === 'Lossless'
      ? 'v-badge v-badge--lossless'
      : badge === 'Demo'
      ? 'v-badge v-badge--demo'
      : 'v-badge';

  return <span className={cls}>{badge}</span>;
}
