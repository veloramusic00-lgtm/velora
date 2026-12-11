interface CacheEntry<T> {
  value: T;
  expiresAtMs: number;
  cachedAtMs: number;
}

export class MetadataCache<T> {
  private readonly memory = new Map<string, CacheEntry<T>>();
  private readonly inFlight = new Map<string, Promise<T>>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private readonly storagePrefix: string | null;

  constructor(options: { maxEntries?: number; ttlMs?: number; storagePrefix?: string | null } = {}) {
    this.maxEntries = options.maxEntries ?? 250;
    this.ttlMs = options.ttlMs ?? 1000 * 60 * 60 * 12; // 12 hours
    this.storagePrefix = options.storagePrefix ?? null;
  }

  public get(key: string, nowMs = Date.now()): T | null {
    const memHit = this.memory.get(key);
    if (memHit) {
      if (memHit.expiresAtMs > nowMs) {
        // Refresh LRU order
        this.memory.delete(key);
        this.memory.set(key, memHit);
        return memHit.value;
      }
      this.memory.delete(key);
    }

    if (this.storagePrefix && typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem(`${this.storagePrefix}:${key}`);
        if (raw) {
          const parsed = JSON.parse(raw) as CacheEntry<T>;
          if (parsed && typeof parsed.expiresAtMs === 'number' && parsed.expiresAtMs > nowMs) {
            this.memory.set(key, parsed);
            return parsed.value;
          }
          window.localStorage.removeItem(`${this.storagePrefix}:${key}`);
        }
      } catch {
        // Ignore storage read errors
      }
    }

    return null;
  }

  public set(key: string, value: T, ttlOverrideMs?: number, nowMs = Date.now()): void {
    const entry: CacheEntry<T> = {
      value,
      cachedAtMs: nowMs,
      expiresAtMs: nowMs + (ttlOverrideMs ?? this.ttlMs),
    };

    if (this.memory.has(key)) {
      this.memory.delete(key);
    }
    this.memory.set(key, entry);

    while (this.memory.size > this.maxEntries) {
      const oldestKey = this.memory.keys().next().value;
      if (!oldestKey) break;
      this.memory.delete(oldestKey);
    }

    if (this.storagePrefix && typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(`${this.storagePrefix}:${key}`, JSON.stringify(entry));
      } catch {
        // Quota exceeded; keep memory cache safely
      }
    }
  }

  public async getOrFetch(
    key: string,
    fetcher: () => Promise<T>,
    ttlOverrideMs?: number
  ): Promise<T> {
    const cached = this.get(key);
    if (cached !== null) return cached;

    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const promise = fetcher()
      .then((result) => {
        this.set(key, result, ttlOverrideMs);
        return result;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }

  public clear(): void {
    this.memory.clear();
    this.inFlight.clear();
    if (this.storagePrefix && typeof window !== 'undefined' && window.localStorage) {
      try {
        const prefix = `${this.storagePrefix}:`;
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (k && k.startsWith(prefix)) keysToRemove.push(k);
        }
        keysToRemove.forEach((k) => window.localStorage.removeItem(k));
      } catch {
        // Ignore
      }
    }
  }

  public size(): number {
    return this.memory.size;
  }
}
