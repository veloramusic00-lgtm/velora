import { isSafeAudioUrl } from '../../../audio/sources/AudioSourceManager';
import { getOptionalSupabaseClient } from '../../../lib/supabase';
import { createMusicError } from '../../errors/musicErrors';
import type { Track } from '../../../types/velora';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';

type JamendoFormat = 'flac' | 'mp31' | 'mp32' | 'ogg';

interface JamendoTrackRaw {
  id?: string;
  name?: string;
  duration?: number;
  artist_name?: string;
  album_image?: string;
  audio?: string;
  audiodownload?: string;
  audiodownload_allowed?: boolean;
  license_ccurl?: string;
  _veloraAudioFormat?: JamendoFormat;
  _veloraDownloadFormat?: JamendoFormat;
}

interface JamendoSearchResponse {
  results?: JamendoTrackRaw[];
  error?: string;
}

const REQUEST_TIMEOUT_MS = 12_000;

function formatName(format?: JamendoFormat): string {
  if (format === 'flac') return 'FLAC';
  if (format === 'mp31' || format === 'mp32') return 'MP3';
  if (format === 'ogg') return 'OGG';
  return 'Unknown';
}

function isSafeLicenseUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function formatTier(format?: JamendoFormat): 'lossy' | 'unknown' {
  if (format === 'mp31' || format === 'mp32' || format === 'ogg') return 'lossy';
  return 'unknown';
}

export class JamendoAudioProvider implements AudioProvider {
  public readonly id = 'jamendo' as const;
  public readonly displayName = 'Jamendo Creative Commons API';
  public readonly capabilities = {
    metadataSearch: true,
    catalogueSearch: true,
    previewPlayback: true,
    fullPlayback: true,
    authorizedDownloads: true,
    losslessAvailability: false,
    hiResAvailability: false,
    albumLookup: true,
    artistLookup: true,
    artwork: true,
    lyrics: false,
    accountAuthentication: false,
  } as const;
  private readonly fetchFn?: typeof fetch;

  constructor(options: { fetchFn?: typeof fetch } = {}) {
    this.fetchFn = options.fetchFn;
  }

  public isConfigured(): boolean {
    return Boolean(this.fetchFn || getOptionalSupabaseClient());
  }

  public async search(
    query: string,
    limit = 6,
    signal?: AbortSignal
  ): Promise<AudioSourceCandidate[]> {
    const search = query.trim();
    if (!search) return [];
    if (!this.isConfigured()) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAUTHORIZED',
        'Jamendo is unavailable because the VELORA Supabase metadata proxy is not configured.',
        { provider: this.id }
      );
    }

    const params = {
      search,
      limit: String(Math.min(15, Math.max(1, limit))),
    };
    const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    let payload: JamendoSearchResponse;

    try {
      if (this.fetchFn) {
        const response = await this.fetchFn('https://velora.invalid/metadata-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider: 'jamendo', params }),
          signal: requestSignal,
        });
        if (!response.ok) {
          throw createMusicError(
            'AUDIO_SOURCE_UNAVAILABLE',
            `Jamendo metadata proxy returned HTTP ${response.status}.`,
            { provider: this.id, statusCode: response.status, retryable: response.status >= 500 }
          );
        }
        payload = (await response.json()) as JamendoSearchResponse;
      } else {
        const supabase = getOptionalSupabaseClient();
        if (!supabase) {
          throw createMusicError(
            'AUDIO_SOURCE_UNAUTHORIZED',
            'Jamendo is unavailable because the VELORA Supabase metadata proxy is not configured.',
            { provider: this.id }
          );
        }
        const { data, error } = await supabase.functions.invoke<JamendoSearchResponse>(
          'metadata-proxy',
          { body: { provider: 'jamendo', params }, signal: requestSignal }
        );
        if (error) {
          throw createMusicError(
            'AUDIO_SOURCE_UNAVAILABLE',
            'Unable to reach Jamendo through the VELORA metadata proxy.',
            {
              provider: this.id,
              retryable: true,
              statusCode:
                typeof error.context === 'object' &&
                error.context !== null &&
                'status' in error.context &&
                typeof error.context.status === 'number'
                  ? error.context.status
                  : undefined,
              detail: error.message,
            }
          );
        }
        if (!data) {
          throw createMusicError(
            'AUDIO_SOURCE_UNAVAILABLE',
            'Jamendo metadata proxy returned an empty response.',
            { provider: this.id, retryable: true }
          );
        }
        payload = data;
      }
    } catch (error) {
      if (signal?.aborted) {
        throw signal.reason ?? new DOMException('Request cancelled.', 'AbortError');
      }
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw createMusicError(
          'AUDIO_SOURCE_UNAVAILABLE',
          'Jamendo metadata proxy request timed out.',
          { provider: this.id, retryable: true }
        );
      }
      if (typeof error === 'object' && error !== null && 'code' in error) throw error;
      throw createMusicError(
        'AUDIO_SOURCE_UNAVAILABLE',
        'Unable to reach the Jamendo metadata proxy.',
        {
          provider: this.id,
          retryable: true,
          detail: error instanceof Error ? error.message : undefined,
        }
      );
    }

    if (payload.error) {
      throw createMusicError('AUDIO_SOURCE_UNAVAILABLE', payload.error, {
        provider: this.id,
        retryable: false,
      });
    }

    return (payload.results ?? [])
      .filter((track) => Boolean(track.audio && isSafeAudioUrl(track.audio)))
      .map((track) => {
        const streamUrl = track.audio && isSafeAudioUrl(track.audio) ? track.audio : null;
        const streamFormat = track._veloraAudioFormat;
        const hasValidLicense = isSafeLicenseUrl(track.license_ccurl);
        const downloadPermitted = track.audiodownload_allowed === true && hasValidLicense;
        const downloadUrl =
          downloadPermitted && track.audiodownload && isSafeAudioUrl(track.audiodownload)
            ? track.audiodownload
            : null;
        const downloadFormat = downloadUrl ? track._veloraDownloadFormat : undefined;
        const streamFormatName = formatName(streamFormat);
        const downloadFormatName = formatName(downloadFormat);

        return {
          id: `jamendo:${track.id}`,
          trackId: `jam-${track.id}`,
          providerId: this.id,
          providerLabel: this.displayName,
          sourceType: 'remote-url' as const,
          streamUrl,
          downloadUrl,
          requiresCors: true,
          title: track.name ?? 'Untitled Track',
          artistName: track.artist_name ?? 'Independent Artist',
          durationSec: typeof track.duration === 'number' ? track.duration : null,
          artworkUrl: track.album_image ?? null,
          quality: {
            format: streamFormatName,
            codec: `${streamFormatName} (Jamendo-reported; unverified)`,
            container: streamFormatName,
            isLossless: false,
            sourceType: 'remote-url',
            verifiedBySignature: false,
            seekable: true,
          },
          availableVersions: [
            ...(downloadUrl
              ? [
                  {
                    id: `jam-dl-${track.id}`,
                    formatLabel: `${downloadFormatName} download (Jamendo-reported; unverified)`,
                    codec: downloadFormatName,
                    sampleRateHz: null,
                    bitDepth: null,
                    bitrateKbps: null,
                    fileSizeBytes: null,
                    isLossless: false,
                    tier: formatTier(downloadFormat),
                    downloadUrl,
                    downloadEligible: true,
                    licenseNote: track.license_ccurl
                      ? `Jamendo Creative Commons license: ${track.license_ccurl}`
                      : 'Jamendo download permitted by provider',
                  },
                ]
              : []),
            {
              id: `jam-stream-${track.id}`,
              formatLabel: `${streamFormatName} stream (Jamendo-reported; unverified)`,
              codec: streamFormatName,
              sampleRateHz: null,
              bitDepth: null,
              bitrateKbps: null,
              fileSizeBytes: null,
              isLossless: false,
              tier: formatTier(streamFormat),
              downloadUrl: null,
              downloadEligible: false,
              licenseNote: 'Jamendo stream only',
            },
          ],
          license: {
            ownershipClass: 'licensed-stream' as const,
            licenseName: track.license_ccurl
              ? `Jamendo track licence: ${track.license_ccurl}`
              : 'Jamendo terms; track licence unavailable',
            licenseUrl: track.license_ccurl ?? null,
            attribution: `${track.artist_name ?? 'Artist'} via Jamendo`,
            downloadEligible: Boolean(downloadUrl),
          },
          available: true,
        };
      });
  }

  public async resolveForTrack(track: Track): Promise<AudioSourceCandidate | null> {
    if (!track.id.startsWith('jam-') || !track.audioUrl) return null;
    if (!this.isConfigured()) return null;
    return {
      id: `jamendo:${track.id}`,
      trackId: track.id,
      providerId: this.id,
      providerLabel: this.displayName,
      sourceType: 'remote-url',
      streamUrl: track.audioUrl,
      requiresCors: true,
      title: track.title,
      artistName: track.artistName,
      durationSec: track.durationSec,
      artworkUrl: track.artworkUrl,
      license: {
        ownershipClass: 'licensed-stream',
        licenseName: track.licenseName ?? 'Jamendo terms; track licence unavailable',
        licenseUrl: track.licenseUrl ?? null,
        downloadEligible: Boolean(track.downloadEligible),
      },
      available: true,
    };
  }
}

export const jamendoAudioProvider = new JamendoAudioProvider();
