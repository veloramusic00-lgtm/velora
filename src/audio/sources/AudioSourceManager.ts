import type { Track } from '../../types/velora';
import type { ResolvedAudioSource, VerifiedTrackAudioProperties } from '../types/audio.types';
import { createAudioError } from '../utils/audioErrors';
import { detectAudioFormatAndHeader } from '../../music/quality/AudioFormatDetector';

export interface TrackResolutionResult {
  resolved: ResolvedAudioSource;
  error?: ReturnType<typeof createAudioError>;
}

const ALLOWED_REMOTE_PROTOCOLS = new Set(['https:', 'blob:']);

export function isSafeAudioUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('//')) return false;
  if (trimmed.startsWith('/')) return true;
  if (trimmed.startsWith('blob:')) return true;

  try {
    const parsed = new URL(trimmed);
    if (ALLOWED_REMOTE_PROTOCOLS.has(parsed.protocol)) {
      return true;
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export class AudioSourceManager {
  private readonly managedBlobUrls = new Map<string, string>();
  private readonly managedFiles = new Map<string, File>();
  private readonly parsedFileMetadata = new Map<string, Partial<VerifiedTrackAudioProperties>>();

  public async registerLocalFile(
    trackId: string,
    file: File
  ): Promise<{
    objectUrl: string;
    metadata: Awaited<ReturnType<typeof detectAudioFormatAndHeader>>['parsed'];
  }> {
    const existingUrl = this.managedBlobUrls.get(trackId);
    if (existingUrl) {
      try {
        URL.revokeObjectURL(existingUrl);
      } catch {
        // Ignore cleanup failure in non-DOM test runtimes
      }
    }

    const objectUrl = URL.createObjectURL(file);
    this.managedBlobUrls.set(trackId, objectUrl);
    this.managedFiles.set(trackId, file);

    const { parsed: metadata } = await detectAudioFormatAndHeader(file);
    this.parsedFileMetadata.set(trackId, {
      format: metadata.format,
      codec: metadata.codec,
      container: metadata.container,
      sampleRateHz: metadata.sampleRateHz,
      bitDepth: metadata.bitDepth,
      channels: metadata.channels,
      bitrateKbps: metadata.bitrateKbps,
      fileSizeBytes: file.size,
      durationSec: metadata.durationSec,
      sourceType: 'local-file',
      isLossless: metadata.isLossless,
      verifiedBySignature: metadata.verifiedBySignature,
      seekable: true,
      notes: metadata.notes,
    });

    return { objectUrl, metadata };
  }

  public unregisterTrack(trackId: string): void {
    const url = this.managedBlobUrls.get(trackId);
    if (url) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore cleanup errors
      }
      this.managedBlobUrls.delete(trackId);
    }
    this.managedFiles.delete(trackId);
    this.parsedFileMetadata.delete(trackId);
  }

  public revokeAll(): void {
    for (const url of this.managedBlobUrls.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
    }
    this.managedBlobUrls.clear();
    this.managedFiles.clear();
    this.parsedFileMetadata.clear();
  }

  public async resolveTrackSource(track: Track): Promise<TrackResolutionResult> {
    // 1. Registered local File object
    const managedFile = track.localFile ?? this.managedFiles.get(track.id);
    if (managedFile && !this.managedBlobUrls.has(track.id)) {
      await this.registerLocalFile(track.id, managedFile);
    }

    const managedBlobUrl = this.managedBlobUrls.get(track.id);
    if (managedBlobUrl) {
      return {
        resolved: {
          trackId: track.id,
          sourceType: 'local-file',
          url: managedBlobUrl,
          mimeType: managedFile?.type || undefined,
          requiresCors: false,
          verifiedProperties: this.parsedFileMetadata.get(track.id),
        },
      };
    }

    // 2. Explicit localObjectUrl / blob URL on track
    if (track.localObjectUrl) {
      if (!isSafeAudioUrl(track.localObjectUrl)) {
        return {
          resolved: {
            trackId: track.id,
            sourceType: 'unavailable',
            url: null,
            requiresCors: false,
          },
          error: createAudioError(
            'UNSAFE_URL',
            'Blocked an unsafe or invalid local audio URL.',
            false
          ),
        };
      }
      return {
        resolved: {
          trackId: track.id,
          sourceType: track.sourceKind === 'local-file' ? 'local-file' : 'blob',
          url: track.localObjectUrl,
          requiresCors: false,
          verifiedProperties: this.parsedFileMetadata.get(track.id),
        },
      };
    }

    // 3. Authorized remote URL or Supabase Storage signed URL
    if (track.audioUrl) {
      if (!isSafeAudioUrl(track.audioUrl)) {
        return {
          resolved: {
            trackId: track.id,
            sourceType: 'unavailable',
            url: null,
            requiresCors: false,
          },
          error: createAudioError(
            'UNSAFE_URL',
            'Blocked an unsafe audio stream URL scheme.',
            false
          ),
        };
      }

      const expiresAtMs =
        typeof track.signedUrlExpiresAt === 'number'
          ? track.signedUrlExpiresAt
          : track.signedUrlExpiresAt
            ? Date.parse(track.signedUrlExpiresAt)
            : null;

      if (expiresAtMs !== null && Number.isFinite(expiresAtMs) && expiresAtMs <= Date.now()) {
        return {
          resolved: {
            trackId: track.id,
            sourceType: 'supabase-storage',
            url: null,
            requiresCors: true,
            expiresAtMs,
          },
          error: createAudioError(
            'EXPIRED_SIGNED_URL',
            'The signed audio link for this track has expired. Please refresh the track source.',
            true
          ),
        };
      }

      const isSameOrigin = track.audioUrl.startsWith('/');
      const isSupabaseSource =
        track.sourceKind === 'supabase-storage' ||
        track.audioUrl.includes('.supabase.co/storage/');

      return {
        resolved: {
          trackId: track.id,
          sourceType: isSupabaseSource ? 'supabase-storage' : 'remote-url',
          url: track.audioUrl,
          requiresCors: !isSameOrigin,
          expiresAtMs,
          verifiedProperties: track.audioProperties,
        },
      };
    }

    // 4. Metadata-only seeded catalogue track with no audio asset attached
    return {
      resolved: {
        trackId: track.id,
        sourceType: 'unavailable',
        url: null,
        requiresCors: false,
      },
      error: createAudioError(
        'UNAVAILABLE_SOURCE',
        'No audio stream or local file is attached to this catalogue entry yet. Add a local FLAC, WAV, or MP3 file to play real audio.',
        false
      ),
    };
  }
}
