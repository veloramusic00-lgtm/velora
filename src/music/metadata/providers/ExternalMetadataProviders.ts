import { getOptionalSupabaseClient } from '../../../lib/supabase';
import { createMusicError } from '../../errors/musicErrors';
import type {
  MetadataProviderName,
  NormalizedRecordingMetadata,
  NormalizedReleaseInfo,
} from '../types/metadata.types';

interface ExternalMetadataConfig {
  fetchFn?: typeof fetch;
  endpoint?: string;
  timeoutMs?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function number(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

export abstract class ExternalMetadataProvider {
  protected readonly fetchFn?: typeof fetch;
  protected readonly endpoint: string;
  protected readonly timeoutMs: number;
  protected abstract readonly proxyProvider: 'lastfm' | 'discogs' | 'spotify' | 'youtube' | 'applemusic' | 'deezer';
  public abstract readonly providerName: MetadataProviderName;

  private credentialConfirmed = false;

  constructor(config: ExternalMetadataConfig = {}) {
    this.fetchFn = config.fetchFn;
    this.endpoint = config.endpoint ?? '/functions/v1/metadata-proxy';
    this.timeoutMs = config.timeoutMs ?? 12_000;
  }

  public setCredentialConfirmed(confirmed: boolean): void {
    this.credentialConfirmed = confirmed;
  }

  public isConfigured(): boolean {
    if (this.fetchFn) return true;
    return Boolean(getOptionalSupabaseClient() && this.credentialConfirmed);
  }

  protected async request(params: Record<string, string>, signal?: AbortSignal): Promise<unknown> {
    if (!this.isConfigured()) {
      throw createMusicError(
        'METADATA_PROVIDER_UNAVAILABLE',
        `${this.providerName} is unavailable until the VELORA Supabase metadata proxy is configured.`,
        { provider: this.providerName, retryable: false }
      );
    }
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

    if (this.fetchFn) {
      const response = await this.fetchFn(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: this.proxyProvider, params }),
        signal: combined,
      });
      if (response.status === 501) {
        throw createMusicError(
          'METADATA_PROVIDER_UNAVAILABLE',
          `${this.providerName} credentials are not configured on the metadata proxy.`,
          { provider: this.providerName, retryable: false, statusCode: 501 }
        );
      }
      if (response.status === 429) {
        throw Object.assign(
          createMusicError('METADATA_RATE_LIMITED', `${this.providerName} rate limit reached.`, {
            provider: this.providerName,
            retryable: true,
            statusCode: 429,
          }),
          { statusCode: 429 }
        );
      }
      if (!response.ok) {
        throw createMusicError(
          'METADATA_PROVIDER_UNAVAILABLE',
          `${this.providerName} returned HTTP ${response.status}.`,
          { provider: this.providerName, retryable: response.status >= 500, statusCode: response.status }
        );
      }
      return response.json();
    }

    const client = getOptionalSupabaseClient();
    if (!client) throw new Error(`${this.providerName} proxy is unavailable.`);
    const { data, error } = await client.functions.invoke('metadata-proxy', {
      body: { provider: this.proxyProvider, params },
      signal: combined,
    });
    if (error) {
      throw createMusicError(
        'METADATA_PROVIDER_UNAVAILABLE',
        `Unable to reach ${this.providerName} through the metadata proxy.`,
        { provider: this.providerName, retryable: true, detail: error.message }
      );
    }
    return data;
  }

  protected recording(
    title: string,
    artist: string,
    options: {
      id?: string;
      isrc?: string;
      durationSec?: number | null;
      albumTitle?: string | null;
      artworkUrl?: string | null;
      externalIds?: Record<string, string | number>;
    } = {}
  ): NormalizedRecordingMetadata {
    const now = new Date().toISOString();
    const release: NormalizedReleaseInfo | null = options.albumTitle
      ? {
          title: options.albumTitle,
          artistName: artist,
          artworkUrl: options.artworkUrl ?? null,
          externalIds: options.externalIds,
        }
      : null;
    return {
      mbid: undefined,
      title,
      normalizedTitle: title,
      artistName: artist,
      primaryArtist: artist,
      featuredArtists: [],
      artistCredits: [{ name: artist, role: 'primary', externalIds: options.externalIds }],
      albumTitle: options.albumTitle ?? null,
      durationSec: options.durationSec ?? null,
      isrcs: options.isrc ? [options.isrc] : [],
      primaryIsrc: options.isrc ?? null,
      genres: [],
      releases: release ? [release] : [],
      primaryRelease: release,
      externalIds: options.externalIds,
      provider: this.providerName,
      retrievedAtIso: now,
      provenance: {
        title: {
          field: 'title',
          provider: this.providerName,
          retrievedAtIso: now,
          originalValue: title,
          normalizedValue: title,
          verificationStatus: 'probable',
          confidence: 0.75,
        },
      },
    };
  }

  public abstract search(query: string, limit?: number, signal?: AbortSignal): Promise<NormalizedRecordingMetadata[]>;
}

export class LastFmProvider extends ExternalMetadataProvider {
  protected readonly proxyProvider = 'lastfm' as const;
  public readonly providerName = 'lastfm' as const;

  public async search(query: string, limit = 10, signal?: AbortSignal): Promise<NormalizedRecordingMetadata[]> {
    const payload = await this.request({ method: 'track.search', track: query.trim(), limit: String(Math.min(25, Math.max(1, limit))) }, signal);
    if (isRecord(payload) && typeof payload.error === 'number') {
      throw createMusicError(
        'METADATA_PROVIDER_UNAVAILABLE',
        text(payload.message, `Last.fm error ${payload.error}`),
        { provider: this.providerName, retryable: false }
      );
    }
    const root = isRecord(payload) ? payload.results : null;
    const matches = isRecord(root) ? root.trackmatches : null;
    const tracks = isRecord(matches) ? matches.track : [];
    const rows = Array.isArray(tracks) ? tracks : tracks ? [tracks] : [];
    return rows.flatMap((row) => {
      if (!isRecord(row)) return [];
      const artist = text(row.artist);
      if (!artist) return [];
      const durationMs = number(row.duration);
      return [this.recording(text(row.name, 'Untitled Track'), artist, {
        id: text(row.mbid) || undefined,
        durationSec: durationMs == null ? null : Math.round(durationMs / 1000),
        externalIds: text(row.mbid) ? { musicbrainz: text(row.mbid) } : undefined,
      })];
    });
  }
}

export class DiscogsProvider extends ExternalMetadataProvider {
  protected readonly proxyProvider = 'discogs' as const;
  public readonly providerName = 'discogs' as const;

  public async search(query: string, limit = 10, signal?: AbortSignal): Promise<NormalizedRecordingMetadata[]> {
    const payload = await this.request({ q: query.trim(), type: 'release', per_page: String(Math.min(100, Math.max(1, limit))) }, signal);
    const rows = isRecord(payload) && Array.isArray(payload.results) ? payload.results : [];
    return rows.flatMap((row) => {
      if (!isRecord(row)) return [];
      const titleParts = text(row.title).split(' - ');
      const artist = titleParts.length > 1 ? titleParts.shift()! : 'Unknown Artist';
      const title = titleParts.join(' - ') || text(row.title, 'Untitled Release');
      return [this.recording(title, artist, {
        id: String(row.id ?? ''),
        albumTitle: title,
        artworkUrl: text(row.cover_image) || text(row.thumb) || null,
        externalIds: number(row.id) == null ? undefined : { discogs_id: number(row.id)! },
      })];
    });
  }
}

export class SpotifyMetadataProvider extends ExternalMetadataProvider {
  protected readonly proxyProvider = 'spotify' as const;
  public readonly providerName = 'spotify' as const;

  public async search(query: string, limit = 10, signal?: AbortSignal): Promise<NormalizedRecordingMetadata[]> {
    const payload = await this.request({ q: query.trim(), type: 'track', limit: String(Math.min(50, Math.max(1, limit))) }, signal);
    const tracks = isRecord(payload) && isRecord(payload.tracks) ? payload.tracks.items : [];
    if (!Array.isArray(tracks)) return [];
    return tracks.flatMap((row) => {
      if (!isRecord(row)) return [];
      const artists = Array.isArray(row.artists) ? row.artists : [];
      const artistNames = artists.flatMap((artist) => isRecord(artist) ? [text(artist.name)] : []).filter(Boolean);
      const album = isRecord(row.album) ? row.album : null;
      const images = album && Array.isArray(album.images) ? album.images : [];
      const artwork = isRecord(images[0]) ? text(images[0].url) : '';
      const externalIds = isRecord(row.external_ids) ? row.external_ids : {};
      const isrc = text(externalIds.isrc) || undefined;
      return [this.recording(text(row.name, 'Untitled Track'), artistNames.join(', ') || 'Unknown Artist', {
        id: text(row.id),
        isrc,
        durationSec: number(row.duration_ms) == null ? null : Math.round(number(row.duration_ms)! / 1000),
        albumTitle: album ? text(album.name) || null : null,
        artworkUrl: artwork || null,
        externalIds: text(row.id) ? { spotify_track_id: text(row.id) } : undefined,
      })];
    });
  }
}

export class YouTubeDataProvider extends ExternalMetadataProvider {
  protected readonly proxyProvider = 'youtube' as const;
  public readonly providerName = 'youtube' as const;

  public async search(query: string, limit = 10, signal?: AbortSignal): Promise<NormalizedRecordingMetadata[]> {
    const payload = await this.request({ q: query.trim(), type: 'video', maxResults: String(Math.min(50, Math.max(1, limit))) }, signal);
    const rows = isRecord(payload) && Array.isArray(payload.items) ? payload.items : [];
    return rows.flatMap((row) => {
      if (!isRecord(row) || !isRecord(row.snippet)) return [];
      const snippet = row.snippet;
      const id = isRecord(row.id) ? text(row.id.videoId) : '';
      const thumbnails = isRecord(snippet.thumbnails) ? snippet.thumbnails : null;
      const thumb = thumbnails ? isRecord(thumbnails.high) ? text(thumbnails.high.url) : isRecord(thumbnails.medium) ? text(thumbnails.medium.url) : '' : '';
      return [this.recording(text(snippet.title, 'Untitled Video'), text(snippet.channelTitle, 'YouTube'), {
        id,
        albumTitle: null,
        artworkUrl: thumb || null,
        externalIds: id ? { youtube_video_id: id } : undefined,
      })];
    });
  }
}

export class AppleMusicProvider extends ExternalMetadataProvider {
  protected readonly proxyProvider = 'applemusic' as const;
  public readonly providerName = 'applemusic' as const;

  public async search(query: string, limit = 10, signal?: AbortSignal): Promise<NormalizedRecordingMetadata[]> {
    const payload = await this.request({ term: query.trim(), types: 'songs', limit: String(Math.min(25, Math.max(1, limit))) }, signal);
    const results = isRecord(payload) ? payload.results : null;
    const songs = isRecord(results) && isRecord(results.songs) ? results.songs.data : [];
    if (!Array.isArray(songs)) return [];
    return songs.flatMap((row) => {
      if (!isRecord(row) || !isRecord(row.attributes)) return [];
      const attrs = row.attributes;
      const artwork = isRecord(attrs.artwork) ? text(attrs.artwork.url).replace('{w}', '500').replace('{h}', '500') : '';
      return [this.recording(text(attrs.name, 'Untitled Track'), text(attrs.artistName, 'Unknown Artist'), {
        id: text(row.id),
        isrc: text(attrs.isrc) || undefined,
        durationSec: number(attrs.durationInMillis) == null ? null : Math.round(number(attrs.durationInMillis)! / 1000),
        albumTitle: text(attrs.albumName) || null,
        artworkUrl: artwork || null,
        externalIds: text(row.id) ? { apple_music_song_id: text(row.id) } : undefined,
      })];
    });
  }
}

export class DeezerProvider extends ExternalMetadataProvider {
  protected readonly proxyProvider = 'deezer' as const;
  public readonly providerName = 'deezer' as const;

  public override isConfigured(): boolean {
    return Boolean(this.fetchFn || getOptionalSupabaseClient());
  }

  public async search(query: string, limit = 10, signal?: AbortSignal): Promise<NormalizedRecordingMetadata[]> {
    const payload = await this.request({ q: query.trim(), limit: String(Math.min(100, Math.max(1, limit))) }, signal);
    const rows = isRecord(payload) && Array.isArray(payload.data) ? payload.data : [];
    return rows.flatMap((row) => {
      if (!isRecord(row)) return [];
      const artist = isRecord(row.artist) ? text(row.artist.name) : 'Unknown Artist';
      const album = isRecord(row.album) ? row.album : null;
      return [this.recording(text(row.title, 'Untitled Track'), artist, {
        id: String(row.id ?? ''),
        isrc: text(row.isrc) || undefined,
        durationSec: number(row.duration),
        albumTitle: album ? text(album.title) || null : null,
        artworkUrl: album ? text(album.cover_xl) || text(album.cover_medium) || null : null,
        externalIds: number(row.id) == null ? undefined : { deezer_track_id: number(row.id)! },
      })];
    });
  }
}

export const lastFmProvider = new LastFmProvider();
export const discogsProvider = new DiscogsProvider();
export const spotifyMetadataProvider = new SpotifyMetadataProvider();
export const youtubeDataProvider = new YouTubeDataProvider();
export const appleMusicProvider = new AppleMusicProvider();
export const deezerProvider = new DeezerProvider();
