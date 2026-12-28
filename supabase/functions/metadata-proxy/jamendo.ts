export type JamendoAudioFormat = 'flac' | 'mp31' | 'mp32' | 'ogg';

interface JamendoTrack {
  id?: string;
  audio?: string;
  audiodownload?: string;
  audiodownload_allowed?: boolean;
  [key: string]: unknown;
}

interface JamendoPayload {
  results?: JamendoTrack[];
  [key: string]: unknown;
}

export interface JamendoProxyResult {
  status: number;
  body: unknown;
}

function getResponseFormat(url: string | undefined, requested: JamendoAudioFormat): JamendoAudioFormat {
  if (!url) return requested;
  try {
    const format = new URL(url).searchParams.get('format')?.toLowerCase();
    if (format === 'flac' || format === 'mp31' || format === 'mp32' || format === 'ogg') {
      return format;
    }
  } catch {
    return requested;
  }
  return requested;
}

function sanitizeHttpsUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function formatTrack(
  track: JamendoTrack,
  streamRequested: JamendoAudioFormat,
  downloadRequested: JamendoAudioFormat = streamRequested
): JamendoTrack {
  const safeAudio = sanitizeHttpsUrl(track.audio);
  const safeDownload = track.audiodownload_allowed === true ? sanitizeHttpsUrl(track.audiodownload) : undefined;
  return {
    ...track,
    ...(safeAudio ? { audio: safeAudio } : { audio: undefined }),
    ...(safeDownload ? { audiodownload: safeDownload } : { audiodownload: undefined }),
    ...(safeAudio
      ? { _veloraAudioFormat: getResponseFormat(safeAudio, streamRequested) }
      : {}),
    ...(safeDownload
      ? { _veloraDownloadFormat: getResponseFormat(safeDownload, downloadRequested) }
      : {}),
  };
}

async function requestTracks(
  clientId: string,
  search: string,
  limit: string,
  format: JamendoAudioFormat,
  fetchFn: typeof fetch,
  signal?: AbortSignal
): Promise<{ response: Response; payload: JamendoPayload }> {
  const query = new URLSearchParams({
    client_id: clientId,
    format: 'json',
    limit,
    search,
    audioformat: format,
    audiodlformat: format,
    include: 'licenses',
  });
  const response = await fetchFn(`https://api.jamendo.com/v3.0/tracks/?${query.toString()}`, {
    headers: { Accept: 'application/json' },
    signal,
  });
  const payload = (await response.json()) as JamendoPayload;
  return { response, payload };
}

export async function searchJamendoTracks(
  clientId: string,
  params: Record<string, string> | undefined,
  fetchFn: typeof fetch = fetch,
  signal?: AbortSignal
): Promise<JamendoProxyResult> {
  const search = (params?.search ?? '').trim();
  const rawLimit = Number(params?.limit ?? '10');
  const limit = String(Math.max(1, Math.min(25, Number.isFinite(rawLimit) ? rawLimit : 10)));

  let primary: Awaited<ReturnType<typeof requestTracks>>;
  try {
    primary = await requestTracks(clientId, search, limit, 'flac', fetchFn, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    const fallback = await requestTracks(clientId, search, limit, 'mp32', fetchFn, signal);
    if (!fallback.response.ok) throw error;
    return {
      status: fallback.response.status,
      body: {
        ...fallback.payload,
        results: (fallback.payload.results ?? []).map((track) => formatTrack(track, 'mp32')),
      },
    };
  }

  const primaryHeaders =
    primary.payload && typeof primary.payload.headers === 'object' && primary.payload.headers !== null
      ? (primary.payload.headers as { status?: string; code?: number; error_message?: string })
      : null;
  if (primaryHeaders && primaryHeaders.status === 'failed') {
    const authFailure = primaryHeaders.code === 5 || primaryHeaders.code === 6;
    return {
      status: authFailure ? 401 : 502,
      body: {
        error: primaryHeaders.error_message || 'Jamendo API rejected the request.',
      },
    };
  }

  if (!primary.response.ok || !Array.isArray(primary.payload.results)) {
    const fallback = await requestTracks(clientId, search, limit, 'mp32', fetchFn, signal);
    if (fallback.response.ok && Array.isArray(fallback.payload.results)) {
      return {
        status: fallback.response.status,
        body: {
          ...fallback.payload,
          results: (fallback.payload.results ?? []).map((track) => formatTrack(track, 'mp32')),
        },
      };
    }
    return { status: primary.response.status, body: primary.payload };
  }

  const primaryTracks = primary.payload.results;
  const requiresFallback = primaryTracks.some(
    (track) =>
      !track.audio ||
      (track.audiodownload_allowed === true && !track.audiodownload)
  );
  if (!requiresFallback) {
    return {
      status: primary.response.status,
      body: {
        ...primary.payload,
        results: primaryTracks.map((track) => formatTrack(track, 'flac')),
      },
    };
  }

  let fallbackTracks: JamendoTrack[] = [];
  try {
    const fallback = await requestTracks(clientId, search, limit, 'mp32', fetchFn, signal);
    if (fallback.response.ok) fallbackTracks = fallback.payload.results ?? [];
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  const fallbackById = new Map(
    fallbackTracks.flatMap((track) => (track.id ? [[track.id, track] as const] : []))
  );
  const mergedIds = new Set<string>();
  const results = primaryTracks.map((track) => {
    if (track.id) mergedIds.add(track.id);
    const fallbackTrack = track.id ? fallbackById.get(track.id) : undefined;
    const merged = { ...track };
    const streamRequested: JamendoAudioFormat = merged.audio ? 'flac' : 'mp32';
    const downloadRequested: JamendoAudioFormat =
      merged.audiodownload ? 'flac' : 'mp32';

    if (!merged.audio && fallbackTrack?.audio) merged.audio = fallbackTrack.audio;
    if (
      merged.audiodownload_allowed === true &&
      !merged.audiodownload &&
      fallbackTrack?.audiodownload_allowed === true &&
      fallbackTrack.audiodownload
    ) {
      merged.audiodownload = fallbackTrack.audiodownload;
    }
    return formatTrack(
      merged,
      merged.audio === track.audio ? streamRequested : 'mp32',
      merged.audiodownload === track.audiodownload ? downloadRequested : 'mp32'
    );
  });

  for (const track of fallbackTracks) {
    if (track.id && mergedIds.has(track.id)) continue;
    if (!track.audio) continue;
    results.push(formatTrack(track, 'mp32'));
  }

  return {
    status: primary.response.status,
    body: { ...primary.payload, results },
  };
}
