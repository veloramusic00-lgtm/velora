import { describe, expect, it } from 'vitest';
import type { ListeningHistoryEntry, Track } from '../../../types/velora';
import {
  deriveSkippedTrackIdsFromHistory,
  getPersonalizedRecommendations,
  getSimilarTracks,
} from '../PersonalizedRecommendations';

function track(
  id: string,
  artistId: string,
  genreIds: string[],
  sourceKind: Track['sourceKind'] = 'remote-url'
): Track {
  return {
    id,
    title: id,
    artistId,
    artistName: artistId,
    albumId: `album-${id}`,
    albumTitle: `Album ${id}`,
    durationSec: 180,
    artworkUrl: '',
    genreIds,
    language: 'English',
    releaseYear: 2024,
    waveformPeaks: [],
    audioMetadata: {
      codec: 'MP3',
      bitDepth: 'Unknown',
      sampleRate: 'Unknown',
      bitrate: 'Unknown',
      fileSize: 'Unknown',
      audioSource: 'Test source',
      playbackFormat: 'MP3',
      badges: [],
      isDemonstration: false,
    },
    sourceKind,
    audioUrl: sourceKind === 'remote-url' ? `https://audio.example/${id}.mp3` : null,
    externalIdentifier: sourceKind === 'remote-url' ? id : null,
  };
}

function history(trackId: string): ListeningHistoryEntry {
  return {
    id: `history-${trackId}`,
    trackId,
    playedAtIso: '2026-12-13T10:00:00Z',
    durationListenedSec: 180,
    completed: true,
  };
}

describe('personalized recommendations', () => {
  it('does not present recommendations without user activity', () => {
    expect(
      getPersonalizedRecommendations({
        tracks: [track('candidate', 'artist-1', ['ambient'])],
        history: [],
        likedTrackIds: [],
        followedArtistIds: [],
      })
    ).toEqual([]);
  });

  it('ranks available tracks from listening signals and excludes played or unavailable tracks', () => {
    const played = track('played', 'artist-1', ['ambient']);
    const sameArtist = track('same-artist', 'artist-1', ['other']);
    const sameGenre = track('same-genre', 'artist-2', ['ambient']);
    const unrelated = track('unrelated', 'artist-3', ['rock']);
    const unavailable = track('unavailable', 'artist-4', ['ambient'], 'unavailable');

    const recommendations = getPersonalizedRecommendations({
      tracks: [played, sameArtist, sameGenre, unrelated, unavailable],
      history: [history(played.id)],
      likedTrackIds: [],
      followedArtistIds: [],
    });

    expect(recommendations.map(({ id }) => id)).toEqual(['same-artist', 'same-genre']);
  });

  it('uses likes and followed artists as independent signals', () => {
    const liked = track('liked', 'artist-1', ['jazz']);
    const followed = track('followed', 'artist-2', ['rock']);
    const recommendations = getPersonalizedRecommendations({
      tracks: [liked, followed],
      history: [],
      likedTrackIds: ['liked'],
      followedArtistIds: ['artist-2'],
    });

    expect(recommendations.map(({ id }) => id)).toEqual(['followed']);
  });

  it('factors playlist curation activity and penalizes skipped tracks', () => {
    const curated = track('curated', 'artist-1', ['jazz']);
    const peer = track('peer', 'artist-1', ['jazz']);
    const skipped = track('skipped', 'artist-1', ['jazz']);

    const recommendations = getPersonalizedRecommendations({
      tracks: [curated, peer, skipped],
      history: [],
      likedTrackIds: [],
      followedArtistIds: [],
      playlistTrackIds: ['curated'],
      skippedTrackIds: ['skipped'],
    });

    expect(recommendations.map(({ id }) => id)).toEqual(['peer']);
  });

  it('finds similar playable tracks ordered by artist, genre, and language affinity', () => {
    const seed = track('seed', 'artist-1', ['ambient', 'electronic']);
    const sameArtistAndGenre = track('both', 'artist-1', ['ambient']);
    const sameGenreOnly = track('genre', 'artist-2', ['ambient', 'electronic']);
    const unrelated = track('other', 'artist-3', ['metal']);
    const unavailable = track('unavail', 'artist-1', ['ambient'], 'unavailable');

    const similar = getSimilarTracks(seed, [seed, sameArtistAndGenre, sameGenreOnly, unrelated, unavailable]);
    expect(similar.map(({ id }) => id)).toEqual(['both', 'genre']);
  });

  it('derives skipped track IDs from genuine short incomplete history events', () => {
    const skipped = deriveSkippedTrackIdsFromHistory([
      { id: 'h1', trackId: 'skip-me', playedAtIso: '2026-12-20T10:00:00Z', durationListenedSec: 12, completed: false },
      { id: 'h2', trackId: 'skip-me', playedAtIso: '2026-12-20T11:00:00Z', durationListenedSec: 8, completed: false },
      { id: 'h3', trackId: 'liked-track', playedAtIso: '2026-12-20T12:00:00Z', durationListenedSec: 10, completed: false },
      { id: 'h4', trackId: 'liked-track', playedAtIso: '2026-12-20T13:00:00Z', durationListenedSec: 200, completed: true },
    ]);
    expect(skipped).toEqual(['skip-me']);
  });
});
