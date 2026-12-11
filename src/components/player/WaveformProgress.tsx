import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import type { AbRepeatLoop } from '../../audio/types/dsp.types';
import { formatDuration } from '../../utils/format';

interface WaveformProgressProps {
  peaks: number[];
  positionSec: number;
  durationSec: number;
  onSeek: (seconds: number) => void;
  isDemonstration?: boolean;
  abLoop?: AbRepeatLoop;
}

export function WaveformProgress({
  peaks,
  positionSec,
  durationSec,
  onSeek,
  isDemonstration = true,
  abLoop,
}: WaveformProgressProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const safeDuration = Math.max(1, durationSec);
  const ratio = Math.max(0, Math.min(1, positionSec / safeDuration));

  const seekFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(pct * safeDuration);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekFromClientX(e.clientX);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    seekFromClientX(e.clientX);
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onSeek(Math.min(safeDuration, positionSec + 5));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onSeek(Math.max(0, positionSec - 5));
    }
  };

  const bars = peaks.length > 0 ? peaks : Array.from({ length: 44 }, () => 0.5);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
      <div
        ref={containerRef}
        role="slider"
        tabIndex={0}
        aria-label={isDemonstration ? 'Track playback progress (demonstration waveform)' : 'Track playback progress'}
        aria-valuemin={0}
        aria-valuemax={Math.round(safeDuration)}
        aria-valuenow={Math.round(positionSec)}
        aria-valuetext={`${formatDuration(positionSec)} of ${formatDuration(safeDuration)}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onKeyDown={handleKeyDown}
        style={{
          position: 'relative',
          height: 44,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 3,
          cursor: 'pointer',
          touchAction: 'none',
          padding: '4px 0',
        }}
      >
        {bars.map((peak, idx) => {
          const barRatio = (idx + 0.5) / bars.length;
          const played = barRatio <= ratio;
          const heightPx = Math.max(8, Math.round(peak * 34));
          return (
            <span
              key={idx}
              aria-hidden="true"
              style={{
                flex: 1,
                maxWidth: 4,
                minWidth: 2,
                height: heightPx,
                borderRadius: 999,
                backgroundColor: played ? 'var(--v-accent-waveform)' : 'rgba(255, 255, 255, 0.72)',
                transition: 'background-color 110ms linear',
              }}
            />
          );
        })}

        {abLoop?.pointASec !== null && abLoop?.pointASec !== undefined && (
          <span
            aria-label={`Loop point A at ${formatDuration(abLoop.pointASec)}`}
            style={{
              position: 'absolute',
              left: `${Math.min(99, (abLoop.pointASec / safeDuration) * 100)}%`,
              top: 2,
              bottom: 2,
              width: 2,
              backgroundColor: 'var(--v-accent-soft)',
              pointerEvents: 'none',
            }}
          />
        )}
        {abLoop?.pointBSec !== null && abLoop?.pointBSec !== undefined && (
          <span
            aria-label={`Loop point B at ${formatDuration(abLoop.pointBSec)}`}
            style={{
              position: 'absolute',
              left: `${Math.min(99, (abLoop.pointBSec / safeDuration) * 100)}%`,
              top: 2,
              bottom: 2,
              width: 2,
              backgroundColor: 'var(--v-accent)',
              pointerEvents: 'none',
            }}
          />
        )}
      </div>

      <div
        className="tabular-nums"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 12,
          color: 'var(--v-text-secondary)',
        }}
      >
        <span>{formatDuration(positionSec)}</span>
        <span>{formatDuration(safeDuration)}</span>
      </div>
    </div>
  );
}
