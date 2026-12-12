import type { Album, Artist, Genre, Playlist, Track } from '../types/velora';

export const GENRE_DISCOVERY_QUERIES: Record<string, { audiusGenre?: string; searchQuery: string }> = {
  'genre-rock': { audiusGenre: 'Rock', searchQuery: 'rock indie guitar' },
  'genre-hindi-indie': { searchQuery: 'hindi indie acoustic' },
  'genre-classical': { audiusGenre: 'Classical', searchQuery: 'classical piano' },
  'genre-electronic': { audiusGenre: 'Electronic', searchQuery: 'electronic synth' },
  'genre-jazz': { audiusGenre: 'Jazz', searchQuery: 'jazz instrumental' },
  'genre-acoustic': { audiusGenre: 'Folk', searchQuery: 'acoustic guitar vocal' },
  'genre-ambient': { audiusGenre: 'Ambient', searchQuery: 'ambient instrumental' },
};

export const GENRES: Genre[] = [
  {
    id: 'genre-rock',
    name: 'Alt Rock & Live',
    description: 'Alternative guitar recordings, indie ensembles and live concert sessions.',
    accentTint: '#ef3646',
    artworkUrl: '/artwork/stage-trending-hero.jpg',
    featuredTrackIds: [],
    albumIds: [],
  },
  {
    id: 'genre-hindi-indie',
    name: 'Hindi Indie & Fusion',
    description: 'Independent Indian songwriters, acoustic ballads and cross-genre compositions.',
    accentTint: '#d33738',
    artworkUrl: '/artwork/indian-classical-sitar.jpg',
    featuredTrackIds: [],
    albumIds: [],
  },
  {
    id: 'genre-classical',
    name: 'Classical & Raga',
    description: 'Acoustic concert spaces, classical recitals and solo piano performances.',
    accentTint: '#c4474d',
    artworkUrl: '/artwork/grand-piano.jpg',
    featuredTrackIds: [],
    albumIds: [],
  },
  {
    id: 'genre-electronic',
    name: 'Electronic & Modular',
    description: 'Modular synthesis, downtempo beats and independent electronic producers.',
    accentTint: '#f45a70',
    artworkUrl: '/artwork/ambient-synth.jpg',
    featuredTrackIds: [],
    albumIds: [],
  },
  {
    id: 'genre-jazz',
    name: 'Midnight Jazz',
    description: 'Close-mic jazz ensembles, upright bass and soulful horn arrangements.',
    accentTint: '#e1685f',
    artworkUrl: '/artwork/jazz-sax-vinyl.jpg',
    featuredTrackIds: [],
    albumIds: [],
  },
  {
    id: 'genre-acoustic',
    name: 'Acoustic & Vocal',
    description: 'Singer-songwriter guitar sessions and stripped-back studio performances.',
    accentTint: '#ee6761',
    artworkUrl: '/artwork/acoustic-guitar.jpg',
    featuredTrackIds: [],
    albumIds: [],
  },
  {
    id: 'genre-ambient',
    name: 'Ambient & Instrumental',
    description: 'Spacious instrumental compositions, textural pads and long-form listening.',
    accentTint: '#9e838d',
    artworkUrl: '/artwork/studio-vocal-warm.jpg',
    featuredTrackIds: [],
    albumIds: [],
  },
];

// Production builds contain zero fabricated artists, tracks, albums, or sample playlists.
// Real music enters via verified Supabase catalog records, open-license providers (Audius, Internet Archive),
// private user uploads, or local audio files imported by the listener.
export const ARTISTS: Artist[] = [];

export const ALBUMS: Album[] = [];

export const TRACKS: Track[] = [];

export const INITIAL_PLAYLISTS: Playlist[] = [];
