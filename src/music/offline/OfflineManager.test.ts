import { describe, expect, it, vi } from 'vitest';
import type { AudioSourceCandidate } from '../sources/types/source.types';
import { OfflineManager } from './OfflineManager';

function downloadableCandidate(): AudioSourceCandidate {
  return {
    id: 'dl-1',
    trackId: 'track-dl-1',
    providerId: 'jamendo',
    providerLabel: 'Jamendo',
    sourceType: 'remote-url',
    streamUrl: 'https://cdn.example.com/open-track.flac',
    requiresCors: true,
    title: 'Open Track',
    artistName: 'Open Artist',
    license: {
      ownershipClass: 'open-license',
      licenseName: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      downloadEligible: true,
      offlinePermitted: true,
    },
    available: true,
  };
}

function makeFakeDb() {
  return {
    getStorageEstimate: vi.fn(async () => ({ usageBytes: 0, quotaBytes: 100_000_000 })),
    listAssets: vi.fn(async () => []),
    putAsset: vi.fn(async () => undefined),
    getAsset: vi.fn(async () => undefined),
    deleteAsset: vi.fn(async () => undefined),
  };
}

describe('OfflineManager integrity verification', () => {
  it('rejects truncated downloads when Content-Length exceeds received bytes', async () => {
    const db = makeFakeDb();
    const manager = new OfflineManager(db as never);
    const partialBody = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 1, 2, 3, 4]);
    const fetchFn = vi.fn(
      async () =>
        new Response(partialBody, {
          status: 200,
          headers: {
            'content-type': 'audio/flac',
            'content-length': '1024',
          },
        })
    );

    await expect(
      manager.downloadAuthorizedTrack({
        candidate: downloadableCandidate(),
        fetchFn,
      })
    ).rejects.toMatchObject({ code: 'AUDIO_ASSET_CORRUPTED' });

    expect(db.putAsset).not.toHaveBeenCalled();
  });

  it('rejects HTML responses masquerading as audio downloads', async () => {
    const db = makeFakeDb();
    const manager = new OfflineManager(db as never);
    const fetchFn = vi.fn(
      async () =>
        new Response('<!doctype html><html><body>Error</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        })
    );

    await expect(
      manager.downloadAuthorizedTrack({
        candidate: downloadableCandidate(),
        fetchFn,
      })
    ).rejects.toMatchObject({ code: 'AUDIO_ASSET_CORRUPTED' });

    expect(db.putAsset).not.toHaveBeenCalled();
  });
});
