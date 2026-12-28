export interface StreamResponseValidation {
  ok: boolean;
  status: number;
  isPartialContent: boolean;
  seekableByRange: boolean;
  contentType: string | null;
  contentLengthBytes: number | null;
  contentRange: string | null;
  reason: string | null;
}

const NON_AUDIO_MIME_PREFIXES = [
  'text/html',
  'text/plain',
  'text/xml',
  'application/json',
  'application/xml',
  'application/xhtml+xml',
];

const AUDIO_MIME_PREFIXES = [
  'audio/',
  'application/ogg',
  'application/octet-stream',
];

export function validateAudioStreamHeaders(
  status: number,
  headers: Pick<Headers, 'get'>
): StreamResponseValidation {
  const rawType = headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? null;
  const rawLength = headers.get('content-length');
  const contentLengthBytes =
    rawLength && /^\d+$/.test(rawLength.trim()) ? Number(rawLength.trim()) : null;
  const acceptRanges = headers.get('accept-ranges')?.trim().toLowerCase() ?? '';
  const contentRange = headers.get('content-range')?.trim() || null;
  const isPartialContent = status === 206;
  const seekableByRange = isPartialContent || acceptRanges === 'bytes' || Boolean(contentRange);

  if (status !== 200 && status !== 206) {
    return {
      ok: false,
      status,
      isPartialContent,
      seekableByRange,
      contentType: rawType,
      contentLengthBytes,
      contentRange,
      reason: `Upstream audio endpoint returned HTTP ${status}.`,
    };
  }

  if (rawType && NON_AUDIO_MIME_PREFIXES.some((prefix) => rawType.startsWith(prefix))) {
    return {
      ok: false,
      status,
      isPartialContent,
      seekableByRange,
      contentType: rawType,
      contentLengthBytes,
      contentRange,
      reason: `Expected audio response, received ${rawType}.`,
    };
  }

  if (rawType && !AUDIO_MIME_PREFIXES.some((prefix) => rawType.startsWith(prefix))) {
    return {
      ok: false,
      status,
      isPartialContent,
      seekableByRange,
      contentType: rawType,
      contentLengthBytes,
      contentRange,
      reason: `Unsupported audio Content-Type: ${rawType}.`,
    };
  }

  if (contentLengthBytes === 0) {
    return {
      ok: false,
      status,
      isPartialContent,
      seekableByRange,
      contentType: rawType,
      contentLengthBytes: 0,
      contentRange,
      reason: 'Audio response was empty (Content-Length: 0).',
    };
  }

  if (isPartialContent && contentRange && !/^bytes\s+(?:\d+-\d+|\*)\/(?:\d+|\*)$/i.test(contentRange)) {
    return {
      ok: false,
      status,
      isPartialContent,
      seekableByRange,
      contentType: rawType,
      contentLengthBytes,
      contentRange,
      reason: 'Upstream returned a malformed Content-Range header.',
    };
  }

  return {
    ok: true,
    status,
    isPartialContent,
    seekableByRange,
    contentType: rawType,
    contentLengthBytes,
    contentRange,
    reason: null,
  };
}
