export type MusicErrorCode =
  | 'METADATA_NOT_FOUND'
  | 'METADATA_PROVIDER_UNAVAILABLE'
  | 'METADATA_RATE_LIMITED'
  | 'METADATA_MATCH_AMBIGUOUS'
  | 'ISRC_INVALID'
  | 'ARTWORK_NOT_FOUND'
  | 'ARTWORK_PROVIDER_UNAVAILABLE'
  | 'AUDIO_SOURCE_UNAVAILABLE'
  | 'AUDIO_SOURCE_UNAUTHORIZED'
  | 'AUDIO_SOURCE_EXPIRED'
  | 'DOWNLOAD_NOT_PERMITTED'
  | 'DOWNLOAD_FAILED'
  | 'OFFLINE_STORAGE_FULL'
  | 'AUDIO_ASSET_CORRUPTED'
  | 'NETWORK_TIMEOUT';

export interface MusicInfrastructureError {
  code: MusicErrorCode;
  message: string;
  provider?: string;
  retryable: boolean;
  statusCode?: number;
  detail?: string;
}

export function createMusicError(
  code: MusicErrorCode,
  message: string,
  options: {
    provider?: string;
    retryable?: boolean;
    statusCode?: number;
    detail?: string;
  } = {}
): MusicInfrastructureError {
  return {
    code,
    message,
    provider: options.provider,
    retryable: options.retryable ?? false,
    statusCode: options.statusCode,
    detail: options.detail ? sanitizeDiagnosticDetail(options.detail) : undefined,
  };
}

export function sanitizeDiagnosticDetail(raw: string): string {
  // Strip bearer tokens, query signatures, client_id/secret query params before logging or showing UI text
  return raw
    .replace(/(token|sig|signature|key|secret|client_id|authorization)=([^&\s]+)/gi, '$1=[REDACTED]')
    .slice(0, 260);
}
