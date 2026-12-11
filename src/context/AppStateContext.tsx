import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { ALBUMS, ARTISTS } from '../data/catalog';
import type { AppSettings, ToastMessage, Track, UserProfile } from '../types/velora';
import { readStorage, writeStorage } from '../utils/format';

export interface ContextMenuState {
  track: Track;
  x: number;
  y: number;
}

interface AppStateContextValue {
  onboardingCompleted: boolean;
  completeOnboarding: () => void;
  resetOnboarding: () => void;
  profile: UserProfile;
  updateProfile: (patch: Partial<UserProfile>) => void;
  settings: AppSettings;
  updateSettings: <K extends keyof AppSettings>(section: K, patch: Partial<AppSettings[K]>) => void;
  resetSettings: () => void;
  followedArtistIds: string[];
  toggleFollowArtist: (artistId: string, artistName: string) => void;
  savedAlbumIds: string[];
  toggleSaveAlbum: (albumId: string, albumTitle: string) => void;
  recentSearches: string[];
  addRecentSearch: (query: string) => void;
  clearRecentSearches: () => void;
  toasts: ToastMessage[];
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
  contextMenu: ContextMenuState | null;
  openContextMenu: (track: Track, x: number, y: number) => void;
  closeContextMenu: () => void;
  addToPlaylistTrack: Track | null;
  openAddToPlaylistModal: (track: Track) => void;
  closeAddToPlaylistModal: () => void;
}

const DEFAULT_PROFILE: UserProfile = {
  id: 'usr-alexander',
  displayName: 'Alexander',
  handle: '@alexander.velora',
  email: 'local.demo@velora.audio',
  avatarUrl: '/artwork/user-avatar.jpg',
  accountMode: 'Local Demo Profile',
  favouriteGenres: ['Alt Rock & Live', 'Midnight Jazz', 'Hindi Indie & Fusion'],
  memberSince: '2026',
};

const DEFAULT_SETTINGS: AppSettings = {
  general: {
    language: 'English',
    startScreen: 'Home',
    demoOfflineMode: false,
  },
  appearance: {
    theme: 'velora-crimson',
    followSystemPreference: false,
    reducedMotionOverride: false,
    compactDensity: false,
  },
  playback: {
    autoplay: true,
    crossfadeSec: 3,
    gaplessPlayback: true,
    volumeNormalisation: false,
    defaultQualityPreference: 'High Resolution (Demo)',
    demoAudioSynthEnabled: true,
  },
  audioQuality: {
    preferLosslessBadges: true,
    showCodecInPlayerBar: true,
  },
  library: {
    defaultViewMode: 'grid',
    showDemoItemsInLibrary: true,
  },
  storage: {
    maxDemoCacheMb: 512,
  },
  downloads: {
    wifiOnlyPreference: true,
    preferredFormat: 'FLAC (Demo)',
  },
  notifications: {
    showActionToasts: true,
    newReleaseAlerts: true,
  },
  privacy: {
    saveListeningHistory: true,
    saveRecentSearches: true,
  },
};

const AppStateContext = createContext<AppStateContextValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [onboardingCompleted, setOnboardingCompleted] = useState<boolean>(() =>
    readStorage<boolean>('velora_onboarding_done_v1', false)
  );
  const [profile, setProfile] = useState<UserProfile>(() =>
    readStorage<UserProfile>('velora_profile_v1', DEFAULT_PROFILE)
  );
  const [settings, setSettings] = useState<AppSettings>(() =>
    readStorage<AppSettings>('velora_settings_v1', DEFAULT_SETTINGS)
  );
  const [followedArtistIds, setFollowedArtistIds] = useState<string[]>(() =>
    readStorage<string[]>(
      'velora_followed_artists_v1',
      ARTISTS.filter((a) => a.isFollowing).map((a) => a.id)
    )
  );
  const [savedAlbumIds, setSavedAlbumIds] = useState<string[]>(() =>
    readStorage<string[]>(
      'velora_saved_albums_v1',
      ALBUMS.filter((a) => a.isSaved).map((a) => a.id)
    )
  );
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    readStorage<string[]>('velora_recent_searches_v1', ['Midnight Confessions', 'Meera Sen', 'Raga Yaman'])
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [addToPlaylistTrack, setAddToPlaylistTrack] = useState<Track | null>(null);

  useEffect(() => {
    writeStorage('velora_onboarding_done_v1', onboardingCompleted);
  }, [onboardingCompleted]);

  useEffect(() => {
    writeStorage('velora_profile_v1', profile);
  }, [profile]);

  useEffect(() => {
    writeStorage('velora_settings_v1', settings);
    document.documentElement.setAttribute(
      'data-reduced-motion',
      settings.appearance.reducedMotionOverride ? 'true' : 'false'
    );
  }, [settings]);

  useEffect(() => {
    writeStorage('velora_followed_artists_v1', followedArtistIds);
  }, [followedArtistIds]);

  useEffect(() => {
    writeStorage('velora_saved_albums_v1', savedAlbumIds);
  }, [savedAlbumIds]);

  useEffect(() => {
    writeStorage('velora_recent_searches_v1', recentSearches);
  }, [recentSearches]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info') => {
      if (!settings.notifications.showActionToasts) return;
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3000);
    },
    [settings.notifications.showActionToasts]
  );

  const completeOnboarding = useCallback(() => setOnboardingCompleted(true), []);
  const resetOnboarding = useCallback(() => setOnboardingCompleted(false), []);

  const updateProfile = useCallback((patch: Partial<UserProfile>) => {
    setProfile((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateSettings = useCallback(
    <K extends keyof AppSettings>(section: K, patch: Partial<AppSettings[K]>) => {
      setSettings((prev) => ({
        ...prev,
        [section]: { ...prev[section], ...patch },
      }));
    },
    []
  );

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    notify('Settings reset to defaults', 'info');
  }, [notify]);

  const toggleFollowArtist = useCallback(
    (artistId: string, artistName: string) => {
      setFollowedArtistIds((prev) => {
        const exists = prev.includes(artistId);
        notify(exists ? `Unfollowed ${artistName}` : `Following ${artistName}`, 'success');
        return exists ? prev.filter((id) => id !== artistId) : [...prev, artistId];
      });
    },
    [notify]
  );

  const toggleSaveAlbum = useCallback(
    (albumId: string, albumTitle: string) => {
      setSavedAlbumIds((prev) => {
        const exists = prev.includes(albumId);
        notify(exists ? `Removed "${albumTitle}" from library` : `Saved "${albumTitle}" to library`, 'success');
        return exists ? prev.filter((id) => id !== albumId) : [...prev, albumId];
      });
    },
    [notify]
  );

  const addRecentSearch = useCallback(
    (query: string) => {
      const trimmed = query.trim();
      if (!trimmed || !settings.privacy.saveRecentSearches) return;
      setRecentSearches((prev) => [trimmed, ...prev.filter((q) => q.toLowerCase() !== trimmed.toLowerCase())].slice(0, 8));
    },
    [settings.privacy.saveRecentSearches]
  );

  const clearRecentSearches = useCallback(() => {
    setRecentSearches([]);
    notify('Search history cleared', 'info');
  }, [notify]);

  const openContextMenu = useCallback((track: Track, x: number, y: number) => {
    setContextMenu({ track, x, y });
  }, []);

  const closeContextMenu = useCallback(() => setContextMenu(null), []);
  const openAddToPlaylistModal = useCallback((track: Track) => setAddToPlaylistTrack(track), []);
  const closeAddToPlaylistModal = useCallback(() => setAddToPlaylistTrack(null), []);

  return (
    <AppStateContext.Provider
      value={{
        onboardingCompleted,
        completeOnboarding,
        resetOnboarding,
        profile,
        updateProfile,
        settings,
        updateSettings,
        resetSettings,
        followedArtistIds,
        toggleFollowArtist,
        savedAlbumIds,
        toggleSaveAlbum,
        recentSearches,
        addRecentSearch,
        clearRecentSearches,
        toasts,
        notify,
        dismissToast,
        contextMenu,
        openContextMenu,
        closeContextMenu,
        addToPlaylistTrack,
        openAddToPlaylistModal,
        closeAddToPlaylistModal,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used within AppStateProvider');
  return ctx;
}
