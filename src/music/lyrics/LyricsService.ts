import { getOptionalSupabaseClient } from '../../lib/supabase/client';
import type {
  LyricsData,
  LyricsFileData,
  LyricsLookupResult,
  LyricsTrackLookup,
  LyricsTrackMetadata,
  LyricsUnavailableReason,
} from './Lyrics.types';
import { parseLrc } from './parseLrc';

const FOUND_CACHE_TTL_MS = 10 * 60 * 1_000;
const MISSING_CACHE_TTL_MS = 2 * 60 * 1_000;

interface LyricsProxyResponse {
  lyrics?: unknown;
}

const cache = new Map<string, { expiresAt: number; result: LyricsLookupResult }>();
const inFlight = new Map<string, Promise<LyricsLookupResult>>();

function normalize(value: string | null | undefined): string {
  return (value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function cacheKey(track: LyricsTrackLookup): string {
  const duration = Number.isFinite(track.durationSec) && (track.durationSec ?? 0) > 0
    ? String(Math.round(track.durationSec!))
    : '';
  return [
    normalize(track.title),
    normalize(track.artistName),
    normalize(track.albumTitle),
    duration,
  ].join('\u0000');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validLyricsFile(value: unknown): LyricsFileData | string | null | undefined {
  if (typeof value === 'string' || value === null) return value;
  if (!isRecord(value)) return undefined;
  const file: LyricsFileData = {};
  for (const [key, item] of Object.entries(value)) {
    if (
      typeof item === 'string' ||
      typeof item === 'number' ||
      typeof item === 'boolean' ||
      item === null
    ) {
      file[key] = item;
    }
  }
  return file;
}

function parseLyricsData(value: unknown): LyricsData | null {
  if (!isRecord(value)) return null;
  const trackName = typeof value.trackName === 'string' ? value.trackName : '';
  const artistName = typeof value.artistName === 'string' ? value.artistName : '';
  const plainLyrics = typeof value.plainLyrics === 'string' ? value.plainLyrics : null;
  const syncedLyrics = typeof value.syncedLyrics === 'string' ? value.syncedLyrics : null;
  const instrumental = value.instrumental === true;
  const metadata: LyricsTrackMetadata = {
    trackName,
    artistName,
    ...(typeof value.id === 'number' ? { id: value.id } : {}),
    ...(typeof value.albumName === 'string' || value.albumName === null
      ? { albumName: value.albumName }
      : {}),
    ...(typeof value.duration === 'number' || value.duration === null
      ? { duration: value.duration }
      : {}),
    ...(typeof value.isrc === 'string' || value.isrc === null ? { isrc: value.isrc } : {}),
  };
  const lyricsFile = validLyricsFile(value.lyricsFile ?? value.lyricsfile);

  if (!plainLyrics && !syncedLyrics && !instrumental) return null;
  return {
    plainLyrics,
    syncedLyrics,
    instrumental,
    // The proxy response's flag is not word timing data; only line timestamps are parsed here.
    hasWordSync: false,
    metadata,
    ...(lyricsFile !== undefined ? { lyricsFile } : {}),
  };
}

function classifyError(error: unknown): LyricsUnavailableReason {
  if (isRecord(error)) {
    const context = isRecord(error.context) ? error.context : undefined;
    const status = typeof error.status === 'number'
      ? error.status
      : typeof context?.status === 'number'
        ? context.status
        : undefined;
    if (status === 401 || status === 403) return 'authentication';
    if (status === 429) return 'rate-limited';
    if (status !== undefined && status >= 500) return 'server';
  }
  return 'network';
}

async function fetchLyrics(
  track: LyricsTrackLookup,
  signal?: AbortSignal
): Promise<LyricsLookupResult> {
  const client = getOptionalSupabaseClient();
  if (!client) return { status: 'unavailable', reason: 'not-configured' };

  const body = {
    track_name: track.title,
    artist_name: track.artistName,
    ...(track.albumTitle ? { album_name: track.albumTitle } : {}),
    ...(Number.isFinite(track.durationSec) && (track.durationSec ?? 0) > 0
      ? { duration: track.durationSec }
      : {}),
  };
  let response: { data: unknown; error: unknown };
  try {
    response = await client.functions.invoke<LyricsProxyResponse>('lrclib-proxy', {
      body,
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    return { status: 'unavailable', reason: classifyError(error) };
  }
  if (response.error) {
    return { status: 'unavailable', reason: classifyError(response.error) };
  }
  if (!isRecord(response.data) || !('lyrics' in response.data)) {
    return { status: 'unavailable', reason: 'invalid-response' };
  }
  if (response.data.lyrics === null) return { status: 'missing' };

  const lyrics = parseLyricsData(response.data.lyrics);
  if (!lyrics) return { status: 'missing' };
  const syncedLines = lyrics.syncedLyrics ? parseLrc(lyrics.syncedLyrics) : [];
  const mode = syncedLines.length > 0 ? 'synced' : 'plain';
  const plainLines = lyrics.plainLyrics?.split(/\r?\n/) ?? [];
  return { status: 'found', lyrics, syncedLines, mode, plainLines };
}

export function lookupLyrics(
  track: LyricsTrackLookup,
  signal?: AbortSignal
): Promise<LyricsLookupResult> {
  const now = Date.now();
  for (const [entryKey, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(entryKey);
  }
  const key = cacheKey(track);
  const cached = cache.get(key);
  if (cached) return Promise.resolve(cached.result);

  const pending = inFlight.get(key);
  if (pending && !signal) return pending;

  const request = fetchLyrics(track, signal)
    .then((result) => {
      if (result.status === 'found' || result.status === 'missing') {
        const ttl = result.status === 'found' ? FOUND_CACHE_TTL_MS : MISSING_CACHE_TTL_MS;
        cache.set(key, { expiresAt: Date.now() + ttl, result });
      }
      return result;
    })
    .finally(() => {
      if (inFlight.get(key) === request) inFlight.delete(key);
    });
  inFlight.set(key, request);
  return request;
}

export function clearLyricsCache(): void {
  cache.clear();
  inFlight.clear();
}
