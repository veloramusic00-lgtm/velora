import { afterEach, describe, expect, it, vi } from 'vitest';
import { audiusAudioProvider } from '../../sources/providers/AudiusAudioProvider';
import type { AudioSourceCandidate } from '../../sources/types/source.types';
import { OpenMusicDiscoveryService } from '../OpenMusicDiscoveryService';

const trendingCandidate: AudioSourceCandidate = {
  id: 'audius-track-1',
  trackId: 'audius-track-1',
  providerId: 'audius',
  providerLabel: 'Audius',
  sourceType: 'remote-url',
  streamUrl: 'https://example.test/track.mp3',
  requiresCors: true,
  title: 'Trending track',
  artistName: 'Artist',
  license: {
    ownershipClass: 'open-license',
    licenseName: 'Creative Commons',
    downloadEligible: false,
  },
  available: true,
};

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('OpenMusicDiscoveryService', () => {
  it('marks trending results as trending without fabricating release or popularity labels', async () => {
    vi.spyOn(audiusAudioProvider, 'getTrending').mockResolvedValue([trendingCandidate]);

    const service = new OpenMusicDiscoveryService();
    const outcome = await service.fetchTrendingOpenTracks();

    expect(outcome.tracks).toHaveLength(1);
    expect(outcome.tracks[0].isTrending).toBe(true);
    expect(outcome.tracks[0].isNewRelease).toBeUndefined();
    expect(outcome.tracks[0].isPopular).toBeUndefined();
  });
});
