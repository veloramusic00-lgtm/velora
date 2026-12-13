import {
  CloudDownload,
  Gauge,
  Compass,
  Disc3,
  Download,
  FileAudio,
  Heart,
  History,
  Home,
  Library,
  ListMusic,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  SlidersHorizontal,
  User,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { VeloraLogo } from '../ui/VeloraLogo';

const MAIN_NAV = [
  { to: '/home', label: 'Home', icon: Home },
  { to: '/search', label: 'Search', icon: Search },
  { to: '/explore', label: 'Explore', icon: Compass },
  { to: '/library', label: 'My Library', icon: Library },
];

const LIBRARY_SHORTCUTS = [
  { to: '/library/liked', label: 'Liked Songs', icon: Heart },
  { to: '/history', label: 'Recently Played', icon: History },
  { to: '/library?tab=albums', label: 'Albums', icon: Disc3 },
  { to: '/library?tab=artists', label: 'Artists', icon: Users },
  { to: '/library?tab=playlists', label: 'Playlists', icon: ListMusic },
  { to: '/acquire', label: 'Acquire Music', icon: CloudDownload },
  { to: '/downloads', label: 'Downloads', icon: Download },
  { to: '/local-music', label: 'Local Music', icon: FileAudio },
  { to: '/nexus', label: 'Nexus Dashboard', icon: Gauge },
];

export function DesktopSidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const { isAuthenticated } = useAuthContext();
  const { currentTrack } = usePlayer();
  const location = useLocation();

  const isNavItemActive = (to: string, exactQuery = false): boolean => {
    const [targetPath, targetSearch = ''] = to.split('?');
    if (exactQuery) {
      return location.pathname === targetPath && location.search === (targetSearch ? `?${targetSearch}` : '');
    }
    if (targetPath === '/library' && location.pathname === '/library') {
      return location.search === '';
    }
    return location.pathname === targetPath || location.pathname.startsWith(`${targetPath}/`);
  };

  return (
    <aside
      aria-label="Primary sidebar"
      className="v-desktop-sidebar"
      style={{
        width: collapsed ? 'var(--v-sidebar-collapsed-width)' : 'var(--v-sidebar-width)',
        flexShrink: 0,
        backgroundColor: 'var(--v-sidebar-bg)',
        borderRight: '1px solid var(--v-border)',
        padding: collapsed ? '16px 10px' : '16px 14px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 12,
        position: 'sticky',
        top: 0,
        height: currentTrack ? 'calc(100dvh - var(--v-desktop-player-height) - 14px)' : '100dvh',
        overflowY: 'auto',
        transition: 'width 200ms var(--v-ease-standard)',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'space-between',
            paddingLeft: collapsed ? 0 : 8,
          }}
        >
          <NavLink to="/home" aria-label="VELORA Home">
            <VeloraLogo compact={collapsed} size="md" />
          </NavLink>
          {!collapsed && (
            <button
              type="button"
              className="v-icon-btn v-icon-btn--plain v-hide-tablet"
              style={{ width: 32, height: 32, minWidth: 32, minHeight: 32 }}
              aria-label="Collapse sidebar"
              onClick={() => setCollapsed(true)}
            >
              <PanelLeftClose size={16} />
            </button>
          )}
        </div>

        {collapsed && (
          <button
            type="button"
            className="v-icon-btn v-icon-btn--plain"
            style={{ margin: '0 auto', width: 36, height: 36, minWidth: 36, minHeight: 36 }}
            aria-label="Expand sidebar"
            onClick={() => setCollapsed(false)}
          >
            <PanelLeftOpen size={16} />
          </button>
        )}

        <nav aria-label="Main">
          <ul style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {MAIN_NAV.map((item) => {
              const Icon = item.icon;
              const active = isNavItemActive(item.to, item.to === '/library');
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    title={collapsed ? item.label : undefined}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: collapsed ? 'center' : 'flex-start',
                      gap: 12,
                      minHeight: 38,
                      padding: collapsed ? '0 8px' : '0 12px',
                      borderRadius: 12,
                      fontSize: 14,
                      fontWeight: active ? 600 : 500,
                      color: active ? 'var(--v-text-primary)' : 'var(--v-text-secondary)',
                      backgroundColor: active ? 'var(--v-accent-surface)' : 'transparent',
                      border: active ? '1px solid var(--v-accent-border)' : '1px solid transparent',
                    }}
                  >
                    <Icon size={18} color="currentColor" aria-hidden="true" />
                    {!collapsed && <span className="v-sidebar-label">{item.label}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div>
          {!collapsed && (
            <div
              className="v-sidebar-label"
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--v-text-muted)',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                padding: '0 12px 8px',
              }}
            >
              Library
            </div>
          )}
          <nav aria-label="Library shortcuts">
            <ul style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {LIBRARY_SHORTCUTS.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(item.to, item.to.includes('?'));
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      aria-current={active ? 'page' : undefined}
                      title={collapsed ? item.label : undefined}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: collapsed ? 'center' : 'flex-start',
                        gap: 12,
                        minHeight: 34,
                        padding: collapsed ? '0 8px' : '0 12px',
                        borderRadius: 10,
                        fontSize: 13,
                        fontWeight: active ? 600 : 400,
                        color: active ? 'var(--v-accent-soft)' : 'var(--v-text-secondary)',
                      }}
                    >
                      <Icon size={16} aria-hidden="true" />
                      {!collapsed && <span className="v-sidebar-label">{item.label}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </div>

      <nav aria-label="Audiophile and account" style={{ borderTop: '1px solid var(--v-divider)', paddingTop: 12 }}>
        <ul style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {[
            { to: '/audio', label: 'Audio Centre', icon: SlidersHorizontal },
            { to: '/settings', label: 'Settings', icon: Settings },
            { to: isAuthenticated ? '/profile' : '/auth', label: isAuthenticated ? 'Account' : 'Sign In', icon: User },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  title={collapsed ? item.label : undefined}
                  style={({ isActive }) => ({
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: collapsed ? 'center' : 'flex-start',
                    gap: 12,
                    minHeight: 38,
                    padding: collapsed ? '0 8px' : '0 12px',
                    borderRadius: 10,
                    fontSize: 13,
                    fontWeight: isActive ? 600 : 400,
                    color: isActive ? 'var(--v-text-primary)' : 'var(--v-text-secondary)',
                    backgroundColor: isActive ? 'var(--v-accent-surface)' : 'transparent',
                  })}
                >
                  <Icon size={16} aria-hidden="true" />
                  {!collapsed && <span className="v-sidebar-label">{item.label}</span>}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
