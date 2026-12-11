export function HomeSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }} aria-label="Loading discovery feed">
      <div style={{ display: 'flex', gap: 8 }}>
        {[64, 84, 88, 112].map((w, idx) => (
          <div key={idx} className="v-skeleton" style={{ width: w, height: 36, borderRadius: 999 }} />
        ))}
      </div>
      <div className="v-skeleton" style={{ width: '100%', height: 268, borderRadius: 24 }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {[0, 1, 2].map((row) => (
          <div key={row} className="v-skeleton" style={{ width: '100%', height: 64, borderRadius: 999 }} />
        ))}
      </div>
    </div>
  );
}

export function TrackListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} aria-label="Loading tracks">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="v-skeleton" style={{ width: '100%', height: 58, borderRadius: 14 }} />
      ))}
    </div>
  );
}
