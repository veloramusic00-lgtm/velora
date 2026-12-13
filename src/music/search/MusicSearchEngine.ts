import type { Album, Artist, Genre, ListeningHistoryEntry, Playlist, Track } from '../../types/velora';
import {
  computeStringSimilarity,
  expandTransliterationVariants,
  normalizeSearchKey,
} from '../metadata/utils/metadataNormalizer';
import { normalizeIsrc, validateIsrc } from '../metadata/utils/metadataValidator';

export interface SearchCatalogueInput {
  tracks: Track[];
  artists: Artist[];
  albums: Album[];
  genres: Genre[];
  playlists: Playlist[];
  listeningHistory?: ListeningHistoryEntry[];
}

export interface SearchOptions {
  page?: number;
  pageSize?: number;
  signal?: AbortSignal;
}

export interface RankedTrackResult {
  track: Track;
  score: number;
  matchReasons: string[];
}

export interface SearchResultsBundle {
  query: string;
  normalizedQuery: string;
  songs: RankedTrackResult[];
  localFiles: RankedTrackResult[];
  artists: Array<{ artist: Artist; score: number }>;
  albums: Array<{ album: Album; score: number }>;
  playlists: Array<{ playlist: Playlist; score: number }>;
  genres: Array<{ genre: Genre; score: number }>;
  totalSongsCount: number;
  page: number;
  pageSize: number;
  hasMoreSongs: boolean;
}

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + cost);
      }
    }
  }
  return dp[m][n];
}

function tokenMatchesWithTypo(token: string, targetWords: string[]): { matched: boolean; exact: boolean } {
  if (!token) return { matched: false, exact: false };
  const maxDist = token.length >= 6 ? 2 : token.length >= 4 ? 1 : 0;

  for (const w of targetWords) {
    if (w === token) return { matched: true, exact: true };
    if (w.includes(token) || (w.length >= 3 && token.includes(w))) {
      return { matched: true, exact: false };
    }
    if (maxDist > 0 && Math.abs(w.length - token.length) <= maxDist) {
      if (damerauLevenshtein(token, w) <= maxDist) {
        return { matched: true, exact: false };
      }
    }
  }
  return { matched: false, exact: false };
}

function scoreFieldsAgainstQuery(
  queryVariants: string[],
  fields: {
    primaryTitle: string;
    artistName?: string;
    albumTitle?: string;
    language?: string;
    codec?: string;
    isrc?: string | null;
    playCount?: number;
  }
): { score: number; reasons: string[] } {
  const normTitle = normalizeSearchKey(fields.primaryTitle);
  const normArtist = normalizeSearchKey(fields.artistName ?? '');
  const normAlbum = normalizeSearchKey(fields.albumTitle ?? '');
  const normLang = normalizeSearchKey(fields.language ?? '');
  const normCodec = normalizeSearchKey(fields.codec ?? '');
  const combinedBag = `${normTitle} ${normArtist} ${normAlbum} ${normLang} ${normCodec}`.trim();
  const bagWords = combinedBag.split(/\s+/).filter(Boolean);

  let bestScore = 0;
  const reasons: string[] = [];

  for (const variant of queryVariants) {
    const tokens = variant.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;

    // Exact ISRC search
    const isrcCheck = validateIsrc(variant);
    if (isrcCheck.valid && isrcCheck.normalized && fields.isrc) {
      if (normalizeIsrc(fields.isrc) === isrcCheck.normalized) {
        bestScore = Math.max(bestScore, 120);
        reasons.push('Exact ISRC match');
      }
    }

    let score = 0;

    // 1. Exact & substring title matches
    if (normTitle === variant) {
      score += 100;
      reasons.push('Exact title match');
    } else if (normTitle.startsWith(variant)) {
      score += 78;
    } else if (normTitle.includes(variant)) {
      score += 64;
    }

    // 2. Artist & album exact/partial matches
    if (normArtist && normArtist === variant) {
      score += 88;
      reasons.push('Exact artist match');
    } else if (normArtist && normArtist.includes(variant)) {
      score += 56;
    }

    if (normAlbum && normAlbum === variant) {
      score += 80;
      reasons.push('Exact album match');
    } else if (normAlbum && normAlbum.includes(variant)) {
      score += 46;
    }

    if (normLang === variant || normCodec === variant) {
      score += 42;
    }

    // 3. Multi-word combined title + artist + typo-tolerant token coverage
    let matchedTokens = 0;
    let exactTokens = 0;
    for (const tk of tokens) {
      const check = tokenMatchesWithTypo(tk, bagWords);
      if (check.matched) matchedTokens += 1;
      if (check.exact) exactTokens += 1;
    }

    if (matchedTokens === tokens.length && tokens.length > 0) {
      score += 40 + exactTokens * 8;
      if (tokens.length > 1) reasons.push('Combined terms matched');
    } else if (matchedTokens > 0 && tokens.length > 1) {
      // Partial multi-word coverage
      score += (matchedTokens / tokens.length) * 24;
    }

    // 4. Bigram typo similarity fallback on title/artist
    const sim = Math.max(
      computeStringSimilarity(variant, fields.primaryTitle),
      fields.artistName ? computeStringSimilarity(variant, fields.artistName) : 0
    );
    if (sim >= 0.72) {
      score += sim * 38;
    }

    bestScore = Math.max(bestScore, score);
  }

  // Honest history boost based solely on real recorded user listening events
  if (bestScore > 0 && fields.playCount && fields.playCount > 0) {
    bestScore += Math.min(10, fields.playCount * 2);
  }

  return { score: bestScore, reasons: Array.from(new Set(reasons)) };
}

interface TrackSearchIndex {
  trackIdsByWord: Map<string, number[]>;
  wordList: string[];
  wordsByBigram: Map<string, Set<string>>;
  trackIndexesByBigram: Map<string, Set<number>>;
}

const trackSearchIndexes = new WeakMap<Track[], TrackSearchIndex>();

function getTrackSearchIndex(tracks: Track[]): TrackSearchIndex {
  const cached = trackSearchIndexes.get(tracks);
  if (cached) return cached;

  const trackIdsByWord = new Map<string, number[]>();
  const wordList = new Set<string>();
  const trackIndexesByBigram = new Map<string, Set<number>>();
  tracks.forEach((track, index) => {
    const text = [
      track.title,
      track.artistName,
      track.albumTitle,
      track.language,
      track.audioMetadata.codec,
      track.audioMetadata.badges.join(' '),
      track.isrc ?? '',
    ].join(' ');
    for (const word of new Set(normalizeSearchKey(text).split(/\s+/).filter(Boolean))) {
      const indices = trackIdsByWord.get(word);
      if (indices) indices.push(index);
      else trackIdsByWord.set(word, [index]);
      wordList.add(word);
    }
    const identityText = normalizeSearchKey(`${track.title} ${track.artistName}`);
    const paddedIdentity = ` ${identityText} `;
    for (let position = 0; position < paddedIdentity.length - 1; position++) {
      const bigram = paddedIdentity.slice(position, position + 2);
      const trackIndexes = trackIndexesByBigram.get(bigram) ?? new Set<number>();
      trackIndexes.add(index);
      trackIndexesByBigram.set(bigram, trackIndexes);
    }
  });
  const wordsByBigram = new Map<string, Set<string>>();
  for (const word of wordList) {
    const paddedWord = ` ${word} `;
    for (let position = 0; position < paddedWord.length - 1; position++) {
      const bigram = paddedWord.slice(position, position + 2);
      const words = wordsByBigram.get(bigram) ?? new Set<string>();
      words.add(word);
      wordsByBigram.set(bigram, words);
    }
  }
  const index = {
    trackIdsByWord,
    wordList: [...wordList],
    wordsByBigram,
    trackIndexesByBigram,
  };
  trackSearchIndexes.set(tracks, index);
  return index;
}

export function prepareCatalogueSearchIndex(tracks: Track[]): void {
  getTrackSearchIndex(tracks);
}

function findCandidateTrackIndexes(
  variants: string[],
  tracks: Track[]
): number[] {
  const index = getTrackSearchIndex(tracks);
  const candidates = new Set<number>();
  for (const variant of variants) {
    for (const token of normalizeSearchKey(variant).split(/\s+/).filter(Boolean)) {
      const maxDist = token.length >= 6 ? 2 : token.length >= 4 ? 1 : 0;
      const directWords = index.wordList.filter(
        (word) =>
          word === token ||
          word.includes(token) ||
          (word.length >= 3 && token.includes(word))
      );
      const matchingWords = new Set(directWords);
      if (maxDist > 0) {
        const paddedToken = ` ${token} `;
        const possibleTypoWords = new Set<string>();
        for (let position = 0; position < paddedToken.length - 1; position++) {
          for (const word of index.wordsByBigram.get(paddedToken.slice(position, position + 2)) ?? []) {
            possibleTypoWords.add(word);
          }
        }
        for (const word of possibleTypoWords) {
          if (
            !matchingWords.has(word) &&
            Math.abs(word.length - token.length) <= maxDist &&
            damerauLevenshtein(token, word) <= maxDist
          ) {
            matchingWords.add(word);
          }
        }
      }
      for (const word of matchingWords) {
        for (const trackIndex of index.trackIdsByWord.get(word) ?? []) {
          candidates.add(trackIndex);
        }
      }
      const paddedToken = ` ${token} `;
      const candidateOverlap = new Map<number, number>();
      for (let position = 0; position < paddedToken.length - 1; position++) {
        for (const trackIndex of index.trackIndexesByBigram.get(
          paddedToken.slice(position, position + 2)
        ) ?? []) {
          candidateOverlap.set(trackIndex, (candidateOverlap.get(trackIndex) ?? 0) + 1);
        }
      }
      const minimumOverlap = Math.ceil((paddedToken.length - 1) * 0.36);
      for (const [trackIndex, overlap] of candidateOverlap) {
        if (overlap < minimumOverlap) continue;
        const track = tracks[trackIndex];
        if (
          track &&
          Math.max(
            computeStringSimilarity(variant, track.title),
            computeStringSimilarity(variant, track.artistName)
          ) >= 0.72
        ) {
          candidates.add(trackIndex);
        }
      }
    }
  }
  return [...candidates];
}

export function executeCatalogueSearch(
  rawQuery: string,
  catalogue: SearchCatalogueInput,
  options: SearchOptions = {}
): SearchResultsBundle {
  if (options.signal?.aborted) {
    throw new DOMException('Search cancelled', 'AbortError');
  }

  const trimmed = rawQuery.trim();
  const normalizedQuery = normalizeSearchKey(trimmed);
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.max(1, Math.min(50, options.pageSize ?? 20));

  if (!trimmed || !normalizedQuery) {
    return {
      query: rawQuery,
      normalizedQuery: '',
      songs: [],
      localFiles: [],
      artists: [],
      albums: [],
      playlists: [],
      genres: [],
      totalSongsCount: 0,
      page,
      pageSize,
      hasMoreSongs: false,
    };
  }

  const variants = expandTransliterationVariants(trimmed);
  const historyCounts = new Map<string, number>();
  for (const h of catalogue.listeningHistory ?? []) {
    historyCounts.set(h.trackId, (historyCounts.get(h.trackId) ?? 0) + 1);
  }

  // Deduplicate tracks by ID cleanly while scoring
  const seenTrackIds = new Set<string>();
  const allScoredTracks: RankedTrackResult[] = [];
  for (const trackIndex of findCandidateTrackIndexes(variants, catalogue.tracks)) {
    const track = catalogue.tracks[trackIndex];
    if (!track) continue;
    if (seenTrackIds.has(track.id)) continue;
    seenTrackIds.add(track.id);
    const { score, reasons } = scoreFieldsAgainstQuery(variants, {
      primaryTitle: track.title,
      artistName: track.artistName,
      albumTitle: track.albumTitle,
      language: track.language,
      codec: `${track.audioMetadata.codec} ${track.audioMetadata.badges.join(' ')}`,
      isrc: track.isrc ?? null,
      playCount: historyCounts.get(track.id) ?? 0,
    });
    if (score >= 22) {
      allScoredTracks.push({ track, score, matchReasons: reasons });
    }
  }

  allScoredTracks.sort((a, b) => b.score - a.score || a.track.title.localeCompare(b.track.title));

  const localFiles = allScoredTracks.filter((r) => r.track.sourceKind === 'local-file');
  const start = (page - 1) * pageSize;
  const pagedSongs = allScoredTracks.slice(start, start + pageSize);

  const artists = catalogue.artists
    .map((artist) => {
      const { score } = scoreFieldsAgainstQuery(variants, {
        primaryTitle: artist.name,
        albumTitle: artist.genres.join(' '),
        language: artist.origin,
      });
      return { artist, score };
    })
    .filter((x) => x.score >= 22)
    .sort((a, b) => b.score - a.score);

  const albums = catalogue.albums
    .map((album) => {
      const { score } = scoreFieldsAgainstQuery(variants, {
        primaryTitle: album.title,
        artistName: album.artistName,
        language: album.language,
      });
      return { album, score };
    })
    .filter((x) => x.score >= 22)
    .sort((a, b) => b.score - a.score);

  const playlists = catalogue.playlists
    .map((playlist) => {
      const { score } = scoreFieldsAgainstQuery(variants, {
        primaryTitle: playlist.title,
        artistName: playlist.creatorName,
        albumTitle: playlist.description,
      });
      return { playlist, score };
    })
    .filter((x) => x.score >= 22)
    .sort((a, b) => b.score - a.score);

  const genres = catalogue.genres
    .map((genre) => {
      const { score } = scoreFieldsAgainstQuery(variants, {
        primaryTitle: genre.name,
        albumTitle: genre.description,
      });
      return { genre, score };
    })
    .filter((x) => x.score >= 22)
    .sort((a, b) => b.score - a.score);

  return {
    query: rawQuery,
    normalizedQuery,
    songs: pagedSongs,
    localFiles,
    artists,
    albums,
    playlists,
    genres,
    totalSongsCount: allScoredTracks.length,
    page,
    pageSize,
    hasMoreSongs: start + pageSize < allScoredTracks.length,
  };
}
