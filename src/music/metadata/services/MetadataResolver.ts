import { musicBrainzProvider, type MusicBrainzProvider } from '../providers/MusicBrainzProvider';
import type {
  MetadataMatchCandidate,
  MusicBrainzSearchQuery,
  NormalizedRecordingMetadata,
} from '../types/metadata.types';
import { ISRCResolver } from './ISRCResolver';
import { metadataMerger, scoreMetadataMatch } from './MetadataMerger';
import { validateIsrc } from '../utils/metadataValidator';
import { lastFmProvider } from '../providers/LastFmProvider';
import { discogsProvider } from '../providers/DiscogsProvider';
import { spotifyProvider } from '../providers/SpotifyProvider';
import { youtubeDataProvider } from '../providers/YouTubeDataProvider';
import { appleMusicProvider } from '../providers/AppleMusicProvider';
import { deezerProvider } from '../providers/DeezerProvider';
import type { ExternalMetadataProvider } from '../providers/ExternalMetadataProviders';

export class MetadataResolver {
  private readonly mb: MusicBrainzProvider;
  private readonly isrc: ISRCResolver;
  private readonly discoveryProviders: ExternalMetadataProvider[];

  constructor(
    provider: MusicBrainzProvider = musicBrainzProvider,
    discoveryProviders: ExternalMetadataProvider[] = [
      lastFmProvider,
      discogsProvider,
      spotifyProvider,
      youtubeDataProvider,
      appleMusicProvider,
      deezerProvider,
    ]
  ) {
    this.mb = provider;
    this.isrc = new ISRCResolver(this.mb);
    this.discoveryProviders = discoveryProviders;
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

    if (rawMatches.length === 0 || (query.title?.trim() && rawMatches.length < 3)) {
      const discoveryQuery = [query.artist, query.title].filter((value) => value?.trim()).join(' ').trim();
      if (discoveryQuery) {
        const discoveryResults = await Promise.allSettled(
          this.discoveryProviders.map((provider) =>
            provider.isConfigured()
              ? provider.search(discoveryQuery, 3, query.signal)
              : Promise.resolve([])
          )
        );
        for (const result of discoveryResults) {
          if (result.status === 'fulfilled') rawMatches.push(...result.value);
        }
      }
    }

    const scored = rawMatches
      .map((rec) => scoreMetadataMatch(query, rec))
      .sort((a, b) => b.confidence - a.confidence);

    const seenMbids = new Set<string>();
    const seenIsrcs = new Set<string>();
    const candidates: MetadataMatchCandidate[] = [];
    for (const candidate of scored) {
      const mbid = candidate.recording.mbid?.trim().toLowerCase() ?? '';
      const edition = (candidate.recording.editionTag ?? '').trim().toLowerCase() || 'standard';
      const isrcCheck = validateIsrc(candidate.recording.primaryIsrc);
      const isrc = isrcCheck.valid && isrcCheck.normalized ? `${isrcCheck.normalized}:${edition}` : '';
      if (mbid && seenMbids.has(mbid)) continue;
      if (isrc && seenIsrcs.has(isrc)) continue;
      if (mbid) seenMbids.add(mbid);
      if (isrc) seenIsrcs.add(isrc);
      candidates.push(candidate);
    }

    const bestMatch = candidates[0] ?? null;
    const merged =
      bestMatch && existing
        ? metadataMerger.mergeWithUserPriority(existing, bestMatch.recording, bestMatch.confidence)
        : bestMatch?.recording ?? null;

    return { candidates, bestMatch, merged };
  }
}

export const metadataResolver = new MetadataResolver();
