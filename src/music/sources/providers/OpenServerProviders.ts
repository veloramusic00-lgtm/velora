import { getOptionalSupabaseClient } from '../../../lib/supabase';
import { createMusicError } from '../../errors/musicErrors';
import type { Track } from '../../../types/velora';
import type { AudioProvider, AudioProviderId, AudioSourceCandidate } from '../types/source.types';

interface ServerOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

function rec(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

export abstract class OpenServerProvider implements AudioProvider {
  public abstract readonly id: AudioProviderId;
  public abstract readonly displayName: string;
  public readonly capabilities = {
    metadataSearch: true,
    catalogueSearch: true,
    previewPlayback: false,
    fullPlayback: false,
    authorizedDownloads: false,
    losslessAvailability: false,
    hiResAvailability: false,
    albumLookup: true,
    artistLookup: true,
    playlistLookup: true,
    artwork: true,
    lyrics: false,
    accountAuthentication: true,
  } as const;
  protected readonly fetchFn?: typeof fetch;
  protected readonly timeoutMs: number;
  protected abstract readonly proxyProvider: 'ampache' | 'funkwhale' | 'mopidy';

  private serverConfigured = false;

  constructor(options: ServerOptions = {}) {
    this.fetchFn = options.fetchFn;
    this.timeoutMs = options.timeoutMs ?? 12_000;
  }

  public setServerConfigured(configured: boolean): void {
    this.serverConfigured = configured;
  }

  public isConfigured(): boolean {
    if (this.fetchFn) return true;
    return Boolean(getOptionalSupabaseClient() && this.serverConfigured);
  }

  public getConfigurationNotice(): string | null {
    return `${this.displayName} requires server-side credentials or URL configuration.`;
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

  protected unavailableCandidate(id: string, title: string, artist: string, payloadArtist?: unknown): AudioSourceCandidate {
    const artwork = rec(payloadArtist) ? text(payloadArtist['picture']) || text(payloadArtist['image']) : null;
    return {
      id: `${this.proxyProvider}:${id}`,
      trackId: `${this.proxyProvider}-${id}`,
      providerId: this.id,
      providerLabel: this.displayName,
      sourceType: 'remote-url',
      streamUrl: null,
      requiresCors: true,
      title,
      artistName: artist,
      artworkUrl: artwork || null,
      available: false,
      unavailableReason: 'This provider exposes catalogue metadata only; playback must use an explicitly authorized server stream.',
      license: {
        ownershipClass: 'licensed-stream',
        licenseName: 'Personal/open server catalogue; playback rights require server authorization',
        downloadEligible: false,
      },
    };
  }

  public abstract search(query: string, limit?: number, signal?: AbortSignal): Promise<AudioSourceCandidate[]>;
  public async resolveForTrack(_track: Track, _signal?: AbortSignal): Promise<AudioSourceCandidate | null> {
    return null;
  }
}

export class AmpacheProvider extends OpenServerProvider {
  public readonly id = 'ampache' as const;
  public readonly displayName = 'Ampache Server';
  protected readonly proxyProvider = 'ampache' as const;

  public async search(query: string, limit = 6, signal?: AbortSignal): Promise<AudioSourceCandidate[]> {
    const payload = await this.request(query, limit, signal);
    const rows = Array.isArray(payload)
      ? payload
      : rec(payload) && Array.isArray(payload.songs)
        ? payload.songs
        : rec(payload) && Array.isArray(payload.results)
          ? payload.results
          : [];
    return rows.flatMap((row) => {
      if (!rec(row)) return [];
      const id = text(row.id);
      if (!id) return [];
      return [this.unavailableCandidate(id, text(row.title, 'Untitled Track'), text(row.artist, 'Unknown Artist'), row.art)];
    });
  }
}

export class FunkwhaleProvider extends OpenServerProvider {
  public readonly id = 'funkwhale' as const;
  public readonly displayName = 'Funkwhale Server';
  protected readonly proxyProvider = 'funkwhale' as const;

  public async search(query: string, limit = 6, signal?: AbortSignal): Promise<AudioSourceCandidate[]> {
    const payload = await this.request(query, limit, signal);
    const rows = rec(payload) && Array.isArray(payload.results) ? payload.results : [];
    return rows.flatMap((row) => {
      if (!rec(row)) return [];
      const id = text(row.id);
      if (!id) return [];
      const artist = rec(row.artist) ? text(row.artist.name) : text(row.artist_name, 'Unknown Artist');
      return [this.unavailableCandidate(id, text(row.title, 'Untitled Track'), artist || 'Unknown Artist', row)];
    });
  }
}

export class MopidyProvider extends OpenServerProvider {
  public readonly id = 'mopidy' as const;
  public readonly displayName = 'Mopidy JSON-RPC';
  protected readonly proxyProvider = 'mopidy' as const;

  public async search(query: string, limit = 6, signal?: AbortSignal): Promise<AudioSourceCandidate[]> {
    const payload = await this.request(query, limit, signal);
    const result = rec(payload) && Array.isArray(payload.result) ? payload.result : [];
    const tracks = result.flatMap((searchResult) =>
      rec(searchResult) && Array.isArray(searchResult.tracks) ? searchResult.tracks : []
    );
    return tracks.slice(0, limit).flatMap((row) => {
      if (!rec(row)) return [];
      const uri = text(row.uri);
      if (!uri) return [];
      const artistNames = Array.isArray(row.artists)
        ? row.artists.flatMap((artist) => rec(artist) ? [text(artist.name)] : []).filter(Boolean)
        : [];
      return [this.unavailableCandidate(uri, text(row.name, 'Untitled Track'), artistNames.join(', ') || 'Unknown Artist', row)];
    });
  }
}

export const ampacheProvider = new AmpacheProvider();
export const funkwhaleProvider = new FunkwhaleProvider();
export const mopidyProvider = new MopidyProvider();
