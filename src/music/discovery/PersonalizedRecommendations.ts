import type { ListeningHistoryEntry, Track } from '../../types/velora';

export interface PersonalizedRecommendationInput {
  tracks: Track[];
  history: ListeningHistoryEntry[];
  likedTrackIds: string[];
  followedArtistIds: string[];
  limit?: number;
}

function isPlayableTrack(track: Track): boolean {
  if (track.sourceKind === 'unavailable' || track.sourceKind === 'demo-synth') return false;
  if (track.sourceKind === 'local-file' || track.sourceKind === 'blob') {
    return Boolean(track.localFile || track.localObjectUrl || track.audioUrl);
  }
  if (track.sourceKind === 'supabase-storage') {
    return Boolean(track.audioUrl || track.storagePath);
  }
  return Boolean(track.audioUrl || track.externalIdentifier);
}

export function getPersonalizedRecommendations({
  tracks,
  history,
  likedTrackIds,
  followedArtistIds,
  limit = 8,
}: PersonalizedRecommendationInput): Track[] {
  const uniqueTracks = Array.from(new Map(tracks.map((track) => [track.id, track])).values());
  const tracksById = new Map(uniqueTracks.map((track) => [track.id, track]));
  const seedIds = new Set<string>();
  const artistAffinity = new Map<string, number>();
  const genreAffinity = new Map<string, number>();

  history.forEach((entry, index) => {
    const track = tracksById.get(entry.trackId);
    if (!track) return;
    seedIds.add(track.id);
    const recencyWeight = Math.max(0.5, 2 - index * 0.1);
    const listeningWeight =
      1 + Math.min(1, Math.max(0, entry.durationListenedSec) / 180) +
      (entry.completed ? 0.5 : 0);
    artistAffinity.set(
      track.artistId,
      (artistAffinity.get(track.artistId) ?? 0) + recencyWeight * listeningWeight
    );
    track.genreIds.forEach((genreId) => {
      genreAffinity.set(
        genreId,
        (genreAffinity.get(genreId) ?? 0) + recencyWeight * listeningWeight
      );
    });
  });

  likedTrackIds.forEach((trackId) => {
    const track = tracksById.get(trackId);
    if (!track) return;
    seedIds.add(track.id);
    artistAffinity.set(track.artistId, (artistAffinity.get(track.artistId) ?? 0) + 3);
    track.genreIds.forEach((genreId) => {
      genreAffinity.set(genreId, (genreAffinity.get(genreId) ?? 0) + 2);
    });
  });

  const followedArtists = new Set(followedArtistIds);
  if (seedIds.size === 0 && followedArtists.size === 0) return [];

  return uniqueTracks
    .filter((track) => !seedIds.has(track.id) && isPlayableTrack(track))
    .map((track) => ({
      track,
      score:
        (artistAffinity.get(track.artistId) ?? 0) +
        track.genreIds.reduce((score, genreId) => score + (genreAffinity.get(genreId) ?? 0), 0) +
        (followedArtists.has(track.artistId) ? 5 : 0),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.track.id.localeCompare(b.track.id))
    .slice(0, Math.max(0, limit))
    .map(({ track }) => track);
}
