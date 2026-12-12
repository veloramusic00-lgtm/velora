const TADB_BASE_URL = 'https://www.theaudiodb.com/api/v1/json';
const TADB_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const TADB_TIMEOUT_MS = 9000;
const TADB_MAX_CACHE_ENTRIES = 250;
const TADB_MAX_RETRIES = 2;
const TADB_BACKOFF_BASE_MS = 500;
const TADB_MAX_BACKOFF_MS = 30_000;

type TheAudioDBEndpoint =
  | 'search_artist'
  | 'artist_lookup'
  | 'artist_mbid_lookup'
  | 'search_album'
  | 'album_lookup'
  | 'album_mbid_lookup'
  | 'search_track'
  | 'track_lookup'
  | 'tracks_by_album_lookup'
  | 'track_mbid_lookup';

type TheAudioDBResult = { status: number; body: unknown };

interface TheAudioDBProxyOptions {
  getApiKey: () => string | undefined;
  fetchFn?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  minIntervalMs?: number;
  timeoutMs?: number;
  cacheTtlMs?: number;
  maxCacheEntries?: number;
  maxRetries?: number;
  backoffBaseMs?: number;
}

interface CacheEntry {
  expiresAtMs: number;
  body: unknown;
}

class UpstreamError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly retryable: boolean
  ) {
    super(message);
  }
}

function containsControlCharacters(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f;
  });
}

function cleanRequiredText(value: unknown, name: string, maxLength = 200): string {
  if (typeof value !== 'string') throw new Error(`${name} is required`);
  const clean = value.trim();
  if (!clean) throw new Error(`${name} is required`);
  if (clean.length > maxLength) throw new Error(`${name} is too long`);
  if (containsControlCharacters(clean)) throw new Error(`${name} contains invalid characters`);
  return clean;
}

function cleanOptionalText(value: unknown, name: string, maxLength = 200): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error(`${name} must be text`);
  const clean = value.trim();
  if (clean.length > maxLength) throw new Error(`${name} is too long`);
  if (containsControlCharacters(clean)) throw new Error(`${name} contains invalid characters`);
  return clean;
}

function cleanNumericId(value: unknown, name: string): string {
  if (typeof value !== 'string' || !/^\d{1,20}$/.test(value.trim())) {
    throw new Error(`Invalid TheAudioDB ${name} ID`);
  }
  return value.trim();
}

function cleanMbid(value: unknown, name: string): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.trim())
  ) {
    throw new Error(`Invalid MusicBrainz ${name} ID`);
  }
  return value.trim();
}

function buildTheAudioDBUrl(
  endpointValue: string,
  paramsValue: unknown,
  apiKey: string
): { url: string; cacheKey: string } {
  const endpoint = endpointValue as TheAudioDBEndpoint;
  const validEndpoints: TheAudioDBEndpoint[] = [
    'search_artist',
    'artist_lookup',
    'artist_mbid_lookup',
    'search_album',
    'album_lookup',
    'album_mbid_lookup',
    'search_track',
    'track_lookup',
    'tracks_by_album_lookup',
    'track_mbid_lookup',
  ];
  if (!validEndpoints.includes(endpoint)) throw new Error('Unsupported TheAudioDB endpoint');
  if (paramsValue !== undefined && (!paramsValue || typeof paramsValue !== 'object' || Array.isArray(paramsValue))) {
    throw new Error('TheAudioDB params must be an object');
  }

  const params = (paramsValue ?? {}) as Record<string, unknown>;
  let path = '';
  const query = new URLSearchParams();

  if (endpoint === 'search_artist') {
    query.set('s', cleanRequiredText(params.artist, 'artist'));
    path = 'search.php';
  } else if (endpoint === 'artist_lookup') {
    query.set('i', cleanNumericId(params.id, 'artist'));
    path = 'artist.php';
  } else if (endpoint === 'artist_mbid_lookup') {
    query.set('i', cleanMbid(params.mbid, 'artist'));
    path = 'artist-mb.php';
  } else if (endpoint === 'search_album') {
    const artist = cleanOptionalText(params.artist, 'artist');
    const album = cleanOptionalText(params.album, 'album');
    if (!artist && !album) throw new Error('artist or album is required');
    if (artist) query.set('s', artist);
    if (album) query.set('a', album);
    path = 'searchalbum.php';
  } else if (endpoint === 'album_lookup') {
    query.set('i', cleanNumericId(params.id, 'album'));
    path = 'album.php';
  } else if (endpoint === 'album_mbid_lookup') {
    query.set('i', cleanMbid(params.mbid, 'album'));
    path = 'album-mb.php';
  } else if (endpoint === 'search_track') {
    query.set('s', cleanRequiredText(params.artist, 'artist'));
    query.set('t', cleanRequiredText(params.track, 'track'));
    path = 'searchtrack.php';
  } else if (endpoint === 'track_lookup') {
    query.set('h', cleanNumericId(params.id, 'track'));
    path = 'track.php';
  } else if (endpoint === 'tracks_by_album_lookup') {
    query.set('m', cleanNumericId(params.album_id, 'album'));
    path = 'track.php';
  } else {
    query.set('i', cleanMbid(params.mbid, 'recording'));
    path = 'track-mb.php';
  }

  const cacheKey = `${endpoint}:${[...query.entries()].sort().map(([key, value]) => `${key}=${value}`).join('&')}`;
  return {
    url: `${TADB_BASE_URL}/${encodeURIComponent(apiKey)}/${path}?${query.toString()}`,
    cacheKey,
  };
}

function retryAfterMs(value: string | null, nowMs: number): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const dateMs = Date.parse(value);
  return Number.isFinite(dateMs) ? Math.max(0, dateMs - nowMs) : undefined;
}

export function createTheAudioDBProxy(options: TheAudioDBProxyOptions) {
  const fetchFn = options.fetchFn ?? fetch;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const minIntervalMs = options.minIntervalMs ?? 1000;
  const timeoutMs = options.timeoutMs ?? TADB_TIMEOUT_MS;
  const cacheTtlMs = options.cacheTtlMs ?? TADB_CACHE_TTL_MS;
  const maxCacheEntries = Math.min(
    TADB_MAX_CACHE_ENTRIES,
    Math.max(1, options.maxCacheEntries ?? TADB_MAX_CACHE_ENTRIES)
  );
  const maxRetries = Math.min(
    TADB_MAX_RETRIES,
    Math.max(0, Math.floor(options.maxRetries ?? TADB_MAX_RETRIES))
  );
  const backoffBaseMs = Math.max(0, options.backoffBaseMs ?? TADB_BACKOFF_BASE_MS);
  const cache = new Map<string, CacheEntry>();
  const inFlight = new Map<string, Promise<unknown>>();
  let queue: Promise<void> = Promise.resolve();
  let lastCallMs = 0;

  function waitTurn(): Promise<void> {
    const nextTurn = queue.then(async () => {
      const elapsedMs = now() - lastCallMs;
      if (lastCallMs > 0 && elapsedMs < minIntervalMs) {
        await sleep(minIntervalMs - elapsedMs);
      }
      lastCallMs = now();
    });
    queue = nextTurn.catch(() => {});
    return nextTurn;
  }

  function getCached(cacheKey: string): CacheEntry | undefined {
    const entry = cache.get(cacheKey);
    if (!entry) return undefined;
    if (entry.expiresAtMs <= now()) {
      cache.delete(cacheKey);
      return undefined;
    }
    cache.delete(cacheKey);
    cache.set(cacheKey, entry);
    return entry;
  }

  function cachePayload(cacheKey: string, body: unknown): void {
    for (const [key, entry] of cache) {
      if (entry.expiresAtMs <= now()) cache.delete(key);
    }
    cache.delete(cacheKey);
    cache.set(cacheKey, { expiresAtMs: now() + cacheTtlMs, body });
    while (cache.size > maxCacheEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
    }
  }

  async function fetchPayload(url: string): Promise<unknown> {
    let lastError: UpstreamError | undefined;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      await waitTurn();
      const controller = new AbortController();
      let timedOut = false;
      const timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

      try {
        const upstream = await fetchFn(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });

        if (upstream.status === 429 || upstream.status === 503) {
          const error = new UpstreamError(
            `TheAudioDB returned HTTP ${upstream.status}.`,
            upstream.status,
            true
          );
          if (attempt === maxRetries) throw error;
          const serverDelay = retryAfterMs(upstream.headers.get('Retry-After'), now());
          const exponentialDelay = Math.min(backoffBaseMs * 2 ** attempt, TADB_MAX_BACKOFF_MS);
          clearTimeout(timeout);
          await sleep(Math.min(serverDelay ?? exponentialDelay, TADB_MAX_BACKOFF_MS));
          continue;
        }

        if (!upstream.ok) {
          throw new UpstreamError(`TheAudioDB returned HTTP ${upstream.status}.`, 502, false);
        }

        const text = await upstream.text();
        let payload: unknown;
        try {
          payload = JSON.parse(text);
        } catch {
          throw new UpstreamError('Received malformed JSON payload from TheAudioDB.', 502, false);
        }
        return payload;
      } catch (error) {
        if (error instanceof UpstreamError && !error.retryable) throw error;
        if (error instanceof UpstreamError) {
          lastError = error;
        } else {
          lastError = new UpstreamError(
            timedOut ? 'TheAudioDB request timed out.' : 'Unable to reach TheAudioDB.',
            timedOut ? 504 : 502,
            true
          );
        }

        if (attempt === maxRetries) throw lastError;
        const delayMs = Math.min(backoffBaseMs * 2 ** attempt, TADB_MAX_BACKOFF_MS);
        clearTimeout(timeout);
        await sleep(delayMs);
      } finally {
        clearTimeout(timeout);
      }
    }

    throw lastError ?? new UpstreamError('TheAudioDB upstream failure.', 502, false);
  }

  return {
    async handle(endpoint: string | undefined, params: unknown): Promise<TheAudioDBResult> {
      const apiKey = options.getApiKey()?.trim();
      if (!apiKey) {
        return {
          status: 501,
          body: { error: 'THEAUDIODB_API_KEY secret is not configured on the Supabase Edge Function.' },
        };
      }

      let target: { url: string; cacheKey: string };
      try {
        if (!endpoint) throw new Error('endpoint is required');
        target = buildTheAudioDBUrl(endpoint, params, apiKey);
      } catch (error) {
        return { status: 400, body: { error: error instanceof Error ? error.message : 'Invalid TheAudioDB request' } };
      }

      const cached = getCached(target.cacheKey);
      if (cached) return { status: 200, body: cached.body };

      let pending = inFlight.get(target.cacheKey);
      if (!pending) {
        pending = fetchPayload(target.url).then((body) => {
          cachePayload(target.cacheKey, body);
          return body;
        });
        const request = pending;
        pending = request.finally(() => {
          if (inFlight.get(target.cacheKey) === pending) inFlight.delete(target.cacheKey);
        });
        inFlight.set(target.cacheKey, pending);
      }

      try {
        return { status: 200, body: await pending };
      } catch (error) {
        const upstreamError =
          error instanceof UpstreamError
            ? error
            : new UpstreamError('TheAudioDB upstream failure.', 502, false);
        return { status: upstreamError.statusCode, body: { error: upstreamError.message } };
      }
    },
  };
}
