import { getOptionalSupabaseClient } from '../../../lib/supabase';
import { createMusicError } from '../../errors/musicErrors';
import type { Track } from '../../../types/velora';
import type { AudioProvider, AudioProviderId, AudioSourceCandidate } from '../types/source.types';

interface PersonalProviderOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  hasActiveConnection?: boolean;
}

interface ProxySongRow {
  id: string;
  title: string;
  artist: string;
  album: string | null;
  duration: number | null;
  suffix: string | null;
  bitRate: number | null;
  connectionId?: string;
  streamUrl: string;
  expiresAtMs?: number;
}

export interface PersonalServerConnectionSummary {
  id: string;
  provider: 'navidrome' | 'subsonic';
  label: string;
  status: string;
  updatedAt: string;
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
  private activeConnectionKnown: boolean;

  constructor(options: PersonalProviderOptions = {}) {
    this.fetchFn = options.fetchFn;
    this.timeoutMs = options.timeoutMs ?? 12_000;
    this.activeConnectionKnown = options.hasActiveConnection ?? false;
  }

  public setActiveConnectionAvailable(available: boolean): void {
    this.activeConnectionKnown = available;
  }

  public isConfigured(): boolean {
    if (this.fetchFn) return true;
    return Boolean(getOptionalSupabaseClient() && this.activeConnectionKnown);
  }

  public getConfigurationNotice(): string | null {
    return `${this.displayName} requires an authenticated per-user encrypted server connection.`;
  }

  protected async invokeProxy(
    payload: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<unknown> {
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

    if (this.fetchFn) {
      const response = await this.fetchFn('/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: combined,
      });
      if (response.status === 401 || response.status === 403 || response.status === 501) {
        throw createMusicError('AUDIO_SOURCE_UNAUTHORIZED', this.getConfigurationNotice()!, {
          provider: this.id,
          statusCode: response.status,
        });
      }
      if (response.status === 404) {
        throw createMusicError(
          'AUDIO_SOURCE_UNAVAILABLE',
          `${this.displayName} resource or connection was not found.`,
          { provider: this.id, statusCode: 404, retryable: false }
        );
      }
      if (!response.ok) {
        throw createMusicError(
          'AUDIO_SOURCE_UNAVAILABLE',
          `${this.displayName} returned HTTP ${response.status}.`,
          { provider: this.id, statusCode: response.status, retryable: response.status >= 500 }
        );
      }
      return response.json();
    }

    const client = getOptionalSupabaseClient();
    if (!client) {
      throw createMusicError('AUDIO_SOURCE_UNAUTHORIZED', this.getConfigurationNotice()!, {
        provider: this.id,
      });
    }
    const {
      data: { session },
      error: sessionError,
    } = await client.auth.getSession();
    if (sessionError || !session?.access_token) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAUTHORIZED',
        `Sign in to access your ${this.displayName} connection.`,
        { provider: this.id, statusCode: 401 }
      );
    }

    const { data, error } = await client.functions.invoke('personal-music-proxy', {
      body: payload,
      headers: { Authorization: `Bearer ${session.access_token}` },
      signal: combined,
    });
    if (error) {
      const statusCode =
        typeof error.context === 'object' &&
        error.context !== null &&
        'status' in error.context &&
        typeof error.context.status === 'number'
          ? error.context.status
          : undefined;
      if (statusCode === 401 || statusCode === 403 || statusCode === 404 || statusCode === 501) {
        throw createMusicError('AUDIO_SOURCE_UNAUTHORIZED', this.getConfigurationNotice()!, {
          provider: this.id,
          statusCode,
          detail: error.message,
        });
      }
      throw createMusicError('AUDIO_SOURCE_UNAVAILABLE', `Unable to reach ${this.displayName}.`, {
        provider: this.id,
        statusCode,
        retryable: true,
        detail: error.message,
      });
    }
    return data;
  }

  public async listConnections(signal?: AbortSignal): Promise<PersonalServerConnectionSummary[]> {
    const data = await this.invokeProxy({ action: 'list_connections' }, signal);
    const list = record(data) && Array.isArray(data.connections) ? data.connections : [];
    const matching = list.filter(
      (item): item is PersonalServerConnectionSummary =>
        record(item) && item.provider === this.proxyProvider && typeof item.id === 'string'
    );
    this.activeConnectionKnown = matching.some((c) => c.status === 'connected');
    return matching;
  }

  public async saveConnection(
    params: { serverUrl: string; username: string; password: string; label?: string },
    signal?: AbortSignal
  ): Promise<PersonalServerConnectionSummary> {
    const data = await this.invokeProxy(
      {
        action: 'save_connection',
        provider: this.proxyProvider,
        serverUrl: params.serverUrl,
        username: params.username,
        password: params.password,
        label: params.label,
      },
      signal
    );
    if (!record(data) || !record(data.connection)) {
      throw createMusicError('AUDIO_SOURCE_UNAVAILABLE', 'Unexpected response while saving connection.', {
        provider: this.id,
      });
    }
    this.activeConnectionKnown = data.connection.status === 'connected';
    return data.connection as unknown as PersonalServerConnectionSummary;
  }

  public async testConnection(
    connectionId?: string,
    signal?: AbortSignal
  ): Promise<{
    connected: boolean;
    connectionId?: string;
    serverType?: string;
    apiVersion?: string;
    serverVersion?: string | null;
    openSubsonic?: boolean;
  }> {
    const data = await this.invokeProxy(
      {
        action: 'test_connection',
        provider: this.proxyProvider,
        ...(connectionId ? { connectionId } : {}),
      },
      signal
    );
    if (!record(data)) {
      throw createMusicError('AUDIO_SOURCE_UNAVAILABLE', 'Unexpected connection test response.', {
        provider: this.id,
      });
    }
    const connected = data.connected === true;
    this.activeConnectionKnown = connected;
    return {
      connected,
      connectionId: typeof data.connectionId === 'string' ? data.connectionId : undefined,
      serverType: typeof data.serverType === 'string' ? data.serverType : undefined,
      apiVersion: typeof data.apiVersion === 'string' ? data.apiVersion : undefined,
      serverVersion: typeof data.serverVersion === 'string' ? data.serverVersion : null,
      openSubsonic: data.openSubsonic === true,
    };
  }

  public async listArtists(
    connectionId?: string,
    signal?: AbortSignal
  ): Promise<Array<{ id: string; name: string; albumCount: number }>> {
    const data = await this.invokeProxy(
      {
        action: 'list_artists',
        provider: this.proxyProvider,
        ...(connectionId ? { connectionId } : {}),
      },
      signal
    );
    return record(data) && Array.isArray(data.artists)
      ? (data.artists as Array<{ id: string; name: string; albumCount: number }>)
      : [];
  }

  public async listAlbums(
    options: {
      connectionId?: string;
      type?: 'newest' | 'alphabeticalByName' | 'alphabeticalByArtist' | 'recent' | 'random' | 'frequent';
      limit?: number;
      offset?: number;
    } = {},
    signal?: AbortSignal
  ): Promise<Array<{ id: string; title: string; artist: string; year: number | null; songCount: number }>> {
    const data = await this.invokeProxy(
      {
        action: 'list_albums',
        provider: this.proxyProvider,
        ...(options.connectionId ? { connectionId: options.connectionId } : {}),
        ...(options.type ? { type: options.type } : {}),
        ...(options.limit !== undefined ? { limit: options.limit } : {}),
        ...(options.offset !== undefined ? { offset: options.offset } : {}),
      },
      signal
    );
    return record(data) && Array.isArray(data.albums)
      ? (data.albums as Array<{ id: string; title: string; artist: string; year: number | null; songCount: number }>)
      : [];
  }

  public async deleteConnection(connectionId: string, signal?: AbortSignal): Promise<void> {
    await this.invokeProxy({ action: 'delete_connection', connectionId }, signal);
    await this.listConnections(signal).catch(() => {
      this.activeConnectionKnown = false;
    });
  }

  public async authorizeStream(
    trackId: string,
    connectionId?: string,
    signal?: AbortSignal
  ): Promise<{ streamUrl: string; expiresAtMs: number; connectionId: string }> {
    const data = await this.invokeProxy(
      {
        action: 'authorize_stream',
        provider: this.proxyProvider,
        trackId,
        ...(connectionId ? { connectionId } : {}),
      },
      signal
    );
    if (!record(data) || typeof data.streamUrl !== 'string' || typeof data.expiresAtMs !== 'number') {
      throw createMusicError('AUDIO_SOURCE_UNAUTHORIZED', 'Stream authorization did not return a signed URL.', {
        provider: this.id,
      });
    }
    return {
      streamUrl: data.streamUrl,
      expiresAtMs: data.expiresAtMs,
      connectionId: text(data.connectionId),
    };
  }

  public async search(query: string, limit = 6, signal?: AbortSignal): Promise<AudioSourceCandidate[]> {
    const boundedLimit = Math.min(25, Math.max(1, limit));
    const payload = await this.invokeProxy(
      {
        action: 'search',
        provider: this.proxyProvider,
        query,
        limit: boundedLimit,
      },
      signal
    );

    const songs: Array<ProxySongRow | Record<string, unknown>> =
      record(payload) && Array.isArray(payload.songs)
        ? payload.songs
        : (() => {
            const root = record(payload) ? payload['subsonic-response'] : payload;
            const search = record(root) ? root.searchResult3 : null;
            return record(search) && Array.isArray(search.song) ? search.song : [];
          })();

    return songs.flatMap((row) => {
      if (!record(row) || !text(row.id)) return [];
      const id = text(row.id);
      const streamUrl = text(row.streamUrl);
      if (!streamUrl) return [];
      const suffix = text(row.suffix).toLowerCase();
      const lossless = ['flac', 'wav', 'alac', 'ape'].includes(suffix);
      return [
        {
          id: `${this.proxyProvider}:${id}`,
          trackId: `${this.proxyProvider}-${id}`,
          providerId: this.id,
          providerLabel: this.displayName,
          sourceType: 'remote-url' as const,
          streamUrl,
          expiresAtMs: typeof row.expiresAtMs === 'number' ? row.expiresAtMs : null,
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
        },
      ];
    });
  }

  public async resolveForTrack(track: Track, signal?: AbortSignal): Promise<AudioSourceCandidate | null> {
    const isThisProvider =
      track.providerId === this.id || track.id.startsWith(`${this.proxyProvider}-`);
    if (!isThisProvider) return null;

    const id =
      track.externalIdentifier ??
      (track.id.startsWith(`${this.proxyProvider}-`)
        ? track.id.slice(this.proxyProvider.length + 1)
        : '');
    if (!id) return null;
    if (!this.isConfigured()) return null;

    const auth = await this.authorizeStream(id, undefined, signal);
    return {
      id: `${this.proxyProvider}:${id}`,
      trackId: `${this.proxyProvider}-${id}`,
      providerId: this.id,
      providerLabel: this.displayName,
      sourceType: 'remote-url',
      streamUrl: auth.streamUrl,
      expiresAtMs: auth.expiresAtMs,
      requiresCors: true,
      title: track.title,
      artistName: track.artistName,
      albumTitle: track.albumTitle ?? null,
      durationSec: track.durationSec,
      artworkUrl: track.artworkUrl ?? null,
      quality: track.audioProperties,
      license: {
        ownershipClass: 'licensed-stream',
        licenseName: 'Personal server content; rights are controlled by the server owner',
        downloadEligible: false,
        offlinePermitted: false,
      },
      available: true,
    };
  }

  public async refreshAuthorization(
    candidate: AudioSourceCandidate,
    signal?: AbortSignal
  ): Promise<AudioSourceCandidate> {
    const rawId = candidate.id.startsWith(`${this.proxyProvider}:`)
      ? candidate.id.slice(this.proxyProvider.length + 1)
      : candidate.trackId.replace(new RegExp(`^${this.proxyProvider}-`), '');
    if (!rawId || !this.isConfigured()) {
      return {
        ...candidate,
        available: false,
        unavailableReason: 'Personal server connection is not authorized.',
      };
    }
    const auth = await this.authorizeStream(rawId, undefined, signal);
    return {
      ...candidate,
      streamUrl: auth.streamUrl,
      expiresAtMs: auth.expiresAtMs,
      available: true,
      unavailableReason: undefined,
    };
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
