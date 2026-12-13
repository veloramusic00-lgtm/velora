import { describe, expect, it } from 'vitest';
import type { AudioProvider } from '../types/source.types';
import { ProviderRegistry } from '../ProviderRegistry';

function makeProvider(id: AudioProvider['id'], configured: boolean): AudioProvider {
  return {
    id,
    displayName: id,
    capabilities: {
      metadataSearch: true,
      authorizedDownloads: true,
      fullPlayback: true,
    },
    isConfigured: () => configured,
    search: async () => [],
    resolveForTrack: async () => null,
  };
}

describe('Nexus provider registry', () => {
  it('requires authorization for credential-gated providers', () => {
    const registry = new ProviderRegistry();
    registry.register({
      provider: makeProvider('qobuz', true),
      priority: 60,
      regions: null,
      credentialGated: true,
      capabilities: makeProvider('qobuz', true).capabilities ?? {},
    });

    expect(
      registry.isEligible('qobuz', {
        operation: 'full-playback',
        authorizedAccountIds: [],
      })
    ).toEqual({ eligible: false, reason: 'Provider account authorization is required.' });
  });

  it('requires provider capability declarations', () => {
    const registry = new ProviderRegistry();
    registry.register({
      provider: makeProvider('audius', true),
      priority: 75,
      regions: null,
      credentialGated: false,
      capabilities: { authorizedDownloads: true },
    });

    expect(
      registry.isEligible('audius', {
        operation: 'playlist-lookup',
      }).eligible
    ).toBe(false);
  });

  it('allows metadata search without an account but gates account-scoped playback', () => {
    const registry = new ProviderRegistry();
    const provider = makeProvider('qobuz', true);
    registry.register({
      provider,
      priority: 60,
      regions: ['US'],
      credentialGated: true,
      capabilities: provider.capabilities ?? {},
    });

    expect(registry.isEligible('qobuz', { operation: 'metadata-search' }).eligible).toBe(true);
    expect(
      registry.isEligible('qobuz', {
        operation: 'full-playback',
        authorizedAccountIds: [],
        regionCode: 'US',
      }).eligible
    ).toBe(false);
    expect(
      registry.isEligible('qobuz', {
        operation: 'full-playback',
        authorizedAccountIds: ['account-1'],
        regionCode: 'CA',
      })
    ).toEqual({ eligible: false, reason: 'Provider is unavailable in the current region.' });
  });

  it('checks entitlement and offline availability independently of metadata capability', () => {
    const registry = new ProviderRegistry();
    const provider = makeProvider('qobuz', true);
    registry.register({
      provider,
      priority: 60,
      regions: null,
      credentialGated: true,
      capabilities: provider.capabilities ?? {},
    });

    expect(
      registry.isEligible('qobuz', {
        operation: 'metadata-search',
        requiredEntitlement: 'subscription',
        authorizedAccountIds: ['account-1'],
        authorizedEntitlements: [{ accountId: 'account-1', entitlement: 'free', regionCode: null }],
      }).reason
    ).toBe('The required provider subscription is unavailable.');
    expect(
      registry.isEligible('qobuz', {
        operation: 'metadata-search',
        offline: true,
      }).reason
    ).toBe('Online provider search is paused while offline.');
  });
});
