import type { Track } from '../../types/velora';
import { audiusAudioProvider } from '../sources/providers/AudiusAudioProvider';
import { defaultAcquisitionManager } from '../sources/services/AcquisitionManager';
import type { AudioSourceCandidate } from '../sources/types/source.types';

export interface DiscoveryFeedOutcome {
  tracks: Track[];
  candidates: AudioSourceCandidate[];
  error: string | null;
  offlineBlocked: boolean;
}

const CACHE_TTL_MS = 1000 * 60 * 5;
const DISCOVERY_CHECKPOINT_KEY = 'velora_nexus_discovery_checkpoint_v1';

interface DiscoveryCheckpoint {
  cursor: string;
  lastRunIso: string;
  genre: string;
  trackCount: number;
}

function readDiscoveryCheckpoint(): DiscoveryCheckpoint | null {
  try {
    return JSON.parse(localStorage.getItem(DISCOVERY_CHECKPOINT_KEY) ?? 'null') as DiscoveryCheckpoint | null;
  } catch {
    return null;
  }
}

function writeDiscoveryCheckpoint(checkpoint: DiscoveryCheckpoint): void {
  localStorage.setItem(DISCOVERY_CHECKPOINT_KEY, JSON.stringify(checkpoint));
}

export class OpenMusicDiscoveryService {
  private readonly cache = new Map<string, { ts: number; outcome: DiscoveryFeedOutcome }>();
  private schedulerTimer: number | null = null;

  public clearCache(): void {
    this.cache.clear();
  }

  public startBrowserScheduler(options: {
    intervalMs?: number;
    refresh: () => void | Promise<void>;
  }): () => void {
    if (this.schedulerTimer !== null) window.clearInterval(this.schedulerTimer);
    const intervalMs = Math.max(5 * 60_000, options.intervalMs ?? 30 * 60_000);
    this.schedulerTimer = window.setInterval(() => {
      if (navigator.onLine) void options.refresh();
    }, intervalMs);
    return () => {
      if (this.schedulerTimer !== null) window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    };
  }

  public getCheckpoint(): DiscoveryCheckpoint | null {
    return readDiscoveryCheckpoint();
  }

  public recordCheckpoint(params: {
    genre: string;
    trackCount: number;
  }): DiscoveryCheckpoint {
    const checkpoint: DiscoveryCheckpoint = {
      cursor: crypto.randomUUID?.() ?? `discovery-${Date.now()}`,
      lastRunIso: new Date().toISOString(),
      genre: params.genre,
      trackCount: params.trackCount,
    };
    writeDiscoveryCheckpoint(checkpoint);
    return checkpoint;
  }

  public async fetchTrendingOpenTracks(options: {
    genre?: string;
    limit?: number;
    offlineMode?: boolean;
    signal?: AbortSignal;
  } = {}): Promise<DiscoveryFeedOutcome> {
    if (options.offlineMode || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      return {
        tracks: [],
        candidates: [],
        error: 'Offline mode active — remote open-music discovery paused.',
        offlineBlocked: true,
      };
    }

    const limit = options.limit ?? 12;
    const key = `trending:${options.genre ?? 'all'}:${limit}`;
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      return cached.outcome;
    }

    try {
      const candidates = await audiusAudioProvider.getTrending(options.genre, limit, options.signal);
      const tracks = candidates.map((c) => ({
        ...defaultAcquisitionManager.candidateToPlayableTrack(c),
        isTrending: true,
        isPopular: true,
        isNewRelease: true,
      }));
      const outcome: DiscoveryFeedOutcome = {
        tracks,
        candidates,
        error: null,
        offlineBlocked: false,
      };
      if (tracks.length > 0) {
        this.cache.set(key, { ts: Date.now(), outcome });
        this.recordCheckpoint({ genre: options.genre ?? 'all', trackCount: tracks.length });
      }
      return outcome;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      return {
        tracks: [],
        candidates: [],
        error: err instanceof Error ? err.message : 'Unable to fetch open discovery tracks right now.',
        offlineBlocked: false,
      };
    }
  }

  public async fetchGenreTracks(options: {
    audiusGenre?: string;
    searchQuery: string;
    limit?: number;
    offlineMode?: boolean;
    signal?: AbortSignal;
  }): Promise<DiscoveryFeedOutcome> {
    if (options.offlineMode || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      return {
        tracks: [],
        candidates: [],
        error: 'Offline mode active — remote open-music discovery paused.',
        offlineBlocked: true,
      };
    }

    const limit = options.limit ?? 12;
    const key = `genre:${options.audiusGenre ?? options.searchQuery}:${limit}`;
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      return cached.outcome;
    }

    try {
      let candidates: AudioSourceCandidate[] = [];
      if (options.audiusGenre) {
        candidates = await audiusAudioProvider.getTrending(options.audiusGenre, limit, options.signal);
      }
      if (candidates.length === 0) {
        candidates = await audiusAudioProvider.search(options.searchQuery, limit, options.signal);
      }
      const tracks = candidates.map((c) => defaultAcquisitionManager.candidateToPlayableTrack(c));
      const outcome: DiscoveryFeedOutcome = {
        tracks,
        candidates,
        error: null,
        offlineBlocked: false,
      };
      if (tracks.length > 0) {
        this.cache.set(key, { ts: Date.now(), outcome });
        this.recordCheckpoint({
          genre: options.audiusGenre ?? options.searchQuery,
          trackCount: tracks.length,
        });
      }
      return outcome;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      return {
        tracks: [],
        candidates: [],
        error: err instanceof Error ? err.message : 'Unable to query genre tracks.',
        offlineBlocked: false,
      };
    }
  }
}

export const openMusicDiscoveryService = new OpenMusicDiscoveryService();
