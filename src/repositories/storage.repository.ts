import { getSupabaseClient, logBackendError } from '../lib/supabase';

export type VeloraStorageBucket = 'avatars' | 'playlist-artwork' | 'user-assets';

const BUCKET_MAX_BYTES: Record<VeloraStorageBucket, number> = {
  avatars: 2 * 1024 * 1024,
  'playlist-artwork': 5 * 1024 * 1024,
  'user-assets': 10 * 1024 * 1024,
};

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function inferExtension(file: File): string {
  if (file.type === 'image/png') return 'png';
  if (file.type === 'image/webp') return 'webp';
  return 'jpg';
}

function extractBucketObjectPath(url: string, bucket: VeloraStorageBucket, userId: string): string | null {
  try {
    const marker = `/storage/v1/object/public/${bucket}/`;
    const idx = url.indexOf(marker);
    if (idx === -1) return null;
    const rawPath = url.slice(idx + marker.length).split('?')[0];
    return rawPath.startsWith(`${userId}/`) ? rawPath : null;
  } catch {
    return null;
  }
}

export function validateStorageImageFile(file: File, bucket: VeloraStorageBucket): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return 'Please select a JPEG, PNG, or WebP image file.';
  }
  const maxBytes = BUCKET_MAX_BYTES[bucket];
  if (file.size > maxBytes) {
    return `Image exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit for ${bucket}.`;
  }
  return null;
}

export async function uploadUserImageAsset(params: {
  bucket: VeloraStorageBucket;
  userId: string;
  file: File;
  assetPrefix: string;
  previousUrl?: string | null;
}): Promise<{ publicUrl: string; path: string }> {
  const validationErr = validateStorageImageFile(params.file, params.bucket);
  if (validationErr) {
    throw new Error(validationErr);
  }

  const supabase = getSupabaseClient();
  const ext = inferExtension(params.file);
  const safePrefix = params.assetPrefix.replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'asset';
  const objectPath = `${params.userId}/${safePrefix}-${Date.now()}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from(params.bucket)
    .upload(objectPath, params.file, {
      contentType: params.file.type,
      cacheControl: '3600',
      upsert: true,
    });

  if (uploadErr) {
    throw logBackendError(`storage.upload.${params.bucket}`, uploadErr);
  }

  // Clean up previous user-owned asset in this bucket so orphans do not accumulate
  if (params.previousUrl) {
    const oldPath = extractBucketObjectPath(params.previousUrl, params.bucket, params.userId);
    if (oldPath && oldPath !== objectPath) {
      await supabase.storage.from(params.bucket).remove([oldPath]);
    }
  }

  if (params.bucket === 'user-assets') {
    const { data: signedData, error: signedErr } = await supabase.storage
      .from(params.bucket)
      .createSignedUrl(objectPath, 3600);
    if (signedErr) {
      throw logBackendError('storage.signedUrl', signedErr);
    }
    return { publicUrl: signedData.signedUrl, path: objectPath };
  }

  const { data } = supabase.storage.from(params.bucket).getPublicUrl(objectPath);
  return { publicUrl: data.publicUrl, path: objectPath };
}
