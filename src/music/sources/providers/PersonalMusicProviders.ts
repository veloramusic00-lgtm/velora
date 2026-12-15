import { getOptionalSupabaseClient } from '../../../lib/supabase';
import { createMusicError } from '../../errors/musicErrors';
import type { Track } from '../../../types/velora';
import type { AudioProvider, AudioProviderId, AudioSourceCandidate } from '../types/source.types';

interface PersonalProviderOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

export abstract class PersonalMusicProvider implements AudioProvider {
  public abstract readonly id: AudioProviderId;
  public abstract readonly displayName: string;
  public readonly capabilities = {
    metadataSearch: true,
    catalogueSearch: true,
    previewPlayback: false,
    fullPlayback: true,
    authorizedDownloads: false,
    losslessAvailability: true,
    hiResAvailability: true,
    albumLookup: true,
    artistLookup: true,
    artwork: true,
    lyrics: false,
    accountAuthentication: true,
  } as const;
  protected readonly fetchFn?: typeof fetch;
  protected readonly timeoutMs: number;
  protected abstract readonly proxyProvider: 'navidrome' | 'subsonic';

  constructor(options: PersonalProviderOptions = {}) {
    this.fetchFn = options.fetchFn;
    this.timeoutMs = options.timeoutMs ?? 12_000;
  }

  public isConfigured(): boolean {
    return Boolean(this.fetchFn || getOptionalSupabaseClient());
  }

  public getConfigurationNotice(): string | null {
    return `${this.displayName} requires server-side URL, username and password secrets.`;
  }

  protected async request(query: string, limit: number, signal?: AbortSignal): Promise<unknown> {
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    if (!this.isConfigured()) throw createMusicError('AUDIO_SOURCE_UNAUTHORIZED', this.getConfigurationNotice()!, { provider: this.id });
    if (this.fetchFn) {
      const response = await this.fetchFn('/functions/v1/metadata-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: this.proxyProvider, params: { query, limit: String(limit) } }),
        signal: combined,
      });
      if (response.status === 501) throw createMusicError('AUDIO_SOURCE_UNAUTHORIZED', this.getConfigurationNotice()!, { provider: this.id, statusCode: 501 });
      if (!response.ok) throw createMusicError('AUDIO_SOURCE_UNAVAILABLE', `${this.displayName} returned HTTP ${response.status}.`, { provider: this.id, statusCode: response.status, retryable: response.status >= 500 });
      return response.json();
    }
    const client = getOptionalSupabaseClient();
    if (!client) throw createMusicError('AUDIO_SOURCE_UNAUTHORIZED', this.getConfigurationNotice()!, { provider: this.id });
    const { data, error } = await client.functions.invoke('metadata-proxy', {
      body: { provider: this.proxyProvider, params: { query, limit: String(limit) } },
      signal: combined,
    });
    if (error) throw createMusicError('AUDIO_SOURCE_UNAVAILABLE', `Unable to reach ${this.displayName}.`, { provider: this.id, retryable: true, detail: error.message });
    return data;
  }

  public async search(query: string, limit = 6, signal?: AbortSignal): Promise<AudioSourceCandidate[]> {
    const payload = await this.request(query, Math.min(25, Math.max(1, limit)), signal);
    const root = record(payload) ? payload['subsonic-response'] : payload;
    const search = record(root) ? root.searchResult3 : record(root) ? root['searchResult3'] : null;
    const songs = record(search) && Array.isArray(search.song) ? search.song : [];
    const client = getOptionalSupabaseClient();
    const supabaseUrl = client ? (import.meta.env.VITE_SUPABASE_URL as string | undefined) : undefined;
    return songs.flatMap((row) => {
      if (!record(row) || !text(row.id)) return [];
      const id = text(row.id);
      const streamUrl = supabaseUrl
        ? `${supabaseUrl.replace(/\/$/, '')}/functions/v1/personal-music-proxy?provider=${this.proxyProvider}&id=${encodeURIComponent(id)}`
        : `/functions/v1/personal-music-proxy?provider=${this.proxyProvider}&id=${encodeURIComponent(id)}`;
      const suffix = text(row.suffix).toLowerCase();
      const lossless = ['flac', 'wav', 'alac', 'ape'].includes(suffix);
      return [{
        id: `${this.proxyProvider}:${id}`,
        trackId: `${this.proxyProvider}-${id}`,
        providerId: this.id,
        providerLabel: this.displayName,
        sourceType: 'remote-url' as const,
        streamUrl,
        requiresCors: true,
        mimeType: suffix === 'mp3' ? 'audio/mpeg' : undefined,
        title: text(row.title, 'Untitled Track'),
        artistName: text(row.artist, 'Unknown Artist'),
        albumTitle: text(row.album) || null,
        durationSec: typeof row.duration === 'number' ? row.duration : null,
        artworkUrl: null,
        quality: {
          format: suffix ? suffix.toUpperCase() : 'Unknown',
          codec: suffix ? suffix.toUpperCase() : 'Unknown',
          container: suffix ? suffix.toUpperCase() : 'Unknown',
          isLossless: lossless,
          sourceType: 'remote-url',
          verifiedBySignature: false,
          seekable: true,
          bitRateKbps: typeof row.bitRate === 'number' ? row.bitRate : null,
        },
        license: {
          ownershipClass: 'licensed-stream',
          licenseName: 'Personal server content; rights are controlled by the server owner',
          downloadEligible: false,
          offlinePermitted: false,
        },
        available: true,
      }];
    });
  }

  public async resolveForTrack(track: Track, signal?: AbortSignal): Promise<AudioSourceCandidate | null> {
    const id = track.externalIdentifier ?? (track.id.startsWith(`${this.proxyProvider}-`) ? track.id.slice(this.proxyProvider.length + 1) : '');
    if (!id) return null;
    const results = await this.search(`${track.title} ${track.artistName}`, 10, signal);
    return results.find((candidate) => candidate.trackId === `${this.proxyProvider}-${id}`) ?? null;
  }
}

export class NavidromeProvider extends PersonalMusicProvider {
  public readonly id = 'navidrome' as const;
  public readonly displayName = 'Navidrome Server';
  protected readonly proxyProvider = 'navidrome' as const;
}

export class SubsonicProvider extends PersonalMusicProvider {
  public readonly id = 'subsonic' as const;
  public readonly displayName = 'Subsonic Compatible Server';
  protected readonly proxyProvider = 'subsonic' as const;
}

export const navidromeProvider = new NavidromeProvider();
export const subsonicProvider = new SubsonicProvider();
