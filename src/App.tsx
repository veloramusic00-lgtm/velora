import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { PlaylistModal } from './components/library/PlaylistModal';
import { DesktopSidebar } from './components/navigation/DesktopSidebar';
import { MobileNavigation } from './components/navigation/MobileNavigation';
import { DesktopBottomPlayer } from './components/player/DesktopBottomPlayer';
import { LyricsPanel } from './components/player/LyricsPanel';
import { MobileMiniPlayer } from './components/player/MobileMiniPlayer';
import { NowPlayingOverlay } from './components/player/NowPlayingOverlay';
import { QueuePanel } from './components/player/QueuePanel';
import { TechnicalAudioModal } from './components/player/TechnicalAudioModal';
import { ContextMenu } from './components/ui/ContextMenu';
import { ToastRegion } from './components/ui/ToastRegion';
import { AppStateProvider, useAppState } from './context/AppStateContext';
import { AuthProvider } from './context/AuthContext';
import { PlayerProvider, usePlayer } from './context/PlayerContext';
import { ThemeProvider } from './context/ThemeContext';
import {
  useCapacitorHardwareBackListener,
  useOverlayBackInterceptor,
} from './platform';
import { AcquisitionPage } from './pages/acquire/AcquisitionPage';
import { AudioCentrePage } from './pages/audio/AudioCentrePage';
import { AuthPage } from './pages/auth/AuthPage';
import { HomePage } from './pages/home/HomePage';
import { DownloadsPage } from './pages/library/DownloadsPage';
import { LibraryPage } from './pages/library/LibraryPage';
import { LocalMusicPage } from './pages/library/LocalMusicPage';
import { PlaylistDetailPage } from './pages/library/PlaylistDetailPage';
import { OnboardingPage } from './pages/onboarding/OnboardingPage';
import { SearchPage } from './pages/search/SearchPage';
import { SettingsPage } from './pages/settings/SettingsPage';

const AlbumDetailPage = lazy(() =>
  import('./pages/album/AlbumDetailPage').then((m) => ({ default: m.AlbumDetailPage }))
);
const TrackDetailPage = lazy(() =>
  import('./pages/album/TrackDetailPage').then((m) => ({ default: m.TrackDetailPage }))
);
const ArtistDetailPage = lazy(() =>
  import('./pages/artist/ArtistDetailPage').then((m) => ({ default: m.ArtistDetailPage }))
);
const AuthCallbackPage = lazy(() =>
  import('./pages/auth/AuthCallbackPage').then((m) => ({ default: m.AuthCallbackPage }))
);
const ResetPasswordPage = lazy(() =>
  import('./pages/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);
const ExplorePage = lazy(() =>
  import('./pages/explore/ExplorePage').then((m) => ({ default: m.ExplorePage }))
);
const GenresPage = lazy(() =>
  import('./pages/explore/ExplorePage').then((m) => ({ default: m.GenresPage }))
);
const GenreDetailPage = lazy(() =>
  import('./pages/explore/ExplorePage').then((m) => ({ default: m.GenreDetailPage }))
);
const CollectionListPage = lazy(() =>
  import('./pages/explore/ExplorePage').then((m) => ({ default: m.CollectionListPage }))
);
const HistoryPage = lazy(() =>
  import('./pages/library/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const LikedSongsPage = lazy(() =>
  import('./pages/library/LikedSongsPage').then((m) => ({ default: m.LikedSongsPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/settings/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const NexusPage = lazy(() =>
  import('./pages/nexus/NexusPage').then((m) => ({ default: m.NexusPage }))
);

function AppShell({ children }: { children: ReactNode }) {
  const { togglePlayPause, toggleMute, skipBy, isNowPlayingOpen } = usePlayer();

  // Global keyboard shortcuts when not typing inside inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space' && target?.tagName !== 'BUTTON' && target?.tagName !== 'A') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key === 'ArrowRight' && (e.ctrlKey || isNowPlayingOpen)) {
        skipBy(10);
      } else if (e.key === 'ArrowLeft' && (e.ctrlKey || isNowPlayingOpen)) {
        skipBy(-10);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlayPause, toggleMute, skipBy, isNowPlayingOpen]);

  // ColorOS 7 cursor-following hover & mobile touch pill glow coordinates
  useEffect(() => {
    const PILL_SELECTOR =
      '.v-pill, .v-btn--primary, .v-btn--secondary, .v-btn--ghost, .v-icon-btn:not(.v-icon-btn--plain), .v-orb-btn, .v-nav-pill, .v-playlist-row';
    const touchTimers = new WeakMap<HTMLElement, number>();

    const updateGlowOrigin = (el: HTMLElement, clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      el.style.setProperty('--gx', `${Math.round(clientX - rect.left)}px`);
      el.style.setProperty('--gy', `${Math.round(clientY - rect.top)}px`);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const target = e.target;
      if (!(target instanceof Element)) return;
      const pill = target.closest(PILL_SELECTOR);
      if (pill instanceof HTMLElement && !pill.hasAttribute('disabled')) {
        updateGlowOrigin(pill, e.clientX, e.clientY);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      const pill = target.closest(PILL_SELECTOR);
      if (!(pill instanceof HTMLElement) || pill.hasAttribute('disabled')) return;

      updateGlowOrigin(pill, e.clientX, e.clientY);
      const prevTimer = touchTimers.get(pill);
      if (prevTimer) window.clearTimeout(prevTimer);
      pill.classList.remove('v-touch-glow');
      window.requestAnimationFrame(() => {
        pill.classList.add('v-touch-glow');
      });
      const timer = window.setTimeout(() => {
        pill.classList.remove('v-touch-glow');
        touchTimers.delete(pill);
      }, 420);
      touchTimers.set(pill, timer);
    };

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => {
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  return (
    <div className="v-shell">
      <a href="#velora-main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <DesktopSidebar />

      <main id="velora-main-content" tabIndex={-1} className="v-shell__main">
        <div className="v-shell__content">
          <Suspense fallback={<div className="v-card" style={{ padding: 20, fontSize: 13 }}>Loading view...</div>}>
            {children}
          </Suspense>
        </div>
      </main>

      <MobileMiniPlayer />
      <MobileNavigation />
      <DesktopBottomPlayer />
    </div>
  );
}

function NowPlayingRouteTrigger() {
  const { currentTrack, openNowPlaying } = usePlayer();
  useEffect(() => {
    if (currentTrack) {
      openNowPlaying();
    }
  }, [currentTrack, openNowPlaying]);
  return <HomePage />;
}

function AppRoutes() {
  const location = useLocation();
  const {
    onboardingCompleted,
    settings,
    contextMenu,
    closeContextMenu,
    addToPlaylistTrack,
    closeAddToPlaylistModal,
  } = useAppState();
  const {
    isNowPlayingOpen,
    closeNowPlaying,
    isQueueOpen,
    setQueueOpen,
    isLyricsOpen,
    setLyricsOpen,
    isAudioInfoOpen,
    setAudioInfoOpen,
  } = usePlayer();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const path = location.pathname;
    let page = 'Home';
    if (path.startsWith('/auth/callback')) page = 'Completing Sign In';
    else if (path.startsWith('/auth')) page = 'Sign In';
    else if (path.startsWith('/reset-password')) page = 'Reset Password';
    else if (path.startsWith('/search')) page = 'Search';
    else if (path.startsWith('/explore')) page = 'Explore';
    else if (path.startsWith('/genre')) page = 'Genres';
    else if (path.startsWith('/trending')) page = 'Trending Open Music';
    else if (path.startsWith('/new-releases')) page = 'New Releases';
    else if (path.startsWith('/library/liked')) page = 'Liked Songs';
    else if (path.startsWith('/library')) page = 'My Library';
    else if (path.startsWith('/playlist')) page = 'Playlist';
    else if (path.startsWith('/album')) page = 'Album';
    else if (path.startsWith('/artist')) page = 'Artist';
    else if (path.startsWith('/track')) page = 'Track Details';
    else if (path.startsWith('/audio')) page = 'Audio Centre';
    else if (path.startsWith('/acquire')) page = 'Acquire Music';
    else if (path.startsWith('/downloads')) page = 'Downloads';
    else if (path.startsWith('/local-music')) page = 'Local Music';
    else if (path.startsWith('/history')) page = 'Listening History';
    else if (path.startsWith('/profile')) page = 'Profile';
    else if (path.startsWith('/settings')) page = 'Settings';
    else if (path.startsWith('/onboarding') || (path === '/' && !onboardingCompleted)) page = 'Welcome';
    document.title = `${page} | VELORA — The Art of Listening`;
  }, [location.pathname, onboardingCompleted]);

  const startDestination =
    settings.general.startScreen === 'Explore'
      ? '/explore'
      : settings.general.startScreen === 'Library'
        ? '/library'
        : '/home';

  useCapacitorHardwareBackListener();
  useOverlayBackInterceptor('context-menu', 50, Boolean(contextMenu), closeContextMenu);
  useOverlayBackInterceptor(
    'playlist-modal',
    45,
    Boolean(addToPlaylistTrack),
    closeAddToPlaylistModal
  );
  useOverlayBackInterceptor('audio-info-modal', 40, isAudioInfoOpen, () => setAudioInfoOpen(false));
  useOverlayBackInterceptor('lyrics-panel', 30, isLyricsOpen, () => setLyricsOpen(false));
  useOverlayBackInterceptor('queue-panel', 20, isQueueOpen, () => setQueueOpen(false));
  useOverlayBackInterceptor('now-playing-overlay', 10, isNowPlayingOpen, closeNowPlaying);

  return (
    <>
      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route
          path="/"
          element={onboardingCompleted ? <Navigate to={startDestination} replace /> : <OnboardingPage />}
        />

        <Route
          path="/home"
          element={
            <AppShell>
              <HomePage />
            </AppShell>
          }
        />
        <Route
          path="/now-playing"
          element={
            <AppShell>
              <NowPlayingRouteTrigger />
            </AppShell>
          }
        />
        <Route
          path="/search"
          element={
            <AppShell>
              <SearchPage />
            </AppShell>
          }
        />
        <Route
          path="/explore"
          element={
            <AppShell>
              <ExplorePage />
            </AppShell>
          }
        />
        <Route
          path="/genres"
          element={
            <AppShell>
              <GenresPage />
            </AppShell>
          }
        />
        <Route
          path="/genre/:id"
          element={
            <AppShell>
              <GenreDetailPage />
            </AppShell>
          }
        />
        <Route
          path="/trending"
          element={
            <AppShell>
              <CollectionListPage kind="trending" />
            </AppShell>
          }
        />
        <Route
          path="/new-releases"
          element={
            <AppShell>
              <CollectionListPage kind="new-releases" />
            </AppShell>
          }
        />
        <Route
          path="/artist/:id"
          element={
            <AppShell>
              <ArtistDetailPage />
            </AppShell>
          }
        />
        <Route
          path="/album/:id"
          element={
            <AppShell>
              <AlbumDetailPage />
            </AppShell>
          }
        />
        <Route
          path="/track/:id"
          element={
            <AppShell>
              <TrackDetailPage />
            </AppShell>
          }
        />
        <Route
          path="/library"
          element={
            <AppShell>
              <LibraryPage />
            </AppShell>
          }
        />
        <Route
          path="/library/liked"
          element={
            <AppShell>
              <LikedSongsPage />
            </AppShell>
          }
        />
        <Route
          path="/playlist/:id"
          element={
            <AppShell>
              <PlaylistDetailPage />
            </AppShell>
          }
        />
        <Route
          path="/acquire"
          element={
            <AppShell>
              <AcquisitionPage />
            </AppShell>
          }
        />
        <Route
          path="/downloads"
          element={
            <AppShell>
              <DownloadsPage />
            </AppShell>
          }
        />
        <Route
          path="/nexus"
          element={
            <AppShell>
              <Suspense fallback={null}>
                <NexusPage />
              </Suspense>
            </AppShell>
          }
        />
        <Route
          path="/local-music"
          element={
            <AppShell>
              <LocalMusicPage />
            </AppShell>
          }
        />
        <Route
          path="/history"
          element={
            <AppShell>
              <HistoryPage />
            </AppShell>
          }
        />
        <Route
          path="/audio"
          element={
            <AppShell>
              <AudioCentrePage />
            </AppShell>
          }
        />
        <Route
          path="/profile"
          element={
            <AppShell>
              <ProfilePage />
            </AppShell>
          }
        />
        <Route
          path="/settings"
          element={
            <AppShell>
              <SettingsPage />
            </AppShell>
          }
        />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Routes>

      {/* Global Persistent Overlays & Menus */}
      <NowPlayingOverlay />
      <QueuePanel />
      <LyricsPanel />
      <TechnicalAudioModal />
      <PlaylistModal />
      <ContextMenu />
      <ToastRegion />
    </>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppStateProvider>
          <PlayerProvider>
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </PlayerProvider>
        </AppStateProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
