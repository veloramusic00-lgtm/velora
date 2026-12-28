import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearSearchTelemetry,
  getSearchTelemetrySummary,
  recordSearchMetric,
} from './SearchTelemetry';

describe('SearchTelemetry summary', () => {
  beforeEach(() => {
    clearSearchTelemetry();
  });

  it('computes P50, P95, average, cache hit rate, and failure counts', () => {
    [10, 20, 30, 40, 50, 60, 70, 80, 90, 200].forEach((ms) => {
      recordSearchMetric('provider_response_ms', ms, 'audius');
    });
    recordSearchMetric('cache_hit', 0, 'memory');
    recordSearchMetric('cache_hit', 0, 'memory');
    recordSearchMetric('cache_miss', 0, 'unavailable');
    recordSearchMetric('provider_failure_ms', 120, 'internet-archive');
    recordSearchMetric('provider_timeout_ms', 5000, 'jamendo');

    const summary = getSearchTelemetrySummary();
    expect(summary.totalSamples).toBe(15);
    expect(summary.cacheHits).toBe(2);
    expect(summary.cacheMisses).toBe(1);
    expect(summary.cacheHitRate).toBe(0.667);
    expect(summary.providerFailures).toBe(1);
    expect(summary.providerTimeouts).toBe(1);

    const responseStats = summary.byMetric.provider_response_ms;
    expect(responseStats.count).toBe(10);
    expect(responseStats.p50Ms).toBe(50);
    expect(responseStats.p95Ms).toBe(200);
    expect(responseStats.avgMs).toBe(65);
  });

  it('ignores negative and non-finite durations', () => {
    recordSearchMetric('provider_response_ms', -5);
    recordSearchMetric('provider_response_ms', Number.NaN);
    expect(getSearchTelemetrySummary().totalSamples).toBe(0);
  });
});
