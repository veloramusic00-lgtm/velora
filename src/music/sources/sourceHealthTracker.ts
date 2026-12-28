export interface SourceHealthRecord {
  providerId: string;
  consecutiveFailures: number;
  totalFailures: number;
  totalSuccesses: number;
  cooldownUntilMs: number;
  lastLatencyMs: number | null;
  lastError: string | null;
  updatedAtMs: number;
}

const STORAGE_KEY = 'velora_source_health_v1';
const FAILURE_THRESHOLD = 3;
const BASE_COOLDOWN_MS = 30_000;
const MAX_COOLDOWN_MS = 5 * 60_000;

export class SourceHealthTracker {
  private readonly records = new Map<string, SourceHealthRecord>();
  private readonly persist: boolean;

  constructor(options: { persist?: boolean } = {}) {
    this.persist = options.persist ?? true;
    if (this.persist) this.load();
  }

  public recordSuccess(providerId: string, latencyMs: number | null = null, nowMs = Date.now()): SourceHealthRecord {
    const prev = this.getOrCreate(providerId, nowMs);
    const next: SourceHealthRecord = {
      ...prev,
      consecutiveFailures: 0,
      totalSuccesses: prev.totalSuccesses + 1,
      cooldownUntilMs: 0,
      lastLatencyMs: latencyMs !== null && Number.isFinite(latencyMs) && latencyMs >= 0 ? Math.round(latencyMs) : prev.lastLatencyMs,
      lastError: null,
      updatedAtMs: nowMs,
    };
    this.records.set(providerId, next);
    if (this.persist) this.save();
    return { ...next };
  }

  public recordFailure(providerId: string, errorMessage?: string, nowMs = Date.now()): SourceHealthRecord {
    const prev = this.getOrCreate(providerId, nowMs);
    const consecutiveFailures = prev.consecutiveFailures + 1;
    let cooldownUntilMs = prev.cooldownUntilMs;
    if (consecutiveFailures >= FAILURE_THRESHOLD) {
      const exponent = Math.min(consecutiveFailures - FAILURE_THRESHOLD, 4);
      cooldownUntilMs = nowMs + Math.min(MAX_COOLDOWN_MS, BASE_COOLDOWN_MS * 2 ** exponent);
    }
    const next: SourceHealthRecord = {
      ...prev,
      consecutiveFailures,
      totalFailures: prev.totalFailures + 1,
      cooldownUntilMs,
      lastError: errorMessage ? errorMessage.slice(0, 160) : 'Source request failed.',
      updatedAtMs: nowMs,
    };
    this.records.set(providerId, next);
    if (this.persist) this.save();
    return { ...next };
  }

  public isInCooldown(providerId: string, nowMs = Date.now()): boolean {
    const record = this.records.get(providerId);
    return Boolean(record && record.cooldownUntilMs > nowMs);
  }

  public getSnapshot(): SourceHealthRecord[] {
    return [...this.records.values()]
      .sort((a, b) => a.providerId.localeCompare(b.providerId))
      .map((r) => ({ ...r }));
  }

  public reset(providerId?: string): void {
    if (providerId) {
      this.records.delete(providerId);
    } else {
      this.records.clear();
    }
    if (this.persist) this.save();
  }

  private getOrCreate(providerId: string, nowMs: number): SourceHealthRecord {
    return (
      this.records.get(providerId) ?? {
        providerId,
        consecutiveFailures: 0,
        totalFailures: 0,
        totalSuccesses: 0,
        cooldownUntilMs: 0,
        lastLatencyMs: null,
        lastError: null,
        updatedAtMs: nowMs,
      }
    );
  }

  private load(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;
      for (const item of parsed) {
        if (item && typeof item === 'object' && typeof (item as SourceHealthRecord).providerId === 'string') {
          const rec = item as SourceHealthRecord;
          this.records.set(rec.providerId, {
            providerId: rec.providerId,
            consecutiveFailures: Number.isFinite(rec.consecutiveFailures) ? rec.consecutiveFailures : 0,
            totalFailures: Number.isFinite(rec.totalFailures) ? rec.totalFailures : 0,
            totalSuccesses: Number.isFinite(rec.totalSuccesses) ? rec.totalSuccesses : 0,
            cooldownUntilMs: Number.isFinite(rec.cooldownUntilMs) ? rec.cooldownUntilMs : 0,
            lastLatencyMs: typeof rec.lastLatencyMs === 'number' && Number.isFinite(rec.lastLatencyMs) ? rec.lastLatencyMs : null,
            lastError: typeof rec.lastError === 'string' ? rec.lastError.slice(0, 160) : null,
            updatedAtMs: Number.isFinite(rec.updatedAtMs) ? rec.updatedAtMs : Date.now(),
          });
        }
      }
    } catch {
      // Ignore corrupt localStorage entries.
    }
  }

  private save(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.getSnapshot()));
    } catch {
      // Ignore storage quota/privacy mode errors.
    }
  }
}

export const sourceHealthTracker = new SourceHealthTracker();
