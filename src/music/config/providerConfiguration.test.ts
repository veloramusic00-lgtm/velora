import { describe, expect, it } from 'vitest';
import { providerDefinitions, readPublicProviderConfiguration } from './providerConfiguration';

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
});
