import { MetadataCache } from '../../metadata/cache/MetadataCache';
import type { ResolvedArtworkRecord } from '../types/artwork.types';

export class ArtworkCache {
  private readonly cache: MetadataCache<ResolvedArtworkRecord>;

  constructor(options: { maxEntries?: number; ttlMs?: number; storagePrefix?: string | null } = {}) {
    this.cache = new MetadataCache<ResolvedArtworkRecord>({
      maxEntries: options.maxEntries ?? 300,
      ttlMs: options.ttlMs ?? 1000 * 60 * 60 * 24,
      storagePrefix: options.storagePrefix ?? 'velora_caa_art_v1',
    });
  }

  public get(key: string): ResolvedArtworkRecord | null {
    return this.cache.get(key);
  }

  public set(key: string, record: ResolvedArtworkRecord): void {
    this.cache.set(key, record);
  }

  public getOrFetch(
    key: string,
    fetcher: () => Promise<ResolvedArtworkRecord>
  ): Promise<ResolvedArtworkRecord> {
    return this.cache.getOrFetch(key, fetcher);
  }

  public clear(): void {
    this.cache.clear();
  }

  public size(): number {
    return this.cache.size();
  }
}

export const artworkCache = new ArtworkCache();
