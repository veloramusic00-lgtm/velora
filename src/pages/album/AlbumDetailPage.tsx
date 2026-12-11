import { Bookmark, Check, Image, Play, Share2, Shuffle } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlbumCard } from '../../components/music/MediaCard';
import { TrackRow } from '../../components/music/TrackRow';
import { ArtworkImage } from '../../components/ui/ArtworkImage';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { ALBUMS } from '../../data/catalog';
import { artworkResolver } from '../../music/artwork/services/ArtworkResolver';
import type { ResolvedArtworkRecord } from '../../music/artwork/types/artwork.types';
import { musicBrainzProvider } from '../../music/metadata/providers/MusicBrainzProvider';
import { formatTotalCollectionDuration } from '../../utils/format';

export function AlbumDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { catalogBundle } = useAuthContext();
  const { getTrackById, playTrack } = usePlayer();
  const { savedAlbumIds, toggleSaveAlbum, notify } = useAppState();
  const [resolvedArtwork, setResolvedArtwork] = useState<ResolvedArtworkRecord | null>(null);
  const [lookingUpArt, setLookingUpArt] = useState(false);

  const albumPool = catalogBundle?.albums && catalogBundle.albums.length > 0 ? catalogBundle.albums : ALBUMS;
  const album = albumPool.find((a) => a.id === id) ?? albumPool[0];
  const isSaved = savedAlbumIds.includes(album.id);
  const tracks = album.trackIds
    .map((tid) => getTrackById(tid))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const totalSec = tracks.reduce((sum, t) => sum + t.durationSec, 0);
  const related = albumPool.filter((a) => album.relatedAlbumIds.includes(a.id));

  const availableQualities = Array.from(
    new Set(tracks.flatMap((t) => t.audioMetadata.badges).filter(Boolean))
  );
  const playableCount = tracks.filter(
    (t) => t.sourceKind === 'local-file' || Boolean(t.audioUrl)
  ).length;

  const handleLookupArtwork = async () => {
    setLookingUpArt(true);
    try {
      let releaseMbid = album.musicbrainzReleaseId ?? null;
      let releaseGroupMbid = album.musicbrainzReleaseGroupId ?? null;

      if (!releaseMbid && !releaseGroupMbid) {
        const matches = await musicBrainzProvider.searchReleases(`${album.title} ${album.artistName}`, 3);
        const hit = matches[0];
        if (hit) {
          releaseMbid = hit.mbid ?? null;
          releaseGroupMbid = hit.releaseGroupMbid ?? null;
        }
      }

      const art = await artworkResolver.resolveReleaseArtwork({
        releaseMbid,
        releaseGroupMbid,
        fallbackUrl: album.artworkUrl,
      });
      setResolvedArtwork(art);
      notify(
        art.isFallback
          ? 'No Cover Art Archive entry found; using VELORA curated artwork.'
          : 'Retrieved release cover artwork from Cover Art Archive.',
        art.isFallback ? 'info' : 'success'
      );
    } catch {
      notify('Unable to reach Cover Art Archive right now.', 'warning');
    } finally {
      setLookingUpArt(false);
    }
  };

  const handleShuffle = () => {
    if (tracks.length === 0) return;
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    playTrack(shuffled[0].id, shuffled.map((t) => t.id));
  };

  const handleShare = async () => {
    const shareText = `${album.title} by ${album.artistName} — VELORA`;
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify(`Copied link for "${album.title}"`, 'success');
    } catch {
      notify(shareText, 'info');
    }
  };

  const activeCoverUrl =
    resolvedArtwork && !resolvedArtwork.isFallback ? resolvedArtwork.hiResUrl : album.artworkUrl;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 26, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header
        className="v-card"
        style={{
          padding: 24,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          gap: 24,
          background:
            'linear-gradient(135deg, rgba(62, 24, 23, 0.58) 0%, var(--v-surface-solid) 75%)',
        }}
      >
        <div style={{ width: 196, maxWidth: '100%', borderRadius: 16, overflow: 'hidden', flexShrink: 0, boxShadow: '0 16px 36px rgba(0,0,0,0.45)' }}>
          <ArtworkImage src={activeCoverUrl} alt={`${album.title} cover`} eager style={{ width: '100%' }} />
        </div>

        <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--v-accent-soft)' }}>
            {album.albumType} • {album.language}
          </span>
          <h1 style={{ fontSize: 'clamp(24px, 3.6vw, 36px)', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--v-text-primary)' }}>
            {album.title}
          </h1>
          <div style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
            <Link to={`/artist/${album.artistId}`} style={{ fontWeight: 600, color: 'var(--v-text-primary)' }}>
              {album.artistName}
            </Link>
            <span> • {album.releaseYear} • {tracks.length} tracks • {formatTotalCollectionDuration(totalSec)}</span>
          </div>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 620 }}>{album.description}</p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {availableQualities.map((q) => (
              <span key={q} className="v-badge">{q}</span>
            ))}
            <span className="v-badge">
              {playableCount > 0 ? `${playableCount} Playable Asset${playableCount === 1 ? '' : 's'}` : 'Metadata Catalogue'}
            </span>
          </div>

          {resolvedArtwork && (
            <div style={{ fontSize: 11.5, color: 'var(--v-text-muted)' }}>
              Artwork Source: {resolvedArtwork.attribution}
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
            {tracks[0] && (
              <button
                type="button"
                className="v-btn v-btn--primary"
                onClick={() => playTrack(tracks[0].id, tracks.map((t) => t.id))}
              >
                <Play size={16} fill="currentColor" /> Play
              </button>
            )}
            <button type="button" className="v-btn v-btn--secondary" onClick={handleShuffle}>
              <Shuffle size={15} /> Shuffle
            </button>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              aria-pressed={isSaved}
              onClick={() => toggleSaveAlbum(album.id, album.title)}
            >
              {isSaved ? <Check size={15} /> : <Bookmark size={15} />}
              <span>{isSaved ? 'Saved' : 'Save'}</span>
            </button>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              disabled={lookingUpArt}
              onClick={() => void handleLookupArtwork()}
            >
              <Image size={15} /> {lookingUpArt ? 'Checking CAA...' : 'Cover Art Archive'}
            </button>
            <button type="button" className="v-icon-btn" aria-label="Share album" onClick={handleShare}>
              <Share2 size={16} />
            </button>
          </div>
        </div>
      </header>

      <section>
        <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Tracklist</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {tracks.map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} queueIds={tracks.map((x) => x.id)} showAlbum={false} />
          ))}
        </div>
      </section>

      {related.length > 0 && (
        <section>
          <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Related Releases</h2>
          <div className="v-media-grid">
            {related.map((rel) => (
              <AlbumCard key={rel.id} album={rel} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
