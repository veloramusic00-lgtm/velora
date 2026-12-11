import { Play, Share2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePlayer } from '../../context/PlayerContext';
import type { Album, Artist, Genre, Playlist } from '../../types/velora';
import { SharePlaylistModal } from '../library/SharePlaylistModal';
import { ArtworkImage } from '../ui/ArtworkImage';

interface AlbumCardProps {
  album: Album;
  compact?: boolean;
}

export function AlbumCard({ album, compact = false }: AlbumCardProps) {
  const navigate = useNavigate();
  const { playTrack } = usePlayer();

  return (
    <article
      className="v-card v-card--interactive"
      style={{
        padding: 12,
        minWidth: compact ? 156 : undefined,
        width: compact ? 164 : '100%',
        flexShrink: compact ? 0 : undefined,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden' }}>
        <button
          type="button"
          aria-label={`Open album ${album.title}`}
          onClick={() => navigate(`/album/${album.id}`)}
          style={{ display: 'block', width: '100%' }}
        >
          <ArtworkImage src={album.artworkUrl} alt={`${album.title} cover`} style={{ width: '100%' }} />
        </button>
        {album.trackIds[0] && (
          <button
            type="button"
            className="v-orb-btn"
            aria-label={`Play ${album.title}`}
            onClick={() => playTrack(album.trackIds[0], album.trackIds)}
            style={{
              position: 'absolute',
              right: 8,
              bottom: 8,
              width: 38,
              height: 38,
            }}
          >
            <Play size={15} fill="currentColor" style={{ marginLeft: 2 }} />
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => navigate(`/album/${album.id}`)}
        style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 3 }}
      >
        <span
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: 'var(--v-text-primary)',
            display: '-webkit-box',
            WebkitLineClamp: 1,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {album.title}
        </span>
        <span
          style={{
            fontSize: 12,
            color: 'var(--v-text-secondary)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {album.artistName} • {album.releaseYear}
        </span>
      </button>
    </article>
  );
}

interface ArtistCardProps {
  artist: Artist;
  compact?: boolean;
}

export function ArtistCard({ artist, compact = false }: ArtistCardProps) {
  const navigate = useNavigate();

  return (
    <article
      className="v-card v-card--interactive"
      style={{
        padding: 14,
        minWidth: compact ? 150 : undefined,
        width: compact ? 156 : '100%',
        flexShrink: compact ? 0 : undefined,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        gap: 10,
      }}
    >
      <button
        type="button"
        onClick={() => navigate(`/artist/${artist.id}`)}
        aria-label={`Open artist ${artist.name}`}
        style={{
          width: '100%',
          maxWidth: 120,
          borderRadius: '50%',
          overflow: 'hidden',
          border: '1px solid var(--v-border-strong)',
        }}
      >
        <ArtworkImage
          src={artist.imageUrl}
          alt={artist.name}
          circular
          style={{ width: '100%' }}
        />
      </button>
      <button
        type="button"
        onClick={() => navigate(`/artist/${artist.id}`)}
        style={{ display: 'flex', flexDirection: 'column', gap: 2, width: '100%' }}
      >
        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--v-text-primary)' }}>{artist.name}</span>
        <span style={{ fontSize: 12, color: 'var(--v-text-muted)' }}>
          {artist.origin} • Artist
        </span>
      </button>
    </article>
  );
}

export function PlaylistCard({ playlist, compact = false }: { playlist: Playlist; compact?: boolean }) {
  const navigate = useNavigate();
  const { playTrack, getTrackById } = usePlayer();
  const [shareOpen, setShareOpen] = useState(false);

  const tracks = playlist.trackIds
    .map((tid) => getTrackById(tid))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  return (
    <article
      className="v-card v-card--interactive"
      style={{
        padding: 12,
        minWidth: compact ? 156 : undefined,
        width: compact ? 164 : '100%',
        flexShrink: compact ? 0 : undefined,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden' }}>
        <button
          type="button"
          aria-label={`Open playlist ${playlist.title}`}
          onClick={() => navigate(`/playlist/${playlist.id}`)}
          style={{ display: 'block', width: '100%' }}
        >
          <ArtworkImage src={playlist.artworkUrl} alt={playlist.title} style={{ width: '100%' }} />
        </button>
        <button
          type="button"
          className="v-icon-btn"
          aria-label={`Share playlist ${playlist.title}`}
          onClick={() => setShareOpen(true)}
          style={{
            position: 'absolute',
            top: 8,
            right: 8,
            width: 32,
            height: 32,
            minWidth: 32,
            minHeight: 32,
          }}
        >
          <Share2 size={14} />
        </button>
        {playlist.trackIds[0] && (
          <button
            type="button"
            className="v-orb-btn"
            aria-label={`Play ${playlist.title}`}
            onClick={() => playTrack(playlist.trackIds[0], playlist.trackIds)}
            style={{ position: 'absolute', right: 8, bottom: 8, width: 38, height: 38 }}
          >
            <Play size={15} fill="currentColor" style={{ marginLeft: 2 }} />
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => navigate(`/playlist/${playlist.id}`)}
        style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 3 }}
      >
        <span
          style={{
            fontSize: 14,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {playlist.title}
        </span>
        <span style={{ fontSize: 12, color: 'var(--v-text-muted)' }}>
          {playlist.creatorName} • {playlist.trackIds.length} songs
        </span>
      </button>

      <SharePlaylistModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        playlist={playlist}
        tracks={tracks}
      />
    </article>
  );
}

export function GenreCard({ genre }: { genre: Genre }) {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() => navigate(`/genre/${genre.id}`)}
      className="v-card v-card--interactive"
      style={{
        position: 'relative',
        overflow: 'hidden',
        padding: 16,
        minHeight: 112,
        textAlign: 'left',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background: `linear-gradient(135deg, ${genre.accentTint}33 0%, var(--v-surface-solid) 75%)`,
      }}
    >
      <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--v-text-primary)', position: 'relative', zIndex: 2 }}>
        {genre.name}
      </span>
      <span style={{ fontSize: 12, color: 'var(--v-text-secondary)', position: 'relative', zIndex: 2 }}>
        {genre.featuredTrackIds.length} featured tracks
      </span>
    </button>
  );
}
