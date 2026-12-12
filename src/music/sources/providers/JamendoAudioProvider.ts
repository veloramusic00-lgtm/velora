import { createMusicError } from '../../errors/musicErrors';
import type { Track } from '../../../types/velora';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';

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
}

export class JamendoAudioProvider implements AudioProvider {
  public readonly id = 'jamendo' as const;
  public readonly displayName = 'Jamendo Creative Commons API';
  private readonly fetchFn: typeof fetch;
  private readonly explicitClientId?: string;

  constructor(options: { clientId?: string; fetchFn?: typeof fetch } = {}) {
    this.explicitClientId = options.clientId;
    this.fetchFn = options.fetchFn ?? fetch.bind(globalThis);
  }

  private getClientId(): string | undefined {
    return this.explicitClientId ?? import.meta.env.VITE_JAMENDO_CLIENT_ID;
  }

  public isConfigured(): boolean {
    return Boolean(this.getClientId());
  }

  public async search(
    query: string,
    limit = 6,
    signal?: AbortSignal
  ): Promise<AudioSourceCandidate[]> {
    const clientId = this.getClientId();
    if (!clientId) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAUTHORIZED',
        'Jamendo API requires VITE_JAMENDO_CLIENT_ID (or server secret JAMENDO_CLIENT_ID).',
        { provider: this.id }
      );
    }

    const params = new URLSearchParams({
      client_id: clientId,
      format: 'json',
      limit: String(Math.min(15, Math.max(1, limit))),
      search: query.trim(),
      audioformat: 'mp32',
      include: 'licenses',
    });

    const response = await this.fetchFn(`https://api.jamendo.com/v3.0/tracks/?${params.toString()}`, {
      signal,
    });
    if (!response.ok) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAVAILABLE',
        `Jamendo returned HTTP ${response.status}.`,
        { provider: this.id, statusCode: response.status }
      );
    }

    const payload = (await response.json()) as { results?: JamendoTrackRaw[] };
    return (payload.results ?? [])
      .filter((t) => Boolean(t.audio))
      .map((t) => ({
        id: `jamendo:${t.id}`,
        trackId: `jam-${t.id}`,
        providerId: this.id,
        providerLabel: this.displayName,
        sourceType: 'remote-url' as const,
        streamUrl: t.audio ?? null,
        downloadUrl: t.audiodownload_allowed && t.audiodownload ? t.audiodownload : null,
        requiresCors: true,
        title: t.name ?? 'Untitled Track',
        artistName: t.artist_name ?? 'Independent Artist',
        durationSec: typeof t.duration === 'number' ? t.duration : null,
        artworkUrl: t.album_image ?? null,
        quality: {
          format: 'MP3',
          codec: 'MP3 (Jamendo CC Stream)',
          container: 'MP3',
          isLossless: false,
          sourceType: 'remote-url',
          verifiedBySignature: false,
          seekable: true,
        },
        availableVersions: [
          ...(t.audiodownload_allowed && t.audiodownload
            ? [
                {
                  id: `jam-dl-${t.id}`,
                  formatLabel: 'MP3 download (provider-reported)',
                  codec: 'MP3',
                  sampleRateHz: null,
                  bitDepth: null,
                  bitrateKbps: null,
                  fileSizeBytes: null,
                  isLossless: false,
                  tier: 'lossy' as const,
                  downloadUrl: t.audiodownload,
                  downloadEligible: true,
                  licenseNote: 'Jamendo Creative Commons download',
                },
              ]
            : []),
          ...(t.audio
            ? [
                {
                  id: `jam-stream-${t.id}`,
                  formatLabel: 'MP3 stream (provider-reported)',
                  codec: 'MP3',
                  sampleRateHz: null,
                  bitDepth: null,
                  bitrateKbps: null,
                  fileSizeBytes: null,
                  isLossless: false,
                  tier: 'lossy' as const,
                  downloadUrl: null,
                  downloadEligible: false,
                  licenseNote: 'Jamendo stream only',
                },
              ]
            : []),
        ],
        license: {
          ownershipClass: 'licensed-stream' as const,
          licenseName: t.license_ccurl ? `Jamendo track licence: ${t.license_ccurl}` : 'Jamendo terms; track licence unavailable',
          licenseUrl: t.license_ccurl ?? null,
          attribution: `${t.artist_name ?? 'Artist'} via Jamendo`,
          downloadEligible: Boolean(t.audiodownload_allowed && t.audiodownload),
        },
        available: true,
      }));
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
