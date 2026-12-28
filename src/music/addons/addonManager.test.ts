import { describe, expect, it } from 'vitest';
import { AddonManager, validateAddonManifest } from './addonManager';
import type { ProviderAddonManifest } from './addonRegistry';

function sampleManifest(overrides: Partial<ProviderAddonManifest> = {}): ProviderAddonManifest {
  return {
    id: 'audius',
    name: 'Test Audius',
    version: '1.2.0',
    kind: 'audio',
    priority: 50,
    officialApi: true,
    authRequired: false,
    regions: null,
    permissions: ['network:public-api', 'playback:stream'],
    capabilities: { catalogueSearch: true, fullPlayback: true },
    description: 'Test addon',
    ...overrides,
  };
}

describe('AddonManager & compatibility validation', () => {
  it('validates official API, semver version, permissions, and regions', () => {
    expect(validateAddonManifest(sampleManifest()).compatible).toBe(true);

    const invalid = validateAddonManifest(
      sampleManifest({
        version: 'not-semver',
        officialApi: false,
        permissions: ['unknown:perm' as never],
      })
    );
    expect(invalid.compatible).toBe(false);
    expect(invalid.reasons.length).toBeGreaterThanOrEqual(3);
  });

  it('manages discovery, registration, enable/disable, and unregister lifecycle states', () => {
    const manager = new AddonManager();
    const discovered = manager.discoverBuiltins();
    expect(discovered.length).toBeGreaterThan(0);
    expect(manager.isAddonEnabled('audius')).toBe(true);

    manager.disableAddon('audius');
    expect(manager.isAddonEnabled('audius')).toBe(false);
    expect(manager.getLifecycleState('audius')).toBe('disabled');
    expect(manager.getEnabledSearchableAddonIds()).not.toContain('audius');

    manager.enableAddon('audius');
    expect(manager.isAddonEnabled('audius')).toBe(true);
    expect(manager.getEnabledPlayableAddonIds()).toContain('audius');

    const bad = manager.registerAddon(sampleManifest({ officialApi: false, version: 'bad' }));
    expect(bad.state).toBe('error');
    expect(manager.enableAddon('audius')?.state).toBe('error');

    expect(manager.unregisterAddon('audius')).toBe(true);
    expect(manager.getLifecycleState('audius')).toBeNull();
  });
});
