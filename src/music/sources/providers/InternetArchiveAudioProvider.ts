import { createMusicError } from '../../errors/musicErrors';
import { RateLimitedScheduler } from '../../metadata/providers/RateLimitedScheduler';
import { normalizeUnicodeText } from '../../metadata/utils/metadataNormalizer';
import type { QualityVersionOption } from '../../quality/Quality.types';
import type { Track } from '../../../types/velora';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';

interface IaSearchDoc {
  identifier?: string;
  title?: string;
  creator?: string | string[];
  licenseurl?: string;
}

interface IaItemFile {
  name?: string;
  format?: string;
  size?: string;
  length?: string;
}

interface IaMetadataPayload {
  metadata?: {
    identifier?: string;
    title?: string;
    creator?: string | string[];
    licenseurl?: string;
  };
  files?: IaItemFile[];
}

const PERMITTED_OPEN_LICENSES = [
  'creativecommons.org/publicdomain',
  'creativecommons.org/licenses/by/',
  'creativecommons.org/licenses/by-sa/',
  'creativecommons.org/licenses/by-nc/',
  'creativecommons.org/licenses/zero/',
];

function isPermittedOpenLicense(licenseUrl?: string): boolean {
  if (!licenseUrl) return false;
  const lower = licenseUrl.toLowerCase();
  return PERMITTED_OPEN_LICENSES.some((prefix) => lower.includes(prefix));
}

function selectBestAudioFile(files: IaItemFile[]): { file: IaItemFile; codec: string; lossless: boolean } | null {
  const candidates: Array<{ file: IaItemFile; codec: string; lossless: boolean; rank: number }> = [];
  for (const f of files) {
    if (!f.name) continue;
    const lower = f.name.toLowerCase();
    if (lower.endsWith('.flac')) {
      candidates.push({ file: f, codec: 'FLAC', lossless: true, rank: 100 });
    } else if (lower.endsWith('.wav')) {
      candidates.push({ file: f, codec: 'WAV', lossless: true, rank: 95 });
    } else if (lower.endsWith('.ogg')) {
      candidates.push({ file: f, codec: 'OGG Vorbis', lossless: false, rank: 70 });
    } else if (lower.endsWith('.mp3')) {
      candidates.push({ file: f, codec: 'MP3', lossless: false, rank: 60 });
    }
  }
  candidates.sort((a, b) => b.rank - a.rank);
  return candidates[0] ?? null;
}

function collectAvailableVersions(cleanId: string, files: IaItemFile[]): QualityVersionOption[] {
  const seen = new Set<string>();
  const versions: QualityVersionOption[] = [];
  for (const f of files) {
    if (!f.name) continue;
    const lower = f.name.toLowerCase();
    let format = '';
    let codec = '';
    let lossless = false;
    let tier: QualityVersionOption['tier'] = 'lossy';
    if (lower.endsWith('.flac')) {
      format = 'FLAC';
      codec = 'FLAC';
      lossless = true;
      tier = 'lossless';
    } else if (lower.endsWith('.wav')) {
      format = 'WAV';
      codec = 'PCM (WAV)';
      lossless = true;
      tier = 'lossless';
    } else if (lower.endsWith('.ogg')) {
      format = 'OGG';
      codec = 'Vorbis';
      lossless = false;
      tier = 'lossy';
    } else if (lower.endsWith('.mp3')) {
      format = 'MP3';
      codec = 'MP3';
      lossless = false;
      tier = 'lossy';
    } else {
      continue;
    }

    const dedupeKey = `${format}:${f.name}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const sizeBytes = f.size && Number.isFinite(Number(f.size)) ? Number(f.size) : null;
    versions.push({
      id: `ia-ver-${cleanId}-${f.name}`,
      formatLabel: lossless
        ? `${format} container (file signature not inspected)`
        : `${format} (provider-reported archive file)`,
      codec,
      sampleRateHz: null,
      bitDepth: null,
      bitrateKbps: null,
      fileSizeBytes: sizeBytes,
      isLossless: lossless,
      tier,
      downloadUrl: `https://archive.org/download/${encodeURIComponent(cleanId)}/${encodeURIComponent(f.name)}`,
      downloadEligible: true,
      licenseNote: 'Public / Creative Commons Open Archive Download',
    });
  }
  return versions;
}

export class InternetArchiveAudioProvider implements AudioProvider {
  public readonly id = 'internet-archive' as const;
  public readonly displayName = 'Internet Archive Open Audio';
  public readonly capabilities = {
    metadataSearch: true,
    catalogueSearch: true,
    previewPlayback: true,
    fullPlayback: true,
    authorizedDownloads: true,
    losslessAvailability: true,
    hiResAvailability: false,
    albumLookup: true,
    artistLookup: true,
    artwork: true,
    lyrics: false,
    accountAuthentication: false,
  } as const;
  private readonly fetchFn: typeof fetch;
  private readonly scheduler: RateLimitedScheduler;

  constructor(options: { fetchFn?: typeof fetch; minIntervalMs?: number } = {}) {
    this.fetchFn = options.fetchFn ?? fetch.bind(globalThis);
    this.scheduler = new RateLimitedScheduler({
      providerName: 'InternetArchive',
      minIntervalMs: options.minIntervalMs ?? 450,
      backoffBaseMs: 600,
    });
  }

  public isConfigured(): boolean {
    return true;
  }

  public async search(
    query: string,
    limit = 6,
    signal?: AbortSignal
  ): Promise<AudioSourceCandidate[]> {
    const clean = query.trim();
    if (!clean) return [];

    const escaped = clean.replace(/([+\-&|!(){}[\]^"~*?:\\/])/g, '\\$1').trim();
    if (!escaped) return [];

    // Restrict explicitly to open-licensed / Creative Commons / Public Domain audio items
    const q = `(${escaped}) AND mediatype:audio AND licenseurl:(creativecommons.org OR publicdomain)`;
    const url =
      `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}` +
      `&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=licenseurl&rows=${Math.min(12, Math.max(1, limit))}&output=json`;

    const docs = await this.scheduler.schedule(async (attemptSignal) => {
      const res = await this.fetchFn(url, { signal: attemptSignal });
      if (!res.ok) {
        throw createMusicError(
          'AUDIO_SOURCE_UNAVAILABLE',
          `Internet Archive returned HTTP ${res.status}.`,
          { provider: this.id, statusCode: res.status }
        );
      }
      const data = (await res.json()) as { response?: { docs?: IaSearchDoc[] } };
      return data.response?.docs ?? [];
    }, signal);

    const results: AudioSourceCandidate[] = [];
    for (const doc of docs) {
      if (!doc.identifier || !isPermittedOpenLicense(doc.licenseurl)) continue;
      const item = await this.resolveIdentifier(doc.identifier, signal);
      if (item) results.push(item);
      if (results.length >= limit) break;
    }
    return results;
  }

  public async resolveIdentifier(
    identifier: string,
    signal?: AbortSignal
  ): Promise<AudioSourceCandidate | null> {
    const cleanId = identifier.trim();
    if (!cleanId) return null;

    return this.scheduler.schedule(async (attemptSignal) => {
      const res = await this.fetchFn(`https://archive.org/metadata/${encodeURIComponent(cleanId)}`, {
        signal: attemptSignal,
      });
      if (!res.ok) return null;
      const payload = (await res.json()) as IaMetadataPayload;
      const licenseUrl = payload.metadata?.licenseurl;
      if (!isPermittedOpenLicense(licenseUrl)) return null;

      const best = selectBestAudioFile(payload.files ?? []);
      if (!best || !best.file.name) return null;
      const availableVersions = collectAvailableVersions(cleanId, payload.files ?? []);

      const artistRaw = payload.metadata?.creator;
      const artistName = Array.isArray(artistRaw)
        ? normalizeUnicodeText(artistRaw[0] ?? 'Public Domain Contributor')
        : normalizeUnicodeText(artistRaw ?? 'Public Domain Contributor');
      const title = normalizeUnicodeText(payload.metadata?.title ?? cleanId);
      const streamUrl = `https://archive.org/download/${encodeURIComponent(cleanId)}/${encodeURIComponent(best.file.name)}`;
      const isPublicDomain = licenseUrl!.toLowerCase().includes('publicdomain') || licenseUrl!.toLowerCase().includes('zero');

      const durationSec = best.file.length ? Math.round(Number(best.file.length)) : null;
      const sizeBytes = best.file.size ? Number(best.file.size) : null;

      return {
        id: `ia:${cleanId}:${best.file.name}`,
        trackId: `ia-${cleanId}`,
        providerId: this.id,
        providerLabel: 'Internet Archive (Open License)',
        sourceType: 'remote-url',
        streamUrl,
        downloadUrl: streamUrl,
        requiresCors: true,
        title,
        artistName,
        durationSec: durationSec && Number.isFinite(durationSec) ? durationSec : null,
        artworkUrl: `https://archive.org/services/img/${encodeURIComponent(cleanId)}`,
        quality: {
          format: best.codec,
          codec: best.codec,
          container: best.codec,
          isLossless: best.lossless,
          fileSizeBytes: sizeBytes && Number.isFinite(sizeBytes) ? sizeBytes : null,
          durationSec: durationSec && Number.isFinite(durationSec) ? durationSec : null,
          sourceType: 'remote-url',
          verifiedBySignature: false,
          seekable: true,
        },
        availableVersions,
        license: {
          ownershipClass: isPublicDomain ? 'public-domain' : 'open-license',
          licenseName: isPublicDomain ? 'Public Domain / CC0' : 'Creative Commons Open License',
          licenseUrl,
          attribution: `${artistName} via Internet Archive`,
          downloadEligible: true,
        },
        available: true,
      };
    }, signal);
  }

  public async resolveForTrack(track: Track, signal?: AbortSignal): Promise<AudioSourceCandidate | null> {
    if (!track.externalIdentifier || !track.id.startsWith('ia-')) return null;
    return this.resolveIdentifier(track.externalIdentifier, signal);
  }
}

export const internetArchiveAudioProvider = new InternetArchiveAudioProvider();
