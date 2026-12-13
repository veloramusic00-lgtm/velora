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
});
