import { ArrowUpRight, ChevronLeft } from 'lucide-react';

interface PrimaryActionProps {
  label?: string;
  onPrev?: () => void;
  onStart: () => void;
  canGoPrev?: boolean;
}

export function PrimaryAction({
  label = 'Start',
  onPrev,
  onStart,
  canGoPrev = true,
}: PrimaryActionProps) {
  return (
    <div
      className="v-glass v-glass--pill"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
        padding: 6,
        minWidth: 214,
        height: 58,
      }}
    >
      <button
        type="button"
        className="v-icon-btn"
        style={{ width: 44, height: 44 }}
        aria-label="Previous introduction slide"
        disabled={!canGoPrev}
        onClick={onPrev}
      >
        <ChevronLeft size={18} />
      </button>

      <button
        type="button"
        onClick={onStart}
        style={{
          flex: 1,
          minHeight: 44,
          padding: '0 14px',
          fontSize: 14,
          fontWeight: 500,
          color: 'var(--v-text-primary)',
          borderRadius: 999,
        }}
      >
        {label}
      </button>

      <button
        type="button"
        className="v-orb-btn"
        style={{ width: 46, height: 46 }}
        aria-label={`${label} listening`}
        onClick={onStart}
      >
        <ArrowUpRight size={19} />
      </button>
    </div>
  );
}
