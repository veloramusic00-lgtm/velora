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

export class OpenMusicDiscoveryService {
  private readonly cache = new Map<string, { ts: number; outcome: DiscoveryFeedOutcome }>();

  public clearCache(): void {
    this.cache.clear();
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
