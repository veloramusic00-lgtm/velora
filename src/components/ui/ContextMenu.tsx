import {
  Disc3,
  Download,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  Play,
  SkipForward,
  User,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';

export function ContextMenu() {
  const { contextMenu, closeContextMenu, openAddToPlaylistModal } = useAppState();
  const { playTrack, playNext, addToQueue, isLiked, toggleLike, setAudioInfoOpen, startDemoDownload } =
    usePlayer();
  const navigate = useNavigate();
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!contextMenu) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeContextMenu();
    };
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeContextMenu();
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handleOutside);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handleOutside);
    };
  }, [contextMenu, closeContextMenu]);

  if (!contextMenu) return null;

  const { track, x, y } = contextMenu;
  const liked = isLiked(track.id);

  const clampedLeft =
    typeof window !== 'undefined' ? Math.min(Math.max(12, x), window.innerWidth - 236) : x;
  const clampedTop =
    typeof window !== 'undefined' ? Math.min(Math.max(12, y), window.innerHeight - 350) : y;

  const runAction = (fn: () => void) => {
    fn();
    closeContextMenu();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Actions for ${track.title}`}
      className="v-glass v-glass--strong"
      style={{
        position: 'fixed',
        top: clampedTop,
        left: clampedLeft,
        width: 224,
        zIndex: 1200,
        borderRadius: 16,
        padding: 6,
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      }}
    >
      <div
        style={{
          padding: '8px 10px 6px',
          borderBottom: '1px solid var(--v-divider)',
          marginBottom: 4,
        }}
      >
        <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {track.title}
        </div>
        <div style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>{track.artistName}</div>
      </div>

      {[
        { label: 'Play Now', icon: Play, onClick: () => playTrack(track.id) },
        { label: 'Play Next', icon: SkipForward, onClick: () => playNext(track.id) },
        { label: 'Add to Queue', icon: ListPlus, onClick: () => addToQueue(track.id) },
        {
          label: liked ? 'Remove Favourite' : 'Add to Favourites',
          icon: Heart,
          onClick: () => toggleLike(track.id),
        },
        { label: 'Add to Playlist', icon: ListMusic, onClick: () => openAddToPlaylistModal(track) },
        { label: 'Open Album', icon: Disc3, onClick: () => navigate(`/album/${track.albumId}`) },
        { label: 'Open Artist', icon: User, onClick: () => navigate(`/artist/${track.artistId}`) },
        {
          label: 'Audio Information',
          icon: Info,
          onClick: () => {
            playTrack(track.id);
            setAudioInfoOpen(true);
          },
        },
        { label: 'Demo Cache Track', icon: Download, onClick: () => startDemoDownload(track.id) },
      ].map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            className="v-btn v-btn--ghost"
            style={{
              width: '100%',
              justifyContent: 'flex-start',
              minHeight: 36,
              padding: '0 10px',
              fontSize: 13,
              borderRadius: 10,
            }}
            onClick={() => runAction(item.onClick)}
          >
            <Icon size={15} aria-hidden="true" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
