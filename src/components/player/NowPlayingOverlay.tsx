import {
  ChevronLeft,
  Headphones,
  Heart,
  Info,
  ListMusic,
  Mic2,
  MoreVertical,
  Repeat,
  Repeat1,
  Shuffle,
  SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { PLAYBACK_SPEED_STEPS } from '../../audio/playback/PlaybackEnhancements';
import { usePlayer } from '../../context/PlayerContext';
import { SpectrumVisualizer } from '../audio/SpectrumVisualizer';
import { QualityBadge } from '../ui/QualityBadge';
import { CircularArtwork } from './CircularArtwork';
import { PlaybackControls } from './PlaybackControls';
import { PlaybackOrbit } from './PlaybackOrbit';
import { WaveformProgress } from './WaveformProgress';

export function NowPlayingOverlay() {
  const navigate = useNavigate();
  const {
    currentTrack,
    isPlaying,
    isLoadingAudio,
    isBuffering,
    playbackError,
    positionSec,
    durationSec,
    volume,
    muted,
    playbackRate,
    shuffle,
    repeat,
    audioEnergy,
    isNowPlayingOpen,
    closeNowPlaying,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    skipBy,
    setVolume,
    toggleMute,
    setPlaybackRate,
    toggleShuffle,
    cycleRepeat,
    isLiked,
    toggleLike,
    setQueueOpen,
    setLyricsOpen,
    setAudioInfoOpen,
    activeOutputDevice,
    visualizationConfig,
    abLoop,
    setAbPointAAtCurrent,
    setAbPointBAtCurrent,
    clearAbLoopPoints,
  } = usePlayer();

  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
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
  const progressRatio = positionSec / safeDur;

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

    if (Math.abs(dy) > 78 && Math.abs(dy) > Math.abs(dx) * 1.5) {
      if (dy > 0) closeNowPlaying();
      else setQueueOpen(true);
    } else if (Math.abs(dx) > 68 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      if (dx < 0) nextTrack();
      else prevTrack();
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
        backgroundColor: 'var(--v-bg)',
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Full-bleed blurred album artwork atmospheric backdrop */}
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
        <img
          src={currentTrack.artworkUrl}
          alt=""
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            filter: 'blur(18px) saturate(135%)',
            transform: 'scale(1.08)',
            opacity: 0.62,
          }}
        />
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(180deg, rgba(24, 10, 14, 0.56) 0%, rgba(44, 12, 20, 0.36) 44%, rgba(16, 8, 11, 0.92) 100%)',
          }}
        />
      </div>

      {/* Main Content Container */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        style={{
          position: 'relative',
          zIndex: 2,
          flex: 1,
          width: '100%',
          maxWidth: 1120,
          margin: '0 auto',
          padding:
            'calc(14px + env(safe-area-inset-top, 0px)) 20px calc(24px + env(safe-area-inset-bottom, 0px))',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        {/* Top Bar matching Phone 3 */}
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'relative',
          }}
        >
          <button
            type="button"
            className="v-icon-btn v-glass"
            aria-label="Minimise Now Playing"
            onClick={closeNowPlaying}
            style={{ width: 42, height: 42, minWidth: 42, minHeight: 42 }}
          >
            <ChevronLeft size={20} />
          </button>

          <span style={{ fontSize: 16, fontWeight: 500, letterSpacing: '-0.01em' }}>Playing</span>

          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="v-icon-btn v-glass"
              aria-label="More playback options"
              aria-expanded={moreMenuOpen}
              onClick={() => setMoreMenuOpen((o) => !o)}
              style={{ width: 42, height: 42, minWidth: 42, minHeight: 42 }}
            >
              <MoreVertical size={18} />
            </button>

            {moreMenuOpen && (
              <div
                role="menu"
                className="v-glass v-glass--strong"
                style={{
                  position: 'absolute',
                  right: 0,
                  top: 48,
                  width: 224,
                  borderRadius: 16,
                  padding: 6,
                  zIndex: 20,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                <button
                  type="button"
                  role="menuitem"
                  className="v-btn v-btn--ghost"
                  style={{ justifyContent: 'flex-start', minHeight: 38, borderRadius: 10, padding: '0 10px' }}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setQueueOpen(true);
                  }}
                >
                  <ListMusic size={15} /> Playback Queue
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="v-btn v-btn--ghost"
                  style={{ justifyContent: 'flex-start', minHeight: 38, borderRadius: 10, padding: '0 10px' }}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setLyricsOpen(true);
                  }}
                >
                  <Mic2 size={15} /> Lyrics
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="v-btn v-btn--ghost"
                  style={{ justifyContent: 'flex-start', minHeight: 38, borderRadius: 10, padding: '0 10px' }}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setAudioInfoOpen(true);
                  }}
                >
                  <Info size={15} /> Audio Information
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="v-btn v-btn--ghost"
                  style={{ justifyContent: 'flex-start', minHeight: 38, borderRadius: 10, padding: '0 10px' }}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    closeNowPlaying();
                    navigate('/audio');
                  }}
                >
                  <SlidersHorizontal size={15} /> Equalizer & DAC
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="v-btn v-btn--ghost"
                  style={{ justifyContent: 'flex-start', minHeight: 38, borderRadius: 10, padding: '0 10px' }}
                  onClick={() => {
                    toggleShuffle();
                    setMoreMenuOpen(false);
                  }}
                >
                  <Shuffle size={15} /> Shuffle: {shuffle ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="v-btn v-btn--ghost"
                  style={{ justifyContent: 'flex-start', minHeight: 38, borderRadius: 10, padding: '0 10px' }}
                  onClick={() => {
                    cycleRepeat();
                    setMoreMenuOpen(false);
                  }}
                >
                  {repeat === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />} Repeat: {repeat}
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Responsive Core Layout: Vertical on Mobile (Phone 3), Two-Region on Desktop */}
        <div className="v-nowplaying-grid">
          {/* Circular Artwork & Concentric Orbit */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <PlaybackOrbit
              progressRatio={progressRatio}
              volume={volume}
              muted={muted}
              isPlaying={isPlaying}
              audioEnergy={audioEnergy}
              onToggleMute={toggleMute}
              onVolumeUp={() => setVolume(Math.min(1, volume + 0.12))}
              size={204}
            >
              <CircularArtwork
                src={currentTrack.artworkUrl}
                alt={`${currentTrack.albumTitle} circular cover art`}
                size={204}
                isPlaying={isPlaying}
              />
            </PlaybackOrbit>
          </div>

          {/* Unified Frosted Glass Player Card matching Phone 3 */}
          <section
            aria-label="Track controls"
            className="v-glass"
            style={{
              width: '100%',
              maxWidth: 420,
              margin: '0 auto',
              borderRadius: 26,
              padding: '20px 20px 18px',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              background:
                'linear-gradient(180deg, rgba(72, 34, 38, 0.56) 0%, rgba(30, 14, 18, 0.84) 100%)',
            }}
          >
            {/* Artist + Title + Heart */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <button
                  type="button"
                  onClick={() => {
                    closeNowPlaying();
                    navigate(`/artist/${currentTrack.artistId}`);
                  }}
                  style={{
                    fontSize: 12,
                    color: 'var(--v-text-secondary)',
                    display: 'block',
                    marginBottom: 2,
                  }}
                >
                  By {currentTrack.artistName}
                </button>
                <h1
                  style={{
                    fontSize: 19,
                    fontWeight: 600,
                    letterSpacing: '-0.015em',
                    color: '#ffffff',
                    lineHeight: 1.25,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {currentTrack.title}
                </h1>
              </div>

              <button
                type="button"
                className="v-icon-btn"
                aria-label={liked ? 'Remove from favourites' : 'Add to favourites'}
                aria-pressed={liked}
                onClick={() => toggleLike(currentTrack.id)}
                style={{ width: 44, height: 44 }}
              >
                <Heart
                  size={18}
                  fill={liked ? 'var(--v-accent)' : 'none'}
                  color={liked ? 'var(--v-accent)' : 'currentColor'}
                />
              </button>
            </div>

            {/* Waveform Progress + Optional Live Spectrum */}
            <WaveformProgress
              peaks={currentTrack.waveformPeaks}
              positionSec={positionSec}
              durationSec={safeDur}
              onSeek={seekTo}
              isDemonstration={currentTrack.audioMetadata.isDemonstration}
              abLoop={abLoop}
            />

            <SpectrumVisualizer
              config={visualizationConfig}
              isPlaying={isPlaying}
              height={46}
              barCount={36}
            />

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className={`v-pill ${abLoop.pointASec !== null ? 'v-pill--active' : ''}`}
                  style={{ minHeight: 26, padding: '0 10px', fontSize: 11 }}
                  onClick={setAbPointAAtCurrent}
                >
                  Set A
                </button>
                <button
                  type="button"
                  className={`v-pill ${abLoop.pointBSec !== null ? 'v-pill--active' : ''}`}
                  style={{ minHeight: 26, padding: '0 10px', fontSize: 11 }}
                  onClick={setAbPointBAtCurrent}
                >
                  Set B
                </button>
                {(abLoop.pointASec !== null || abLoop.pointBSec !== null) && (
                  <button
                    type="button"
                    className="v-pill"
                    style={{ minHeight: 26, padding: '0 10px', fontSize: 11 }}
                    onClick={clearAbLoopPoints}
                  >
                    Clear A–B
                  </button>
                )}
              </div>
              <button
                type="button"
                className="v-pill"
                style={{ minHeight: 26, padding: '0 10px', fontSize: 11 }}
                onClick={() => {
                  closeNowPlaying();
                  navigate('/audio');
                }}
              >
                <SlidersHorizontal size={12} style={{ marginRight: 4 }} /> EQ &amp; DSP
              </button>
            </div>

            {/* Playback notice banner (unavailable source / decode or network recovery) */}
            {playbackError && (
              <div
                role="status"
                className="v-glass"
                style={{
                  padding: '8px 12px',
                  borderRadius: 12,
                  fontSize: 12,
                  color: 'var(--v-warning)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <span style={{ lineHeight: 1.35 }}>{playbackError.message}</span>
                {playbackError.code === 'UNAVAILABLE_SOURCE' && (
                  <button
                    type="button"
                    className="v-pill v-pill--active"
                    style={{ fontSize: 11, padding: '5px 10px', flexShrink: 0 }}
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

            {/* Main 5-Button Transport Row */}
            <PlaybackControls
              isPlaying={isPlaying}
              isLoading={isLoadingAudio || isBuffering}
              onTogglePlay={togglePlayPause}
              onPrev={prevTrack}
              onNext={nextTrack}
              onSkipBack10={() => skipBy(-10)}
              onSkipForward10={() => skipBy(10)}
            />

            {/* Secondary Audiophile & Utility Row (visible on desktop; mobile uses the top-right ⋮ menu to match Phone 3 cleanly) */}
            <div
              className="v-hide-mobile"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                paddingTop: 8,
                borderTop: '1px solid var(--v-divider)',
              }}
            >
              <button
                type="button"
                className="v-icon-btn v-icon-btn--plain"
                style={{ width: 36, height: 36, minWidth: 36, minHeight: 36, color: shuffle ? 'var(--v-accent)' : 'var(--v-text-secondary)' }}
                aria-label="Toggle shuffle"
                aria-pressed={shuffle}
                onClick={toggleShuffle}
              >
                <Shuffle size={15} />
              </button>

              <button
                type="button"
                onClick={() => setAudioInfoOpen(true)}
                aria-label="View audio quality details"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                {currentTrack.audioMetadata.badges[0] && (
                  <QualityBadge badge={currentTrack.audioMetadata.badges[0]} />
                )}
                <span style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>
                  {currentTrack.audioMetadata.sampleRate}
                </span>
              </button>

              <button
                type="button"
                className="v-badge tabular-nums"
                aria-label={`Cycle playback speed (currently ${playbackRate}x)`}
                onClick={() => {
                  const steps: readonly number[] = PLAYBACK_SPEED_STEPS;
                  const next = steps[(steps.indexOf(playbackRate) + 1) % steps.length];
                  setPlaybackRate(next);
                }}
                style={{ fontSize: 11, cursor: 'pointer' }}
              >
                {playbackRate}x
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <button
                  type="button"
                  className="v-icon-btn v-icon-btn--plain"
                  style={{ width: 36, height: 36, minWidth: 36, minHeight: 36 }}
                  aria-label="Open lyrics"
                  onClick={() => setLyricsOpen(true)}
                >
                  <Mic2 size={15} />
                </button>
                <button
                  type="button"
                  className="v-icon-btn v-icon-btn--plain"
                  style={{ width: 36, height: 36, minWidth: 36, minHeight: 36 }}
                  aria-label="Open playback queue"
                  onClick={() => setQueueOpen(true)}
                >
                  <ListMusic size={15} />
                </button>
                <button
                  type="button"
                  className="v-icon-btn v-icon-btn--plain"
                  style={{ width: 36, height: 36, minWidth: 36, minHeight: 36 }}
                  aria-label={`Output device: ${activeOutputDevice.name}`}
                  onClick={() => {
                    closeNowPlaying();
                    navigate('/audio?tab=devices');
                  }}
                >
                  <Headphones size={15} />
                </button>
                <button
                  type="button"
                  className="v-icon-btn v-icon-btn--plain"
                  style={{ width: 36, height: 36, minWidth: 36, minHeight: 36, color: repeat !== 'off' ? 'var(--v-accent)' : 'var(--v-text-secondary)' }}
                  aria-label={`Cycle repeat (currently ${repeat})`}
                  onClick={cycleRepeat}
                >
                  {repeat === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      <style>{`
        .v-nowplaying-grid {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex: 1;
        }
        @media (min-width: 960px) {
          .v-nowplaying-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            align-items: center;
            gap: 40px;
            padding: 24px 0;
          }
        }
      `}</style>
    </div>
  );
}
