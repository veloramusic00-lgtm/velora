import { getOptionalSupabaseClient } from '../../../lib/supabase';
import { createMusicError } from '../../errors/musicErrors';
import { MetadataCache } from '../cache/MetadataCache';
import type {
  MetadataFieldProvenance,
  NormalizedRecordingMetadata,
  NormalizedReleaseInfo,
} from '../types/metadata.types';
import {
  extractEditionTag,
  normalizeReleaseDate,
  normalizeUnicodeText,
  splitArtistCredits,
} from '../utils/metadataNormalizer';
import { isValidMbid } from '../utils/metadataValidator';
import { RateLimitedScheduler } from './RateLimitedScheduler';

interface TheAudioDBArtistRaw {
  idArtist?: string;
  strArtist?: string;
  strArtistAlternate?: string;
  strCountry?: string;
  strCountryCode?: string;
  strGenre?: string;
  strStyle?: string;
  strBiographyEN?: string;
  strArtistThumb?: string;
  intFormedYear?: string;
  strMusicBrainzID?: string;
  strLastFMChart?: string;
  strWebsite?: string;
  strFacebook?: string;
  strTwitter?: string;
}

interface TheAudioDBAlbumRaw {
  idAlbum?: string;
  idArtist?: string;
  strAlbum?: string;
  strArtist?: string;
  intYearReleased?: string;
  strGenre?: string;
  strStyle?: string;
  strLabel?: string;
  strReleaseFormat?: string;
  strDescriptionEN?: string;
  strAlbumThumb?: string;
  strAlbumThumbHQ?: string;
  strMusicBrainzAlbumID?: string;
  strMusicBrainzAlbumGroupID?: string;
  intScore?: string;
}

interface TheAudioDBTrackRaw {
  idTrack?: string;
  idAlbum?: string;
  idArtist?: string;
  strTrack?: string;
  strAlbum?: string;
  strArtist?: string;
  strGenre?: string;
  strStyle?: string;
  intDuration?: string;
  intTrackNumber?: string;
  strDescriptionEN?: string;
  strTrackThumb?: string;
  strMusicBrainzTrackID?: string;
  strMusicBrainzAlbumID?: string;
  strMusicBrainzArtistID?: string;
}

export interface NormalizedTheAudioDBArtist {
  theAudioDbArtistId: string;
  musicBrainzArtistId?: string | null;
  name: string;
  country?: string | null;
  countryCode?: string | null;
  genre?: string | null;
  style?: string | null;
  biography?: string | null;
  formedYear?: number | null;
  imageUrl?: string | null;
  website?: string | null;
  facebook?: string | null;
  twitter?: string | null;
  externalIds: Record<string, string>;
  provider: 'theaudiodb';
  retrievedAtIso: string;
  provenance: Record<string, MetadataFieldProvenance>;
}

export interface NormalizedTheAudioDBAlbum extends NormalizedReleaseInfo {
  theAudioDbAlbumId: string;
  musicBrainzReleaseId?: string | null;
  musicBrainzReleaseGroupId?: string | null;
  artworkUrl?: string | null;
  description?: string | null;
  genres: string[];
  provider: 'theaudiodb';
  retrievedAtIso: string;
}

export interface TheAudioDBProviderConfig {
  fetchFn?: typeof fetch;
  minIntervalMs?: number;
  cacheTtlMs?: number;
  timeoutMs?: number;
  maxRetries?: number;
  backoffBaseMs?: number;
}

export class TheAudioDBProvider {
  private readonly fetchFn: typeof fetch | null;
  private readonly usesCustomFetch: boolean;
  private readonly scheduler: RateLimitedScheduler;
  private readonly artistCache: MetadataCache<NormalizedTheAudioDBArtist[]>;
  private readonly artistLookupCache: MetadataCache<NormalizedTheAudioDBArtist>;
  private readonly albumCache: MetadataCache<NormalizedTheAudioDBAlbum[]>;
  private readonly albumLookupCache: MetadataCache<NormalizedTheAudioDBAlbum>;
  private readonly trackCache: MetadataCache<NormalizedRecordingMetadata[]>;
  private readonly trackLookupCache: MetadataCache<NormalizedRecordingMetadata>;

  constructor(config: TheAudioDBProviderConfig = {}) {
    this.fetchFn = config.fetchFn ?? null;
    this.usesCustomFetch = Boolean(config.fetchFn);
    this.scheduler = new RateLimitedScheduler({
      providerName: 'TheAudioDB',
      minIntervalMs: config.minIntervalMs ?? 1000,
      backoffBaseMs: config.backoffBaseMs ?? 800,
      timeoutMs: config.timeoutMs ?? 9000,
      maxRetries: config.maxRetries ?? 2,
    });
    const ttl = config.cacheTtlMs ?? 1000 * 60 * 60 * 12;
    this.artistCache = new MetadataCache({ storagePrefix: 'velora_tadb_artist_search_v1', ttlMs: ttl });
    this.artistLookupCache = new MetadataCache({ storagePrefix: 'velora_tadb_artist_v1', ttlMs: ttl });
    this.albumCache = new MetadataCache({ storagePrefix: 'velora_tadb_album_search_v1', ttlMs: ttl });
    this.albumLookupCache = new MetadataCache({ storagePrefix: 'velora_tadb_album_v1', ttlMs: ttl });
    this.trackCache = new MetadataCache({ storagePrefix: 'velora_tadb_track_search_v1', ttlMs: ttl });
    this.trackLookupCache = new MetadataCache({ storagePrefix: 'velora_tadb_track_v1', ttlMs: ttl });
  }

  public async searchArtists(
    queryText: string,
    limit = 10,
    signal?: AbortSignal
  ): Promise<NormalizedTheAudioDBArtist[]> {
    const query = queryText.trim();
    if (!query) return [];
    const safeLimit = Math.max(1, Math.min(25, limit));
    return this.artistCache.getOrFetch(`search:${safeLimit}:${query.toLowerCase()}`, async () => {
      const payload = await this.requestJson<{ artists?: TheAudioDBArtistRaw[] | null }>(
        'search_artist',
        { artist: query },
        signal
      );
      return (payload.artists ?? []).slice(0, safeLimit).map((artist) => this.normalizeArtist(artist));
    });
  }

  public async lookupArtist(id: string, signal?: AbortSignal): Promise<NormalizedTheAudioDBArtist> {
    const cleanId = this.validateNumericId(id, 'artist');
    return this.lookupArtistFromEndpoint('artist_lookup', { id: cleanId }, `id:${cleanId}`, signal);
  }

  public async lookupArtistByMbid(mbid: string, signal?: AbortSignal): Promise<NormalizedTheAudioDBArtist> {
    if (!isValidMbid(mbid)) throw this.notFound('Invalid MusicBrainz artist ID.');
    const clean = mbid.trim();
    return this.lookupArtistFromEndpoint('artist_mbid_lookup', { mbid: clean }, `mbid:${clean}`, signal);
  }

  public async searchAlbums(
    artist: string,
    album?: string,
    limit = 10,
    signal?: AbortSignal
  ): Promise<NormalizedTheAudioDBAlbum[]> {
    const cleanArtist = artist.trim();
    const cleanAlbum = album?.trim() ?? '';
    if (!cleanArtist && !cleanAlbum) return [];
    const safeLimit = Math.max(1, Math.min(25, limit));
    const key = `search:${safeLimit}:${cleanArtist.toLowerCase()}:${cleanAlbum.toLowerCase()}`;
    return this.albumCache.getOrFetch(key, async () => {
      const payload = await this.requestJson<{ album?: TheAudioDBAlbumRaw[] | null }>(
        'search_album',
        { artist: cleanArtist, album: cleanAlbum },
        signal
      );
      return (payload.album ?? []).slice(0, safeLimit).map((item) => this.normalizeAlbum(item));
    });
  }

  public async lookupAlbum(id: string, signal?: AbortSignal): Promise<NormalizedTheAudioDBAlbum> {
    const cleanId = this.validateNumericId(id, 'album');
    return this.lookupAlbumFromEndpoint('album_lookup', { id: cleanId }, `id:${cleanId}`, signal);
  }

  public async lookupAlbumByMbid(mbid: string, signal?: AbortSignal): Promise<NormalizedTheAudioDBAlbum> {
    if (!isValidMbid(mbid)) throw this.notFound('Invalid MusicBrainz release or release-group ID.');
    const clean = mbid.trim();
    return this.lookupAlbumFromEndpoint('album_mbid_lookup', { mbid: clean }, `mbid:${clean}`, signal);
  }

  public async searchTracks(
    artist: string,
    track: string,
    limit = 10,
    signal?: AbortSignal
  ): Promise<NormalizedRecordingMetadata[]> {
    const cleanArtist = artist.trim();
    const cleanTrack = track.trim();
    if (!cleanArtist || !cleanTrack) return [];
    const safeLimit = Math.max(1, Math.min(25, limit));
    const key = `search:${safeLimit}:${cleanArtist.toLowerCase()}:${cleanTrack.toLowerCase()}`;
    return this.trackCache.getOrFetch(key, async () => {
      const payload = await this.requestJson<{ track?: TheAudioDBTrackRaw[] | null }>(
        'search_track',
        { artist: cleanArtist, track: cleanTrack },
        signal
      );
      return (payload.track ?? []).slice(0, safeLimit).map((item) => this.normalizeTrack(item));
    });
  }

  public async lookupTrack(id: string, signal?: AbortSignal): Promise<NormalizedRecordingMetadata> {
    const cleanId = this.validateNumericId(id, 'track');
    return this.lookupTrackFromEndpoint('track_lookup', { id: cleanId }, `id:${cleanId}`, signal);
  }

  public async lookupTracksByAlbumId(
    albumId: string,
    signal?: AbortSignal
  ): Promise<NormalizedRecordingMetadata[]> {
    const cleanId = this.validateNumericId(albumId, 'album');
    return this.trackCache.getOrFetch(`album:${cleanId}`, async () => {
      const payload = await this.requestJson<{ track?: TheAudioDBTrackRaw[] | null }>(
        'tracks_by_album_lookup',
        { album_id: cleanId },
        signal
      );
      return (payload.track ?? []).map((item) => this.normalizeTrack(item));
    });
  }

  public async lookupTrackByMbid(mbid: string, signal?: AbortSignal): Promise<NormalizedRecordingMetadata> {
    if (!isValidMbid(mbid)) throw this.notFound('Invalid MusicBrainz recording ID.');
    const clean = mbid.trim();
    return this.trackLookupCache.getOrFetch(`mbid:${clean}`, async () => {
      const payload = await this.requestJson<{ track?: TheAudioDBTrackRaw[] | null }>(
        'track_mbid_lookup',
        { mbid: clean },
        signal
      );
      const item = payload.track?.[0];
      if (!item) throw this.notFound(`No TheAudioDB track found for MusicBrainz ID ${clean}.`);
      return this.normalizeTrack(item);
    });
  }

  public normalizeArtist(raw: TheAudioDBArtistRaw): NormalizedTheAudioDBArtist {
    const now = new Date().toISOString();
    const id = String(raw.idArtist ?? '').trim();
    if (!id) throw this.notFound('TheAudioDB returned an artist without an ID.');
    const mbid = raw.strMusicBrainzID?.trim() || null;
    const name = normalizeUnicodeText(raw.strArtist ?? 'Unknown Artist');
    const externalIds: Record<string, string> = { theaudiodb_artist_id: id };
    if (mbid && isValidMbid(mbid)) externalIds.musicbrainz_artist_id = mbid;
    const provenance: Record<string, MetadataFieldProvenance> = {
      name: this.provenance('name', raw.strArtist, name, now, id ? 0.9 : 0.65),
    };
    return {
      theAudioDbArtistId: id,
      musicBrainzArtistId: mbid,
      name,
      country: raw.strCountry ? normalizeUnicodeText(raw.strCountry) : null,
      countryCode: raw.strCountryCode?.trim() || null,
      genre: raw.strGenre ? normalizeUnicodeText(raw.strGenre) : null,
      style: raw.strStyle ? normalizeUnicodeText(raw.strStyle) : null,
      biography: raw.strBiographyEN ? normalizeUnicodeText(raw.strBiographyEN) : null,
      formedYear: this.parsePositiveInt(raw.intFormedYear),
      imageUrl: raw.strArtistThumb?.trim() || null,
      website: raw.strWebsite?.trim() || null,
      facebook: raw.strFacebook?.trim() || null,
      twitter: raw.strTwitter?.trim() || null,
      externalIds,
      provider: 'theaudiodb',
      retrievedAtIso: now,
      provenance,
    };
  }

  public normalizeAlbum(raw: TheAudioDBAlbumRaw): NormalizedTheAudioDBAlbum {
    const now = new Date().toISOString();
    const id = String(raw.idAlbum ?? '').trim();
    if (!id) throw this.notFound('TheAudioDB returned an album without an ID.');
    const mbRelease = raw.strMusicBrainzAlbumID?.trim() || undefined;
    const mbGroup = raw.strMusicBrainzAlbumGroupID?.trim() || undefined;
    const title = normalizeUnicodeText(raw.strAlbum ?? 'Untitled Album');
    const artistName = normalizeUnicodeText(raw.strArtist ?? 'Unknown Artist');
    const externalIds: Record<string, string> = { theaudiodb_album_id: id };
    if (mbRelease && isValidMbid(mbRelease)) externalIds.musicbrainz_release_id = mbRelease;
    if (mbGroup && isValidMbid(mbGroup)) externalIds.musicbrainz_release_group_id = mbGroup;
    const genres = raw.strGenre ? [normalizeUnicodeText(raw.strGenre)] : [];
    return {
      mbid: mbRelease,
      releaseGroupMbid: mbGroup,
      theAudioDbAlbumId: id,
      externalIds,
      title,
      artistName,
      releaseDate: normalizeReleaseDate(raw.intYearReleased),
      label: raw.strLabel ? normalizeUnicodeText(raw.strLabel) : null,
      albumType: this.mapAlbumType(raw.strReleaseFormat),
      artworkUrl: raw.strAlbumThumbHQ?.trim() || raw.strAlbumThumb?.trim() || null,
      description: raw.strDescriptionEN ? normalizeUnicodeText(raw.strDescriptionEN) : null,
      genres,
      provider: 'theaudiodb',
      retrievedAtIso: now,
      provenance: {
        title: this.provenance('title', raw.strAlbum, title, now, 0.9),
        artistName: this.provenance('artistName', raw.strArtist, artistName, now, 0.9),
      },
    };
  }

  public normalizeTrack(raw: TheAudioDBTrackRaw): NormalizedRecordingMetadata {
    const now = new Date().toISOString();
    const id = String(raw.idTrack ?? '').trim();
    if (!id) throw this.notFound('TheAudioDB returned a track without an ID.');
    const title = normalizeUnicodeText(raw.strTrack ?? 'Untitled Track');
    const artistName = normalizeUnicodeText(raw.strArtist ?? 'Unknown Artist');
    const { primaryArtist, featuredArtists } = splitArtistCredits(artistName);
    const mbid = raw.strMusicBrainzTrackID?.trim();
    const mbAlbum = raw.strMusicBrainzAlbumID?.trim();
    const mbArtist = raw.strMusicBrainzArtistID?.trim();
    const externalIds: Record<string, string> = { theaudiodb_track_id: id };
    if (id) externalIds.theaudiodb_track_id = id;
    if (raw.idAlbum) externalIds.theaudiodb_album_id = String(raw.idAlbum);
    if (raw.idArtist) externalIds.theaudiodb_artist_id = String(raw.idArtist);
    if (mbid && isValidMbid(mbid)) externalIds.musicbrainz_recording_id = mbid;
    if (mbAlbum && isValidMbid(mbAlbum)) externalIds.musicbrainz_release_id = mbAlbum;
    if (mbArtist && isValidMbid(mbArtist)) externalIds.musicbrainz_artist_id = mbArtist;
    const duration = this.normalizeDuration(raw.intDuration);
    const albumTitle = raw.strAlbum ? normalizeUnicodeText(raw.strAlbum) : null;
    const album: NormalizedReleaseInfo | null =
      raw.idAlbum || mbAlbum
        ? {
            mbid: mbAlbum && isValidMbid(mbAlbum) ? mbAlbum : undefined,
            theAudioDbAlbumId: raw.idAlbum ? String(raw.idAlbum) : undefined,
            externalIds: {
              ...(raw.idAlbum ? { theaudiodb_album_id: String(raw.idAlbum) } : {}),
              ...(mbAlbum && isValidMbid(mbAlbum) ? { musicbrainz_release_id: mbAlbum } : {}),
            },
            title: albumTitle ?? 'Untitled Album',
            artistName,
            trackNumber: this.parsePositiveInt(raw.intTrackNumber),
          }
        : null;
    const genres = raw.strGenre ? [normalizeUnicodeText(raw.strGenre)] : [];
    return {
      mbid: mbid && isValidMbid(mbid) ? mbid : undefined,
      theAudioDbTrackId: id,
      externalIds,
      title,
      normalizedTitle: title,
      editionTag: extractEditionTag(title),
      artistName,
      primaryArtist,
      featuredArtists,
      artistCredits: [{ name: primaryArtist, role: 'primary', mbid: mbArtist && isValidMbid(mbArtist) ? mbArtist : undefined, externalIds: mbArtist ? { musicbrainz_artist_id: mbArtist } : undefined }],
      albumTitle,
      durationSec: duration,
      isrcs: [],
      primaryIsrc: null,
      genres,
      releases: album ? [album] : [],
      primaryRelease: album,
      provider: 'theaudiodb',
      retrievedAtIso: now,
      provenance: {
        title: this.provenance('title', raw.strTrack, title, now, 0.9),
        artistName: this.provenance('artistName', raw.strArtist, artistName, now, 0.9),
      },
    };
  }

  private async lookupArtistFromEndpoint(
    endpoint: 'artist_lookup' | 'artist_mbid_lookup',
    params: Record<string, string>,
    key: string,
    signal?: AbortSignal
  ): Promise<NormalizedTheAudioDBArtist> {
    return this.artistLookupCache.getOrFetch(key, async () => {
      const payload = await this.requestJson<{ artists?: TheAudioDBArtistRaw[] | null }>(
        endpoint,
        params,
        signal
      );
      const item = payload.artists?.[0];
      if (!item) throw this.notFound('No TheAudioDB artist found.');
      return this.normalizeArtist(item);
    });
  }

  private async lookupAlbumFromEndpoint(
    endpoint: 'album_lookup' | 'album_mbid_lookup',
    params: Record<string, string>,
    key: string,
    signal?: AbortSignal
  ): Promise<NormalizedTheAudioDBAlbum> {
    return this.albumLookupCache.getOrFetch(key, async () => {
      const payload = await this.requestJson<{ album?: TheAudioDBAlbumRaw[] | null }>(
        endpoint,
        params,
        signal
      );
      const item = payload.album?.[0];
      if (!item) throw this.notFound('No TheAudioDB album found.');
      return this.normalizeAlbum(item);
    });
  }

  private async lookupTrackFromEndpoint(
    endpoint: 'track_lookup',
    params: Record<string, string>,
    key: string,
    signal?: AbortSignal
  ): Promise<NormalizedRecordingMetadata> {
    return this.trackLookupCache.getOrFetch(key, async () => {
      const payload = await this.requestJson<{ track?: TheAudioDBTrackRaw[] | null }>(
        endpoint,
        params,
        signal
      );
      const item = payload.track?.[0];
      if (!item) throw this.notFound('No TheAudioDB track found.');
      return this.normalizeTrack(item);
    });
  }

  private async requestJson<T>(
    endpoint: string,
    params: Record<string, string>,
    signal?: AbortSignal
  ): Promise<T> {
    return this.scheduler.schedule(async (attemptSignal) => {
      const supabase = getOptionalSupabaseClient();
      if (!this.usesCustomFetch && supabase) {
        const { data, error } = await supabase.functions.invoke<T>('metadata-proxy', {
          body: { provider: 'theaudiodb', endpoint, params },
        });
        if (error) {
          throw createMusicError(
            'METADATA_PROVIDER_UNAVAILABLE',
            'Unable to reach TheAudioDB through the VELORA metadata proxy.',
            { provider: 'theaudiodb', retryable: true, detail: error.message }
          );
        }
        if (!data) throw this.notFound('TheAudioDB returned an empty response.');
        if (typeof data === 'object' && 'error' in data) {
          throw createMusicError(
            'METADATA_PROVIDER_UNAVAILABLE',
            String((data as { error?: unknown }).error ?? 'TheAudioDB proxy error.'),
            { provider: 'theaudiodb', retryable: false }
          );
        }
        return data;
      }

      if (!this.fetchFn) {
        throw createMusicError(
          'METADATA_PROVIDER_UNAVAILABLE',
          'TheAudioDB is not available: the server metadata proxy is unreachable.',
          { provider: 'theaudiodb', retryable: true }
        );
      }

      try {
        const response = await this.fetchFn('https://velora.invalid/metadata-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider: 'theaudiodb', endpoint, params }),
          signal: attemptSignal,
        });
        if (response.status === 429 || response.status === 503) {
          throw Object.assign(
            createMusicError(
              'METADATA_RATE_LIMITED',
              'TheAudioDB rate limit reached.',
              { provider: 'theaudiodb', retryable: true, statusCode: response.status }
            ),
            { statusCode: response.status }
          );
        }
        if (!response.ok) {
          throw createMusicError(
            'METADATA_PROVIDER_UNAVAILABLE',
            `TheAudioDB proxy returned HTTP ${response.status}.`,
            { provider: 'theaudiodb', statusCode: response.status, retryable: response.status >= 500 }
          );
        }
        return (await response.json()) as T;
      } catch (err) {
        if (attemptSignal.aborted) throw err;
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        if (err && typeof err === 'object' && 'code' in err) throw err;
        throw createMusicError(
          'METADATA_PROVIDER_UNAVAILABLE',
          'Unable to reach TheAudioDB metadata proxy.',
          { provider: 'theaudiodb', retryable: true }
        );
      }
    }, signal);
  }

  private validateNumericId(id: string, entity: string): string {
    const clean = id.trim();
    if (!/^\d{1,20}$/.test(clean)) {
      throw this.notFound(`Invalid TheAudioDB ${entity} ID.`);
    }
    return clean;
  }

  private parsePositiveInt(raw?: string): number | null {
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  }

  private normalizeDuration(raw?: string): number | null {
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) return null;
    const seconds = value >= 86400 ? Math.round(value / 1000) : Math.round(value);
    return seconds > 0 && seconds < 86400 ? seconds : null;
  }

  private mapAlbumType(raw?: string): NormalizedReleaseInfo['albumType'] {
    const value = raw?.trim().toLowerCase();
    if (value === 'single') return 'Single';
    if (value === 'ep') return 'EP';
    if (value?.includes('live')) return 'Live';
    if (value?.includes('compilation')) return 'Compilation';
    return 'Album';
  }

  private provenance(
    field: string,
    originalValue: unknown,
    normalizedValue: string,
    retrievedAtIso: string,
    confidence: number
  ): MetadataFieldProvenance {
    return {
      field,
      provider: 'theaudiodb',
      retrievedAtIso,
      originalValue: typeof originalValue === 'string' ? originalValue : null,
      normalizedValue,
      verificationStatus: confidence >= 0.85 ? 'probable' : 'needs_review',
      confidence,
    };
  }

  private notFound(message: string): ReturnType<typeof createMusicError> {
    return createMusicError('METADATA_NOT_FOUND', message, { provider: 'theaudiodb' });
  }
}

export const theAudioDBProvider = new TheAudioDBProvider();
