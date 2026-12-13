import { registerPlugin } from '@capacitor/core';
import { isNativeAndroidPlaybackAvailable } from './nativePlaybackBridge';

export interface NativeDownloadTask {
  id: string;
  downloadId: number;
  trackId: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  state: 'queued' | 'downloading' | 'paused' | 'completed' | 'failed' | 'cancelled';
  progressPct: number;
  bytesReceived: number;
  totalBytes: number | null;
  createdAtMs: number;
  updatedAtMs: number;
  downloadUrl: string;
  localUri?: string;
}

interface NativeDownloadPlugin {
  enqueue(options: {
    trackId: string;
    title: string;
    artist: string;
    artworkUrl?: string | null;
    url: string;
  }): Promise<NativeDownloadTask>;
  getTasks(): Promise<{ tasks: NativeDownloadTask[] }>;
  retry(options: { trackId: string }): Promise<NativeDownloadTask>;
  cancel(options: { trackId: string }): Promise<{ ok: boolean }>;
  remove(options: { trackId: string }): Promise<{ ok: boolean }>;
  addListener(
    eventName: 'veloraDownloadChanged',
    listener: (event: { tasks: NativeDownloadTask[] }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const nativeDownloads = registerPlugin<NativeDownloadPlugin>('VeloraDownloads');

export function isNativeAndroidDownloadsAvailable(): boolean {
  return isNativeAndroidPlaybackAvailable();
}

export async function nativeEnqueueDownload(input: {
  trackId: string;
  title: string;
  artist: string;
  artworkUrl?: string | null;
  url: string;
}): Promise<NativeDownloadTask> {
  if (!isNativeAndroidDownloadsAvailable()) {
    throw new Error('Native downloads are available only in the Android app.');
  }
  return nativeDownloads.enqueue(input);
}

export async function nativeGetDownloadTasks(): Promise<NativeDownloadTask[]> {
  if (!isNativeAndroidDownloadsAvailable()) return [];
  const result = await nativeDownloads.getTasks();
  return result.tasks ?? [];
}

export async function nativeRetryDownload(trackId: string): Promise<NativeDownloadTask> {
  return nativeDownloads.retry({ trackId });
}

export async function nativeCancelDownload(trackId: string): Promise<boolean> {
  if (!isNativeAndroidDownloadsAvailable()) return false;
  return (await nativeDownloads.cancel({ trackId })).ok;
}

export async function nativeRemoveDownload(trackId: string): Promise<boolean> {
  if (!isNativeAndroidDownloadsAvailable()) return false;
  return (await nativeDownloads.remove({ trackId })).ok;
}

export function addNativeDownloadListener(
  listener: (event: { tasks: NativeDownloadTask[] }) => void
): Promise<{ remove: () => Promise<void> }> {
  return nativeDownloads.addListener('veloraDownloadChanged', listener);
}
