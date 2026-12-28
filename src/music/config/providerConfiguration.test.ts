import { describe, expect, it } from 'vitest';
import {
  formatProviderStatusLabel,
  providerDefinitions,
  readPublicProviderConfiguration,
} from './providerConfiguration';

describe('VELORA centralized provider configuration', () => {
  it('defines every registered provider and public endpoints without private credentials', () => {
    const ids = new Set(providerDefinitions.map((provider) => provider.id));
    for (const id of [
      'supabase-storage',
      'musicbrainz',
      'coverartarchive',
      'acoustid',
      'theaudiodb',
      'lastfm',
      'discogs',
      'spotify',
      'youtube',
      'applemusic',
      'deezer',
      'lrclib',
      'audius',
      'internet-archive',
      'jamendo',
      'bandcamp',
      'qobuz',
      'soundcloud',
      'navidrome',
      'subsonic',
      'ampache',
      'funkwhale',
      'mopidy',
    ]) {
      expect(ids.has(id)).toBe(true);
    }

    for (const provider of providerDefinitions.filter((item) =>
      ['musicbrainz', 'coverartarchive', 'deezer', 'lrclib', 'audius', 'internet-archive'].includes(item.id)
    )) {
      expect(provider.credentialRequired).toBe(false);
      expect(provider.configuredVariables.every((name) => name.startsWith('VITE_') || name.length === 0)).toBe(true);
    }
  });

  it('reads only public safe frontend configuration', () => {
    const config = readPublicProviderConfiguration();
    expect(config.audiusAppName).toBeTruthy();
    expect(config.supabaseUrl).toBeNull();
    expect(config.spotifyRedirectUri).toBeNull();
  });

  it('distinguishes unverified, configured, authenticated, connected, and failed states honestly', () => {
    expect(formatProviderStatusLabel({ state: 'checking', credentialRequired: true })).toBe('Checking…');
    expect(formatProviderStatusLabel({ state: 'public', credentialRequired: false })).toBe('Public (Unverified)');
    expect(formatProviderStatusLabel({ state: 'configured', credentialRequired: true })).toBe('Configured');
    expect(formatProviderStatusLabel({ state: 'missing', credentialRequired: true })).toBe('Not Configured');
    expect(formatProviderStatusLabel({ state: 'invalid', credentialRequired: true })).toBe('Authentication Failed');
    expect(formatProviderStatusLabel({ state: 'rate-limited', credentialRequired: false })).toBe('Rate Limited');
    expect(formatProviderStatusLabel({ state: 'unavailable', credentialRequired: true })).toBe('Unavailable');
    expect(formatProviderStatusLabel({ state: 'error', credentialRequired: true })).toBe('API Error');
    expect(formatProviderStatusLabel({ state: 'connected', credentialRequired: false })).toBe('Metadata Working');
    expect(formatProviderStatusLabel({ state: 'connected', credentialRequired: true })).toBe('Connected');
    expect(formatProviderStatusLabel({ state: 'authenticated', credentialRequired: true })).toBe('Authenticated');
    expect(formatProviderStatusLabel({ state: 'degraded', credentialRequired: false })).toBe('Degraded');
    expect(formatProviderStatusLabel({ state: 'not-tested', credentialRequired: false })).toBe('Not Tested');
    expect(formatProviderStatusLabel({ state: 'config-error', credentialRequired: true })).toBe('Configuration Error');
    expect(formatProviderStatusLabel({ state: 'infrastructure-error', credentialRequired: true })).toBe('Infrastructure Error');
  });

  it('populates explicit capabilities for every provider definition', () => {
    for (const provider of providerDefinitions) {
      expect(provider.capabilities && provider.capabilities.length > 0).toBe(true);
    }
  });
});
