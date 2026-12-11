import { createMusicError } from '../../errors/musicErrors';
import { musicBrainzProvider, type MusicBrainzProvider } from '../providers/MusicBrainzProvider';
import type { IsrcValidationResult, NormalizedRecordingMetadata } from '../types/metadata.types';
import { validateIsrc } from '../utils/metadataValidator';

export interface IsrcLookupResult {
  isrc: string;
  validation: IsrcValidationResult;
  recordings: NormalizedRecordingMetadata[];
  hasMultipleEditions: boolean;
}

export class ISRCResolver {
  private readonly provider: MusicBrainzProvider;

  constructor(provider: MusicBrainzProvider = musicBrainzProvider) {
    this.provider = provider;
  }

  public validate(rawIsrc: string | null | undefined): IsrcValidationResult {
    return validateIsrc(rawIsrc);
  }

  public async resolve(rawIsrc: string, signal?: AbortSignal): Promise<IsrcLookupResult> {
    const validation = this.validate(rawIsrc);
    if (!validation.valid || !validation.normalized) {
      throw createMusicError('ISRC_INVALID', validation.error ?? 'Invalid ISRC format.', {
        provider: 'musicbrainz',
      });
    }

    const recordings = await this.provider.lookupByIsrc(validation.normalized, signal);
    const editionSet = new Set(recordings.map((r) => `${r.normalizedTitle}::${r.editionTag ?? 'std'}`));

    return {
      isrc: validation.normalized,
      validation,
      recordings,
      hasMultipleEditions: recordings.length > 1 || editionSet.size > 1,
    };
  }

  public detectDuplicateByIsrc<T extends { id: string; isrc?: string | null; title?: string; editionTag?: string | null }>(
    items: T[],
    targetIsrc: string
  ): T[] {
    const check = this.validate(targetIsrc);
    if (!check.valid || !check.normalized) return [];
    return items.filter((item) => {
      if (!item.isrc) return false;
      const itemCheck = this.validate(item.isrc);
      return itemCheck.valid && itemCheck.normalized === check.normalized;
    });
  }
}

export const isrcResolver = new ISRCResolver();
