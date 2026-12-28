import { isSafeAudioUrl } from '../../audio/sources/AudioSourceManager';
import { computeFileSha256Hex } from '../../repositories/audioAssets.repository';
import { createMusicError, type MusicInfrastructureError } from '../errors/musicErrors';
import type { AudioSourceCandidate } from '../sources/types/source.types';
import {
  offlineDatabase,
  type OfflineDatabase,
  type OfflineStorageEstimate,
  type OfflineStoredAssetRecord,
} from './OfflineDatabase';
import { evaluateOfflineEligibility } from './OfflineEligibility';

export interface OfflineDownloadTask {
  trackId: string;
  title: string;
  artistName: string;
  status: 'queued' | 'downloading' | 'cancelled' | 'failed' | 'completed';
  progressPct: number;
  bytesReceived: number;
  totalBytes: number | null;
  error?: MusicInfrastructureError;
}

export class OfflineManager {
  private readonly db: OfflineDatabase;
  private readonly activeControllers = new Map<string, AbortController>();
  private readonly activeObjectUrls = new Map<string, string>();

  constructor(db: OfflineDatabase = offlineDatabase) {
    this.db = db;
  }

  public async getStorageSummary(): Promise<{
    estimate: OfflineStorageEstimate;
    storedCount: number;
    storedBytes: number;
  }> {
    const [estimate, list] = await Promise.all([this.db.getStorageEstimate(), this.db.listAssets()]);
    const storedBytes = list.reduce((sum, item) => sum + item.fileSizeBytes, 0);
    return {
      estimate,
      storedCount: list.length,
      storedBytes,
    };
  }

  public async listOfflineAssets(): Promise<OfflineStoredAssetRecord[]> {
    return this.db.listAssets();
  }

  public async downloadAuthorizedTrack(params: {
    candidate: AudioSourceCandidate;
    fetchFn?: typeof fetch;
    onProgress?: (task: OfflineDownloadTask) => void;
  }): Promise<OfflineStoredAssetRecord> {
    const { candidate, onProgress } = params;
    const fetchImpl = params.fetchFn ?? fetch.bind(globalThis);

    const eligibility = evaluateOfflineEligibility({
      trackId: candidate.trackId,
      sourceUrl: candidate.streamUrl,
      ownershipClass: candidate.license.ownershipClass,
      downloadEligible: candidate.license.downloadEligible,
      licenseName: candidate.license.licenseName,
      licenseUrl: candidate.license.licenseUrl,
      expiresAtMs: candidate.expiresAtMs,
    });

    if (!eligibility.eligible || !candidate.streamUrl) {
      throw (
        eligibility.error ??
        createMusicError('DOWNLOAD_NOT_PERMITTED', eligibility.reason ?? 'Download not permitted.')
      );
    }

    if (!isSafeAudioUrl(candidate.streamUrl)) {
      throw createMusicError('DOWNLOAD_NOT_PERMITTED', 'Blocked unsafe download URL scheme.');
    }

    const controller = new AbortController();
    this.activeControllers.set(candidate.trackId, controller);

    const emit = (patch: Partial<OfflineDownloadTask>) => {
      onProgress?.({
        trackId: candidate.trackId,
        title: candidate.title,
        artistName: candidate.artistName,
        status: 'downloading',
        progressPct: 0,
        bytesReceived: 0,
        totalBytes: candidate.quality?.fileSizeBytes ?? null,
        ...patch,
      });
    };

    emit({ status: 'queued', progressPct: 0 });

    try {
      const response = await fetchImpl(candidate.streamUrl, {
        signal: controller.signal,
      });

      if (!response.ok) {
        throw createMusicError(
          'DOWNLOAD_FAILED',
          `Download request failed with HTTP ${response.status}.`,
          { provider: candidate.providerId, statusCode: response.status, retryable: response.status >= 500 }
        );
      }

      const contentLengthHeader = response.headers.get('content-length');
      const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : null;

      let blob: Blob;
      if (response.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            const pct =
              totalBytes && totalBytes > 0 ? Math.min(99, Math.round((received / totalBytes) * 100)) : 50;
            emit({ status: 'downloading', bytesReceived: received, totalBytes, progressPct: pct });
          }
        }
        blob = new Blob(chunks as BlobPart[], {
          type: response.headers.get('content-type') || candidate.mimeType || 'audio/mpeg',
        });
      } else {
        blob = await response.blob();
      }

      if (blob.size <= 0) {
        throw createMusicError('AUDIO_ASSET_CORRUPTED', 'Downloaded audio file is empty (0 bytes).');
      }

      const contentEncoding = (response.headers.get('content-encoding') ?? '').trim();
      if (
        !contentEncoding &&
        totalBytes !== null &&
        Number.isFinite(totalBytes) &&
        totalBytes > 0 &&
        blob.size !== totalBytes
      ) {
        throw createMusicError(
          'AUDIO_ASSET_CORRUPTED',
          `Downloaded audio file is incomplete (${blob.size} of ${totalBytes} bytes received).`,
          { retryable: true }
        );
      }

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      if (contentType.includes('text/html')) {
        throw createMusicError(
          'AUDIO_ASSET_CORRUPTED',
          'Upstream returned an HTML page instead of an authorized audio file.'
        );
      }
      const headText = await blob.slice(0, 64).text();
      if (/^\s*<(?:!doctype\s+html|html\b)/i.test(headText)) {
        throw createMusicError(
          'AUDIO_ASSET_CORRUPTED',
          'Downloaded file contains HTML markup rather than audio data.'
        );
      }

      // Check quota cleanly before saving to IndexedDB
      const estimate = await this.db.getStorageEstimate();
      if (
        estimate.quotaBytes !== null &&
        estimate.usageBytes !== null &&
        estimate.usageBytes + blob.size > estimate.quotaBytes
      ) {
        throw createMusicError(
          'OFFLINE_STORAGE_FULL',
          'Browser offline storage quota exceeded. Free space before downloading additional tracks.'
        );
      }

      const checksumSha256 = await computeFileSha256Hex(blob);
      const nowIso = new Date().toISOString();

      const record: OfflineStoredAssetRecord = {
        trackId: candidate.trackId,
        title: candidate.title,
        artistName: candidate.artistName,
        codec: candidate.quality?.codec ?? candidate.quality?.format ?? 'Audio',
        fileSizeBytes: blob.size,
        durationSec: candidate.durationSec ?? null,
        checksumSha256,
        ownershipClass: candidate.license.ownershipClass,
        licenseName: candidate.license.licenseName,
        licenseUrl: candidate.license.licenseUrl,
        attribution: candidate.license.attribution ?? null,
        providerName: candidate.providerLabel,
        downloadedAtIso: nowIso,
        lastVerifiedAtIso: nowIso,
        blob,
      };

      try {
        await this.db.putAsset(record);
      } catch (storageErr) {
        const msg = storageErr instanceof Error ? storageErr.message : '';
        if (/quota/i.test(msg)) {
          throw createMusicError('OFFLINE_STORAGE_FULL', 'Offline storage quota exceeded.');
        }
        throw storageErr;
      }

      emit({
        status: 'completed',
        progressPct: 100,
        bytesReceived: blob.size,
        totalBytes: blob.size,
      });

      return record;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        const cancelErr = createMusicError('DOWNLOAD_FAILED', 'Download cancelled.');
        emit({ status: 'cancelled', error: cancelErr });
        throw cancelErr;
      }
      if (err && typeof err === 'object' && 'code' in err) {
        emit({ status: 'failed', error: err as MusicInfrastructureError });
        throw err;
      }
      const wrapped = createMusicError(
        'DOWNLOAD_FAILED',
        err instanceof Error ? err.message : 'Offline download failed.',
        { retryable: true }
      );
      emit({ status: 'failed', error: wrapped });
      throw wrapped;
    } finally {
      this.activeControllers.delete(candidate.trackId);
    }
  }

  public cancelDownload(trackId: string): void {
    const controller = this.activeControllers.get(trackId);
    if (controller) {
      controller.abort();
      this.activeControllers.delete(trackId);
    }
  }

  public async verifyIntegrity(trackId: string): Promise<{ valid: boolean; reason?: string }> {
    const record = await this.db.getAsset(trackId);
    if (!record) return { valid: false, reason: 'Offline asset not found in store.' };
    if (!record.blob || record.blob.size <= 0) {
      return { valid: false, reason: 'Offline blob is missing or empty.' };
    }
    if (record.checksumSha256) {
      const currentSha = await computeFileSha256Hex(record.blob);
      if (currentSha && currentSha !== record.checksumSha256) {
        return { valid: false, reason: 'SHA-256 integrity mismatch detected.' };
      }
    }
    return { valid: true };
  }

  public async getOfflinePlaybackUrl(
    trackId: string
  ): Promise<{ objectUrl: string; record: OfflineStoredAssetRecord } | null> {
    const existingUrl = this.activeObjectUrls.get(trackId);
    const record = await this.db.getAsset(trackId);
    if (!record) {
      if (existingUrl) {
        try {
          URL.revokeObjectURL(existingUrl);
        } catch {
          // Ignore
        }
        this.activeObjectUrls.delete(trackId);
      }
      return null;
    }

    if (existingUrl) {
      return { objectUrl: existingUrl, record };
    }
    const url = URL.createObjectURL(record.blob);
    this.activeObjectUrls.set(trackId, url);
    return { objectUrl: url, record };
  }

  public async removeOfflineAsset(trackId: string): Promise<void> {
    const url = this.activeObjectUrls.get(trackId);
    if (url) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
      this.activeObjectUrls.delete(trackId);
    }
    await this.db.deleteAsset(trackId);
  }
}

export const offlineManager = new OfflineManager();
