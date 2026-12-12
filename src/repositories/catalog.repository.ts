import { getOptionalSupabaseClient, logBackendError } from '../lib/supabase';
import type { MetadataVerificationStatus } from '../music/metadata/types/metadata.types';
import type { Album, Artist, Genre, Playlist, Track } from '../types/velora';
import { attachAccessibleAudioAssetsToTracks } from './musicCatalogue.repository';

export interface CatalogBundle {
  genres: Genre[];
  artists: Artist[];
  albums: Album[];
  tracks: Track[];
  systemPlaylists: Playlist[];
  trackUuidBySlug: Map<string, string>;
  trackSlugByUuid: Map<string, string>;
}

export async function fetchCatalogBundle(userId?: string | null): Promise<CatalogBundle | null> {
  const supabase = getOptionalSupabaseClient();
  if (!supabase) return null;

  try {
    const [genresRes, artistsRes, albumsRes, tracksRes, trackArtistsRes, playlistsRes, ptRes] =
      await Promise.all([
        supabase.from('genres').select('*').order('name'),
        supabase.from('artists').select('*').order('name'),
        supabase.from('albums').select('*').order('release_date', { ascending: false }),
        supabase.from('tracks').select('*').order('title'),
        supabase.from('track_artists').select('track_id, artist_id, role, position'),
        supabase.from('playlists').select('*').eq('is_system', true).order('created_at', { ascending: true }),
        supabase
          .from('playlist_tracks')
          .select('playlist_id, track_id, position, playlists!inner(is_system)')
          .eq('playlists.is_system', true)
          .order('position', { ascending: true }),
      ]);

    const firstErr =
      genresRes.error ||
      artistsRes.error ||
      albumsRes.error ||
      tracksRes.error ||
      trackArtistsRes.error ||
      playlistsRes.error ||
      ptRes.error;
    if (firstErr) {
      logBackendError('catalog.fetchBundle', firstErr);
      return null;
    }

    const artistByUuid = new Map((artistsRes.data ?? []).map((a) => [a.id, a]));
    const albumByUuid = new Map((albumsRes.data ?? []).map((a) => [a.id, a]));
    const trackUuidBySlug = new Map<string, string>();
    const trackSlugByUuid = new Map<string, string>();

    const primaryArtistByTrack = new Map<string, string>();
    for (const ta of trackArtistsRes.data ?? []) {
      if (ta.role === 'primary' && !primaryArtistByTrack.has(ta.track_id)) {
        primaryArtistByTrack.set(ta.track_id, ta.artist_id);
      }
    }

    const rawTracks: Track[] = (tracksRes.data ?? []).map((row) => {
      trackUuidBySlug.set(row.slug, row.id);
      trackSlugByUuid.set(row.id, row.slug);
      const album = row.album_id ? albumByUuid.get(row.album_id) : undefined;
      const artistUuid = primaryArtistByTrack.get(row.id) ?? album?.artist_id ?? '';
      const artist = artistByUuid.get(artistUuid);
      const meta = (row.audio_metadata ?? {}) as unknown as Track['audioMetadata'];
      const peaks = Array.isArray(row.waveform_peaks) ? (row.waveform_peaks as number[]) : [];
      const chord = Array.isArray(row.synth_chord_hz) ? (row.synth_chord_hz as number[]) : undefined;
      const lyrics = Array.isArray(row.lyrics) ? (row.lyrics as string[]) : undefined;

      return {
        id: row.slug,
        dbId: row.id,
        title: row.title,
        artistId: artist?.slug ?? 'artist-unknown',
        artistName: row.artist_display_name,
        albumId: album?.slug ?? 'standalone',
        albumTitle: album?.title ?? 'Single',
        durationSec: row.duration_seconds,
        artworkUrl: row.artwork_url ?? album?.artwork_url ?? '',
        genreIds: row.genre_slugs ?? [],
        language: (row.language as Track['language']) || 'English',
        releaseYear: album?.release_date ? Number(album.release_date.slice(0, 4)) : 2025,
        trackNumber: row.track_number ?? undefined,
        waveformPeaks: peaks,
        audioMetadata: meta,
        lyrics,
        hasVerifiedSync: row.has_verified_sync,
        sourceKind: 'unavailable',
        musicbrainzRecordingId: row.musicbrainz_recording_id ?? null,
        isrc: row.isrc ?? null,
        editionTag: row.edition_tag ?? null,
        metadataStatus: (row.metadata_status as MetadataVerificationStatus) ?? 'unmatched',
        metadataConfidence: row.metadata_confidence ?? null,
        externalIdentifiers: (row.external_identifiers as unknown as Record<string, string | number | null>) ?? {},
        theAudioDbTrackId:
          (row.external_identifiers as unknown as Record<string, string | number | null>)?.theaudiodb_track_id
            ? String((row.external_identifiers as unknown as Record<string, string | number | null>).theaudiodb_track_id)
            : null,
        metadataProvenance: (row.metadata_provenance as unknown as Record<string, unknown>) ?? {},
        synthChordHz: chord,
        isTrending: row.is_trending,
        isPopular: row.is_popular,
        isNewRelease: row.is_new_release,
      };
    });

    const tracksWithAssets = await attachAccessibleAudioAssetsToTracks(rawTracks, userId);

    const tracksByAlbumUuid = new Map<string, string[]>();
    for (const row of tracksRes.data ?? []) {
      if (!row.album_id) continue;
      const list = tracksByAlbumUuid.get(row.album_id) ?? [];
      list.push(row.slug);
      tracksByAlbumUuid.set(row.album_id, list);
    }

    const albums: Album[] = (albumsRes.data ?? []).map((row) => {
      const primaryArtist = artistByUuid.get(row.artist_id);
      const meta = (row.metadata ?? {}) as { artistDisplayName?: string };
      return {
        id: row.slug,
        title: row.title,
        artistId: primaryArtist?.slug ?? 'artist-unknown',
        artistName: meta.artistDisplayName ?? primaryArtist?.name ?? 'VELORA Artist',
        releaseYear: row.release_date ? Number(row.release_date.slice(0, 4)) : 2025,
        albumType: (row.album_type as Album['albumType']) || 'Album',
        artworkUrl: row.artwork_url ?? '/artwork/vocal-crimson-blue.jpg',
        genreIds: row.genre_slugs ?? [],
        language: (row.language as Album['language']) || 'English',
        description: row.description,
        trackIds: tracksByAlbumUuid.get(row.id) ?? [],
        relatedAlbumIds: row.related_album_slugs ?? [],
        isTrending: row.is_trending,
        isNewRelease: row.is_new_release,
        musicbrainzReleaseId: row.musicbrainz_release_id ?? null,
        musicbrainzReleaseGroupId: row.musicbrainz_release_group_id ?? null,
        externalIdentifiers: (row.external_identifiers as unknown as Record<string, string | number | null>) ?? {},
        theAudioDbAlbumId:
          (row.external_identifiers as unknown as Record<string, string | number | null>)?.theaudiodb_album_id
            ? String((row.external_identifiers as unknown as Record<string, string | number | null>).theaudiodb_album_id)
            : null,
      };
    });

    const artists: Artist[] = (artistsRes.data ?? []).map((row) => {
      const meta = (row.metadata ?? {}) as { genres?: string[]; relatedArtistSlugs?: string[] };
      const artistAlbums = albums.filter((a) => a.artistId === row.slug);
      const artistTracks = tracksWithAssets.filter((t) => t.artistId === row.slug);
      return {
        id: row.slug,
        name: row.name,
        origin: (row.origin as Artist['origin']) || 'International',
        bio: row.biography,
        imageUrl: row.image_url ?? '/artwork/vocal-crimson-blue.jpg',
        monthlyListenersLabel: row.monthly_listeners_label,
        genres: meta.genres ?? [],
        popularTrackIds: artistTracks.slice(0, 3).map((t) => t.id),
        albumIds: artistAlbums.map((a) => a.id),
        singleIds: artistAlbums.filter((a) => a.albumType === 'Single').map((a) => a.id),
        collaborationTrackIds: [],
        relatedArtistIds: meta.relatedArtistSlugs ?? [],
        musicbrainzArtistId: row.musicbrainz_artist_id ?? null,
        externalIdentifiers: (row.external_identifiers as unknown as Record<string, string | number | null>) ?? {},
        theAudioDbArtistId:
          (row.external_identifiers as unknown as Record<string, string | number | null>)?.theaudiodb_artist_id
            ? String((row.external_identifiers as unknown as Record<string, string | number | null>).theaudiodb_artist_id)
            : null,
        country: row.country ?? null,
      };
    });

    const genres: Genre[] = (genresRes.data ?? []).map((row) => ({
      id: row.slug,
      name: row.name,
      description: row.description,
      accentTint: row.accent_tint ?? '#ef3646',
      artworkUrl: row.artwork_url ?? '/artwork/stage-trending-hero.jpg',
      featuredTrackIds: tracksWithAssets.filter((t) => t.genreIds.includes(row.slug)).slice(0, 3).map((t) => t.id),
      albumIds: albums.filter((a) => a.genreIds.includes(row.slug)).map((a) => a.id),
    }));

    const tracksByPlaylistUuid = new Map<string, string[]>();
    for (const row of ptRes.data ?? []) {
      const slug = trackSlugByUuid.get(row.track_id);
      if (!slug) continue;
      const list = tracksByPlaylistUuid.get(row.playlist_id) ?? [];
      list.push(slug);
      tracksByPlaylistUuid.set(row.playlist_id, list);
    }

    const systemPlaylists: Playlist[] = (playlistsRes.data ?? []).map((row) => ({
      id: row.slug ?? row.id,
      dbId: row.id,
      slug: row.slug,
      userId: row.user_id,
      visibility: (row.visibility as Playlist['visibility']) ?? 'public',
      shareToken: row.share_token,
      isSystem: row.is_system,
      title: row.name,
      description: row.description,
      creatorName: row.creator_name ?? 'VELORA Editorial',
      artworkUrl: row.artwork_url ?? '/artwork/stage-trending-hero.jpg',
      category: (row.category as Playlist['category']) ?? 'Curated',
      trackIds: tracksByPlaylistUuid.get(row.id) ?? [],
      isTrending: row.is_trending,
      isFeatured: row.is_featured,
      tagLabel: row.tag_label ?? undefined,
    }));

    return { genres, artists, albums, tracks: tracksWithAssets, systemPlaylists, trackUuidBySlug, trackSlugByUuid };
  } catch (err) {
    logBackendError('catalog.fetchBundle', err);
    return null;
  }
}
