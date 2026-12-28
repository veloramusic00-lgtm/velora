import type { AudioQualityAssessment } from '../../music/quality/audioQualityAssessment';
import {
  getPlaybackTelemetrySnapshot,
  type PlaybackTelemetryEvent,
} from '../../music/sources/playbackTelemetry';
import type { RecordingIdentityAssessment } from '../../music/sources/recordingIdentity';
import {
  sourceHealthTracker,
  type SourceHealthRecord,
} from '../../music/sources/sourceHealthTracker';
import type { AudioSourceCandidate } from '../../music/sources/types/source.types';
import type { BrowserCodecCapabilityResult } from '../capabilities/browserAudioCapabilities';
import type { StreamValidationReport } from '../validation/streamPlaybackValidator';

export interface RejectedAlternativeDiagnostic {
  providerId: string;
  providerLabel: string;
  reason: string;
}

export interface InternalAudioDiagnosticsReport {
  generatedAtIso: string;
  selectedSource: {
    providerId: string;
    providerLabel: string;
    sourceType: string;
    sanitizedOrigin: string | null;
  } | null;
  rejectedAlternatives: RejectedAlternativeDiagnostic[];
  identityConfidence: number | null;
  identityMethod: string | null;
  quality: AudioQualityAssessment | null;
  browserCapability: BrowserCodecCapabilityResult | null;
  streamValidation: StreamValidationReport | null;
  bitPerfectOutput: false;
  fallbackHistory: PlaybackTelemetryEvent[];
  providerHealth: SourceHealthRecord[];
}

const SENSITIVE_KEY_RE = /(?:token|secret|password|authorization|auth|apikey|api_key|sig|signature|cookie)/i;

/**
 * Strips query parameters, fragments, and credentials from any URL before inclusion in diagnostics.
 */
export function sanitizeDiagnosticUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  if (rawUrl.startsWith('blob:') || rawUrl.startsWith('data:') || rawUrl.startsWith('content://')) {
    return rawUrl.split(':')[0] + ':[redacted]';
  }
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return '[invalid-url]';
  }
}

function sanitizeDetail(text?: string): string | undefined {
  if (!text) return undefined;
  return text
    .replace(/https?:\/\/[^\s?#]+(?:\?[^\s#]*)?(?:#[^\s]*)?/gi, (m) => sanitizeDiagnosticUrl(m) ?? '[url]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .slice(0, 160);
}

/**
 * Strips sensitive keys recursively when serializing diagnostics externally.
 */
export function redactSensitiveDiagnosticFields<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveDiagnosticFields(item)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_RE.test(key)) {
      clean[key] = '[redacted]';
    } else {
      clean[key] = redactSensitiveDiagnosticFields(val);
    }
  }
  return clean as T;
}

export function buildInternalAudioDiagnosticsReport(params: {
  selectedCandidate: AudioSourceCandidate | null;
  rejectedAlternatives?: RejectedAlternativeDiagnostic[];
  identity?: RecordingIdentityAssessment | null;
  quality?: AudioQualityAssessment | null;
  browserCapability?: BrowserCodecCapabilityResult | null;
  streamValidation?: StreamValidationReport | null;
  fallbackHistory?: PlaybackTelemetryEvent[];
  providerHealth?: SourceHealthRecord[];
}): InternalAudioDiagnosticsReport {
  const history = (params.fallbackHistory ?? getPlaybackTelemetrySnapshot()).map((ev) => ({
    ...ev,
    detail: sanitizeDetail(ev.detail),
  }));
  const health = (params.providerHealth ?? sourceHealthTracker.getSnapshot()).map((rec) => ({
    ...rec,
    lastError: sanitizeDetail(rec.lastError ?? undefined) ?? null,
  }));

  return {
    generatedAtIso: new Date().toISOString(),
    selectedSource: params.selectedCandidate
      ? {
          providerId: params.selectedCandidate.providerId,
          providerLabel: params.selectedCandidate.providerLabel,
          sourceType: params.selectedCandidate.sourceType,
          sanitizedOrigin: sanitizeDiagnosticUrl(params.selectedCandidate.streamUrl),
        }
      : null,
    rejectedAlternatives: (params.rejectedAlternatives ?? []).map((r) => ({
      providerId: r.providerId,
      providerLabel: r.providerLabel,
      reason: sanitizeDetail(r.reason) ?? r.reason,
    })),
    identityConfidence: params.identity?.confidence ?? null,
    identityMethod: params.identity?.method ?? null,
    quality: params.quality ?? null,
    browserCapability: params.browserCapability ?? null,
    streamValidation: params.streamValidation ?? null,
    // Browser Web Audio / standard AudioTrack never certifies bit-perfect exclusive output.
    bitPerfectOutput: false,
    fallbackHistory: history,
    providerHealth: health,
  };
}
