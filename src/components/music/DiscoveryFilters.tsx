export type DiscoveryFilterId = 'all' | 'popular' | 'trending' | 'new-releases';

interface DiscoveryFiltersProps {
  selected: DiscoveryFilterId;
  onSelect: (id: DiscoveryFilterId) => void;
}

const PILLS: { id: DiscoveryFilterId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'popular', label: 'Popular' },
  { id: 'trending', label: 'Trending' },
  { id: 'new-releases', label: 'New Release' },
];

export function DiscoveryFilters({ selected, onSelect }: DiscoveryFiltersProps) {
  return (
    <div
      className="v-hscroll"
      role="tablist"
      aria-label="Discovery categories"
      style={{ gap: 8, marginBottom: 18, paddingBottom: 2 }}
    >
      {PILLS.map((pill) => {
        const active = selected === pill.id;
        return (
          <button
            key={pill.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`v-pill ${active ? 'v-pill--active' : ''}`}
            onClick={() => onSelect(pill.id)}
          >
            {pill.label}
          </button>
        );
      })}
    </div>
  );
}
