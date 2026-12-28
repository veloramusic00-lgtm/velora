import { isSafeAudioUrl } from '../sources/AudioSourceManager';

export type StreamValidationErrorKind =
  | 'none'
  | 'http-401-403'
  | 'http-404'
  | 'http-5xx'
  | 'http-other'
  | 'cors-or-network'
  | 'timeout'
  | 'aborted'
  | 'not-audio'
  | 'unsafe-url';

export interface StreamValidationReport {
  accessible: boolean;
  httpStatus: number | null;
  contentType: string | null;
  acceptRanges: boolean;
  contentRange: string | null;
  contentLengthBytes: number | null;
  latencyMs: number;
  errorKind: StreamValidationErrorKind;
  errorMessage: string | null;
}

function classifyHttpStatus(status: number): StreamValidationErrorKind {
  if (status === 401 || status === 403) return 'http-401-403';
  if (status === 404 || status === 410) return 'http-404';
  if (status >= 500) return 'http-5xx';
  return 'http-other';
}

function looksLikeAudioContentType(contentType: string | null): boolean {
  if (!contentType) return true; // Some open servers omit Content-Type on byte ranges.
  const lower = contentType.toLowerCase();
  if (lower.includes('text/html') || lower.includes('application/json') || lower.includes('text/plain')) {
    return false;
  }
  return (
    lower.startsWith('audio/') ||
    lower.includes('application/octet-stream') ||
    lower.includes('application/ogg') ||
    lower.includes('video/mp4') ||
    lower.includes('video/webm')
  );
}

/**
 * Validates remote stream accessibility, HTTP status, content type, and Range support
 * using a single bounded request (`Range: bytes=0-1`). Never downloads the full track
 * and never triggers audio playback without a user gesture.
 */
export async function validateStreamAccessibility(
  url: string,
  options: {
    fetchFn?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {}
): Promise<StreamValidationReport> {
  const startedAt = Date.now();
  if (!isSafeAudioUrl(url)) {
    return {
      accessible: false,
      httpStatus: null,
      contentType: null,
      acceptRanges: false,
      contentRange: null,
      contentLengthBytes: null,
      latencyMs: 0,
      errorKind: 'unsafe-url',
      errorMessage: 'Blocked unsafe or invalid audio URL scheme.',
    };
  }

  const fetchImpl = options.fetchFn ?? fetch.bind(globalThis);
  const timeoutMs = Math.max(500, options.timeoutMs ?? 6_000);
  const controller = new AbortController();
  let timedOut = false;

  const onParentAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onParentAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-1' },
      credentials: 'omit',
      signal: controller.signal,
    });

    // Immediately release stream body so servers ignoring Range cannot drain full audio.
    if (response.body && typeof response.body.cancel === 'function') {
      void response.body.cancel().catch(() => {});
    }

    const latencyMs = Date.now() - startedAt;
    const contentType = response.headers.get('content-type');
    const acceptRangesHeader = (response.headers.get('accept-ranges') ?? '').toLowerCase();
    const contentRange = response.headers.get('content-range');
    const contentLengthRaw = response.headers.get('content-length');
    const parsedLength = contentLengthRaw ? Number(contentLengthRaw) : null;
    const contentLengthBytes =
      parsedLength !== null && Number.isFinite(parsedLength) && parsedLength >= 0
        ? parsedLength
        : null;
    const acceptRanges =
      response.status === 206 || acceptRangesHeader.includes('bytes') || Boolean(contentRange);

    if (!response.ok) {
      return {
        accessible: false,
        httpStatus: response.status,
        contentType,
        acceptRanges,
        contentRange,
        contentLengthBytes,
        latencyMs,
        errorKind: classifyHttpStatus(response.status),
        errorMessage: `Upstream returned HTTP ${response.status}.`,
      };
    }

    if (!looksLikeAudioContentType(contentType)) {
      return {
        accessible: false,
        httpStatus: response.status,
        contentType,
        acceptRanges,
        contentRange,
        contentLengthBytes,
        latencyMs,
        errorKind: 'not-audio',
        errorMessage: `Expected audio response, received "${contentType}".`,
      };
    }

    return {
      accessible: true,
      httpStatus: response.status,
      contentType,
      acceptRanges,
      contentRange,
      contentLengthBytes,
      latencyMs,
      errorKind: 'none',
      errorMessage: null,
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    if (timedOut) {
      return {
        accessible: false,
        httpStatus: null,
        contentType: null,
        acceptRanges: false,
        contentRange: null,
        contentLengthBytes: null,
        latencyMs,
        errorKind: 'timeout',
        errorMessage: `Stream validation timed out after ${timeoutMs}ms.`,
      };
    }
    if (options.signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      return {
        accessible: false,
        httpStatus: null,
        contentType: null,
        acceptRanges: false,
        contentRange: null,
        contentLengthBytes: null,
        latencyMs,
        errorKind: 'aborted',
        errorMessage: 'Stream validation cancelled.',
      };
    }
    return {
      accessible: false,
      httpStatus: null,
      contentType: null,
      acceptRanges: false,
      contentRange: null,
      contentLengthBytes: null,
      latencyMs,
      errorKind: 'cors-or-network',
      errorMessage: err instanceof Error ? err.message : 'CORS or network failure.',
    };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onParentAbort);
  }
}
