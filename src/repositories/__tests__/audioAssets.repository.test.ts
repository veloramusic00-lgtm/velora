import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  createSignedUrl: vi.fn(),
  storageFrom: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('../../lib/supabase', () => ({
  getOptionalSupabaseClient: () => ({
    from: mocks.from,
    storage: {
      from: mocks.storageFrom,
    },
  }),
  getSupabaseClient: () => ({
    from: mocks.from,
    storage: {
      from: mocks.storageFrom,
    },
  }),
  logBackendError: (_operation: string, error: Error) => error,
}));

import {
  createSignedAudioUrl,
  deletePrivateUserAudioAsset,
  fetchPrivateUserAudioTracks,
  isOwnedPrivateStoragePath,
  validateUserAudioUpload,
} from '../audioAssets.repository';

describe('personal FLAC/WAV upload validation', () => {
  it('accepts FLAC and WAV files at or below the 50 MiB limit', () => {
    const flac = new File([new Uint8Array(1024)], 'private.flac', { type: 'audio/flac' });
    const wav = new File([new Uint8Array(1024)], 'private.wav', { type: 'audio/wav' });

    expect(validateUserAudioUpload(flac)).toBeNull();
    expect(validateUserAudioUpload(wav)).toBeNull();
  });

  it('rejects unsupported formats and files above the configured size limit', () => {
    const mp3 = new File([new Uint8Array(1024)], 'private.mp3', { type: 'audio/mpeg' });
    expect(validateUserAudioUpload(mp3)).toContain('FLAC and WAV');

    const oversized = new File([new Uint8Array(50 * 1024 * 1024 + 1)], 'private.flac', {
      type: 'audio/flac',
    });
    expect(validateUserAudioUpload(oversized)).toContain('50 MiB');
  });
});

function queryBuilder(data: unknown, calls: Array<[string, ...unknown[]]>) {
  const builder = {
    select: (...args: unknown[]) => {
      calls.push(['select', ...args]);
      return builder;
    },
    eq: (...args: unknown[]) => {
      calls.push(['eq', ...args]);
      return builder;
    },
    not: (...args: unknown[]) => {
      calls.push(['not', ...args]);
      return builder;
    },
    order: (...args: unknown[]) => {
      calls.push(['order', ...args]);
      return builder;
    },
    delete: (...args: unknown[]) => {
      calls.push(['delete', ...args]);
      return builder;
    },
    in: (...args: unknown[]) => {
      calls.push(['in', ...args]);
      return builder;
    },
    maybeSingle: () => Promise.resolve({ data, error: null }),
    then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve({ data, error: null }).then(resolve, reject),
  };
  return builder;
}

describe('private audio library hydration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.storageFrom.mockImplementation(() => ({
      createSignedUrl: mocks.createSignedUrl,
      remove: mocks.remove,
    }));
  });

  it('scopes associations and assets to their owner and creates a short-lived signed URL', async () => {
    const associationCalls: Array<[string, ...unknown[]]> = [];
    const assetCalls: Array<[string, ...unknown[]]> = [];
    mocks.from.mockImplementation((table: string) =>
      table === 'user_library_items'
        ? queryBuilder(
            [
              {
                id: 'association-1',
                audio_asset_id: 'asset-1',
                title_override: 'Private Song',
                artist_override: 'Private Artist',
                album_override: 'Private Album',
              },
            ],
            associationCalls
          )
        : queryBuilder(
            [
              {
                id: 'asset-1',
                owner_user_id: 'user-1',
                storage_provider: 'supabase-storage',
                source_key: 'user-1/song.flac',
                storage_bucket: 'user-audio',
                storage_path: 'user-1/song.flac',
                container_format: 'FLAC',
                codec: 'FLAC',
                sample_rate_hz: 96000,
                bit_depth: 24,
                channels: 2,
                bitrate_kbps: null,
                duration_seconds: 180,
                file_size_bytes: 4096,
                is_lossless: true,
                verified_by_signature: true,
                availability_status: 'available',
                ownership_class: 'user-owned',
                download_eligible: true,
              },
            ],
            assetCalls
          )
    );
    mocks.createSignedUrl.mockResolvedValue({
      data: { signedUrl: 'https://storage.example/signed/private-audio' },
      error: null,
    });

    const tracks = await fetchPrivateUserAudioTracks('user-1');

    expect(associationCalls).toContainEqual(['eq', 'user_id', 'user-1']);
    expect(assetCalls).toContainEqual(['eq', 'owner_user_id', 'user-1']);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({
      id: 'cloud-association-1',
      audioAssetId: 'asset-1',
      title: 'Private Song',
      artistName: 'Private Artist',
      audioUrl: 'https://storage.example/signed/private-audio',
      audioMetadata: {
        codec: 'FLAC',
        verifiedBySignature: true,
        badges: ['FLAC', 'Lossless', 'High-Res Container'],
      },
    });
    expect(tracks[0].signedUrlExpiresAt).toBeGreaterThan(Date.now());
    expect(mocks.createSignedUrl).toHaveBeenCalledWith('user-1/song.flac', 1800);
  });

  it('deletes only an owned asset using its database storage path', async () => {
    const calls: Array<[string, ...unknown[]]> = [];
    let assetLookupCount = 0;
    mocks.from.mockImplementation((table: string) => {
      if (table === 'audio_assets' && assetLookupCount++ === 0) {
        return queryBuilder(
          {
            storage_provider: 'supabase-storage',
            storage_bucket: 'user-audio',
            storage_path: 'owner-1/private.flac',
          },
          calls
        );
      }
      return queryBuilder(null, calls);
    });
    mocks.remove.mockResolvedValue({ error: null });

    await expect(
      deletePrivateUserAudioAsset({ userId: 'owner-1', assetId: 'asset-1' })
    ).resolves.toBe(true);

    expect(calls).toContainEqual(['eq', 'owner_user_id', 'owner-1']);
    expect(mocks.storageFrom).toHaveBeenCalledWith('user-audio');
    expect(mocks.remove).toHaveBeenCalledWith(['owner-1/private.flac']);
  });

  it('validates private audio storage bucket, path traversal, and owner prefix', async () => {
    expect(isOwnedPrivateStoragePath('user-1/track.flac', 'user-1')).toBe(true);
    expect(isOwnedPrivateStoragePath('user-2/track.flac', 'user-1')).toBe(false);
    expect(isOwnedPrivateStoragePath('user-1/../user-2/track.flac', 'user-1')).toBe(false);

    await expect(
      createSignedAudioUrl('user-1/track.flac', 'avatars', 300, 'user-1')
    ).rejects.toThrow(/bucket/i);
    await expect(
      createSignedAudioUrl('user-1/../user-2/track.flac', 'user-audio', 300, 'user-1')
    ).rejects.toThrow(/path/i);
    await expect(
      createSignedAudioUrl('user-2/track.flac', 'user-audio', 300, 'user-1')
    ).rejects.toThrow(/owner/i);
  });
});
