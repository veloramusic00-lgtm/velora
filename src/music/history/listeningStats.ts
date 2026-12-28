import type { ListeningHistoryEntry, Track } from '../../types/velora';

export interface RankedListeningItem {
  id: string;
  label: string;
  sublabel?: string;
  playCount: number;
  totalListenedSec: number;
}

export interface ListeningStatsSummary {
  totalPlays: number;
  completedPlays: number;
  totalListenedSec: number;
  uniqueTracks: number;
  topTracks: RankedListeningItem[];
  topArtists: RankedListeningItem[];
  topAlbums: RankedListeningItem[];
}

export function computeListeningStats(
  history: ListeningHistoryEntry[],
  getTrackById: (trackId: string) => Track | undefined,
  maxPerCategory = 3
): ListeningStatsSummary {
  const trackMap = new Map<string, RankedListeningItem>();
  const artistMap = new Map<string, RankedListeningItem>();
  const albumMap = new Map<string, RankedListeningItem>();

  let totalPlays = 0;
  let completedPlays = 0;
  let totalListenedSec = 0;

  for (const entry of history) {
    const track = getTrackById(entry.trackId);
    if (!track) continue;

    const listened = Number.isFinite(entry.durationListenedSec) && entry.durationListenedSec > 0
      ? entry.durationListenedSec
      : 0;

    totalPlays += 1;
    if (entry.completed) completedPlays += 1;
    totalListenedSec += listened;

    const prevTrack = trackMap.get(track.id);
    if (prevTrack) {
      prevTrack.playCount += 1;
      prevTrack.totalListenedSec += listened;
    } else {
      trackMap.set(track.id, {
        id: track.id,
        label: track.title,
        sublabel: track.artistName,
        playCount: 1,
        totalListenedSec: listened,
      });
    }

    const artistKey = track.artistId || track.artistName.toLowerCase();
    const prevArtist = artistMap.get(artistKey);
    if (prevArtist) {
      prevArtist.playCount += 1;
      prevArtist.totalListenedSec += listened;
    } else {
      artistMap.set(artistKey, {
        id: artistKey,
        label: track.artistName,
        playCount: 1,
        totalListenedSec: listened,
      });
    }

    if (track.albumTitle) {
      const albumKey = track.albumId || `${track.artistName.toLowerCase()}::${track.albumTitle.toLowerCase()}`;
      const prevAlbum = albumMap.get(albumKey);
      if (prevAlbum) {
        prevAlbum.playCount += 1;
        prevAlbum.totalListenedSec += listened;
      } else {
        albumMap.set(albumKey, {
          id: albumKey,
          label: track.albumTitle,
          sublabel: track.artistName,
          playCount: 1,
          totalListenedSec: listened,
        });
      }
    }
  }

  const sortRanked = (map: Map<string, RankedListeningItem>): RankedListeningItem[] =>
    Array.from(map.values())
      .sort((a, b) => b.playCount - a.playCount || b.totalListenedSec - a.totalListenedSec)
      .slice(0, maxPerCategory);

  return {
    totalPlays,
    completedPlays,
    totalListenedSec: Math.round(totalListenedSec),
    uniqueTracks: trackMap.size,
    topTracks: sortRanked(trackMap),
    topArtists: sortRanked(artistMap),
    topAlbums: sortRanked(albumMap),
  };
}
