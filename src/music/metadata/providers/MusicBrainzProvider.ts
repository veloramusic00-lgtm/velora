import { getOptionalSupabaseClient } from '../../../lib/supabase';
import { createMusicError } from '../../errors/musicErrors';
import { MetadataCache } from '../cache/MetadataCache';
import type {
  MetadataFieldProvenance,
  MusicBrainzSearchQuery,
  NormalizedArtistCredit,
  NormalizedRecordingMetadata,
  NormalizedReleaseInfo,
} from '../types/metadata.types';
import {
  extractEditionTag,
  normalizeReleaseDate,
  normalizeUnicodeText,
  stripEditionAndFeaturing,
} from '../utils/metadataNormalizer';
import { isValidMbid, sanitizeDurationMsToSec, validateIsrc } from '../utils/metadataValidator';
import { RateLimitedScheduler } from './RateLimitedScheduler';

interface MbArtistCreditRaw {
  name?: string;
  joinphrase?: string;
  artist?: {
    id?: string;
    name?: string;
    'sort-name'?: string;
    country?: string;
    disambiguation?: string;
  };
}

interface MbReleaseRaw {
  id?: string;
  title?: string;
  date?: string;
  country?: string;
  barcode?: string;
  disambiguation?: string;
  'artist-credit'?: MbArtistCreditRaw[];
  'release-group'?: {
    id?: string;
    'primary-type'?: string;
    'secondary-types'?: string[];
  };
  'label-info'?: Array<{
    label?: { name?: string };
  }>;
  media?: Array<{
    position?: number;
    'track-count'?: number;
    track?: Array<{
      number?: string;
      position?: number;
      title?: string;
      length?: number;
      recording?: MbRecordingRaw;
    }>;
  }>;
}

interface MbRecordingRaw {
  id?: string;
  title?: string;
  length?: number;
  disambiguation?: string;
  'artist-credit'?: MbArtistCreditRaw[];
  isrcs?: string[];
  tags?: Array<{ name?: string; count?: number }>;
  releases?: MbReleaseRaw[];
}

export interface MusicBrainzArtistDetails {
  mbid: string;
  name: string;
  sortName?: string;
  country?: string | null;
  type?: string | null;
  disambiguation?: string | null;
  genres: string[];
  releases: NormalizedReleaseInfo[];
  provider: 'musicbrainz';
  retrievedAtIso: string;
}

export interface MusicBrainzProviderConfig {
  baseUrl?: string;
  fetchFn?: typeof fetch;
  minIntervalMs?: number;
  backoffBaseMs?: number;
  cacheTtlMs?: number;
}

function escapeLuceneTerm(term: string): string {
  return term.replace(/([+\-&|!(){}[\]^"~*?:\\/])/g, '\\$1').trim();
}

function mapReleaseType(
  primaryType?: string,
  secondaryTypes?: string[]
): NormalizedReleaseInfo['albumType'] {
  const sec = (secondaryTypes ?? []).map((s) => s.toLowerCase());
  if (sec.includes('live')) return 'Live';
  if (sec.includes('compilation')) return 'Compilation';
  const p = (primaryType ?? '').toLowerCase();
  if (p === 'ep') return 'EP';
  if (p === 'single') return 'Single';
  return 'Album';
}

export class MusicBrainzProvider {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly usesCustomFetch: boolean;
  private readonly scheduler: RateLimitedScheduler;
  private readonly recordingCache: MetadataCache<NormalizedRecordingMetadata[]>;
  private readonly releaseCache: MetadataCache<NormalizedReleaseInfo & { tracks?: NormalizedRecordingMetadata[] }>;
  private readonly artistCache: MetadataCache<MusicBrainzArtistDetails>;

  constructor(config: MusicBrainzProviderConfig = {}) {
    this.baseUrl = (config.baseUrl ?? 'https://musicbrainz.org/ws/2').replace(/\/$/, '');
    this.usesCustomFetch = Boolean(config.fetchFn);
    this.fetchFn = config.fetchFn ?? fetch.bind(globalThis);
    this.scheduler = new RateLimitedScheduler({
      providerName: 'MusicBrainz',
      minIntervalMs: config.minIntervalMs ?? 1050,
      backoffBaseMs: config.backoffBaseMs ?? 800,
    });
    const ttl = config.cacheTtlMs ?? 1000 * 60 * 60 * 12;
    this.recordingCache = new MetadataCache({ storagePrefix: 'velora_mb_rec_v1', ttlMs: ttl });
    this.releaseCache = new MetadataCache({ storagePrefix: 'velora_mb_rel_v1', ttlMs: ttl });
    this.artistCache = new MetadataCache({ storagePrefix: 'velora_mb_art_v1', ttlMs: ttl });
  }

  public async lookupRecording(
    mbid: string,
    signal?: AbortSignal
  ): Promise<NormalizedRecordingMetadata> {
    if (!isValidMbid(mbid)) {
      throw createMusicError('METADATA_NOT_FOUND', 'Invalid MusicBrainz recording ID.', {
        provider: 'musicbrainz',
      });
    }

    const list = await this.recordingCache.getOrFetch(`rec:${mbid}`, async () => {
      const raw = await this.requestJson<MbRecordingRaw>(
        `/recording/${encodeURIComponent(mbid)}?inc=artists+releases+release-groups+isrcs+tags+labels&fmt=json`,
        signal
      );
      return [this.normalizeRecording(raw)];
    });
    return list[0];
  }

  public async lookupRelease(
    mbid: string,
    signal?: AbortSignal
  ): Promise<NormalizedReleaseInfo & { tracks?: NormalizedRecordingMetadata[] }> {
    if (!isValidMbid(mbid)) {
      throw createMusicError('METADATA_NOT_FOUND', 'Invalid MusicBrainz release ID.', {
        provider: 'musicbrainz',
      });
    }

    return this.releaseCache.getOrFetch(`rel:${mbid}`, async () => {
      const raw = await this.requestJson<MbReleaseRaw>(
        `/release/${encodeURIComponent(mbid)}?inc=artists+recordings+release-groups+labels+isrcs&fmt=json`,
        signal
      );
      const release = this.normalizeRelease(raw);
      const tracks: NormalizedRecordingMetadata[] = [];
      for (const medium of raw.media ?? []) {
        for (const tr of medium.track ?? []) {
          if (!tr.recording) continue;
          const norm = this.normalizeRecording({
            ...tr.recording,
            title: tr.title ?? tr.recording.title,
            length: tr.length ?? tr.recording.length,
            releases: [raw],
          });
          tracks.push({
            ...norm,
            primaryRelease: {
              ...release,
              trackNumber: tr.position ?? null,
              discNumber: medium.position ?? 1,
              totalTracks: medium['track-count'] ?? null,
            },
          });
        }
      }
      return { ...release, tracks };
    });
  }

  public async lookupReleaseGroup(
    mbid: string,
    signal?: AbortSignal
  ): Promise<{ mbid: string; title: string; releases: NormalizedReleaseInfo[] }> {
    if (!isValidMbid(mbid)) {
      throw createMusicError('METADATA_NOT_FOUND', 'Invalid MusicBrainz release-group ID.', {
        provider: 'musicbrainz',
      });
    }

    const raw = await this.requestJson<{
      id?: string;
      title?: string;
      'primary-type'?: string;
      'secondary-types'?: string[];
      releases?: MbReleaseRaw[];
    }>(`/release-group/${encodeURIComponent(mbid)}?inc=releases+artists&fmt=json`, signal);

    return {
      mbid: raw.id ?? mbid,
      title: normalizeUnicodeText(raw.title ?? 'Untitled Release Group'),
      releases: (raw.releases ?? []).map((r) =>
        this.normalizeRelease({
          ...r,
          'release-group': {
            id: mbid,
            'primary-type': raw['primary-type'],
            'secondary-types': raw['secondary-types'],
          },
        })
      ),
    };
  }

  public async lookupArtist(
    mbid: string,
    signal?: AbortSignal
  ): Promise<MusicBrainzArtistDetails> {
    if (!isValidMbid(mbid)) {
      throw createMusicError('METADATA_NOT_FOUND', 'Invalid MusicBrainz artist ID.', {
        provider: 'musicbrainz',
      });
    }

    return this.artistCache.getOrFetch(`art:${mbid}`, async () => {
      const raw = await this.requestJson<{
        id?: string;
        name?: string;
        'sort-name'?: string;
        country?: string;
        type?: string;
        disambiguation?: string;
        tags?: Array<{ name?: string; count?: number }>;
        releases?: MbReleaseRaw[];
      }>(`/artist/${encodeURIComponent(mbid)}?inc=releases+tags&fmt=json`, signal);

      return {
        mbid: raw.id ?? mbid,
        name: normalizeUnicodeText(raw.name ?? 'Unknown Artist'),
        sortName: raw['sort-name'] ? normalizeUnicodeText(raw['sort-name']) : undefined,
        country: raw.country ?? null,
        type: raw.type ?? null,
        disambiguation: raw.disambiguation ?? null,
        genres: (raw.tags ?? [])
          .map((t) => normalizeUnicodeText(t.name ?? ''))
          .filter(Boolean)
          .slice(0, 6),
        releases: (raw.releases ?? []).map((r) => this.normalizeRelease(r)),
        provider: 'musicbrainz',
        retrievedAtIso: new Date().toISOString(),
      };
    });
  }

  public async lookupByIsrc(
    rawIsrc: string,
    signal?: AbortSignal
  ): Promise<NormalizedRecordingMetadata[]> {
    const isrcCheck = validateIsrc(rawIsrc);
    if (!isrcCheck.valid || !isrcCheck.normalized) {
      throw createMusicError('ISRC_INVALID', isrcCheck.error ?? 'Invalid ISRC code.', {
        provider: 'musicbrainz',
      });
    }
    const isrc = isrcCheck.normalized;

    return this.recordingCache.getOrFetch(`isrc:${isrc}`, async () => {
      const raw = await this.requestJson<{ recordings?: MbRecordingRaw[] }>(
        `/isrc/${encodeURIComponent(isrc)}?inc=artists+releases+release-groups+isrcs&fmt=json`,
        signal
      );
      const recordings = raw.recordings ?? [];
      if (recordings.length === 0) {
        throw createMusicError('METADATA_NOT_FOUND', `No MusicBrainz recordings found for ISRC ${isrc}.`, {
          provider: 'musicbrainz',
        });
      }
      return recordings.map((rec) =>
        this.normalizeRecording({
          ...rec,
          isrcs: rec.isrcs && rec.isrcs.length > 0 ? rec.isrcs : [isrc],
        })
      );
    });
  }

  public async searchRecordings(
    query: MusicBrainzSearchQuery
  ): Promise<NormalizedRecordingMetadata[]> {
    if (query.recordingMbid) {
      return [await this.lookupRecording(query.recordingMbid, query.signal)];
    }
    if (query.isrc) {
      return this.lookupByIsrc(query.isrc, query.signal);
    }

    const clauses: string[] = [];
    if (query.title?.trim()) {
      clauses.push(`recording:"${escapeLuceneTerm(query.title)}"`);
    }
    if (query.artist?.trim()) {
      clauses.push(`artist:"${escapeLuceneTerm(query.artist)}"`);
    }
    if (query.album?.trim()) {
      clauses.push(`release:"${escapeLuceneTerm(query.album)}"`);
    }

    if (clauses.length === 0) {
      return [];
    }

    const limit = Math.max(1, Math.min(25, query.limit ?? 10));
    const lucene = clauses.join(' AND ');
    const cacheKey = `search:rec:${limit}:${lucene}`;

    return this.recordingCache.getOrFetch(cacheKey, async () => {
      const raw = await this.requestJson<{ recordings?: MbRecordingRaw[] }>(
        `/recording?query=${encodeURIComponent(lucene)}&limit=${limit}&fmt=json`,
        query.signal
      );
      return (raw.recordings ?? []).map((rec) => this.normalizeRecording(rec));
    });
  }

  public async searchReleases(
    queryText: string,
    limit = 10,
    signal?: AbortSignal
  ): Promise<NormalizedReleaseInfo[]> {
    const clean = queryText.trim();
    if (!clean) return [];
    const safeLimit = Math.max(1, Math.min(25, limit));
    const raw = await this.requestJson<{ releases?: MbReleaseRaw[] }>(
      `/release?query=${encodeURIComponent(`release:"${escapeLuceneTerm(clean)}"`)}&limit=${safeLimit}&fmt=json`,
      signal
    );
    return (raw.releases ?? []).map((rel) => this.normalizeRelease(rel));
  }

  private async requestJson<T>(path: string, signal?: AbortSignal): Promise<T> {
    return this.scheduler.schedule(async (attemptSignal) => {
      // Route browser calls through deployed Supabase `metadata-proxy` Edge Function so server User-Agent is sent reliably
      if (!this.usesCustomFetch) {
        const supabase = getOptionalSupabaseClient();
        if (supabase) {
          try {
            const { data, error } = await supabase.functions.invoke<T>('metadata-proxy', {
              body: { provider: 'musicbrainz', path },
            });
            if (!error && data && typeof data === 'object' && !('error' in (data as Record<string, unknown>))) {
              return data;
            }
          } catch {
            // Fall through to direct fetch when Edge Function unreachable
          }
        }
      }

      let response: Response;
      try {
        response = await this.fetchFn(`${this.baseUrl}${path}`, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
          },
          signal: attemptSignal,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        throw createMusicError(
          'METADATA_PROVIDER_UNAVAILABLE',
          'Unable to reach MusicBrainz metadata service.',
          {
            provider: 'musicbrainz',
            retryable: true,
            detail: err instanceof Error ? err.message : undefined,
          }
        );
      }

      if (response.status === 429 || response.status === 503) {
        const retryHeader = response.headers.get('Retry-After');
        const retryAfterMs = retryHeader ? Number(retryHeader) * 1000 : undefined;
        const rateErr = createMusicError(
          'METADATA_RATE_LIMITED',
          'MusicBrainz rate limit reached. Retrying with backoff.',
          {
            provider: 'musicbrainz',
            retryable: true,
            statusCode: response.status,
          }
        );
        throw Object.assign(rateErr, { statusCode: response.status, retryAfterMs });
      }

      if (response.status === 404) {
        throw createMusicError('METADATA_NOT_FOUND', 'Requested MusicBrainz record was not found.', {
          provider: 'musicbrainz',
          statusCode: 404,
        });
      }

      if (!response.ok) {
        throw createMusicError(
          'METADATA_PROVIDER_UNAVAILABLE',
          `MusicBrainz returned HTTP ${response.status}.`,
          {
            provider: 'musicbrainz',
            retryable: response.status >= 500,
            statusCode: response.status,
          }
        );
      }

      try {
        return (await response.json()) as T;
      } catch {
        throw createMusicError(
          'METADATA_PROVIDER_UNAVAILABLE',
          'Received malformed JSON payload from MusicBrainz.',
          { provider: 'musicbrainz' }
        );
      }
    }, signal);
  }

  public normalizeRecording(raw: MbRecordingRaw): NormalizedRecordingMetadata {
    const nowIso = new Date().toISOString();
    const rawTitle = normalizeUnicodeText(raw.title ?? 'Untitled Recording');
    const editionTag =
      extractEditionTag(rawTitle) ??
      (raw.disambiguation ? extractEditionTag(raw.disambiguation) : null);
    const normalizedTitle = stripEditionAndFeaturing(rawTitle);

    const credits: NormalizedArtistCredit[] = (raw['artist-credit'] ?? []).map((ac, idx) => ({
      mbid: ac.artist?.id,
      name: normalizeUnicodeText(ac.name ?? ac.artist?.name ?? 'Unknown Artist'),
      sortName: ac.artist?.['sort-name']
        ? normalizeUnicodeText(ac.artist['sort-name'])
        : undefined,
      joinPhrase: ac.joinphrase,
      role: idx === 0 ? 'primary' : 'featured',
    }));

    const fullArtistName =
      credits.length > 0
        ? credits
            .map((c) => `${c.name}${c.joinPhrase ?? ''}`)
            .join('')
            .trim()
        : 'Unknown Artist';

    const primaryArtist = credits[0]?.name ?? 'Unknown Artist';
    const featuredArtists = credits.slice(1).map((c) => c.name);
    const releases = (raw.releases ?? []).map((r) => this.normalizeRelease(r));
    const primaryRelease = releases[0] ?? null;

    const isrcs = Array.from(
      new Set(
        (raw.isrcs ?? [])
          .map((code) => validateIsrc(code))
          .filter((r) => r.valid && r.normalized)
          .map((r) => r.normalized!)
      )
    );

    const durationSec = sanitizeDurationMsToSec(raw.length);
    const genres = (raw.tags ?? [])
      .map((t) => normalizeUnicodeText(t.name ?? ''))
      .filter(Boolean)
      .slice(0, 6);

    const provenance: Record<string, MetadataFieldProvenance> = {
      title: {
        field: 'title',
        provider: 'musicbrainz',
        retrievedAtIso: nowIso,
        originalValue: raw.title ?? null,
        normalizedValue: rawTitle,
        verificationStatus: raw.id ? 'probable' : 'needs_review',
        confidence: raw.id ? 0.85 : 0.65,
      },
      artistName: {
        field: 'artistName',
        provider: 'musicbrainz',
        retrievedAtIso: nowIso,
        originalValue: fullArtistName,
        normalizedValue: fullArtistName,
        verificationStatus: 'probable',
        confidence: 0.85,
      },
    };

    if (isrcs[0]) {
      provenance.isrc = {
        field: 'isrc',
        provider: 'musicbrainz',
        retrievedAtIso: nowIso,
        originalValue: isrcs[0],
        normalizedValue: isrcs[0],
        verificationStatus: 'verified',
        confidence: 0.96,
      };
    }

    return {
      mbid: raw.id,
      title: rawTitle,
      normalizedTitle,
      editionTag,
      artistName: fullArtistName,
      primaryArtist,
      featuredArtists,
      artistCredits: credits,
      albumTitle: primaryRelease?.title ?? null,
      durationSec,
      isrcs,
      primaryIsrc: isrcs[0] ?? null,
      genres,
      releases,
      primaryRelease,
      provider: 'musicbrainz',
      retrievedAtIso: nowIso,
      provenance,
    };
  }

  public normalizeRelease(raw: MbReleaseRaw): NormalizedReleaseInfo {
    const credits = (raw['artist-credit'] ?? []).map(
      (c) => `${normalizeUnicodeText(c.name ?? c.artist?.name ?? '')}${c.joinphrase ?? ''}`
    );
    const artistName = credits.join('').trim() || 'Unknown Artist';
    const title = normalizeUnicodeText(raw.title ?? 'Untitled Release');
    const label = raw['label-info']?.[0]?.label?.name
      ? normalizeUnicodeText(raw['label-info'][0].label.name)
      : null;

    return {
      mbid: raw.id,
      releaseGroupMbid: raw['release-group']?.id,
      title,
      artistName,
      releaseDate: normalizeReleaseDate(raw.date),
      country: raw.country ?? null,
      label,
      barcode: raw.barcode ?? null,
      albumType: mapReleaseType(
        raw['release-group']?.['primary-type'],
        raw['release-group']?.['secondary-types']
      ),
      totalTracks: raw.media?.[0]?.['track-count'] ?? null,
      editionTag:
        extractEditionTag(title) ??
        (raw.disambiguation ? extractEditionTag(raw.disambiguation) : null),
    };
  }
}

export const musicBrainzProvider = new MusicBrainzProvider();
