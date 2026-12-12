import {
  ChevronDown,
  Headphones,
  Heart,
  Info,
  ListMusic,
  Loader2,
  Mic2,
  MoreVertical,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { PLAYBACK_SPEED_STEPS } from '../../audio/playback/PlaybackEnhancements';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';
import { shareContent } from '../../platform';
import { formatDuration } from '../../utils/format';
import { SpectrumVisualizer } from '../audio/SpectrumVisualizer';
import { ProgressSlider } from '../spotify-ui/ProgressSlider';
import { ArtworkImage } from '../ui/ArtworkImage';
import { QualityBadge } from '../ui/QualityBadge';

export function NowPlayingOverlay() {
  const navigate = useNavigate();
  const { notify } = useAppState();
  const {
    currentTrack,
    isPlaying,
    isLoadingAudio,
    isBuffering,
    playbackError,
    isSeekable,
    positionSec,
    durationSec,
    playbackRate,
    shuffle,
    repeat,
    isNowPlayingOpen,
    closeNowPlaying,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    setPlaybackRate,
    toggleShuffle,
    cycleRepeat,
    isLiked,
    toggleLike,
    setQueueOpen,
    openLyricsForTrack,
    openAudioInfoForTrack,
    activeOutputDevice,
    visualizationConfig,
    abLoop,
    setAbPointAAtCurrent,
    setAbPointBAtCurrent,
    clearAbLoopPoints,
  } = usePlayer();

  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [showDspStrip, setShowDspStrip] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!isNowPlayingOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (moreMenuOpen) setMoreMenuOpen(false);
        else closeNowPlaying();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isNowPlayingOpen, moreMenuOpen, closeNowPlaying]);

  if (!isNowPlayingOpen || !currentTrack) return null;

  const liked = isLiked(currentTrack.id);
  const safeDur = Math.max(1, durationSec);
  const busy = isLoadingAudio || isBuffering;

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (t) swipeStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    const t = e.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (Math.abs(dy) > 84 && Math.abs(dy) > Math.abs(dx) * 1.5) {
      if (dy > 0) closeNowPlaying();
      else setQueueOpen(true);
    } else if (Math.abs(dx) > 68 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      if (dx < 0) nextTrack();
      else prevTrack();
    }
  };

  const handleShareTrack = async () => {
    const url = `${window.location.origin}/track/${currentTrack.id}`;
    const outcome = await shareContent({
      title: `${currentTrack.title} — ${currentTrack.artistName}`,
      text: `Listen to ${currentTrack.title} by ${currentTrack.artistName} on VELORA.`,
      url,
    });
    if (outcome.cancelled) return;
    if (outcome.method === 'clipboard') {
      notify('Track link copied to clipboard');
    } else if (!outcome.ok) {
      notify('Unable to share track right now');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Now Playing: ${currentTrack.title}`}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        backgroundColor: '#121212',
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Dynamic Spotify Android Artwork Gradient Backdrop */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          overflow: 'hidden',
        }}
      >
        {currentTrack.artworkUrl && (
          <img
            src={currentTrack.artworkUrl}
            alt=""
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: 'blur(42px) saturate(140%)',
              transform: 'scale(1.16)',
              opacity: 0.45,
            }}
          />
        )}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(180deg, rgba(24, 24, 24, 0.42) 0%, rgba(18, 18, 18, 0.84) 62%, #121212 100%)',
          }}
        />
      </div>

      {/* Main Container */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        style={{
          position: 'relative',
          zIndex: 2,
          flex: 1,
          width: '100%',
          maxWidth: 520,
          margin: '0 auto',
          padding:
            'calc(14px + env(safe-area-inset-top, 0px)) 22px calc(22px + env(safe-area-inset-bottom, 0px))',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        {/* Top Bar */}
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'relative',
            gap: 12,
          }}
        >
          <button
            type="button"
            className="v-icon-btn v-icon-btn--plain"
            aria-label="Minimise Now Playing"
            onClick={closeNowPlaying}
            style={{ width: 42, height: 42, minWidth: 42, minHeight: 42, color: '#ffffff' }}
          >
            <ChevronDown size={26} />
          </button>

          <div style={{ textAlign: 'center', minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: 10,
                fontWeight: 600,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: 'var(--v-text-secondary)',
              }}
            >
              PLAYING FROM ALBUM
            </div>
            <button
              type="button"
              onClick={() => {
                closeNowPlaying();
                const hasAlbumPage =
                  Boolean(currentTrack.albumId) &&
                  !currentTrack.albumId.startsWith('local') &&
                  !currentTrack.albumId.startsWith('ext') &&
                  currentTrack.albumId !== 'standalone';
                navigate(hasAlbumPage ? `/album/${currentTrack.albumId}` : `/track/${currentTrack.id}`);
              }}
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: '#ffffff',
                maxWidth: '100%',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {currentTrack.albumTitle}
            </button>
          </div>

          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="v-icon-btn v-icon-btn--plain"
              aria-label="More playback options"
              aria-expanded={moreMenuOpen}
              onClick={() => setMoreMenuOpen((o) => !o)}
              style={{ width: 42, height: 42, minWidth: 42, minHeight: 42, color: '#ffffff' }}
            >
              <MoreVertical size={20} />
            </button>

            {moreMenuOpen && (
              <div
                role="menu"
                style={{
                  position: 'absolute',
                  right: 0,
                  top: 46,
                  width: 236,
                  borderRadius: 12,
                  backgroundColor: '#282828',
                  border: '1px solid rgba(255,255,255,0.1)',
                  boxShadow: '0 16px 40px rgba(0,0,0,0.6)',
                  padding: 6,
                  zIndex: 25,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                <button
                  type="button"
                  role="menuitem"
                  className="sp-sheet__item"
                  style={{ minHeight: 40, padding: '8px 12px', fontSize: 13.5, borderRadius: 8 }}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    openAudioInfoForTrack(currentTrack.id);
                  }}
                >
                  <Info size={16} /> Audio Quality Details
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sp-sheet__item"
                  style={{ minHeight: 40, padding: '8px 12px', fontSize: 13.5, borderRadius: 8 }}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    closeNowPlaying();
                    navigate('/audio');
                  }}
                >
                  <SlidersHorizontal size={16} /> Equalizer &amp; DSP
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sp-sheet__item"
                  style={{ minHeight: 40, padding: '8px 12px', fontSize: 13.5, borderRadius: 8 }}
                  onClick={() => {
                    setShowDspStrip((s) => !s);
                    setMoreMenuOpen(false);
                  }}
                >
                  <SlidersHorizontal size={16} /> {showDspStrip ? 'Hide' : 'Show'} Spectrum &amp; A–B
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sp-sheet__item"
                  style={{ minHeight: 40, padding: '8px 12px', fontSize: 13.5, borderRadius: 8 }}
                  onClick={() => {
                    const steps: readonly number[] = PLAYBACK_SPEED_STEPS;
                    const next = steps[(steps.indexOf(playbackRate) + 1) % steps.length];
                    setPlaybackRate(next);
                    setMoreMenuOpen(false);
                  }}
                >
                  <Play size={16} /> Speed: {playbackRate}x
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sp-sheet__item"
                  style={{ minHeight: 40, padding: '8px 12px', fontSize: 13.5, borderRadius: 8 }}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    closeNowPlaying();
                    navigate(`/track/${currentTrack.id}`);
                  }}
                >
                  <Info size={16} /> View Track Page
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Centered Large Square Artwork */}
        <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0' }}>
          <div
            style={{
              width: '100%',
              maxWidth: 356,
              aspectRatio: '1 / 1',
              borderRadius: 10,
              overflow: 'hidden',
              boxShadow: '0 20px 52px rgba(0, 0, 0, 0.58)',
              backgroundColor: '#181818',
            }}
          >
            <ArtworkImage
              src={currentTrack.artworkUrl}
              alt={`${currentTrack.albumTitle} cover art`}
              eager
              style={{ width: '100%', height: '100%' }}
            />
          </div>
        </div>

        {/* Optional Audiophile Spectrum & A-B Loop Strip */}
        {showDspStrip && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 12,
              backgroundColor: 'rgba(255,255,255,0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <SpectrumVisualizer
              config={visualizationConfig}
              isPlaying={isPlaying}
              height={42}
              barCount={36}
            />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={`v-pill ${abLoop.pointASec !== null ? 'v-pill--active' : ''}`}
                  style={{ minHeight: 28, padding: '0 10px', fontSize: 11 }}
                  onClick={setAbPointAAtCurrent}
                >
                  Set A
                </button>
                <button
                  type="button"
                  className={`v-pill ${abLoop.pointBSec !== null ? 'v-pill--active' : ''}`}
                  style={{ minHeight: 28, padding: '0 10px', fontSize: 11 }}
                  onClick={setAbPointBAtCurrent}
                >
                  Set B
                </button>
                {(abLoop.pointASec !== null || abLoop.pointBSec !== null) && (
                  <button
                    type="button"
                    className="v-pill"
                    style={{ minHeight: 28, padding: '0 10px', fontSize: 11 }}
                    onClick={clearAbLoopPoints}
                  >
                    Clear A–B
                  </button>
                )}
              </div>
              <span className="tabular-nums" style={{ fontSize: 11, color: 'var(--v-text-secondary)' }}>
                {playbackRate}x
              </span>
            </div>
          </div>
        )}

        {/* Track Title + Artist + Heart */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h1
                style={{
                  fontSize: 22,
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  color: '#ffffff',
                  lineHeight: 1.2,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {currentTrack.title}
              </h1>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  onClick={() => {
                    closeNowPlaying();
                    const hasArtistPage =
                      Boolean(currentTrack.artistId) &&
                      !currentTrack.artistId.startsWith('local') &&
                      !currentTrack.artistId.startsWith('ext') &&
                      currentTrack.artistId !== 'artist-unknown';
                    navigate(hasArtistPage ? `/artist/${currentTrack.artistId}` : `/track/${currentTrack.id}`);
                  }}
                  style={{
                    fontSize: 15,
                    color: 'var(--v-text-secondary)',
                    fontWeight: 500,
                    textAlign: 'left',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {currentTrack.artistName}
                </button>
                {currentTrack.audioMetadata.badges[0] && (
                  <button
                    type="button"
                    onClick={() => openAudioInfoForTrack(currentTrack.id)}
                    aria-label="View audio quality details"
                  >
                    <QualityBadge badge={currentTrack.audioMetadata.badges[0]} />
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              className="v-icon-btn v-icon-btn--plain"
              aria-label={liked ? 'Remove from favourites' : 'Add to favourites'}
              aria-pressed={liked}
              onClick={() => toggleLike(currentTrack.id)}
              style={{ width: 44, height: 44 }}
            >
              <Heart
                size={24}
                fill={liked ? 'var(--v-accent)' : 'none'}
                color={liked ? 'var(--v-accent)' : '#ffffff'}
              />
            </button>
          </div>

          {playbackError && (
            <div
              role="status"
              style={{
                padding: '8px 12px',
                borderRadius: 10,
                backgroundColor: 'rgba(255, 164, 43, 0.14)',
                border: '1px solid rgba(255, 164, 43, 0.35)',
                fontSize: 12,
                color: 'var(--v-warning)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <span>{playbackError.message}</span>
              {playbackError.code === 'UNAVAILABLE_SOURCE' && (
                <button
                  type="button"
                  className="v-pill v-pill--active"
                  style={{ minHeight: 28, fontSize: 11, padding: '0 10px' }}
                  onClick={() => {
                    closeNowPlaying();
                    navigate('/local-music');
                  }}
                >
                  Local Music
                </button>
              )}
            </div>
          )}

          {/* Seek Slider + Timestamps */}
          <div>
            <ProgressSlider
              value={positionSec}
              max={safeDur}
              ariaLabel="Playback position"
              disabled={!isSeekable || durationSec <= 0}
              onChange={seekTo}
            />
            <div
              className="tabular-nums"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11.5,
                color: 'var(--v-text-secondary)',
                marginTop: 2,
              }}
            >
              <span>{formatDuration(positionSec)}</span>
              <span>-{formatDuration(Math.max(0, safeDur - positionSec))}</span>
            </div>
          </div>

          {/* 5-Button Spotify Transport Row */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '4px 0',
            }}
          >
            <button
              type="button"
              className="v-icon-btn v-icon-btn--plain"
              aria-label="Toggle shuffle"
              aria-pressed={shuffle}
              onClick={toggleShuffle}
              style={{
                width: 44,
                height: 44,
                color: shuffle ? 'var(--v-accent)' : '#ffffff',
                position: 'relative',
              }}
            >
              <Shuffle size={20} />
            </button>

            <button
              type="button"
              className="v-icon-btn v-icon-btn--plain"
              aria-label="Previous track"
              onClick={prevTrack}
              style={{ width: 48, height: 48, color: '#ffffff' }}
            >
              <SkipBack size={28} fill="currentColor" />
            </button>

            <button
              type="button"
              aria-label={busy ? 'Buffering' : isPlaying ? 'Pause' : 'Play'}
              onClick={togglePlayPause}
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                backgroundColor: '#ffffff',
                color: '#000000',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
              }}
            >
              {busy ? (
                <Loader2 size={26} className="animate-spin" />
              ) : isPlaying ? (
                <Pause size={26} fill="currentColor" />
              ) : (
                <Play size={26} fill="currentColor" style={{ marginLeft: 3 }} />
              )}
            </button>

            <button
              type="button"
              className="v-icon-btn v-icon-btn--plain"
              aria-label="Next track"
              onClick={nextTrack}
              style={{ width: 48, height: 48, color: '#ffffff' }}
            >
              <SkipForward size={28} fill="currentColor" />
            </button>

            <button
              type="button"
              className="v-icon-btn v-icon-btn--plain"
              aria-label={`Repeat mode: ${repeat}`}
              aria-pressed={repeat !== 'off'}
              onClick={cycleRepeat}
              style={{
                width: 44,
                height: 44,
                color: repeat !== 'off' ? 'var(--v-accent)' : '#ffffff',
              }}
            >
              {repeat === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
            </button>
          </div>

          {/* Bottom Bar: Device, Share, Lyrics, Queue */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: 4,
            }}
          >
            <button
              type="button"
              className="v-icon-btn v-icon-btn--plain"
              aria-label={`Output device: ${activeOutputDevice.name}`}
              onClick={() => {
                closeNowPlaying();
                navigate('/audio?tab=devices');
              }}
              style={{ width: 'auto', padding: '0 6px', gap: 6, color: 'var(--v-text-secondary)' }}
            >
              <Headphones size={18} />
              <span style={{ fontSize: 12, maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {activeOutputDevice.name}
              </span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className="v-icon-btn v-icon-btn--plain"
                aria-label="Share track"
                onClick={handleShareTrack}
                style={{ width: 40, height: 40, color: '#ffffff' }}
              >
                <Share2 size={18} />
              </button>
              <button
                type="button"
                className="v-icon-btn v-icon-btn--plain"
                aria-label="Open lyrics"
                onClick={() => openLyricsForTrack(currentTrack.id)}
                style={{ width: 40, height: 40, color: '#ffffff' }}
              >
                <Mic2 size={18} />
              </button>
              <button
                type="button"
                className="v-icon-btn v-icon-btn--plain"
                aria-label="Open playback queue"
                onClick={() => setQueueOpen(true)}
                style={{ width: 40, height: 40, color: '#ffffff' }}
              >
                <ListMusic size={18} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
