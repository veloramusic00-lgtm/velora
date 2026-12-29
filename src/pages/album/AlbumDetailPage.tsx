import { Bookmark, Check, Disc3, Image, Play, Share2, Shuffle } from 'lucide-react';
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
import { shareContent } from '../../platform';
import { deriveInitials, formatTotalCollectionDuration } from '../../utils/format';

export function AlbumDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { catalogBundle } = useAuthContext();
  const { getTrackById, playTrack } = usePlayer();
  const { savedAlbumIds, toggleSaveAlbum, notify } = useAppState();
  const [resolvedArtwork, setResolvedArtwork] = useState<ResolvedArtworkRecord | null>(null);
  const [lookingUpArt, setLookingUpArt] = useState(false);

  const albumPool = catalogBundle?.albums && catalogBundle.albums.length > 0 ? catalogBundle.albums : ALBUMS;
  const album = id ? albumPool.find((a) => a.id === id) ?? null : null;
  if (!album) {
    return (
      <div style={{ paddingTop: 'calc(24px + env(safe-area-inset-top, 0px))' }}>
        <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <Disc3 size={30} color="var(--v-text-muted)" />
          <h1 style={{ fontSize: 22, fontWeight: 600 }}>Album Not Found</h1>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 420 }}>
            This album is not present in your library or verified catalogue. Search open music sources or import your local release files.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Link to="/search" className="v-btn v-btn--primary">Search Albums</Link>
            <Link to="/local-music" className="v-btn v-btn--secondary">Local Music</Link>
          </div>
        </div>
      </div>
    );
  }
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
          ? 'No verified release artwork found; showing placeholder.'
          : 'Updated release cover art.',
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
    const outcome = await shareContent({
      title: shareText,
      text: `Listen to ${album.title} by ${album.artistName} on VELORA.`,
      url: window.location.href,
    });
    if (outcome.cancelled) return;
    if (outcome.ok) {
      notify(
        outcome.method === 'clipboard'
          ? `Copied link for "${album.title}"`
          : `Shared "${album.title}"`,
        'success'
      );
    } else {
      notify(shareText, 'info');
    }
  };

  const activeCoverUrl =
    resolvedArtwork && !resolvedArtwork.isFallback ? resolvedArtwork.hiResUrl : album.artworkUrl;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingTop: 'calc(8px + env(safe-area-inset-top, 0px))' }}>
      <header
        style={{
          padding: '20px 16px 16px',
          borderRadius: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          background:
            'linear-gradient(180deg, rgba(48, 48, 48, 0.72) 0%, rgba(18, 18, 18, 0.96) 100%)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <div style={{ width: 208, maxWidth: '72vw', aspectRatio: '1 / 1', borderRadius: 8, overflow: 'hidden', boxShadow: '0 18px 44px rgba(0,0,0,0.55)' }}>
            <ArtworkImage
              src={activeCoverUrl}
              alt={`${album.title} cover`}
              eager
              initials={deriveInitials(album.title)}
              style={{ width: '100%', height: '100%' }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <h1 style={{ fontSize: 'clamp(22px, 4vw, 34px)', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--v-text-primary)' }}>
            {album.title}
          </h1>
          <div style={{ fontSize: 13.5, color: 'var(--v-text-secondary)' }}>
            {album.artistId && !album.artistId.startsWith('artist-unknown') && !album.artistId.startsWith('ext') && !album.artistId.startsWith('local') ? (
              <Link to={`/artist/${album.artistId}`} style={{ fontWeight: 700, color: 'var(--v-text-primary)' }}>
                {album.artistName}
              </Link>
            ) : (
              <span style={{ fontWeight: 700, color: 'var(--v-text-primary)' }}>{album.artistName}</span>
            )}
            <span> • {album.albumType} • {album.releaseYear} • {tracks.length} songs</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--v-text-muted)' }}>
            {formatTotalCollectionDuration(totalSec)} • {playableCount > 0 ? `${playableCount} Playable` : 'No playable audio available'}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
            {availableQualities.map((q) => (
              <span key={q} className="v-badge">{q}</span>
            ))}
          </div>

          {resolvedArtwork && (
            <div style={{ fontSize: 11.5, color: 'var(--v-text-muted)' }}>
              Artwork Source: {resolvedArtwork.attribution}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5 }}
              aria-pressed={isSaved}
              onClick={() => toggleSaveAlbum(album.id, album.title)}
            >
              {isSaved ? <Check size={14} /> : <Bookmark size={14} />}
              <span>{isSaved ? 'Saved' : 'Save'}</span>
            </button>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5 }}
              disabled={lookingUpArt}
              onClick={() => void handleLookupArtwork()}
            >
              <Image size={14} /> {lookingUpArt ? 'Searching…' : 'Find Cover Art'}
            </button>
            <button type="button" className="v-icon-btn v-icon-btn--plain" aria-label="Share album" onClick={handleShare}>
              <Share2 size={18} />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className="v-icon-btn v-icon-btn--plain" aria-label="Shuffle album" onClick={handleShuffle}>
              <Shuffle size={20} color="var(--v-accent)" />
            </button>
            {tracks[0] && (
              <button
                type="button"
                className="sp-play-fab"
                aria-label="Play"
                onClick={() => playTrack(tracks[0].id, tracks.map((t) => t.id))}
              >
                <Play size={22} fill="currentColor" style={{ marginLeft: 2 }} />
              </button>
            )}
          </div>
        </div>
      </header>

      <section>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {tracks.map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} queueIds={tracks.map((x) => x.id)} showAlbum={false} />
          ))}
        </div>
      </section>

      {related.length > 0 && (
        <section>
          <h2 className="sp-section-head__title" style={{ fontSize: 18, marginBottom: 12 }}>More releases</h2>
          <div className="sp-carousel">
            {related.map((rel) => (
              <AlbumCard key={rel.id} album={rel} compact />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
