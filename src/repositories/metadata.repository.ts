import { getSupabaseClient, logBackendError } from '../lib/supabase';
import type { Json } from '../lib/supabase/database.types';
import type { ResolvedArtworkRecord } from '../music/artwork/types/artwork.types';
import type {
  MetadataMatchCandidate,
  NormalizedRecordingMetadata,
} from '../music/metadata/types/metadata.types';

export interface MetadataReviewQueueItem {
  id: string;
  trackId: string | null;
  audioAssetId: string | null;
  localFileName: string;
  candidate: MetadataMatchCandidate;
  confidence: number;
  reviewStatus: 'pending' | 'approved' | 'rejected';
  createdAtIso: string;
}

export async function persistVerifiedRecordingMetadata(params: {
  trackUuid?: string;
  albumUuid?: string;
  artistUuid?: string;
  recording: NormalizedRecordingMetadata;
  confidence: number;
  status: 'verified' | 'high_confidence' | 'probable' | 'needs_review' | 'unmatched';
  artwork?: ResolvedArtworkRecord | null;
}): Promise<void> {
  const supabase = getSupabaseClient();
  const { trackUuid, albumUuid, artistUuid, recording, confidence, status, artwork } = params;

  if (artistUuid && recording.artistCredits[0]?.mbid) {
    const artistExternalIds = {
      ...(recording.artistCredits[0].externalIds ?? {}),
      ...(recording.artistCredits[0].mbid
        ? { musicbrainz_artist_id: recording.artistCredits[0].mbid }
        : {}),
    };
    const { error } = await supabase
      .from('artists')
      .update({
        musicbrainz_artist_id: recording.artistCredits[0].mbid,
        sort_name: recording.artistCredits[0].sortName ?? null,
        external_identifiers: artistExternalIds as unknown as NonNullable<Json>,
      })
      .eq('id', artistUuid);
    if (error) {
      logBackendError('metadata.updateArtist', error);
    }
  }

  if (albumUuid && recording.primaryRelease) {
    const rel = recording.primaryRelease;
    const { error } = await supabase
      .from('albums')
      .update({
        musicbrainz_release_id: rel.mbid ?? null,
        musicbrainz_release_group_id: rel.releaseGroupMbid ?? null,
        external_identifiers: (rel.externalIds ?? recording.externalIds ?? {}) as unknown as NonNullable<Json>,
        metadata_provenance: (rel.provenance ?? recording.provenance ?? {}) as unknown as NonNullable<Json>,
        ...(artwork && !artwork.isFallback ? { artwork_url: artwork.primaryUrl } : {}),
        artwork_provenance: artwork ? (artwork as unknown as NonNullable<Json>) : {},
      })
      .eq('id', albumUuid);
    if (error) {
      logBackendError('metadata.updateAlbum', error);
    }

    if (rel.mbid) {
      const { error: relErr } = await supabase.from('releases').upsert(
        {
          album_id: albumUuid,
          musicbrainz_release_id: rel.mbid,
          musicbrainz_release_group_id: rel.releaseGroupMbid ?? null,
          title: rel.title,
          artist_display_name: rel.artistName,
          release_date: rel.releaseDate ?? null,
          country: rel.country ?? null,
          label: rel.label ?? null,
          barcode: rel.barcode ?? null,
          edition_tag: rel.editionTag ?? null,
          artwork_url: artwork?.primaryUrl ?? null,
          artwork_provenance: artwork ? (artwork as unknown as NonNullable<Json>) : {},
        },
        { onConflict: 'musicbrainz_release_id' }
      );
      if (relErr) {
        logBackendError('metadata.upsertRelease', relErr);
      }
    }
  }

  if (trackUuid) {
    const { error } = await supabase
      .from('tracks')
      .update({
        musicbrainz_recording_id: recording.mbid ?? null,
        external_identifiers: (recording.externalIds ?? {}) as unknown as NonNullable<Json>,
        isrc: recording.primaryIsrc ?? null,
        edition_tag: recording.editionTag ?? null,
        metadata_confidence: confidence,
        metadata_status: status,
        metadata_provenance: recording.provenance as unknown as NonNullable<Json>,
        ...(artwork && !artwork.isFallback ? { artwork_url: artwork.primaryUrl } : {}),
      })
      .eq('id', trackUuid);
    if (error) {
      throw logBackendError('metadata.updateTrack', error);
    }
  }
}

export async function enqueueMetadataReview(params: {
  userId: string;
  trackUuid?: string | null;
  audioAssetId?: string | null;
  localFileName: string;
  candidate: MetadataMatchCandidate;
}): Promise<string> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('metadata_review_queue')
    .insert({
      user_id: params.userId,
      track_id: params.trackUuid ?? null,
      audio_asset_id: params.audioAssetId ?? null,
      local_file_name: params.localFileName,
      candidate_payload: params.candidate as unknown as NonNullable<Json>,
      confidence: params.candidate.confidence,
      review_status: 'pending',
    })
    .select('id')
    .single();

  if (error) {
    throw logBackendError('metadataReview.enqueue', error);
  }
  return data.id;
}

export async function fetchPendingMetadataReviews(
  userId: string
): Promise<MetadataReviewQueueItem[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('metadata_review_queue')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    throw logBackendError('metadataReview.list', error);
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    trackId: row.track_id,
    audioAssetId: row.audio_asset_id,
    localFileName: row.local_file_name,
    candidate: row.candidate_payload as unknown as MetadataMatchCandidate,
    confidence: row.confidence,
    reviewStatus: row.review_status as MetadataReviewQueueItem['reviewStatus'],
    createdAtIso: row.created_at,
  }));
}

export async function resolveMetadataReviewItem(
  userId: string,
  reviewId: string,
  decision: 'approved' | 'rejected'
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('metadata_review_queue')
    .update({ review_status: decision })
    .eq('id', reviewId)
    .eq('user_id', userId);

  if (error) {
    throw logBackendError('metadataReview.resolve', error);
  }
}
