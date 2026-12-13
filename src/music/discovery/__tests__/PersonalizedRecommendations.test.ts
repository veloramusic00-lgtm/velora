import { describe, expect, it } from 'vitest';
import type { ListeningHistoryEntry, Track } from '../../../types/velora';
import { getPersonalizedRecommendations } from '../PersonalizedRecommendations';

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
});
