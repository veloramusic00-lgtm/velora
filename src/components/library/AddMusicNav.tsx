import { Cloud, Download, FolderOpen, Search } from 'lucide-react';
import { Link } from 'react-router-dom';

export type AddMusicDestination = 'discover' | 'local' | 'downloads' | 'cloud';

const DESTINATIONS: ReadonlyArray<{
  id: AddMusicDestination;
  label: string;
  to: string;
  icon: typeof Search;
}> = [
  { id: 'discover', label: 'Find Open Music', to: '/search?intent=acquire', icon: Search },
  { id: 'local', label: 'Local Files', to: '/local-music', icon: FolderOpen },
  { id: 'downloads', label: 'Downloads', to: '/downloads', icon: Download },
  { id: 'cloud', label: 'My Cloud Music', to: '/library?tab=music', icon: Cloud },
];

export function AddMusicNav({ active }: { active: AddMusicDestination }) {
  return (
    <nav
      aria-label="Add and manage music"
      className="v-hscroll"
      style={{ gap: 8, paddingBottom: 2 }}
    >
      {DESTINATIONS.map((item) => {
        const Icon = item.icon;
        const isCurrent = item.id === active;
        return (
          <Link
            key={item.id}
            to={item.to}
            aria-current={isCurrent ? 'page' : undefined}
            className={`v-pill${isCurrent ? ' v-pill--active' : ''}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              minHeight: 36,
              padding: '0 14px',
              fontSize: 12.5,
              whiteSpace: 'nowrap',
              textDecoration: 'none',
            }}
          >
            <Icon size={14} aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
