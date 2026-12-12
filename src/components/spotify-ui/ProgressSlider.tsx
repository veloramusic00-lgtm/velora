interface ProgressSliderProps {
  value: number;
  max: number;
  bufferedPct?: number;
  ariaLabel: string;
  onChange: (next: number) => void;
  accentColor?: string;
  disabled?: boolean;
}

export function ProgressSlider({
  value,
  max,
  bufferedPct,
  ariaLabel,
  onChange,
  accentColor = '#ffffff',
  disabled = false,
}: ProgressSliderProps) {
  const safeMax = Math.max(1, max);
  const clampedPct = Math.min(100, Math.max(0, (value / safeMax) * 100));

  return (
    <div className="sp-slider" style={{ opacity: disabled ? 0.55 : 1 }}>
      <div className="sp-slider__track">
        {typeof bufferedPct === 'number' && bufferedPct > 0 && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              bottom: 0,
              width: `${Math.min(100, Math.max(0, bufferedPct))}%`,
              background: 'rgba(255, 255, 255, 0.24)',
            }}
          />
        )}
        <div
          className="sp-slider__fill"
          style={{
            width: `${clampedPct}%`,
            backgroundColor: accentColor,
          }}
        />
      </div>
      <input
        type="range"
        min={0}
        max={safeMax}
        step={0.5}
        disabled={disabled}
        value={Math.min(safeMax, Math.max(0, value))}
        aria-label={ariaLabel}
        onChange={(e) => {
          if (!disabled) onChange(Number(e.target.value));
        }}
      />
    </div>
  );
}
