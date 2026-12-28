import { describe, expect, it } from 'vitest';
import type { ListeningHistoryEntry, Track } from '../../types/velora';
import { computeListeningStats } from './listeningStats';

function makeTrack(overrides: Partial<Track> & Pick<Track, 'id' | 'title' | 'artistId' | 'artistName'>): Track {
  return {
    albumId: 'album-1',
    albumTitle: 'Album One',
    durationSec: 180,
    artworkUrl: '/artwork/test.jpg',
    genreIds: ['indie'],
    language: 'English',
    origin: 'International',
    releaseYear: 2024,
    isExplicit: false,
    popularity: 50,
    availability: 'available',
    source: 'catalog',
    ...overrides,
  } as Track;
}

describe('computeListeningStats', () => {
  it('returns zeros and empty lists for empty history', () => {
    const stats = computeListeningStats([], () => undefined);
    expect(stats).toEqual({
      totalPlays: 0,
      completedPlays: 0,
      totalListenedSec: 0,
      uniqueTracks: 0,
      topTracks: [],
      topArtists: [],
      topAlbums: [],
    });
  });

  it('aggregates real plays, completions, listened time, and ignores missing tracks', () => {
    const tracks = new Map<string, Track>([
      ['t1', makeTrack({ id: 't1', title: 'Track A', artistId: 'a1', artistName: 'Artist One', albumId: 'al1', albumTitle: 'Album One' })],
      ['t2', makeTrack({ id: 't2', title: 'Track B', artistId: 'a1', artistName: 'Artist One', albumId: 'al1', albumTitle: 'Album One' })],
      ['t3', makeTrack({ id: 't3', title: 'Track C', artistId: 'a2', artistName: 'Artist Two', albumId: 'al2', albumTitle: 'Album Two' })],
    ]);

    const history: ListeningHistoryEntry[] = [
      { id: 'h1', trackId: 't1', playedAtIso: '2026-01-01T10:00:00Z', durationListenedSec: 180, completed: true },
      { id: 'h2', trackId: 't1', playedAtIso: '2026-01-01T11:00:00Z', durationListenedSec: 120, completed: false },
      { id: 'h3', trackId: 't2', playedAtIso: '2026-01-01T12:00:00Z', durationListenedSec: 200, completed: true },
      { id: 'h4', trackId: 't3', playedAtIso: '2026-01-01T13:00:00Z', durationListenedSec: 90, completed: false },
      { id: 'h5', trackId: 'missing-track', playedAtIso: '2026-01-01T14:00:00Z', durationListenedSec: 300, completed: true },
    ];

    const stats = computeListeningStats(history, (id) => tracks.get(id), 2);
    expect(stats.totalPlays).toBe(4);
    expect(stats.completedPlays).toBe(2);
    expect(stats.totalListenedSec).toBe(590);
    expect(stats.uniqueTracks).toBe(3);

    expect(stats.topTracks.map((x) => [x.id, x.playCount])).toEqual([
      ['t1', 2],
      ['t2', 1],
    ]);
    expect(stats.topArtists.map((x) => [x.id, x.playCount])).toEqual([
      ['a1', 3],
      ['a2', 1],
    ]);
    expect(stats.topAlbums.map((x) => [x.id, x.playCount])).toEqual([
      ['al1', 3],
      ['al2', 1],
    ]);
  });

  it('guards against non-finite or negative durations', () => {
    const t = makeTrack({ id: 't1', title: 'Safe Track', artistId: 'a1', artistName: 'Artist One' });
    const stats = computeListeningStats(
      [
        { id: 'h1', trackId: 't1', playedAtIso: '2026-01-01T10:00:00Z', durationListenedSec: -20 },
        { id: 'h2', trackId: 't1', playedAtIso: '2026-01-01T10:05:00Z', durationListenedSec: Number.NaN },
      ],
      (id) => (id === 't1' ? t : undefined)
    );
    expect(stats.totalPlays).toBe(2);
    expect(stats.totalListenedSec).toBe(0);
  });
});
