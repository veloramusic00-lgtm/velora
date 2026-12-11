import { Volume2, VolumeX } from 'lucide-react';
import type { ReactNode } from 'react';

interface PlaybackOrbitProps {
  progressRatio: number; // 0..1
  volume: number; // 0..1
  muted: boolean;
  isPlaying: boolean;
  audioEnergy: number; // 0..1
  onToggleMute: () => void;
  onVolumeUp: () => void;
  size?: number;
  children: ReactNode;
}

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const p1 = polar(cx, cy, r, startDeg);
  const p2 = polar(cx, cy, r, endDeg);
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  const sweep = endDeg >= startDeg ? 1 : 0;
  return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 ${large} ${sweep} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
}

export function PlaybackOrbit({
  progressRatio,
  volume,
  muted,
  isPlaying,
  audioEnergy,
  onToggleMute,
  onVolumeUp,
  size = 204,
  children,
}: PlaybackOrbitProps) {
  const svgSize = size + 96;
  const cx = svgSize / 2;
  const cy = svgSize / 2;
  const innerRingR = size / 2 + 16;
  const dotRingR = size / 2 + 28;

  // Lower ~200deg arc: from 192deg (left-upper) counterclockwise through 90deg (bottom) to -12deg (right-upper)
  const startDeg = 190;
  const sweepSpan = -200; // goes down through 90deg to -10deg
  const clampedProgress = Math.max(0.04, Math.min(0.96, progressRatio));
  const activeEndDeg = startDeg + sweepSpan * clampedProgress;
  const knob = polar(cx, cy, innerRingR, activeEndDeg);

  // Outer dots (35 dots along the lower arc)
  const dotCount = 35;
  const dots = Array.from({ length: dotCount }, (_, idx) => {
    const t = idx / (dotCount - 1);
    const deg = startDeg + sweepSpan * t;
    const pt = polar(cx, cy, dotRingR, deg);
    const active = t <= clampedProgress;
    const pulse = isPlaying ? 1 + audioEnergy * 0.45 * Math.sin(idx * 0.8) : 1;
    return { ...pt, active, radius: (active ? 1.85 : 1.5) * pulse };
  });

  const leftIconPos = polar(cx, cy, innerRingR + 12, 198);
  const rightIconPos = polar(cx, cy, innerRingR + 12, -18);

  return (
    <div
      style={{
        position: 'relative',
        width: svgSize,
        height: svgSize,
        display: 'grid',
        placeItems: 'center',
        margin: '0 auto',
        flexShrink: 0,
      }}
    >
      <svg
        width={svgSize}
        height={svgSize}
        viewBox={`0 0 ${svgSize} ${svgSize}`}
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          overflow: 'visible',
        }}
      >
        <defs>
          <radialGradient id="velora-knob-glow" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="45%" stopColor="var(--v-accent-soft)" />
            <stop offset="100%" stopColor="var(--v-accent)" />
          </radialGradient>
        </defs>

        {/* Outer soft glow */}
        <circle
          cx={cx}
          cy={cy}
          r={size / 2 + 24}
          fill="none"
          stroke="var(--v-accent)"
          strokeOpacity={isPlaying ? 0.14 + audioEnergy * 0.12 : 0.08}
          strokeWidth="12"
        />

        {/* Base lower track arc */}
        <path
          d={arcPath(cx, cy, innerRingR, startDeg, startDeg + sweepSpan)}
          fill="none"
          stroke="rgba(255, 255, 255, 0.16)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Active crimson progress arc */}
        <path
          d={arcPath(cx, cy, innerRingR, startDeg, activeEndDeg)}
          fill="none"
          stroke="var(--v-accent-coral)"
          strokeWidth="3"
          strokeLinecap="round"
        />

        {/* Outer dotted audio activity ring */}
        {dots.map((d, i) => (
          <circle
            key={i}
            cx={d.x}
            cy={d.y}
            r={d.radius}
            fill={d.active ? 'var(--v-accent-coral)' : 'rgba(255, 255, 255, 0.28)'}
            fillOpacity={d.active ? 0.92 : 0.55}
          />
        ))}

        {/* Progress handle ring */}
        <circle
          cx={knob.x}
          cy={knob.y}
          r={8}
          fill="rgba(28, 12, 16, 0.92)"
          stroke="url(#velora-knob-glow)"
          strokeWidth="2.5"
        />
      </svg>

      {/* Mute & Volume edge controls matching Phone 3 */}
      <button
        type="button"
        onClick={onToggleMute}
        aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        aria-pressed={muted}
        className="v-icon-btn v-icon-btn--plain"
        style={{
          position: 'absolute',
          left: leftIconPos.x - 18,
          top: leftIconPos.y - 24,
          width: 36,
          height: 36,
          minWidth: 36,
          minHeight: 36,
          color: muted ? 'var(--v-accent-soft)' : 'var(--v-text-secondary)',
        }}
      >
        <VolumeX size={16} />
      </button>

      <button
        type="button"
        onClick={onVolumeUp}
        aria-label={`Increase volume (currently ${Math.round(volume * 100)}%)`}
        className="v-icon-btn v-icon-btn--plain"
        style={{
          position: 'absolute',
          left: rightIconPos.x - 18,
          top: rightIconPos.y - 24,
          width: 36,
          height: 36,
          minWidth: 36,
          minHeight: 36,
          color: 'var(--v-text-secondary)',
        }}
      >
        <Volume2 size={16} />
      </button>

      {/* Center Circular Artwork */}
      <div style={{ position: 'relative', zIndex: 2 }}>{children}</div>
    </div>
  );
}
