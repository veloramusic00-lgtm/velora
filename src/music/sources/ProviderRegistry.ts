import type { AudioProvider, AudioProviderCapabilities, AudioProviderId } from './types/source.types';

export type ProviderOperation =
  | 'metadata-search'
  | 'catalogue-search'
  | 'track-identification'
  | 'artist-lookup'
  | 'album-lookup'
  | 'playlist-lookup'
  | 'preview-playback'
  | 'full-playback'
  | 'authorized-download';

export interface ProviderEligibilityContext {
  operation: ProviderOperation;
  authorizedAccountIds?: string[];
  authorizedEntitlements?: Array<{
    accountId: string;
    entitlement: 'unknown' | 'free' | 'subscription';
    regionCode: string | null;
  }>;
  regionCode?: string;
  requiredEntitlement?: 'free' | 'subscription';
  offline?: boolean;
  userActivityPriority?: 'playback' | 'search' | 'download';
}

export interface RegisteredProvider {
  provider: AudioProvider;
  priority: number;
  regions: string[] | null;
  credentialGated: boolean;
  capabilities: Partial<AudioProviderCapabilities>;
}

export class ProviderRegistry {
  private readonly registrations = new Map<AudioProviderId, RegisteredProvider>();

  public register(registration: RegisteredProvider): void {
    this.registrations.set(registration.provider.id, registration);
  }

  public getProvider(id: AudioProviderId): AudioProvider | undefined {
    return this.registrations.get(id)?.provider;
  }

  public list(): RegisteredProvider[] {
    return [...this.registrations.values()].sort((a, b) => b.priority - a.priority);
  }

  public isEligible(
    id: AudioProviderId,
    context: ProviderEligibilityContext
  ): { eligible: boolean; reason: string | null } {
    const registration = this.registrations.get(id);
    if (!registration) return { eligible: false, reason: 'Provider is not registered.' };
    if (context.offline) {
      return { eligible: false, reason: 'Online provider search is paused while offline.' };
    }
    let configured = false;
    try {
      configured = registration.provider.isConfigured();
    } catch {
      return { eligible: false, reason: 'Provider configuration check failed.' };
    }
    if (!configured) {
      return {
        eligible: false,
        reason: registration.provider.getConfigurationNotice?.() ?? 'Provider authorization is missing.',
      };
    }
    if (
      registration.regions &&
      context.regionCode &&
      !registration.regions.includes(context.regionCode.toUpperCase())
    ) {
      return { eligible: false, reason: 'Provider is unavailable in the current region.' };
    }

    const requiredCapability: keyof AudioProviderCapabilities | null =
      context.operation === 'metadata-search'
        ? 'metadataSearch'
        : context.operation === 'catalogue-search'
          ? 'catalogueSearch'
          : context.operation === 'preview-playback'
            ? 'previewPlayback'
            : context.operation === 'full-playback'
              ? 'fullPlayback'
              : context.operation === 'authorized-download'
                ? 'authorizedDownloads'
                : context.operation === 'artist-lookup'
                  ? 'artistLookup'
                  : context.operation === 'album-lookup'
                    ? 'albumLookup'
                    : context.operation === 'playlist-lookup'
                      ? 'playlistLookup'
                      : null;
    if (
      requiredCapability &&
      registration.capabilities[requiredCapability] !== true
    ) {
      return { eligible: false, reason: 'Provider does not support this operation.' };
    }
    const requiresAccount =
      context.operation === 'preview-playback' ||
      context.operation === 'full-playback' ||
      context.operation === 'authorized-download';
    if (
      registration.credentialGated &&
      requiresAccount &&
      (!context.authorizedAccountIds || context.authorizedAccountIds.length === 0)
    ) {
      return { eligible: false, reason: 'Provider account authorization is required.' };
    }
    if (context.requiredEntitlement) {
      const authorizedAccountIds = new Set(context.authorizedAccountIds ?? []);
      const entitlementAvailable = context.authorizedEntitlements?.some(
        (account) =>
          authorizedAccountIds.has(account.accountId) &&
          (account.entitlement === 'subscription' ||
            (context.requiredEntitlement === 'free' && account.entitlement === 'free'))
      );
      if (!entitlementAvailable) {
        return { eligible: false, reason: 'The required provider subscription is unavailable.' };
      }
    }
    return { eligible: true, reason: null };
  }
}
