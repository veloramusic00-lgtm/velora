import type { AudioPlaybackError } from '../../audio/types/audio.types';

export type PlaybackFailureCategory =
  | 'expired-url'
  | 'unsupported-codec'
  | 'decode-error'
  | 'network'
  | 'http-error'
  | 'cors'
  | 'auth-error'
  | 'buffering-stall'
  | 'invalid-file'
  | 'unsafe-url'
  | 'unknown';

export type PlaybackTelemetryEventType =
  | 'source-selected'
  | 'fallback-started'
  | 'fallback-attempt'
  | 'fallback-succeeded'
  | 'fallback-exhausted'
  | 'source-failure';

export interface PlaybackTelemetryEvent {
  type: PlaybackTelemetryEventType;
  trackId: string;
  providerId?: string;
  failureCategory?: PlaybackFailureCategory;
  positionSec?: number;
  latencyMs?: number;
  attemptNumber?: number;
  detail?: string;
  recordedAtMs: number;
}

const MAX_EVENTS = 300;
const events: PlaybackTelemetryEvent[] = [];

export function classifyPlaybackError(error: AudioPlaybackError): PlaybackFailureCategory {
  const detail = `${error.message} ${error.detail ?? ''}`.toLowerCase();
  switch (error.code) {
    case 'EXPIRED_SIGNED_URL':
      return 'expired-url';
    case 'UNSUPPORTED_CODEC':
      return 'unsupported-codec';
    case 'DECODE_ERROR':
      return 'decode-error';
    case 'INVALID_FILE':
      return 'invalid-file';
    case 'UNSAFE_URL':
      return 'unsafe-url';
    case 'NETWORK_ERROR':
      if (detail.includes('cors') || detail.includes('cross-origin')) return 'cors';
      if (/\b(?:401|403)\b|unauthoriz|forbidden/.test(detail)) return 'auth-error';
      if (/\b(?:4\d\d|5\d\d)\b/.test(detail)) return 'http-error';
      if (detail.includes('stall') || detail.includes('timeout') || detail.includes('buffer')) {
        return 'buffering-stall';
      }
      return 'network';
    default:
      if (detail.includes('cors')) return 'cors';
      if (detail.includes('expired')) return 'expired-url';
      return 'unknown';
  }
}

export function recordPlaybackEvent(
  event: Omit<PlaybackTelemetryEvent, 'recordedAtMs'>
): void {
  events.push({
    ...event,
    detail: event.detail ? event.detail.slice(0, 160) : undefined,
    recordedAtMs: Date.now(),
  });
  if (events.length > MAX_EVENTS) {
    events.splice(0, events.length - MAX_EVENTS);
  }
}

export function getPlaybackTelemetrySnapshot(): PlaybackTelemetryEvent[] {
  return events.map((event) => ({ ...event }));
}

export function clearPlaybackTelemetry(): void {
  events.length = 0;
}
