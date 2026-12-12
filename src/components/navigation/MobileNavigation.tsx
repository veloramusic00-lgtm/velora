import { Home, Library, Search } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';

const NAV_ITEMS = [
  { to: '/home', label: 'Home', icon: Home, matchPrefix: '/home' },
  { to: '/search', label: 'Search', icon: Search, matchPrefix: '/search' },
  { to: '/library', label: 'Your Library', icon: Library, matchPrefix: '/library' },
];

export function MobileNavigation() {
  const location = useLocation();

  return (
    <nav aria-label="Mobile navigation" className="sp-bottom-nav">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active =
          location.pathname === item.to ||
          (item.matchPrefix === '/home' &&
            (location.pathname === '/' ||
              location.pathname.startsWith('/explore') ||
              location.pathname.startsWith('/genre') ||
              location.pathname === '/trending' ||
              location.pathname === '/new-releases')) ||
          (item.matchPrefix === '/library' &&
            (location.pathname.startsWith('/library') ||
              location.pathname.startsWith('/playlist') ||
              location.pathname.startsWith('/album') ||
              location.pathname.startsWith('/artist') ||
              location.pathname === '/downloads' ||
              location.pathname === '/acquire' ||
              location.pathname === '/local-music' ||
              location.pathname === '/history'));

        return (
          <NavLink
            key={item.to}
            to={item.to}
            aria-label={item.label}
            className={`sp-bottom-nav__item${active ? ' sp-bottom-nav__item--active' : ''}`}
          >
            <Icon size={22} strokeWidth={active ? 2.4 : 1.8} aria-hidden="true" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
