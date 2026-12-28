export interface SearchTelemetrySample {
  name: string;
  durationMs: number;
  recordedAtMs: number;
  dimension?: string;
}

export interface MetricPercentileSummary {
  count: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
}

export interface SearchTelemetrySummary {
  totalSamples: number;
  cacheHits: number;
  cacheMisses: number;
  cacheHitRate: number;
  providerFailures: number;
  providerTimeouts: number;
  byMetric: Record<string, MetricPercentileSummary>;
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

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

export function getSearchTelemetrySummary(): SearchTelemetrySummary {
  const buckets = new Map<string, number[]>();
  let cacheHits = 0;
  let cacheMisses = 0;
  let providerFailures = 0;
  let providerTimeouts = 0;

  for (const sample of samples) {
    const list = buckets.get(sample.name) ?? [];
    list.push(sample.durationMs);
    buckets.set(sample.name, list);

    if (sample.name === 'cache_hit') cacheHits += 1;
    else if (sample.name === 'cache_miss') cacheMisses += 1;
    else if (sample.name === 'provider_failure_ms') providerFailures += 1;
    else if (sample.name === 'provider_timeout_ms') providerTimeouts += 1;
  }

  const byMetric: Record<string, MetricPercentileSummary> = {};
  for (const [name, values] of buckets.entries()) {
    const sorted = [...values].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    byMetric[name] = {
      count: sorted.length,
      avgMs: Math.round((sum / sorted.length) * 100) / 100,
      p50Ms: percentile(sorted, 0.5),
      p95Ms: percentile(sorted, 0.95),
    };
  }

  const cacheTotal = cacheHits + cacheMisses;
  return {
    totalSamples: samples.length,
    cacheHits,
    cacheMisses,
    cacheHitRate: cacheTotal > 0 ? Math.round((cacheHits / cacheTotal) * 1000) / 1000 : 0,
    providerFailures,
    providerTimeouts,
    byMetric,
  };
}

export function clearSearchTelemetry(): void {
  samples.length = 0;
}
