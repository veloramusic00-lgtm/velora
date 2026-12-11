import type { QualityTier, QualityVersionOption } from './Quality.types';

const TIER_RANK: Record<QualityTier, number> = {
  'hi-res': 5,
  'cd-quality': 4,
  lossless: 3,
  lossy: 2,
  unknown: 1,
};

export function compareQualityVersions(
  versions: QualityVersionOption[]
): QualityVersionOption[] {
  return [...versions].sort((a, b) => {
    const tierDiff = TIER_RANK[b.tier] - TIER_RANK[a.tier];
    if (tierDiff !== 0) return tierDiff;
    const srDiff = (b.sampleRateHz ?? 0) - (a.sampleRateHz ?? 0);
    if (srDiff !== 0) return srDiff;
    const bdDiff = (b.bitDepth ?? 0) - (a.bitDepth ?? 0);
    if (bdDiff !== 0) return bdDiff;
    return (b.bitrateKbps ?? 0) - (a.bitrateKbps ?? 0);
  });
}

export function describeVersionComparison(
  selected: QualityVersionOption,
  reference: QualityVersionOption
): string {
  if (selected.id === reference.id) return 'Selected version';
  if (selected.isLossless && !reference.isLossless) {
    return 'Preserves lossless audio compared to lossy stream';
  }
  if (!selected.isLossless && reference.isLossless) {
    return 'Lossy version — smaller file size, discards high-frequency fidelity';
  }
  if ((selected.sampleRateHz ?? 0) > (reference.sampleRateHz ?? 0)) {
    return 'Higher sample rate container';
  }
  return `${selected.formatLabel} alternative`;
}
