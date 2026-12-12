import { registerPlugin } from '@capacitor/core';
import type { Track } from '../types/velora';
import { isNativeAndroidPlaybackAvailable } from './nativePlaybackBridge';

interface AndroidLibraryTrack {
  id: string;
  uri: string;
  title: string;
  artist: string;
  album: string;
  genre: string | null;
  releaseYear: number | null;
  trackNumber: number | null;
  durationSec: number | null;
  codecMimeType: string;
  codec: string;
  sourceMimeType: string | null;
  sampleRateHz: number | null;
  channels: number | null;
  bitrateBps: number | null;
  bitDepth: number | null;
  fileSizeBytes: number | null;
  isLossless: boolean;
  accessStatus: 'available' | 'missing' | 'permission-revoked' | 'unsupported';
  metadataReaderAvailable: boolean;
  artworkUrl: string;
}

interface AndroidLibraryResult {
  tracks: AndroidLibraryTrack[];
  cancelled: boolean;
  skippedUnsupported: number;
}

interface NativeLocalLibraryPlugin {
  chooseFolder(): Promise<AndroidLibraryResult>;
  chooseFiles(): Promise<AndroidLibraryResult>;
  getLibrary(): Promise<AndroidLibraryResult>;
  forgetTrack(options: { trackId: string }): Promise<{ ok: boolean }>;
}

const localLibrary = registerPlugin<NativeLocalLibraryPlugin>('VeloraLocalLibrary');

export function mapAndroidLibraryTrack(item: AndroidLibraryTrack): Track {
  if (!item.id || !item.uri.startsWith('content://')) {
    throw new Error('Android returned an invalid local audio URI.');
  }

  const durationSec =
    typeof item.durationSec === 'number' && Number.isFinite(item.durationSec)
      ? item.durationSec
      : 0;
  const bitrateKbps =
    typeof item.bitrateBps === 'number' && item.bitrateBps > 0
      ? item.bitrateBps / 1000
      : null;
  const genreIds = item.genre ? [item.genre] : [];
  const qualityNotes = [
    'Codec and available stream properties were extracted by Android MediaExtractor.',
    item.bitDepth === null
      ? 'Source bit depth is unknown because the native extractor did not expose PCM encoding.'
      : 'Bit depth is reported only when the native extractor exposed PCM encoding.',
    item.sourceMimeType
      ? `Content provider MIME type: ${item.sourceMimeType}; it is not treated as proof of the container.`
      : 'Content provider did not report a source MIME type.',
    item.metadataReaderAvailable ? '' : 'Android metadata reader could not inspect this item.',
  ].join(' ');

  return {
    id: item.id,
    providerId: 'local-device',
    ownershipClass: 'user-owned',
    title: item.title,
    artistId: `android-artist:${item.artist.toLowerCase()}`,
    artistName: item.artist,
    albumId: `android-album:${item.artist.toLowerCase()}:${item.album.toLowerCase()}`,
    albumTitle: item.album,
    durationSec,
    artworkUrl: item.artworkUrl,
    genreIds,
    language: 'Unknown',
    releaseYear: item.releaseYear ?? 0,
    trackNumber: item.trackNumber ?? undefined,
    waveformPeaks: [],
    audioMetadata: {
      codec: item.codec || 'Unknown',
      bitDepth: item.bitDepth === null ? 'Unknown' : `${item.bitDepth}-bit`,
      sampleRate: item.sampleRateHz === null ? 'Unknown' : `${item.sampleRateHz} Hz`,
      bitrate: bitrateKbps === null ? 'Unknown' : `${Math.round(bitrateKbps)} kbps`,
      fileSize: item.fileSizeBytes === null ? 'Unknown' : `${item.fileSizeBytes} bytes`,
      audioSource: 'Android Storage Access Framework',
      playbackFormat: item.codec || 'Unknown',
      badges: [],
      isDemonstration: false,
      notes: qualityNotes,
      channels: item.channels,
      sampleRateHz: item.sampleRateHz,
      bitDepthNum: item.bitDepth,
      fileSizeBytes: item.fileSizeBytes,
    },
    sourceKind: 'local-file',
    audioUrl: item.uri,
    audioProperties: {
      format: item.codec || 'Unknown',
      codec: item.codec || 'Unknown',
      container: 'Unknown',
      sampleRateHz: item.sampleRateHz,
      bitDepth: item.bitDepth,
      channels: item.channels,
      bitrateKbps,
      fileSizeBytes: item.fileSizeBytes,
      durationSec,
      sourceType: 'local-file',
      isLossless: item.isLossless,
      verifiedBySignature: false,
      seekable: true,
      outputSampleRateHz: null,
      outputBitDepthLabel: 'Unknown',
      isProcessedThroughEq: false,
      notes: qualityNotes,
    },
    externalIdentifiers: {
      androidContentUri: item.uri,
      codecMimeType: item.codecMimeType,
      accessStatus: item.accessStatus,
    },
  };
}

function assertAndroid(): void {
  if (!isNativeAndroidPlaybackAvailable()) {
    throw new Error('Persistent local music access is available only in the Android app.');
  }
}

async function mapResult(result: Promise<AndroidLibraryResult>): Promise<{
  tracks: Track[];
  cancelled: boolean;
  skippedUnsupported: number;
}> {
  const response = await result;
  return {
    tracks: response.tracks.map(mapAndroidLibraryTrack),
    cancelled: response.cancelled,
    skippedUnsupported: response.skippedUnsupported,
  };
}

export function nativeChooseLocalFolder(): ReturnType<typeof mapResult> {
  assertAndroid();
  return mapResult(localLibrary.chooseFolder());
}

export function nativeChooseLocalFiles(): ReturnType<typeof mapResult> {
  assertAndroid();
  return mapResult(localLibrary.chooseFiles());
}

export function nativeGetLocalLibrary(): ReturnType<typeof mapResult> {
  assertAndroid();
  return mapResult(localLibrary.getLibrary());
}

export async function nativeForgetLocalTrack(trackId: string): Promise<void> {
  assertAndroid();
  const result = await localLibrary.forgetTrack({ trackId });
  if (!result.ok) throw new Error('Android could not remove this item from the local library.');
}
