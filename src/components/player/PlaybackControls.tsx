import { Loader2, Pause, Play, RotateCcw, RotateCw, SkipBack, SkipForward } from 'lucide-react';

interface PlaybackControlsProps {
  isPlaying: boolean;
  isLoading?: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSkipBack10: () => void;
  onSkipForward10: () => void;
  canSkip?: boolean;
}

export function PlaybackControls({
  isPlaying,
  isLoading = false,
  onTogglePlay,
  onPrev,
  onNext,
  onSkipBack10,
  onSkipForward10,
  canSkip = true,
}: PlaybackControlsProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        width: '100%',
        maxWidth: 320,
        margin: '0 auto',
      }}
    >
      <button
        type="button"
        className="v-icon-btn v-icon-btn--plain"
        aria-label="Previous track"
        disabled={!canSkip}
        onClick={onPrev}
      >
        <SkipBack size={20} />
      </button>

      <button
        type="button"
        className="v-icon-btn v-icon-btn--plain"
        aria-label="Rewind 10 seconds"
        onClick={onSkipBack10}
        style={{ position: 'relative' }}
      >
        <RotateCcw size={21} />
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            fontSize: 8.5,
            fontWeight: 700,
            marginTop: 1,
          }}
        >
          10
        </span>
      </button>

      <button
        type="button"
        className="v-orb-btn"
        aria-label={isLoading ? 'Loading audio' : isPlaying ? 'Pause playback' : 'Play track'}
        onClick={onTogglePlay}
        style={{ width: 58, height: 58 }}
      >
        {isLoading ? (
          <Loader2 size={22} className="animate-spin" />
        ) : isPlaying ? (
          <Pause size={22} fill="currentColor" />
        ) : (
          <Play size={22} fill="currentColor" style={{ marginLeft: 2 }} />
        )}
      </button>

      <button
        type="button"
        className="v-icon-btn v-icon-btn--plain"
        aria-label="Forward 10 seconds"
        onClick={onSkipForward10}
        style={{ position: 'relative' }}
      >
        <RotateCw size={21} />
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            fontSize: 8.5,
            fontWeight: 700,
            marginTop: 1,
          }}
        >
          10
        </span>
      </button>

      <button
        type="button"
        className="v-icon-btn v-icon-btn--plain"
        aria-label="Next track"
        disabled={!canSkip}
        onClick={onNext}
      >
        <SkipForward size={20} />
      </button>
    </div>
  );
}
