import type { Track } from '../../../types/velora';
import { isSafeAudioUrl } from '../../../audio/sources/AudioSourceManager';
import { createMusicError, type MusicInfrastructureError } from '../../errors/musicErrors';
import { offlineManager } from '../../offline/OfflineManager';
import { audiusAudioProvider } from '../providers/AudiusAudioProvider';
import { internetArchiveAudioProvider } from '../providers/InternetArchiveAudioProvider';
import { jamendoAudioProvider } from '../providers/JamendoAudioProvider';
import { localAudioProvider } from '../providers/LocalAudioProvider';
import { supabaseAudioProvider } from '../providers/SupabaseAudioProvider';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';

export interface ResolvedSourceOutcome {
  candidate: AudioSourceCandidate | null;
  checkedProviders: string[];
  error?: MusicInfrastructureError;
}

export class AudioSourceResolver {
  private readonly providers: AudioProvider[];

  constructor(providers?: AudioProvider[]) {
    this.providers = providers ?? [
      localAudioProvider,
      supabaseAudioProvider,
      audiusAudioProvider,
      internetArchiveAudioProvider,
      jamendoAudioProvider,
    ];
  }

  public async resolveTrack(
    track: Track,
    signal?: AbortSignal
  ): Promise<ResolvedSourceOutcome> {
    if (signal?.aborted) {
      throw new DOMException('Source resolution cancelled', 'AbortError');
    }

    const checked: string[] = [];

    // 1. Offline IndexedDB cached binary asset (when eligible & verified)
    checked.push('offline-store');
    const offlineUrl = await offlineManager.getOfflinePlaybackUrl(track.id);
    if (offlineUrl) {
      return {
        checkedProviders: checked,
        candidate: {
          id: `offline:${track.id}`,
          trackId: track.id,
          providerId: 'local-device',
          providerLabel: 'Offline IndexedDB Library',
          sourceType: 'blob',
          streamUrl: offlineUrl.objectUrl,
          requiresCors: false,
          title: track.title,
          artistName: track.artistName,
          durationSec: offlineUrl.record.durationSec ?? track.durationSec,
          artworkUrl: track.artworkUrl,
          license: {
            ownershipClass: offlineUrl.record.ownershipClass,
            licenseName: offlineUrl.record.licenseName,
            licenseUrl: offlineUrl.record.licenseUrl,
            downloadEligible: true,
          },
          available: true,
        },
      };
    }

    // 2. Registered providers (Local -> Supabase private signed URL -> Authorized open external)
    for (const provider of this.providers) {
      if (!provider.isConfigured()) continue;
      checked.push(provider.id);
      try {
        const candidate = await provider.resolveForTrack(track, signal);
        if (candidate && candidate.available && candidate.streamUrl) {
          if (!isSafeAudioUrl(candidate.streamUrl)) {
            return {
              candidate: null,
              checkedProviders: checked,
              error: createMusicError(
                'AUDIO_SOURCE_UNAUTHORIZED',
                'Blocked an unsafe or invalid audio URL scheme.',
                { provider: provider.id }
              ),
            };
          }
          return { candidate, checkedProviders: checked };
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
      }
    }

    // 3. Direct validated remote HTTPS track URL (when external track already contains safe URL)
    if (track.audioUrl) {
      if (!isSafeAudioUrl(track.audioUrl)) {
        return {
          candidate: null,
          checkedProviders: checked,
          error: createMusicError(
            'AUDIO_SOURCE_UNAUTHORIZED',
            'Blocked an unsafe external stream URL.',
            { provider: 'remote-url' }
          ),
        };
      }

      const exp =
        typeof track.signedUrlExpiresAt === 'number'
          ? track.signedUrlExpiresAt
          : track.signedUrlExpiresAt
            ? Date.parse(track.signedUrlExpiresAt)
            : null;
      if (exp !== null && Number.isFinite(exp) && exp <= Date.now()) {
        return {
          candidate: null,
          checkedProviders: checked,
          error: createMusicError(
            'AUDIO_SOURCE_EXPIRED',
            'Signed audio stream URL expired and needs refresh.',
            { provider: track.sourceKind, retryable: true }
          ),
        };
      }

      return {
        checkedProviders: [...checked, 'remote-url'],
        candidate: {
          id: `remote:${track.id}`,
          trackId: track.id,
          providerId: 'internet-archive',
          providerLabel: track.audioMetadata.audioSource || 'Authorized HTTPS Stream',
          sourceType: 'remote-url',
          streamUrl: track.audioUrl,
          requiresCors: !track.audioUrl.startsWith('/'),
          expiresAtMs: exp,
          title: track.title,
          artistName: track.artistName,
          durationSec: track.durationSec,
          artworkUrl: track.artworkUrl,
          quality: track.audioProperties,
          license: {
            ownershipClass: 'open-license',
            licenseName: track.licenseName ?? 'Authorized Remote Stream',
            licenseUrl: track.licenseUrl ?? null,
            downloadEligible: Boolean(track.downloadEligible),
          },
          available: true,
        },
      };
    }

    return {
      candidate: null,
      checkedProviders: checked,
      error: createMusicError(
        'AUDIO_SOURCE_UNAVAILABLE',
        'No playable local, cloud, or openly licensed audio source is linked to this track.',
        { retryable: false }
      ),
    };
  }

  public async searchExternalOpenAudio(
    query: string,
    limit = 6,
    signal?: AbortSignal
  ): Promise<{ results: AudioSourceCandidate[]; providerNotes: string[] }> {
    const clean = query.trim();
    if (!clean) return { results: [], providerNotes: [] };

    const results: AudioSourceCandidate[] = [];
    const notes: string[] = [];

    for (const provider of [
      audiusAudioProvider,
      internetArchiveAudioProvider,
      jamendoAudioProvider,
    ]) {
      if (!provider.isConfigured()) {
        notes.push(`${provider.displayName}: requires API credentials before searching.`);
        continue;
      }
      try {
        const items = await provider.search(clean, limit, signal);
        results.push(...items);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        notes.push(`${provider.displayName}: unavailable (${err instanceof Error ? err.message : 'network error'})`);
      }
    }

    return { results, providerNotes: notes };
  }
}

export const audioSourceResolver = new AudioSourceResolver();
