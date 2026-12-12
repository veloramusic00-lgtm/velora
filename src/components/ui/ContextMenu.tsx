import {
  Disc3,
  Download,
  Heart,
  Info,
  ListMusic,
  ListPlus,
  Mic2,
  Play,
  Share2,
  SkipForward,
  User,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';
import { shareContent } from '../../platform';
import { ArtworkImage } from './ArtworkImage';

export function ContextMenu() {
  const { contextMenu, closeContextMenu, openAddToPlaylistModal, notify } = useAppState();
  const {
    playTrack,
    playNext,
    addToQueue,
    isLiked,
    toggleLike,
    openAudioInfoForTrack,
    openLyricsForTrack,
    downloadTrackOffline,
  } = usePlayer();
  const navigate = useNavigate();
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!contextMenu) return;

    const frameId = window.requestAnimationFrame(() => {
      const firstItem = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
      firstItem?.focus();
    });

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeContextMenu();
        return;
      }
      if (!menuRef.current) return;
      const items = Array.from(
        menuRef.current.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
      );
      if (items.length === 0) return;
      const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(currentIdx + 1) % items.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(currentIdx <= 0 ? items.length - 1 : currentIdx - 1)].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1].focus();
      }
    };
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeContextMenu();
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handleOutside);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handleOutside);
    };
  }, [contextMenu, closeContextMenu]);

  if (!contextMenu) return null;

  const { track, x, y } = contextMenu;
  const liked = isLiked(track.id);
  const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;

  const clampedLeft =
    typeof window !== 'undefined' ? Math.min(Math.max(12, x), window.innerWidth - 252) : x;
  const clampedTop =
    typeof window !== 'undefined' ? Math.min(Math.max(12, y), Math.max(12, window.innerHeight - 490)) : y;

  const runAction = (fn: () => void) => {
    fn();
    closeContextMenu();
  };

  const actions = [
    { label: 'Play Now', icon: Play, onClick: () => playTrack(track.id) },
    { label: 'Play Next', icon: SkipForward, onClick: () => playNext(track.id) },
    { label: 'Add to Queue', icon: ListPlus, onClick: () => addToQueue(track.id) },
    {
      label: liked ? 'Remove Favourite' : 'Add to Favourites',
      icon: Heart,
      onClick: () => toggleLike(track.id),
    },
    { label: 'Add to Playlist', icon: ListMusic, onClick: () => openAddToPlaylistModal(track) },
    ...(track.artistId && !track.artistId.startsWith('local') && !track.artistId.startsWith('ext')
      ? [{ label: 'View Artist', icon: User, onClick: () => navigate(`/artist/${track.artistId}`) }]
      : []),
    ...(track.albumId && !track.albumId.startsWith('local') && !track.albumId.startsWith('ext')
      ? [{ label: 'View Album', icon: Disc3, onClick: () => navigate(`/album/${track.albumId}`) }]
      : []),
    {
      label: 'Share Track',
      icon: Share2,
      onClick: () => {
        void shareContent({
          title: `${track.title} — ${track.artistName}`,
          text: `Listen to ${track.title} by ${track.artistName} on VELORA.`,
          url: `${window.location.origin}/track/${track.id}`,
        }).then((outcome) => {
          if (outcome.cancelled) return;
          if (outcome.ok) {
            notify(
              outcome.method === 'clipboard' ? 'Track link copied to clipboard' : 'Shared track',
              'success'
            );
          } else {
            notify('Unable to share track right now', 'info');
          }
        });
      },
    },
    {
      label: 'Lyrics',
      icon: Mic2,
      onClick: () => openLyricsForTrack(track.id),
    },
    {
      label: 'Audio Information',
      icon: Info,
      onClick: () => openAudioInfoForTrack(track.id),
    },
    ...(track.downloadEligible !== false && (track.sourceKind === 'remote-url' || track.sourceKind === 'supabase-storage')
      ? [{ label: 'Save Offline', icon: Download, onClick: () => void downloadTrackOffline(track) }]
      : []),
  ];

  if (isMobileViewport) {
    return (
      <div
        className="sp-sheet-backdrop"
        role="presentation"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) closeContextMenu();
        }}
      >
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Actions for ${track.title}`}
          className="sp-sheet"
        >
          <div className="sp-sheet__handle" aria-hidden="true" />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '10px 18px 14px',
              borderBottom: '1px solid var(--v-divider)',
            }}
          >
            <div style={{ width: 46, height: 46, borderRadius: 4, overflow: 'hidden', flexShrink: 0 }}>
              <ArtworkImage src={track.artworkUrl} alt={track.title} style={{ width: '100%', height: '100%' }} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {track.title}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--v-text-secondary)' }}>{track.artistName}</div>
            </div>
          </div>

          <div style={{ overflowY: 'auto', padding: '4px 0 8px' }}>
            {actions.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  className="sp-sheet__item"
                  onClick={() => runAction(item.onClick)}
                >
                  <Icon size={18} aria-hidden="true" style={{ color: 'var(--v-text-secondary)' }} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Actions for ${track.title}`}
      style={{
        position: 'fixed',
        top: clampedTop,
        left: clampedLeft,
        width: 236,
        zIndex: 1200,
        borderRadius: 12,
        backgroundColor: '#282828',
        border: '1px solid rgba(255,255,255,0.1)',
        boxShadow: '0 16px 40px rgba(0,0,0,0.58)',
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

      {actions.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            className="sp-sheet__item"
            style={{
              minHeight: 36,
              padding: '0 10px',
              fontSize: 13,
              borderRadius: 8,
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
