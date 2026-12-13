export interface SearchTelemetrySample {
  name: string;
  durationMs: number;
  recordedAtMs: number;
  dimension?: string;
}

const MAX_SAMPLES = 500;
const samples: SearchTelemetrySample[] = [];

export function recordSearchMetric(
  name: string,
  durationMs: number,
  dimension?: string
): void {
  if (!Number.isFinite(durationMs) || durationMs < 0) return;
  samples.push({
    name,
    durationMs,
    recordedAtMs: Date.now(),
    ...(dimension ? { dimension } : {}),
  });
  if (samples.length > MAX_SAMPLES) samples.splice(0, samples.length - MAX_SAMPLES);
}

export function getSearchTelemetrySnapshot(): SearchTelemetrySample[] {
  return samples.map((sample) => ({ ...sample }));
}
