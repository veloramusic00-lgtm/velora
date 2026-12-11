import { Heart, Info, ListPlus, Mic2, Play } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ArtworkImage } from '../../components/ui/ArtworkImage';
import { QualityBadge } from '../../components/ui/QualityBadge';
import { usePlayer } from '../../context/PlayerContext';
import { formatDuration } from '../../utils/format';

export function TrackDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { allTracks, playTrack, addToQueue, isLiked, toggleLike, setLyricsOpen, setAudioInfoOpen } =
    usePlayer();

  const track = allTracks.find((t) => t.id === id) ?? allTracks[0];
  if (!track) return null;
  const liked = isLiked(track.id);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header className="v-card" style={{ padding: 24, display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'center' }}>
        <div style={{ width: 172, borderRadius: 18, overflow: 'hidden', flexShrink: 0 }}>
          <ArtworkImage src={track.artworkUrl} alt={track.title} eager style={{ width: '100%' }} />
        </div>
        <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--v-accent-soft)' }}>Track Details • {track.language}</span>
          <h1 style={{ fontSize: 30, fontWeight: 700 }}>{track.title}</h1>
          <div style={{ fontSize: 14, color: 'var(--v-text-secondary)' }}>
            <Link to={`/artist/${track.artistId}`} style={{ color: 'var(--v-text-primary)', fontWeight: 600 }}>
              {track.artistName}
            </Link>
            <span> • </span>
            <Link to={`/album/${track.albumId}`}>{track.albumTitle}</Link>
            <span> • </span>
            <span className="tabular-nums">{formatDuration(track.durationSec)}</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {track.audioMetadata.badges.map((b) => (
              <QualityBadge key={b} badge={b} />
            ))}
            {track.audioMetadata.isDemonstration && <QualityBadge badge="Demo" />}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
            <button type="button" className="v-btn v-btn--primary" onClick={() => playTrack(track.id)}>
              <Play size={16} fill="currentColor" /> Play
            </button>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => addToQueue(track.id)}>
              <ListPlus size={16} /> Add to Queue
            </button>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => toggleLike(track.id)}>
              <Heart size={16} fill={liked ? 'var(--v-accent)' : 'none'} color={liked ? 'var(--v-accent)' : 'currentColor'} />
              <span>{liked ? 'Favourited' : 'Favourite'}</span>
            </button>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              onClick={() => {
                playTrack(track.id);
                setLyricsOpen(true);
              }}
            >
              <Mic2 size={16} /> Lyrics
            </button>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              onClick={() => {
                playTrack(track.id);
                setAudioInfoOpen(true);
              }}
            >
              <Info size={16} /> Technical Audio
            </button>
          </div>
        </div>
      </header>
    </div>
  );
}
