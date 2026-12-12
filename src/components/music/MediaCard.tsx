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
      className={`sp-card${compact ? ' sp-carousel__item' : ''}`}
      style={{ width: compact ? undefined : '100%' }}
    >
      <div className="sp-card__art">
        <button
          type="button"
          aria-label={`Open album ${album.title}`}
          onClick={() => navigate(`/album/${album.id}`)}
          style={{ display: 'block', width: '100%', height: '100%' }}
        >
          <ArtworkImage src={album.artworkUrl} alt={`${album.title} cover`} style={{ width: '100%', height: '100%' }} />
        </button>
        {album.trackIds[0] && (
          <button
            type="button"
            className="sp-play-fab"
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
        style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 2 }}
      >
        <span className="sp-card__title">{album.title}</span>
        <span className="sp-card__subtitle">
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
      className={`sp-card${compact ? ' sp-carousel__item' : ''}`}
      style={{
        width: compact ? undefined : '100%',
        alignItems: 'center',
        textAlign: 'center',
      }}
    >
      <button
        type="button"
        onClick={() => navigate(`/artist/${artist.id}`)}
        aria-label={`Open artist ${artist.name}`}
        className="sp-card__art sp-card__art--circle"
        style={{ width: '100%', maxWidth: compact ? 142 : 164 }}
      >
        <ArtworkImage
          src={artist.imageUrl}
          alt={artist.name}
          circular
          style={{ width: '100%', height: '100%' }}
        />
      </button>
      <button
        type="button"
        onClick={() => navigate(`/artist/${artist.id}`)}
        style={{ display: 'flex', flexDirection: 'column', gap: 2, width: '100%', alignItems: 'center' }}
      >
        <span className="sp-card__title">{artist.name}</span>
        <span className="sp-card__subtitle">Artist • {artist.origin}</span>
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
      className={`sp-card${compact ? ' sp-carousel__item' : ''}`}
      style={{ width: compact ? undefined : '100%' }}
    >
      <div className="sp-card__art">
        <button
          type="button"
          aria-label={`Open playlist ${playlist.title}`}
          onClick={() => navigate(`/playlist/${playlist.id}`)}
          style={{ display: 'block', width: '100%', height: '100%' }}
        >
          <ArtworkImage src={playlist.artworkUrl} alt={playlist.title} style={{ width: '100%', height: '100%' }} />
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
            width: 36,
            height: 36,
            minWidth: 36,
            minHeight: 36,
            backgroundColor: 'rgba(0,0,0,0.62)',
            borderColor: 'rgba(255,255,255,0.16)',
          }}
        >
          <Share2 size={13} />
        </button>
        {playlist.trackIds[0] && (
          <button
            type="button"
            className="sp-play-fab"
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
        style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 2 }}
      >
        <span className="sp-card__title">{playlist.title}</span>
        <span className="sp-card__subtitle">
          By {playlist.creatorName} • {playlist.trackIds.length} songs
        </span>
      </button>

      {shareOpen && (
        <SharePlaylistModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          playlist={playlist}
          tracks={tracks}
        />
      )}
    </article>
  );
}

export function GenreCard({ genre }: { genre: Genre }) {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() => navigate(`/genre/${genre.id}`)}
      className="sp-genre-tile"
      style={{
        background: `linear-gradient(135deg, ${genre.accentTint} 0%, #1e1e1e 110%)`,
      }}
    >
      <span className="sp-genre-tile__title">{genre.name}</span>
      {genre.artworkUrl && (
        <span className="sp-genre-tile__art" aria-hidden="true">
          <ArtworkImage src={genre.artworkUrl} alt="" style={{ width: '100%', height: '100%' }} />
        </span>
      )}
    </button>
  );
}
