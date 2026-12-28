import { getOptionalSupabaseClient, getSupabaseClient, logBackendError } from '../lib/supabase';
import { detectAudioFormatAndHeader } from '../music/quality/AudioFormatDetector';
import type { Track, QualityBadgeType } from '../types/velora';

export type StorageProviderKind =
  | 'local-session'
  | 'supabase-storage'
  | 'internet-archive'
  | 'audius'
  | 'jamendo'
  | 'bandcamp'
  | 'qobuz'
  | 'soundcloud'
  | 'authorized-https';

export interface StoredAudioAssetRecord {
  id: string;
  trackId: string | null;
  ownerUserId: string | null;
  storageProvider: StorageProviderKind;
  sourceKey: string;
  storageBucket: string | null;
  storagePath: string | null;
  externalUrl: string | null;
  containerFormat: string;
  codec: string;
  sampleRateHz: number | null;
  bitDepth: number | null;
  channels: number | null;
  bitrateKbps: number | null;
  durationSec: number | null;
  fileSizeBytes: number | null;
  fileSha256: string | null;
  isLossless: boolean;
  verifiedBySignature: boolean;
  availabilityStatus: 'available' | 'unavailable' | 'expired' | 'restricted';
  ownershipClass: 'user-owned' | 'open-license' | 'public-domain' | 'licensed-stream';
  licenseName: string | null;
  licenseUrl: string | null;
  attribution: string | null;
  downloadEligible: boolean;
}

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/flac',
  'audio/x-flac',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
]);

const MAX_USER_AUDIO_BYTES = 50 * 1024 * 1024;

export async function computeFileSha256Hex(file: File | Blob): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const buffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

export function validateUserAudioUpload(file: File): string | null {
  if (file.size <= 0) {
    return 'Selected audio file is empty.';
  }
  if (file.size > MAX_USER_AUDIO_BYTES) {
    return `Audio upload exceeds the 50 MiB private storage limit (${(file.size / (1024 * 1024)).toFixed(1)} MiB).`;
  }
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext !== 'flac' && ext !== 'wav') {
    return 'Unsupported audio file format. Allowed formats: FLAC and WAV.';
  }
  if (file.type && !ALLOWED_AUDIO_MIME_TYPES.has(file.type.toLowerCase())) {
    return 'Unsupported audio MIME type. Allowed formats: FLAC and WAV.';
  }
  return null;
}

export async function uploadPrivateUserAudioAsset(params: {
  userId: string;
  file: File;
  trackUuid?: string | null;
}): Promise<StoredAudioAssetRecord> {
  const { userId, file, trackUuid } = params;
  const validationErr = validateUserAudioUpload(file);
  if (validationErr) {
    throw new Error(validationErr);
  }

  const { parsed: headerMetadata } = await detectAudioFormatAndHeader(file);
  const supabase = getSupabaseClient();
  const sha256 = await computeFileSha256Hex(file);

  // Deduplicate identical file uploads per owner cleanly before uploading binaries
  if (sha256) {
    const { data: existing } = await supabase
      .from('audio_assets')
      .select('*')
      .eq('owner_user_id', userId)
      .eq('file_sha256', sha256)
      .maybeSingle();

    if (existing) {
      return mapDbAsset(existing);
    }
  }

  const ext = (file.name.split('.').pop()?.toLowerCase() ?? 'audio').replace(/[^a-z0-9]/g, '');
  const storagePath = sha256
    ? `${userId}/${sha256}.${ext}`
    : `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  if (headerMetadata.format !== 'FLAC' && headerMetadata.format !== 'WAV') {
    throw new Error('The file header does not match FLAC or WAV audio.');
  }
  const mimeType =
    headerMetadata.format === 'FLAC' ? 'audio/flac' : 'audio/wav';

  const { error: uploadErr } = await supabase.storage
    .from('user-audio')
    .upload(storagePath, file, {
      contentType: mimeType,
      upsert: true,
    });

  if (uploadErr) {
    throw logBackendError('audioStorage.upload', uploadErr);
  }

  const { data: inserted, error: insertErr } = await supabase
    .from('audio_assets')
    .insert({
      track_id: trackUuid ?? null,
      owner_user_id: userId,
      storage_provider: 'supabase-storage',
      source_key: storagePath,
      storage_bucket: 'user-audio',
      storage_path: storagePath,
      container_format: headerMetadata.container,
      codec: headerMetadata.codec,
      sample_rate_hz: headerMetadata.verifiedBySignature ? headerMetadata.sampleRateHz : null,
      bit_depth: headerMetadata.verifiedBySignature ? headerMetadata.bitDepth : null,
      channels: headerMetadata.verifiedBySignature ? headerMetadata.channels : null,
      bitrate_kbps: headerMetadata.verifiedBySignature ? headerMetadata.bitrateKbps : null,
      duration_seconds: headerMetadata.verifiedBySignature ? headerMetadata.durationSec : null,
      file_size_bytes: file.size,
      file_sha256: sha256,
      is_lossless: headerMetadata.verifiedBySignature && headerMetadata.isLossless,
      verified_by_signature: headerMetadata.verifiedBySignature,
      availability_status: 'available',
      ownership_class: 'user-owned',
      download_eligible: true,
    })
    .select('*')
    .single();

  if (insertErr) {
    // The unique owner+SHA constraint makes concurrent/retried uploads converge on one record.
    if (sha256) {
      const { data: existing } = await supabase
        .from('audio_assets')
        .select('*')
        .eq('owner_user_id', userId)
        .eq('file_sha256', sha256)
        .maybeSingle();
      if (existing) return mapDbAsset(existing);
    }
    throw logBackendError('audioAssets.insert', insertErr);
  }

  return mapDbAsset(inserted);
}

export function isOwnedPrivateStoragePath(storagePath: string, ownerUserId: string): boolean {
  if (!storagePath || !ownerUserId) return false;
  if (storagePath.startsWith('/') || storagePath.includes('..') || storagePath.includes('\\')) {
    return false;
  }
  if (/[\u0000-\u001f\u007f]/.test(storagePath)) return false;
  return storagePath.startsWith(`${ownerUserId}/`) && storagePath.length > ownerUserId.length + 1;
}

export async function createSignedAudioUrl(
  storagePath: string,
  bucket = 'user-audio',
  expiresInSec = 1800,
  expectedOwnerUserId?: string
): Promise<{ signedUrl: string; expiresAtMs: number }> {
  if (bucket !== 'user-audio') {
    throw new Error('Unsupported private audio storage bucket.');
  }
  if (!storagePath || storagePath.startsWith('/') || storagePath.includes('..') || storagePath.includes('\\')) {
    throw new Error('Invalid private audio storage path.');
  }

  const supabase = getSupabaseClient();
  const maybeAuth = (supabase as unknown as {
    auth?: { getUser?: () => Promise<{ data: { user: { id: string } | null }; error: Error | null }> };
  }).auth;
  if (maybeAuth?.getUser) {
    const {
      data: { user },
      error: authError,
    } = await maybeAuth.getUser();
    if (authError || !user) {
      throw new Error('Authentication required to sign private audio URLs.');
    }
    if (expectedOwnerUserId && expectedOwnerUserId !== user.id) {
      throw new Error('Access denied: private audio owner mismatch.');
    }
    if (!isOwnedPrivateStoragePath(storagePath, user.id)) {
      throw new Error('Access denied: private audio storage path does not belong to the signed-in user.');
    }
  } else if (expectedOwnerUserId && !isOwnedPrivateStoragePath(storagePath, expectedOwnerUserId)) {
    throw new Error('Access denied: private audio storage path does not belong to the owner.');
  }

  const boundedExpiresSec = Math.max(30, Math.min(1800, Math.floor(expiresInSec)));
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(storagePath, boundedExpiresSec);

  if (error || !data?.signedUrl) {
    throw logBackendError('audioStorage.signUrl', error ?? new Error('Unable to sign audio URL'));
  }

  return {
    signedUrl: data.signedUrl,
    expiresAtMs: Date.now() + boundedExpiresSec * 1000,
  };
}

export async function fetchAccessibleAudioAssets(userId?: string | null): Promise<StoredAudioAssetRecord[]> {
  const supabase = getOptionalSupabaseClient();
  if (!supabase) return [];

  let query = supabase.from('audio_assets').select('*').order('created_at', { ascending: false });
  if (!userId) {
    query = query.in('ownership_class', ['open-license', 'public-domain', 'licensed-stream']);
  }

  const { data, error } = await query;
  if (error) {
    logBackendError('audioAssets.fetch', error);
    return [];
  }
  return (data ?? []).map(mapDbAsset);
}

export async function fetchUserStorageStats(userId: string): Promise<{
  totalBytes: number;
  assetCount: number;
}> {
  const supabase = getOptionalSupabaseClient();
  if (!supabase) return { totalBytes: 0, assetCount: 0 };

  const { data, error } = await supabase
    .from('audio_assets')
    .select('file_size_bytes')
    .eq('owner_user_id', userId)
    .eq('storage_provider', 'supabase-storage');

  if (error) {
    logBackendError('audioAssets.storageStats', error);
    return { totalBytes: 0, assetCount: 0 };
  }

  const rows = data ?? [];
  const totalBytes = rows.reduce((sum, row) => sum + (Number(row.file_size_bytes) || 0), 0);
  return { totalBytes, assetCount: rows.length };
}

export async function fetchPrivateUserAudioTracks(userId: string): Promise<Track[]> {
  const supabase = getOptionalSupabaseClient();
  if (!supabase) return [];

  const { data: associations, error: associationError } = await supabase
    .from('user_library_items')
    .select('id, audio_asset_id, title_override, artist_override, album_override, user_metadata_overrides')
    .eq('user_id', userId)
    .not('audio_asset_id', 'is', null)
    .order('date_added', { ascending: false });

  if (associationError) {
    throw logBackendError('userLibrary.fetchPrivateAudio', associationError);
  }

  const assetIds = Array.from(
    new Set((associations ?? []).flatMap((item) => (item.audio_asset_id ? [item.audio_asset_id] : [])))
  );
  if (assetIds.length === 0) return [];

  const { data: assets, error: assetError } = await supabase
    .from('audio_assets')
    .select('*')
    .eq('owner_user_id', userId)
    .eq('storage_provider', 'supabase-storage')
    .in('id', assetIds);

  if (assetError) {
    throw logBackendError('audioAssets.fetchPrivateAudio', assetError);
  }

  const assetById = new Map((assets ?? []).map((row) => [row.id, mapDbAsset(row)]));
  return Promise.all(
    (associations ?? []).flatMap((association) => {
      if (!association.audio_asset_id) return [];
      const asset = assetById.get(association.audio_asset_id);
      const storagePath = asset?.storagePath;
      if (!asset || asset.availabilityStatus !== 'available' || !storagePath) return [];

      return [
        (async () => {
          const signed = await createSignedAudioUrl(
            storagePath,
            asset.storageBucket ?? 'user-audio',
            1800,
            userId
          );
          const verified = asset.verifiedBySignature;
          const lossless = verified && asset.isLossless;
          const badges: QualityBadgeType[] = [];
          const format = asset.containerFormat.toUpperCase();
          if (verified && format.includes('FLAC')) badges.push('FLAC');
          else if (verified && format.includes('WAVE')) badges.push('WAV');
          else if (verified && format.includes('AIFF')) badges.push('AIFF');
          else if (verified && format.includes('M4A')) badges.push('AAC');
          else if (verified && format.includes('OGG')) badges.push('OGG');
          else if (verified && format.includes('MP3')) badges.push('MP3');
          if (lossless) badges.push('Lossless');
          if (
            lossless &&
            ((asset.sampleRateHz ?? 0) >= 88200 || (asset.bitDepth ?? 0) >= 24)
          ) {
            badges.push('High-Res Container');
          }
          const metadataOverrides =
            association.user_metadata_overrides &&
            typeof association.user_metadata_overrides === 'object' &&
            !Array.isArray(association.user_metadata_overrides)
              ? association.user_metadata_overrides as Record<string, unknown>
              : {};

          return {
            id: `cloud-${association.id}`,
            providerId: 'supabase-storage' as const,
            ownershipClass: 'user-owned' as const,
            title: association.title_override ?? asset.sourceKey.split('/').pop() ?? 'Private Audio',
            artistId: `cloud-artist-${encodeURIComponent(association.artist_override ?? 'Unknown Artist')}`,
            artistName: association.artist_override ?? 'Unknown Artist',
            albumId: `cloud-album-${encodeURIComponent(association.album_override ?? 'Uncategorized')}`,
            albumTitle: association.album_override ?? 'Uncategorized',
            durationSec: asset.durationSec ?? 0,
            artworkUrl:
              typeof metadataOverrides.artwork === 'string'
                ? metadataOverrides.artwork
                : '',
            genreIds:
              typeof metadataOverrides.genre === 'string'
                ? [metadataOverrides.genre]
                : [],
            language: 'Unknown' as const,
            releaseYear:
              typeof metadataOverrides.year === 'string'
                ? Number.parseInt(metadataOverrides.year.slice(0, 4), 10) || 0
                : 0,
            trackNumber:
              typeof metadataOverrides.trackNumber === 'number'
                ? metadataOverrides.trackNumber
                : undefined,
            waveformPeaks: [],
            audioMetadata: {
              codec: verified ? asset.codec : 'Unknown',
              bitDepth: verified && asset.bitDepth ? `${asset.bitDepth} bit` : 'Unknown',
              sampleRate:
                verified && asset.sampleRateHz
                  ? `${(asset.sampleRateHz / 1000).toFixed(1)} kHz`
                  : 'Unknown',
              bitrate: verified && asset.bitrateKbps ? `${asset.bitrateKbps} kbps` : 'Unknown',
              fileSize: asset.fileSizeBytes
                ? `${(asset.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`
                : 'Unknown',
              audioSource: 'VELORA Private Cloud Storage',
              playbackFormat: asset.containerFormat,
              badges,
              isDemonstration: false,
              notes: verified
                ? 'Container signature inspected; source/master provenance is not established.'
                : 'Container and codec properties are unverified.',
              channels: verified ? asset.channels : null,
              sampleRateHz: verified ? asset.sampleRateHz : null,
              bitDepthNum: verified ? asset.bitDepth : null,
              verifiedBySignature: verified,
              fileSizeBytes: asset.fileSizeBytes,
            },
            audioProperties: {
              format: asset.containerFormat,
              codec: verified ? asset.codec : 'Unknown',
              container: asset.containerFormat,
              sampleRateHz: verified ? asset.sampleRateHz : null,
              bitDepth: verified ? asset.bitDepth : null,
              channels: verified ? asset.channels : null,
              bitrateKbps: verified ? asset.bitrateKbps : null,
              fileSizeBytes: asset.fileSizeBytes,
              durationSec: verified ? asset.durationSec : null,
              sourceType: 'supabase-storage',
              isLossless: lossless,
              verifiedBySignature: verified,
              seekable: true,
              outputSampleRateHz: null,
              outputBitDepthLabel: 'Unknown',
              isProcessedThroughEq: false,
              notes: 'Signed private stream; source/master provenance is not established.',
            },
            sourceKind: 'supabase-storage' as const,
            audioUrl: signed.signedUrl,
            signedUrlExpiresAt: signed.expiresAtMs,
            audioAssetId: asset.id,
            storageBucket: asset.storageBucket ?? 'user-audio',
            storagePath,
            licenseName: 'User-owned private audio',
            downloadEligible: asset.downloadEligible,
          };
        })(),
      ];
    })
  );
}

export async function deletePrivateUserAudioAsset(params: {
  userId: string;
  assetId: string;
}): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { data: asset, error: lookupError } = await supabase
    .from('audio_assets')
    .select('storage_provider, storage_bucket, storage_path')
    .eq('id', params.assetId)
    .eq('owner_user_id', params.userId)
    .maybeSingle();

  if (lookupError) {
    throw logBackendError('audioAssets.delete.lookup', lookupError);
  }
  if (!asset) return false;

  if (asset.storage_provider === 'supabase-storage' && asset.storage_path) {
    const { error: rmErr } = await supabase.storage
      .from(asset.storage_bucket ?? 'user-audio')
      .remove([asset.storage_path]);
    if (rmErr) {
      throw logBackendError('audioStorage.remove', rmErr);
    }
  }

  const { error: associationError } = await supabase
    .from('user_library_items')
    .delete()
    .eq('user_id', params.userId)
    .eq('audio_asset_id', params.assetId);
  if (associationError) {
    throw logBackendError('userLibrary.deleteAudioAssociation', associationError);
  }

  const { error: dbErr } = await supabase
    .from('audio_assets')
    .delete()
    .eq('id', params.assetId)
    .eq('owner_user_id', params.userId);

  if (dbErr) {
    throw logBackendError('audioAssets.delete', dbErr);
  }
  return true;
}

export async function uploadPrivateUserAudioAssetWithProgress(params: {
  userId: string;
  file: File;
  trackUuid?: string | null;
  onProgress?: (pct: number) => void;
}): Promise<StoredAudioAssetRecord> {
  params.onProgress?.(10);
  const record = await uploadPrivateUserAudioAsset(params);
  params.onProgress?.(100);
  return record;
}

function mapDbAsset(row: Record<string, unknown>): StoredAudioAssetRecord {
  return {
    id: String(row.id),
    trackId: (row.track_id as string | null) ?? null,
    ownerUserId: (row.owner_user_id as string | null) ?? null,
    storageProvider: row.storage_provider as StorageProviderKind,
    sourceKey: String(row.source_key ?? ''),
    storageBucket: (row.storage_bucket as string | null) ?? null,
    storagePath: (row.storage_path as string | null) ?? null,
    externalUrl: (row.external_url as string | null) ?? null,
    containerFormat: String(row.container_format ?? 'Unknown'),
    codec: String(row.codec ?? 'Unknown'),
    sampleRateHz: typeof row.sample_rate_hz === 'number' ? row.sample_rate_hz : null,
    bitDepth: typeof row.bit_depth === 'number' ? row.bit_depth : null,
    channels: typeof row.channels === 'number' ? row.channels : null,
    bitrateKbps: typeof row.bitrate_kbps === 'number' ? row.bitrate_kbps : null,
    durationSec: typeof row.duration_seconds === 'number' ? row.duration_seconds : null,
    fileSizeBytes: typeof row.file_size_bytes === 'number' ? row.file_size_bytes : null,
    fileSha256: (row.file_sha256 as string | null) ?? null,
    isLossless: Boolean(row.is_lossless),
    verifiedBySignature: Boolean(row.verified_by_signature),
    availabilityStatus: (row.availability_status as StoredAudioAssetRecord['availabilityStatus']) ?? 'available',
    ownershipClass: (row.ownership_class as StoredAudioAssetRecord['ownershipClass']) ?? 'user-owned',
    licenseName: (row.license_name as string | null) ?? null,
    licenseUrl: (row.license_url as string | null) ?? null,
    attribution: (row.attribution as string | null) ?? null,
    downloadEligible: Boolean(row.download_eligible),
  };
}
