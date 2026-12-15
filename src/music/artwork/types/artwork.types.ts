export type ArtworkRole = 'front' | 'back' | 'booklet' | 'other';

export interface ArtworkImageVariant {
  id: string;
  role: ArtworkRole;
  originalUrl: string;
  thumb250Url: string | null;
  thumb500Url: string | null;
  thumb1200Url: string | null;
  comment?: string;
}

export interface ResolvedArtworkRecord {
  cacheKey: string;
  releaseMbid?: string | null;
  releaseGroupMbid?: string | null;
  recordingMbid?: string | null;
  primaryUrl: string;
  thumbUrl: string;
  hiResUrl: string;
  frontCover: ArtworkImageVariant | null;
  backCover: ArtworkImageVariant | null;
  booklets: ArtworkImageVariant[];
  sourceProvider:
    | 'coverartarchive'
    | 'theaudiodb'
    | 'discogs'
    | 'catalog-fallback';
  sourceIndexUrl?: string;
  attribution: string;
  retrievedAtIso: string;
  expiresAtIso: string;
  isFallback: boolean;
}
