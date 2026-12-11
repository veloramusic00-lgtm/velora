import { musicBrainzProvider, type MusicBrainzProvider } from '../providers/MusicBrainzProvider';
import type {
  MetadataMatchCandidate,
  MusicBrainzSearchQuery,
  NormalizedRecordingMetadata,
} from '../types/metadata.types';
import { ISRCResolver } from './ISRCResolver';
import { metadataMerger, scoreMetadataMatch } from './MetadataMerger';

export class MetadataResolver {
  private readonly mb: MusicBrainzProvider;
  private readonly isrc: ISRCResolver;

  constructor(provider: MusicBrainzProvider = musicBrainzProvider) {
    this.mb = provider;
    this.isrc = new ISRCResolver(this.mb);
  }

  public async identifyTrack(
    query: MusicBrainzSearchQuery,
    existing?: Partial<NormalizedRecordingMetadata>
  ): Promise<{
    candidates: MetadataMatchCandidate[];
    bestMatch: MetadataMatchCandidate | null;
    merged: NormalizedRecordingMetadata | null;
  }> {
    let rawMatches: NormalizedRecordingMetadata[] = [];

    if (query.recordingMbid) {
      rawMatches = [await this.mb.lookupRecording(query.recordingMbid, query.signal)];
    } else if (query.isrc) {
      const isrcRes = await this.isrc.resolve(query.isrc, query.signal);
      rawMatches = isrcRes.recordings;
    } else {
      rawMatches = await this.mb.searchRecordings(query);
    }

    const candidates = rawMatches
      .map((rec) => scoreMetadataMatch(query, rec))
      .sort((a, b) => b.confidence - a.confidence);

    const bestMatch = candidates[0] ?? null;
    const merged =
      bestMatch && existing
        ? metadataMerger.mergeWithUserPriority(existing, bestMatch.recording, bestMatch.confidence)
        : bestMatch?.recording ?? null;

    return { candidates, bestMatch, merged };
  }
}

export const metadataResolver = new MetadataResolver();
