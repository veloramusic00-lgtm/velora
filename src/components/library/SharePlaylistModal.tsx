import { Check, Copy, Globe, Link2, ListMusic, Lock, RefreshCw, Share2 } from 'lucide-react';
import { useState } from 'react';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { copyTextToClipboard, shareContent } from '../../platform';
import type { Playlist, PlaylistVisibility, Track } from '../../types/velora';
import { ArtworkImage } from '../ui/ArtworkImage';
import { DialogModal } from '../ui/DialogModal';

interface SharePlaylistModalProps {
  open: boolean;
  onClose: () => void;
  playlist: Playlist;
  tracks: Track[];
}

export function SharePlaylistModal({
  open,
  onClose,
  playlist,
  tracks,
}: SharePlaylistModalProps) {
  const { notify } = useAppState();
  const { isAuthenticated, user } = useAuthContext();
  const { updatePlaylistSharing } = usePlayer();
  const [copiedMode, setCopiedMode] = useState<'link' | 'tracklist' | null>(null);
  const [updatingSharing, setUpdatingSharing] = useState(false);

  const isOwnedUserPlaylist =
    isAuthenticated && !playlist.isSystem && playlist.userId === user?.id;
  const visibility: PlaylistVisibility = playlist.visibility ?? (playlist.isSystem ? 'public' : 'private');
  const tokenQuery =
    visibility === 'unlisted' && playlist.shareToken ? `?token=${playlist.shareToken}` : '';
  const shareUrl = `${window.location.origin}/playlist/${playlist.id}${tokenQuery}`;
  const canUseWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleVisibilityChange = async (nextVis: PlaylistVisibility, regenerate = false) => {
    setUpdatingSharing(true);
    await updatePlaylistSharing(playlist.id, nextVis, regenerate);
    setUpdatingSharing(false);
  };

  const handleCopyLink = async () => {
    const copied = await copyTextToClipboard(shareUrl);
    setCopiedMode('link');
    notify(
      copied ? 'Playlist link copied to clipboard' : 'Playlist link ready to share',
      copied ? 'success' : 'info'
    );
    window.setTimeout(() => setCopiedMode((curr) => (curr === 'link' ? null : curr)), 2000);
  };

  const handleCopyTracklist = async () => {
    const lines = [
      `${playlist.title} — curated by ${playlist.creatorName} (${tracks.length} songs)`,
      ...tracks.map((trk, idx) => `${idx + 1}. ${trk.title} — ${trk.artistName}`),
      '',
      shareUrl,
    ].join('\n');
    const copied = await copyTextToClipboard(lines);
    setCopiedMode('tracklist');
    notify(
      copied ? 'Playlist tracklist copied to clipboard' : 'Tracklist prepared to share',
      copied ? 'success' : 'info'
    );
    window.setTimeout(() => setCopiedMode((curr) => (curr === 'tracklist' ? null : curr)), 2000);
  };

  const handleNativeShare = async () => {
    if (!canUseWebShare) {
      await handleCopyLink();
      return;
    }
    const outcome = await shareContent({
      title: `${playlist.title} • VELORA`,
      text: `Listen to "${playlist.title}" curated by ${playlist.creatorName} on VELORA.`,
      url: shareUrl,
    });
    if (outcome.cancelled) return;
    if (outcome.ok) {
      notify(
        outcome.method === 'clipboard'
          ? 'Playlist link copied to clipboard'
          : `Shared "${playlist.title}"`,
        'success'
      );
      if (outcome.method !== 'clipboard') onClose();
    } else {
      await handleCopyLink();
    }
  };

  return (
    <DialogModal open={open} onClose={onClose} title="Share Playlist" maxWidth={460}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div
          className="v-card"
          style={{
            padding: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div style={{ width: 56, height: 56, borderRadius: 12, overflow: 'hidden', flexShrink: 0 }}>
            <ArtworkImage src={playlist.artworkUrl} alt={playlist.title} style={{ width: '100%' }} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: 15,
                fontWeight: 600,
                color: 'var(--v-text-primary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {playlist.title}
            </div>
            <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 2 }}>
              By {playlist.creatorName} • {tracks.length} songs •{' '}
              <span style={{ textTransform: 'capitalize' }}>{visibility}</span>
            </div>
          </div>
        </div>

        {isOwnedUserPlaylist && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--v-text-secondary)' }}>
              Playlist Visibility & Sharing Access
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                disabled={updatingSharing}
                className={`v-pill ${visibility === 'private' ? 'v-pill--active' : ''}`}
                onClick={() => void handleVisibilityChange('private')}
              >
                <Lock size={13} /> Private
              </button>
              <button
                type="button"
                disabled={updatingSharing}
                className={`v-pill ${visibility === 'unlisted' ? 'v-pill--active' : ''}`}
                onClick={() => void handleVisibilityChange('unlisted')}
              >
                <Link2 size={13} /> Unlisted Link
              </button>
              <button
                type="button"
                disabled={updatingSharing}
                className={`v-pill ${visibility === 'public' ? 'v-pill--active' : ''}`}
                onClick={() => void handleVisibilityChange('public')}
              >
                <Globe size={13} /> Public
              </button>
            </div>
            {visibility === 'private' && (
              <p style={{ fontSize: 12, color: 'var(--v-text-muted)' }}>
                Private playlists cannot be opened by other accounts until switched to Unlisted Link or Public.
              </p>
            )}
            {visibility === 'unlisted' && (
              <button
                type="button"
                className="v-btn v-btn--ghost"
                disabled={updatingSharing}
                style={{ alignSelf: 'flex-start', minHeight: 34, padding: '0 10px', fontSize: 12 }}
                onClick={() => void handleVisibilityChange('unlisted', true)}
              >
                <RefreshCw size={13} /> Regenerate Share Token
              </button>
            )}
          </div>
        )}

        {!isOwnedUserPlaylist && !playlist.dbId && (
          <div className="v-card" style={{ padding: 10, fontSize: 12, color: 'var(--v-warning)' }}>
            This playlist is stored only in your local browser session. Sign in to generate cloud-accessible public or unlisted links across devices.
          </div>
        )}

        <div
          className="v-input"
          aria-label="Shareable playlist URL"
          style={{
            display: 'flex',
            alignItems: 'center',
            fontSize: 12,
            color: 'var(--v-text-secondary)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {shareUrl}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="v-btn v-btn--primary"
            style={{ flex: '1 1 160px' }}
            onClick={handleCopyLink}
          >
            {copiedMode === 'link' ? <Check size={15} /> : <Copy size={15} />}
            {copiedMode === 'link' ? 'Link Copied' : 'Copy Link'}
          </button>

          <button
            type="button"
            className="v-btn v-btn--secondary"
            style={{ flex: '1 1 160px' }}
            onClick={handleCopyTracklist}
          >
            {copiedMode === 'tracklist' ? <Check size={15} /> : <ListMusic size={15} />}
            {copiedMode === 'tracklist' ? 'Tracklist Copied' : 'Copy Tracklist'}
          </button>
        </div>

        {canUseWebShare && (
          <button
            type="button"
            className="v-btn v-btn--secondary"
            style={{ width: '100%' }}
            onClick={handleNativeShare}
          >
            <Share2 size={15} /> Share via Device
          </button>
        )}
      </div>
    </DialogModal>
  );
}
