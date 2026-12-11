import { createMusicError, type MusicInfrastructureError } from '../errors/musicErrors';
import type { OwnershipClassification } from '../sources/types/source.types';

export interface OfflineEligibilityInput {
  trackId: string;
  sourceUrl?: string | null;
  ownershipClass?: OwnershipClassification;
  downloadEligible?: boolean;
  licenseName?: string | null;
  licenseUrl?: string | null;
  expiresAtMs?: number | null;
}

export interface OfflineEligibilityResult {
  eligible: boolean;
  reason?: string;
  error?: MusicInfrastructureError;
}

export function evaluateOfflineEligibility(
  input: OfflineEligibilityInput
): OfflineEligibilityResult {
  if (!input.sourceUrl) {
    const msg = 'Cannot download track because no playable audio URL is attached.';
    return {
      eligible: false,
      reason: msg,
      error: createMusicError('DOWNLOAD_NOT_PERMITTED', msg),
    };
  }

  if (
    input.expiresAtMs !== null &&
    input.expiresAtMs !== undefined &&
    Number.isFinite(input.expiresAtMs) &&
    input.expiresAtMs <= Date.now()
  ) {
    const msg = 'Cannot download from an expired authorization URL.';
    return {
      eligible: false,
      reason: msg,
      error: createMusicError('AUDIO_SOURCE_EXPIRED', msg, { retryable: true }),
    };
  }

  if (input.ownershipClass === 'licensed-stream') {
    const msg = 'Licensed streaming-only sources prohibit creating persistent offline copies.';
    return {
      eligible: false,
      reason: msg,
      error: createMusicError('DOWNLOAD_NOT_PERMITTED', msg),
    };
  }

  if (!input.downloadEligible && input.ownershipClass !== 'user-owned') {
    const msg =
      'Download rejected: only user-owned files and explicitly downloadable Public Domain / Creative Commons tracks may be stored offline.';
    return {
      eligible: false,
      reason: msg,
      error: createMusicError('DOWNLOAD_NOT_PERMITTED', msg),
    };
  }

  return { eligible: true };
}
