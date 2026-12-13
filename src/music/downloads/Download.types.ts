import type { MusicInfrastructureError } from '../errors/musicErrors';
import type { OwnershipClassification } from '../sources/types/source.types';

export type DownloadLifecycleState =
  | 'queued'
  | 'resolving'
  | 'downloading'
  | 'paused'
  | 'retrying'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled';

export const VALID_DOWNLOAD_TRANSITIONS: Record<DownloadLifecycleState, DownloadLifecycleState[]> = {
  queued: ['resolving', 'downloading', 'paused', 'cancelled', 'failed'],
  resolving: ['downloading', 'retrying', 'paused', 'failed', 'cancelled'],
  downloading: ['paused', 'retrying', 'verifying', 'failed', 'cancelled'],
  paused: ['queued', 'resolving', 'downloading', 'cancelled'],
  retrying: ['resolving', 'downloading', 'paused', 'failed', 'cancelled'],
  verifying: ['completed', 'failed', 'cancelled'],
  completed: ['queued'], // only on explicit re-download
  failed: ['queued', 'resolving', 'downloading', 'cancelled'],
  cancelled: ['queued'],
};

export function canTransitionDownloadState(
  from: DownloadLifecycleState,
  to: DownloadLifecycleState
): boolean {
  if (from === to) return true;
  return VALID_DOWNLOAD_TRANSITIONS[from].includes(to);
}

export interface DownloadTaskRecord {
  id: string;
  trackId: string;
  title: string;
  artistName: string;
  artworkUrl?: string | null;
  providerId: string;
  providerLabel: string;
  sourceUrl: string;
  storageBucket?: string | null;
  storagePath?: string | null;
  expiresAtMs?: number | null;
  selectedFormat: string;
  codec: string;
  sampleRateHz?: number | null;
  bitDepth?: number | null;
  durationSec?: number | null;
  expectedSizeBytes?: number | null;
  expectedSha256?: string | null;
  bytesReceived: number;
  totalBytes: number | null;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  progressPct: number;
  state: DownloadLifecycleState;
  retryCount: number;
  maxRetries: number;
  etag?: string | null;
  lastModified?: string | null;
  supportsRange: boolean;
  ownershipClass: OwnershipClassification;
  licenseName: string;
  licenseUrl?: string | null;
  attribution?: string | null;
  downloadEligible: boolean;
  verifiedSha256?: string | null;
  error?: MusicInfrastructureError | null;
  statusNote?: string;
  createdAtIso: string;
  updatedAtIso: string;
  completedAtIso?: string | null;
  priority?: number;
}

export interface DownloadHistoryEntry {
  id: string;
  taskId: string;
  trackId: string;
  title: string;
  artistName: string;
  providerLabel: string;
  formatLabel: string;
  finalStatus: 'completed' | 'failed' | 'cancelled';
  fileSizeBytes: number | null;
  errorMessage?: string;
  recordedAtIso: string;
}

export interface PartialChunkRecord {
  key: string;
  taskId: string;
  sequence: number;
  offsetStart: number;
  bytes: Uint8Array;
}
