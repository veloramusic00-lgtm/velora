import type { ListeningHistoryEntry, Track } from '../../types/velora';

export interface PersonalizedRecommendationInput {
  tracks: Track[];
  history: ListeningHistoryEntry[];
  likedTrackIds: string[];
  followedArtistIds: string[];
  skippedTrackIds?: string[];
  dislikedTrackIds?: string[];
  playlistTrackIds?: string[];
  preferredGenreIds?: string[];
  recentlyPlayedTrackIds?: string[];
  excludeTrackIds?: string[];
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
  skippedTrackIds = [],
  dislikedTrackIds = [],
  playlistTrackIds = [],
  preferredGenreIds = [],
  recentlyPlayedTrackIds = [],
  excludeTrackIds = [],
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
  const skipped = new Set(skippedTrackIds);
  const disliked = new Set(dislikedTrackIds);
  const playlistTracks = new Set(playlistTrackIds);
  const excluded = new Set([...excludeTrackIds, ...recentlyPlayedTrackIds]);

  // Factor playlist curation activity into artist and genre affinity
  playlistTrackIds.forEach((trackId) => {
    const track = tracksById.get(trackId);
    if (!track) return;
    artistAffinity.set(track.artistId, (artistAffinity.get(track.artistId) ?? 0) + 1.5);
    track.genreIds.forEach((genreId) => {
      genreAffinity.set(genreId, (genreAffinity.get(genreId) ?? 0) + 1);
    });
  });

  preferredGenreIds.forEach((genreId) => {
    genreAffinity.set(genreId, (genreAffinity.get(genreId) ?? 0) + 4);
  });

  const hasUserSignals =
    seedIds.size > 0 ||
    followedArtists.size > 0 ||
    preferredGenreIds.length > 0 ||
    playlistTracks.size > 0;
  if (!hasUserSignals) return [];

  const ranked = uniqueTracks
    .filter((track) =>
      !seedIds.has(track.id) &&
      !playlistTracks.has(track.id) &&
      !disliked.has(track.id) &&
      !excluded.has(track.id) &&
      isPlayableTrack(track)
    )
    .map((track) => ({
      track,
      score:
        (artistAffinity.get(track.artistId) ?? 0) +
        track.genreIds.reduce((score, genreId) => score + (genreAffinity.get(genreId) ?? 0), 0) +
        (followedArtists.has(track.artistId) ? 5 : 0) +
        (skipped.has(track.id) ? -8 : 0),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.track.id.localeCompare(b.track.id));

  const artistCount = new Map<string, number>();
  const diversified: typeof ranked = [];
  for (const item of ranked) {
    if (diversified.length >= Math.max(0, limit)) break;
    const artistLimit = 2;
    const count = artistCount.get(item.track.artistId) ?? 0;
    if (count >= artistLimit) continue;
    diversified.push(item);
    artistCount.set(item.track.artistId, count + 1);
  }
  return diversified.map(({ track }) => track);
}

export function getSimilarTracks(
  seedTrack: Track,
  tracks: Track[],
  options: { limit?: number; excludeTrackIds?: string[] } = {}
): Track[] {
  const limit = Math.max(0, options.limit ?? 8);
  const excluded = new Set([seedTrack.id, ...(options.excludeTrackIds ?? [])]);
  const seedGenres = new Set(seedTrack.genreIds);

  return tracks
    .filter((candidate) => !excluded.has(candidate.id) && isPlayableTrack(candidate))
    .map((candidate) => {
      const sameArtist = Boolean(candidate.artistId && candidate.artistId === seedTrack.artistId);
      const genreMatches = candidate.genreIds.filter((genreId) => seedGenres.has(genreId)).length;
      if (!sameArtist && genreMatches === 0) {
        return { candidate, score: 0 };
      }
      let score = (sameArtist ? 4 : 0) + genreMatches * 3;
      if (candidate.language && candidate.language === seedTrack.language) score += 1;
      if (
        seedTrack.releaseYear > 0 &&
        candidate.releaseYear > 0 &&
        Math.abs(candidate.releaseYear - seedTrack.releaseYear) <= 5
      ) {
        score += 1;
      }
      return { candidate, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.candidate.id.localeCompare(b.candidate.id))
    .slice(0, limit)
    .map(({ candidate }) => candidate);
}

/**
 * Derives genuine short-skip signals from real listening history entries
 * (incomplete plays lasting under 30 seconds). Never fabricates activity.
 */
export function deriveSkippedTrackIdsFromHistory(
  history: ListeningHistoryEntry[],
  skipThresholdSec = 30
): string[] {
  const counts = new Map<string, { skips: number; completes: number }>();
  for (const entry of history) {
    const prev = counts.get(entry.trackId) ?? { skips: 0, completes: 0 };
    if (entry.completed) {
      prev.completes += 1;
    } else if (
      Number.isFinite(entry.durationListenedSec) &&
      entry.durationListenedSec > 0 &&
      entry.durationListenedSec < skipThresholdSec
    ) {
      prev.skips += 1;
    }
    counts.set(entry.trackId, prev);
  }
  return [...counts.entries()]
    .filter(([, stats]) => stats.skips > stats.completes)
    .map(([trackId]) => trackId);
}
