import type { Track } from '../../../types/velora';
import { isSafeAudioUrl } from '../../../audio/sources/AudioSourceManager';
import { providerAccountManager } from '../../accounts/ProviderAccountManager';
import { createMusicError, type MusicInfrastructureError } from '../../errors/musicErrors';
import { offlineManager } from '../../offline/OfflineManager';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';
import { ProviderSearchCoordinator } from './ProviderSearchCoordinator';
import { nexusProviderRegistry } from '../nexusProviderRegistry';
import { addonManager } from '../../addons/addonManager';
import { sourceHealthTracker } from '../sourceHealthTracker';
import type { ProviderSearchResults } from './ProviderSearchCoordinator';
import { isNativeAndroidPlaybackAvailable } from '../../../platform/nativePlaybackBridge';
import { nativeGetDownloadTasks } from '../../../platform/nativeDownloadBridge';
import {
  getSearchTelemetrySnapshot,
} from '../../search/SearchTelemetry';
import { type QualityPreferenceMode } from '../../quality/qualitySelection';
import { rankSourceCandidatesForTrack } from '../sourceRankingEngine';

export interface ResolvedSourceOutcome {
  candidate: AudioSourceCandidate | null;
  checkedProviders: string[];
  error?: MusicInfrastructureError;
}

export class AudioSourceResolver {
  private readonly providers: AudioProvider[];
  private readonly searchProviders: AudioProvider[];
  private readonly searchCoordinator: ProviderSearchCoordinator;

  constructor(providers?: AudioProvider[], searchProviders?: AudioProvider[]) {
    const registered = nexusProviderRegistry.list();
    this.providers =
      providers ??
      registered
        .filter((reg) => reg.capabilities.fullPlayback || reg.capabilities.previewPlayback)
        .map((reg) => reg.provider);
    this.searchProviders =
      searchProviders ??
      registered
        .filter(
          (reg) =>
            reg.provider.id !== 'local-device' &&
            reg.provider.id !== 'supabase-storage' &&
            (reg.capabilities.catalogueSearch || reg.capabilities.metadataSearch)
        )
        .map((reg) => reg.provider);
    this.searchCoordinator = new ProviderSearchCoordinator(this.searchProviders);
  }

  public async resolveTrack(
    track: Track,
    signal?: AbortSignal
  ): Promise<ResolvedSourceOutcome> {
    if (signal?.aborted) {
      throw new DOMException('Source resolution cancelled', 'AbortError');
    }

    const checked: string[] = [];
    let resolutionError: MusicInfrastructureError | undefined;

    if (
      isNativeAndroidPlaybackAvailable() &&
      track.providerId === 'local-device' &&
      track.sourceKind === 'local-file' &&
      track.audioUrl?.startsWith('content://')
    ) {
      const accessStatus = track.externalIdentifiers?.accessStatus;
      if (accessStatus !== undefined && accessStatus !== 'available') {
        return {
          candidate: null,
          checkedProviders: ['android-local-library'],
          error: createMusicError(
            'AUDIO_SOURCE_UNAVAILABLE',
            accessStatus === 'permission-revoked'
              ? 'Android file access was revoked. Re-import the folder or file to restore access.'
              : accessStatus === 'missing'
                ? 'This file is no longer available at its indexed location.'
                : 'Android could not identify a supported audio stream in this file.',
            { provider: 'android-local-library', retryable: false }
          ),
        };
      }
      return {
        checkedProviders: ['android-local-library'],
        candidate: {
          id: `android-local:${track.id}`,
          trackId: track.id,
          providerId: 'local-device',
          providerLabel: 'Android Local Library',
          sourceType: 'local-file',
          streamUrl: track.audioUrl,
          requiresCors: false,
          title: track.title,
          artistName: track.artistName,
          albumTitle: track.albumTitle,
          durationSec: track.durationSec,
          artworkUrl: track.artworkUrl,
          quality: track.audioProperties,
          license: {
            ownershipClass: 'user-owned',
            licenseName: 'User-owned local Android file',
            downloadEligible: false,
          },
          available: true,
        },
      };
    }

    // 1. Native Android DownloadManager copy
    if (isNativeAndroidPlaybackAvailable()) {
      checked.push('native-download-store');
      try {
        const nativeTasks = await nativeGetDownloadTasks();
        const completed = nativeTasks.find(
          (task) => task.trackId === track.id && task.state === 'completed' && task.localUri
        );
        if (completed?.localUri) {
          return {
            checkedProviders: checked,
            candidate: {
              id: `native-download:${track.id}`,
              trackId: track.id,
              providerId: 'local-device',
              providerLabel: 'Android Offline Library',
              sourceType: 'local-file',
              streamUrl: completed.localUri,
              requiresCors: false,
              title: track.title,
              artistName: track.artistName,
              albumTitle: track.albumTitle,
              durationSec: track.durationSec,
              artworkUrl: track.artworkUrl,
              license: {
                ownershipClass: track.ownershipClass ?? 'licensed-stream',
                licenseName: track.audioMetadata.audioSource || 'Authorized download',
                downloadEligible: true,
              },
              available: true,
            },
          };
        }
      } catch {
        // Fall through to browser/offline/provider resolution.
      }
    }

    // 2. Offline IndexedDB cached binary asset (when eligible & verified)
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

    const accounts = await providerAccountManager.listAuthenticated().catch(() => []);
    const activeAccounts = accounts.filter(
      (account) =>
        account.status === 'connected' &&
        (account.expiresAtIso === null || Date.parse(account.expiresAtIso) > Date.now())
    );

    // 2. Registered providers (Local -> Supabase private signed URL -> Authorized open external)
    for (const provider of this.providers) {
      const registration = nexusProviderRegistry.list().find((item) => item.provider.id === provider.id);
      const providerAccounts = activeAccounts.filter((account) => account.providerId === provider.id);
      if ('setActiveConnectionAvailable' in provider && typeof provider.setActiveConnectionAvailable === 'function') {
        provider.setActiveConnectionAvailable(providerAccounts.length > 0);
      }
      if (registration && provider.id !== 'supabase-storage') {
        const eligibility = nexusProviderRegistry.isEligible(provider.id, {
          operation: 'full-playback',
          authorizedAccountIds: providerAccounts.map((account) => account.accountId),
          authorizedEntitlements: providerAccounts.map((account) => ({
            accountId: account.accountId,
            entitlement: account.entitlement,
            regionCode: account.regionCode,
          })),
          regionCode: providerAccounts.find((account) => account.regionCode)?.regionCode ?? undefined,
        });
        if (!eligibility.eligible) continue;
      }
      if (!addonManager.isAddonEnabled(provider.id)) continue;
      if (provider.id !== 'local-device' && sourceHealthTracker.isInCooldown(provider.id)) continue;
      if (!provider.isConfigured()) continue;
      checked.push(provider.id);
      const attemptStartedAt = Date.now();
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
          sourceHealthTracker.recordSuccess(provider.id, Date.now() - attemptStartedAt);
          return { candidate, checkedProviders: checked };
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        sourceHealthTracker.recordFailure(
          provider.id,
          err instanceof Error ? err.message : 'Source resolution failed.'
        );
        if (
          typeof err === 'object' &&
          err !== null &&
          'code' in err &&
          err.code === 'AUDIO_SOURCE_UNAUTHORIZED'
        ) {
          return {
            candidate: null,
            checkedProviders: checked,
            error: err as MusicInfrastructureError,
          };
        }
        const detail =
          err instanceof Error
            ? err.message
            : typeof err === 'object' &&
                err !== null &&
                'message' in err &&
                typeof err.message === 'string'
              ? err.message
              : 'No additional error detail.';
        resolutionError = createMusicError(
          'AUDIO_SOURCE_UNAVAILABLE',
          provider.id === 'supabase-storage'
            ? 'Could not refresh private audio authorization.'
            : `${provider.displayName} could not resolve this audio source.`,
          { provider: provider.id, retryable: true, detail }
        );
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
          error:
            resolutionError ??
            createMusicError(
              'AUDIO_SOURCE_EXPIRED',
              'Signed audio stream URL expired and needs refresh.',
              { provider: track.sourceKind, retryable: true }
            ),
        };
      }

      const providerId = track.providerId ?? 'authorized-https';
      const registration = nexusProviderRegistry
        .list()
        .find((item) => item.provider.id === providerId);
      if (registration && providerId !== 'supabase-storage') {
        const providerAccounts = activeAccounts.filter((account) => account.providerId === providerId);
        const eligibility = nexusProviderRegistry.isEligible(providerId, {
          operation: 'full-playback',
          authorizedAccountIds: providerAccounts.map((account) => account.accountId),
          authorizedEntitlements: providerAccounts.map((account) => ({
            accountId: account.accountId,
            entitlement: account.entitlement,
            regionCode: account.regionCode,
          })),
          regionCode: providerAccounts.find((account) => account.regionCode)?.regionCode ?? undefined,
        });
        if (!eligibility.eligible) {
          return {
            candidate: null,
            checkedProviders: checked,
            error: createMusicError(
              'AUDIO_SOURCE_UNAUTHORIZED',
              eligibility.reason ?? 'This audio source is not authorized for playback.',
              { provider: providerId, retryable: false }
            ),
          };
        }
      }
      const ownershipClass =
        track.ownershipClass ??
        (track.sourceKind === 'local-file' || track.sourceKind === 'supabase-storage'
          ? 'user-owned'
          : 'licensed-stream');

      return {
        checkedProviders: [...checked, 'remote-url'],
        candidate: {
          id: `remote:${track.id}`,
          trackId: track.id,
          providerId,
          providerLabel: track.audioMetadata.audioSource || 'Authorized HTTPS stream',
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
            ownershipClass,
            licenseName: track.licenseName ?? 'License not verified',
            licenseUrl: track.licenseUrl ?? null,
            downloadEligible: Boolean(track.downloadEligible && track.licenseName),
          },
          available: true,
        },
      };
    }

    return {
      candidate: null,
      checkedProviders: checked,
      error: createMusicError(
        resolutionError?.code ?? 'AUDIO_SOURCE_UNAVAILABLE',
        resolutionError?.message ??
          'No playable local, cloud, or authorized external audio source is linked to this track.',
        {
          provider: resolutionError?.provider,
          retryable: resolutionError?.retryable ?? false,
          detail: resolutionError?.detail,
        }
      ),
    };
  }

  public async searchExternalOpenAudio(
    query: string,
    limit = 6,
    signal?: AbortSignal,
    onResults?: (results: AudioSourceCandidate[]) => void
  ): Promise<ProviderSearchResults> {
    const eligibleProviderIds = this.searchProviders
      .filter((provider) => {
        if (!addonManager.isAddonEnabled(provider.id)) return false;
        const registration = nexusProviderRegistry.list().find((item) => item.provider.id === provider.id);
        return (
          !registration ||
          nexusProviderRegistry.isEligible(provider.id, { operation: 'metadata-search' }).eligible
        );
      })
      .map((provider) => provider.id);
    return this.searchCoordinator.search(
      query,
      limit,
      signal,
      onResults,
      'best-available',
      eligibleProviderIds
    );
  }

  public getProviderSearchHealthSnapshot(): ReturnType<
    ProviderSearchCoordinator['getProviderHealthSnapshot']
  > {
    return this.searchCoordinator.getProviderHealthSnapshot();
  }

  public invalidateProviderSearchCache(query?: string): void {
    this.searchCoordinator.invalidateCache(query);
  }

  public getProviderSearchTelemetrySnapshot(): ReturnType<
    typeof getSearchTelemetrySnapshot
  > {
    return getSearchTelemetrySnapshot();
  }

  public async findAlternativeSources(
    track: Track,
    excludedUrls: ReadonlySet<string>,
    signal?: AbortSignal,
    qualityPreference: QualityPreferenceMode = 'highest-available'
  ): Promise<AudioSourceCandidate[]> {
    if (signal?.aborted) {
      throw new DOMException('Source resolution cancelled', 'AbortError');
    }

    const query = `${track.title} ${track.artistName}`.trim();
    const timeoutSignal = AbortSignal.timeout(12_000);
    const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    const accounts = await providerAccountManager.listAuthenticated().catch(() => []);
    const activeAccounts = accounts.filter(
      (account) =>
        account.status === 'connected' &&
        (account.expiresAtIso === null || Date.parse(account.expiresAtIso) > Date.now())
    );
    const eligibleProviderIds = this.searchProviders
      .filter((provider) => {
        if (provider.id === 'local-device') return false;
        if (!addonManager.isAddonEnabled(provider.id)) return false;
        if (sourceHealthTracker.isInCooldown(provider.id)) return false;
        const registration = nexusProviderRegistry.list().find((item) => item.provider.id === provider.id);
        if (!registration) return true;
        const providerAccounts = activeAccounts.filter((account) => account.providerId === provider.id);
        return nexusProviderRegistry.isEligible(provider.id, {
          operation: 'full-playback',
          authorizedAccountIds: providerAccounts.map((account) => account.accountId),
          authorizedEntitlements: providerAccounts.map((account) => ({
            accountId: account.accountId,
            entitlement: account.entitlement,
            regionCode: account.regionCode,
          })),
          regionCode: providerAccounts.find((account) => account.regionCode)?.regionCode ?? undefined,
        }).eligible;
      })
      .map((provider) => provider.id);
    const eligibleProviders = this.searchProviders.filter(
      (provider) => eligibleProviderIds.includes(provider.id)
    );
    const results = await Promise.allSettled(
      eligibleProviders.map((provider) => provider.search(query, 6, requestSignal))
    );
    if (signal?.aborted) {
      throw new DOMException('Source resolution cancelled', 'AbortError');
    }

    const candidates = results.flatMap((result) =>
      result.status === 'fulfilled' ? result.value : []
    );

    const ranked = rankSourceCandidatesForTrack(track, candidates, {
      preference: qualityPreference,
      healthTracker: sourceHealthTracker,
      excludedUrls,
    });

    return ranked.map((entry) => entry.candidate);
  }
}

export const audioSourceResolver = new AudioSourceResolver();
