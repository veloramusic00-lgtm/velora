import { Compass, Heart, Home, Search } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';

const NAV_ITEMS = [
  { to: '/home', label: 'Home', icon: Home, matchPrefix: '/home' },
  { to: '/search', label: 'Search', icon: Search, matchPrefix: '/search' },
  { to: '/explore', label: 'Explore', icon: Compass, matchPrefix: '/explore' },
  { to: '/library', label: 'Library', icon: Heart, matchPrefix: '/library' },
];

export function MobileNavigation() {
  const location = useLocation();

  return (
    <nav
      aria-label="Mobile navigation"
      className="v-mobile-nav v-glass v-glass--pill"
      style={{
        position: 'fixed',
        left: '50%',
        transform: 'translateX(-50%)',
        bottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
        zIndex: 90,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: 6,
        maxWidth: 'calc(100vw - 24px)',
      }}
    >
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active =
          location.pathname === item.to ||
          (item.matchPrefix === '/library' &&
            (location.pathname.startsWith('/library') ||
              location.pathname === '/downloads' ||
              location.pathname === '/acquire' ||
              location.pathname === '/local-music')) ||
          (item.matchPrefix === '/explore' &&
            (location.pathname.startsWith('/genre') ||
              location.pathname === '/trending' ||
              location.pathname === '/new-releases'));

        return (
          <NavLink
            key={item.to}
            to={item.to}
            aria-label={item.label}
            className={`v-nav-pill${active ? ' v-nav-pill--active' : ''}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              height: 46,
              minWidth: active ? 104 : 46,
              padding: active ? '0 18px' : '0 12px',
              borderRadius: 999,
              fontSize: 13,
              fontWeight: active ? 600 : 500,
            }}
          >
            <Icon size={18} aria-hidden="true" />
            {active && <span>{item.label}</span>}
          </NavLink>
        );
      })}
    </nav>
  );
}
