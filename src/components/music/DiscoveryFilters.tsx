export type DiscoveryFilterId =
  | 'all'
  | 'popular'
  | 'trending'
  | 'new-releases'
  | 'playlists'
  | 'albums'
  | 'artists';

interface DiscoveryFiltersProps {
  selected: DiscoveryFilterId;
  onSelect: (id: DiscoveryFilterId) => void;
}

const PILLS: { id: DiscoveryFilterId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'popular', label: 'Popular' },
  { id: 'trending', label: 'Trending' },
  { id: 'new-releases', label: 'New Release' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'albums', label: 'Albums' },
  { id: 'artists', label: 'Artists' },
];

export function DiscoveryFilters({ selected, onSelect }: DiscoveryFiltersProps) {
  return (
    <div
      className="v-hscroll"
      role="tablist"
      aria-label="Discovery categories"
      style={{ gap: 8, paddingBottom: 2 }}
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
            style={{ minHeight: 34, padding: '0 14px', fontSize: 12.5 }}
            onClick={() => onSelect(pill.id)}
          >
            {pill.label}
          </button>
        );
      })}
    </div>
  );
}
