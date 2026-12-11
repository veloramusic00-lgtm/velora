interface VeloraLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function VeloraLogo({ compact = false, size = 'md' }: VeloraLogoProps) {
  const iconDim = size === 'sm' ? 24 : size === 'lg' ? 36 : 28;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: size === 'lg' ? 12 : 10,
        userSelect: 'none',
      }}
    >
      <svg
        width={iconDim}
        height={iconDim}
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="18" cy="18" r="16.5" stroke="var(--v-accent)" strokeOpacity="0.45" strokeWidth="1.2" />
        <rect x="8.5" y="15" width="2.4" height="6" rx="1.2" fill="var(--v-accent-soft)" />
        <rect x="12.5" y="11" width="2.4" height="14" rx="1.2" fill="var(--v-accent)" />
        <rect x="16.8" y="7.5" width="2.4" height="21" rx="1.2" fill="var(--v-text-primary)" />
        <rect x="21.1" y="11" width="2.4" height="14" rx="1.2" fill="var(--v-accent)" />
        <rect x="25.1" y="15" width="2.4" height="6" rx="1.2" fill="var(--v-accent-soft)" />
      </svg>
      {!compact && (
        <span
          className="v-sidebar-label"
          style={{
            fontSize: size === 'lg' ? 20 : size === 'sm' ? 14 : 16,
            fontWeight: 600,
            letterSpacing: '0.24em',
            textTransform: 'uppercase',
            color: 'var(--v-text-primary)',
            lineHeight: 1,
          }}
        >
          VELORA
        </span>
      )}
    </span>
  );
}
