export interface LyricsTrackMetadata {
  id?: number;
  trackName: string;
  artistName: string;
  albumName?: string | null;
  duration?: number | null;
  isrc?: string | null;
}

export interface LyricsFileData {
  name?: string;
  url?: string;
  mimeType?: string;
  content?: string;
  [key: string]: string | number | boolean | null | undefined;
}

export interface LyricsData {
  plainLyrics: string | null;
  syncedLyrics: string | null;
  instrumental: boolean;
  hasWordSync: boolean;
  metadata: LyricsTrackMetadata;
  lyricsFile?: LyricsFileData | string | null;
}

export interface SyncedLyricLine {
  startTimeMs: number;
  text: string;
}

export type LyricsUnavailableReason =
  | 'not-configured'
  | 'authentication'
  | 'rate-limited'
  | 'network'
  | 'server'
  | 'invalid-response';

export type LyricsLookupResult =
  | {
      status: 'found';
      lyrics: LyricsData;
      syncedLines: SyncedLyricLine[];
      mode: 'synced' | 'plain';
      plainLines: string[];
    }
  | { status: 'missing' }
  | { status: 'unavailable'; reason: LyricsUnavailableReason };

export interface LyricsTrackLookup {
  title: string;
  artistName: string;
  albumTitle?: string | null;
  durationSec?: number | null;
}
