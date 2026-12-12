import { getOptionalSupabaseClient, logBackendError } from '../lib/supabase';
import type { Track } from '../types/velora';
import { createSignedAudioUrl, fetchAccessibleAudioAssets } from './audioAssets.repository';

export async function attachAccessibleAudioAssetsToTracks(
  tracks: Track[],
  userId?: string | null
): Promise<Track[]> {
  const assets = await fetchAccessibleAudioAssets(userId);
  if (assets.length === 0) return tracks;

  const assetByTrackUuid = new Map<string, typeof assets>();
  for (const asset of assets) {
    if (!asset.trackId) continue;
    const list = assetByTrackUuid.get(asset.trackId) ?? [];
    list.push(asset);
    assetByTrackUuid.set(asset.trackId, list);
  }

  return Promise.all(
    tracks.map(async (track) => {
      const candidates = track.dbId ? assetByTrackUuid.get(track.dbId) : undefined;
      if (!candidates || candidates.length === 0) return track;

      const best =
        candidates.find((a) => a.availabilityStatus === 'available') ?? candidates[0];

      let resolvedUrl = best.externalUrl;
      let signedExpiresAt: number | null = null;
      if (best.storageProvider === 'supabase-storage' && best.storagePath) {
        try {
          const signed = await createSignedAudioUrl(
            best.storagePath,
            best.storageBucket ?? 'user-audio',
            1800
          );
          resolvedUrl = signed.signedUrl;
          signedExpiresAt = signed.expiresAtMs;
        } catch (err) {
          logBackendError('catalog.signAudio', err);
        }
      }

      if (!resolvedUrl) return track;

      return {
        ...track,
        sourceKind:
          best.storageProvider === 'supabase-storage' ? 'supabase-storage' : 'remote-url',
        audioUrl: resolvedUrl,
        signedUrlExpiresAt: signedExpiresAt,
        storageBucket: best.storageBucket ?? 'user-audio',
        storagePath: best.storagePath ?? null,
        downloadEligible: best.downloadEligible,
        licenseName: best.attribution || best.ownershipClass,
        audioMetadata: {
          ...track.audioMetadata,
          codec: best.codec,
          bitDepth: best.bitDepth ? `${best.bitDepth}-bit` : track.audioMetadata.bitDepth,
          sampleRate: best.sampleRateHz
            ? `${(best.sampleRateHz / 1000).toFixed(1).replace(/\.0$/, '')} kHz`
            : track.audioMetadata.sampleRate,
          audioSource: best.attribution || best.ownershipClass,
          isDemonstration: false,
        },
      };
    })
  );
}

export async function ensureOpenTrackInSupabase(track: Track): Promise<string | null> {
  const supabase = getOptionalSupabaseClient();
  if (!supabase || !track.id || track.audioMetadata?.isDemonstration) {
    return null;
  }

  const sourceLabel = (track.audioMetadata?.audioSource ?? '').toLowerCase();
  const providerKey =
    track.id.startsWith('audius-') || sourceLabel.includes('audius')
      ? 'audius'
      : track.id.startsWith('ia-') || sourceLabel.includes('internet archive')
        ? 'internet-archive'
        : track.id.startsWith('jamendo-') || sourceLabel.includes('jamendo')
          ? 'jamendo'
          : track.audioUrl
            ? 'authorized-https'
            : null;

  const { data, error } = await supabase.rpc('upsert_open_track_record', {
    p_slug: track.id,
    p_title: track.title,
    p_artist_display_name: track.artistName,
    p_duration_seconds: Math.max(1, Math.round(track.durationSec || 1)),
    p_artwork_url: track.artworkUrl || undefined,
    p_language: track.language || 'English',
    p_genre_slugs: track.genreIds ?? [],
    p_audio_metadata: {
      codec: track.audioMetadata.codec,
      playbackFormat: track.audioMetadata.playbackFormat,
      container: track.audioMetadata.playbackFormat,
      bitrate: track.audioMetadata.bitrate,
      sampleRate: track.audioMetadata.sampleRate,
      bitDepth: track.audioMetadata.bitDepth,
      audioSource: track.audioMetadata.audioSource,
      badges: track.audioMetadata.badges,
      downloadEligible: Boolean(track.downloadEligible),
      ownershipClass:
        track.sourceKind === 'local-file' || track.sourceKind === 'supabase-storage'
          ? 'user-owned'
          : undefined,
      isDemonstration: false,
    },
    p_isrc: track.isrc ?? undefined,
    p_provider: providerKey ?? undefined,
    p_audio_url: track.audioUrl ?? undefined,
  });

  if (error) {
    logBackendError('userLibrary.ensureOpenTrack', error);
    return null;
  }
  return typeof data === 'string' ? data : null;
}

export async function recordUserLibraryAssociation(params: {
  userId: string;
  trackUuid?: string | null;
  audioAssetId?: string | null;
  titleOverride?: string | null;
  artistOverride?: string | null;
  albumOverride?: string | null;
  metadataOverrides?: Record<string, string | number | null>;
}): Promise<void> {
  const supabase = getOptionalSupabaseClient();
  if (!supabase) return;

  const association = {
    user_id: params.userId,
    track_id: params.trackUuid ?? null,
    audio_asset_id: params.audioAssetId ?? null,
    title_override: params.titleOverride ?? null,
    artist_override: params.artistOverride ?? null,
    album_override: params.albumOverride ?? null,
    user_metadata_overrides: params.metadataOverrides ?? {},
  };
  let existingQuery = supabase
    .from('user_library_items')
    .select('id')
    .eq('user_id', params.userId);
  existingQuery = params.audioAssetId
    ? existingQuery.eq('audio_asset_id', params.audioAssetId)
    : existingQuery.is('audio_asset_id', null);
  existingQuery = params.trackUuid
    ? existingQuery.eq('track_id', params.trackUuid)
    : existingQuery.is('track_id', null);
  const { data: existing, error: lookupError } = await existingQuery.maybeSingle();

  if (lookupError) {
    throw logBackendError('userLibrary.lookupAssociation', lookupError);
  }

  const { error } = existing
    ? await supabase
        .from('user_library_items')
        .update(association)
        .eq('id', existing.id)
    : await supabase.from('user_library_items').insert(association);

  if (error) {
    throw logBackendError('userLibrary.saveAssociation', error);
  }
}
