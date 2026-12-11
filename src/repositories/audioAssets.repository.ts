import { getOptionalSupabaseClient, getSupabaseClient, logBackendError } from '../lib/supabase';
import type { ParsedAudioHeaderMetadata } from '../audio/utils/audioMetadata';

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
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/ogg',
  'audio/opus',
  'audio/webm',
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
    return `Audio upload exceeds the 50 MB private storage limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`;
  }
  const hasAllowedExt = /\.(flac|wav|mp3|m4a|aac|ogg|opus|webm)$/i.test(file.name);
  if (file.type && !ALLOWED_AUDIO_MIME_TYPES.has(file.type.toLowerCase()) && !hasAllowedExt) {
    return 'Unsupported audio file format. Allowed: FLAC, WAV, MP3, M4A/AAC, OGG, Opus.';
  }
  if (!file.type && !hasAllowedExt) {
    return 'Unable to verify audio file extension for private upload.';
  }
  return null;
}

export async function uploadPrivateUserAudioAsset(params: {
  userId: string;
  file: File;
  headerMetadata: ParsedAudioHeaderMetadata;
  trackUuid?: string | null;
}): Promise<StoredAudioAssetRecord> {
  const { userId, file, headerMetadata, trackUuid } = params;
  const validationErr = validateUserAudioUpload(file);
  if (validationErr) {
    throw new Error(validationErr);
  }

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
  const storagePath = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const mimeType =
    file.type && ALLOWED_AUDIO_MIME_TYPES.has(file.type.toLowerCase())
      ? file.type
      : headerMetadata.format === 'FLAC'
        ? 'audio/flac'
        : headerMetadata.format === 'WAV'
          ? 'audio/wav'
          : 'audio/mpeg';

  const { error: uploadErr } = await supabase.storage
    .from('user-audio')
    .upload(storagePath, file, {
      contentType: mimeType,
      upsert: false,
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
      sample_rate_hz: headerMetadata.sampleRateHz,
      bit_depth: headerMetadata.bitDepth,
      channels: headerMetadata.channels,
      bitrate_kbps: headerMetadata.bitrateKbps,
      duration_seconds: headerMetadata.durationSec,
      file_size_bytes: file.size,
      file_sha256: sha256,
      is_lossless: headerMetadata.isLossless,
      verified_by_signature: headerMetadata.verifiedBySignature,
      availability_status: 'available',
      ownership_class: 'user-owned',
      download_eligible: true,
    })
    .select('*')
    .single();

  if (insertErr) {
    // Roll back orphan storage upload cleanly
    await supabase.storage.from('user-audio').remove([storagePath]);
    throw logBackendError('audioAssets.insert', insertErr);
  }

  return mapDbAsset(inserted);
}

export async function createSignedAudioUrl(
  storagePath: string,
  bucket = 'user-audio',
  expiresInSec = 1800
): Promise<{ signedUrl: string; expiresAtMs: number }> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(storagePath, expiresInSec);

  if (error || !data?.signedUrl) {
    throw logBackendError('audioStorage.signUrl', error ?? new Error('Unable to sign audio URL'));
  }

  return {
    signedUrl: data.signedUrl,
    expiresAtMs: Date.now() + expiresInSec * 1000,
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

export async function deletePrivateUserAudioAsset(params: {
  userId: string;
  assetId: string;
  storagePath?: string | null;
}): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (params.storagePath) {
    const { error: rmErr } = await supabase.storage
      .from('user-audio')
      .remove([params.storagePath]);
    if (rmErr) {
      logBackendError('audioStorage.remove', rmErr);
    }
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
  headerMetadata: ParsedAudioHeaderMetadata;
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
