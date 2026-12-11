import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ALBUMS, ARTISTS } from '../data/catalog';
import { logBackendError } from '../lib/supabase';
import {
  fetchOwnProfile,
  registerCurrentDevice,
  updateOwnProfile,
  type ProfileUpdatePatch,
} from '../repositories/profile.repository';
import {
  fetchUserSettingsFromDb,
  saveUserSettingsToDb,
  type CloudPlaybackSnapshot,
} from '../repositories/settings.repository';
import { uploadUserImageAsset } from '../repositories/storage.repository';
import type {
  AppSettings,
  EqualizerState,
  ThemeId,
  ToastMessage,
  Track,
  UserProfile,
} from '../types/velora';
import { readStorage, writeStorage } from '../utils/format';
import { useAuthContext } from './AuthContext';
import { useTheme } from './ThemeContext';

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
  isProfileLoading: boolean;
  isUploadingAvatar: boolean;
  currentDeviceId: string | null;
  remoteEqState: Partial<EqualizerState> | null;
  remotePlaybackSnapshot: Partial<CloudPlaybackSnapshot> | null;
  updateProfile: (patch: Partial<UserProfile> & ProfileUpdatePatch) => Promise<boolean>;
  uploadProfileAvatar: (file: File) => Promise<boolean>;
  settings: AppSettings;
  updateSettings: <K extends keyof AppSettings>(section: K, patch: Partial<AppSettings[K]>) => void;
  persistCloudPreferences: (eqState: EqualizerState, playbackSnapshot?: Partial<CloudPlaybackSnapshot>) => void;
  persistCloudPlaybackState: (playbackSnapshot: Partial<CloudPlaybackSnapshot>) => void;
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

export const DEFAULT_APP_SETTINGS: AppSettings = {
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

const DEFAULT_EQ_SNAPSHOT: EqualizerState = {
  enabled: true,
  activePresetId: 'flat',
  gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  customPresets: [],
};

const AppStateContext = createContext<AppStateContextValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAuthContext();
  const { theme, setTheme } = useTheme();

  const [onboardingCompleted, setOnboardingCompleted] = useState<boolean>(() =>
    readStorage<boolean>('velora_onboarding_done_v1', false)
  );
  const [profile, setProfile] = useState<UserProfile>(() =>
    readStorage<UserProfile>('velora_profile_v1', DEFAULT_PROFILE)
  );
  const [settings, setSettings] = useState<AppSettings>(() =>
    readStorage<AppSettings>('velora_settings_v1', DEFAULT_APP_SETTINGS)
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
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [currentDeviceId, setCurrentDeviceId] = useState<string | null>(null);
  const [remoteEqState, setRemoteEqState] = useState<Partial<EqualizerState> | null>(null);
  const [remotePlaybackSnapshot, setRemotePlaybackSnapshot] = useState<Partial<CloudPlaybackSnapshot> | null>(null);

  const eqLatestRef = useRef<EqualizerState>(readStorage<EqualizerState>('velora_eq_v1', DEFAULT_EQ_SNAPSHOT));
  const playbackLatestRef = useRef<Partial<CloudPlaybackSnapshot> | undefined>(undefined);
  const settingsTimerRef = useRef<number | null>(null);
  const hydratedUidRef = useRef<string | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const recentSearchesRef = useRef(recentSearches);
  recentSearchesRef.current = recentSearches;

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info') => {
      if (!settingsRef.current.notifications.showActionToasts) return;
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3000);
    },
    []
  );

  // Persist guest local storage only when not logged in so multi-account state never pollutes guest cache
  useEffect(() => {
    if (!isAuthenticated) writeStorage('velora_onboarding_done_v1', onboardingCompleted);
  }, [onboardingCompleted, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) writeStorage('velora_profile_v1', profile);
  }, [profile, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) writeStorage('velora_settings_v1', settings);
    document.documentElement.setAttribute(
      'data-reduced-motion',
      settings.appearance.reducedMotionOverride ? 'true' : 'false'
    );
  }, [settings, isAuthenticated]);

  useEffect(() => {
    writeStorage('velora_followed_artists_v1', followedArtistIds);
  }, [followedArtistIds]);

  useEffect(() => {
    writeStorage('velora_saved_albums_v1', savedAlbumIds);
  }, [savedAlbumIds]);

  useEffect(() => {
    if (!isAuthenticated) writeStorage('velora_recent_searches_v1', recentSearches);
  }, [recentSearches, isAuthenticated]);

  // Hydrate or purge account state whenever auth user changes
  useEffect(() => {
    const uid = user?.id ?? null;

    if (!uid || !isAuthenticated) {
      if (hydratedUidRef.current !== null) {
        hydratedUidRef.current = null;
        setCurrentDeviceId(null);
        setRemoteEqState(null);
        setRemotePlaybackSnapshot(null);
        playbackLatestRef.current = undefined;
        setProfile(readStorage<UserProfile>('velora_profile_v1', DEFAULT_PROFILE));
        setSettings(readStorage<AppSettings>('velora_settings_v1', DEFAULT_APP_SETTINGS));
        setOnboardingCompleted(readStorage<boolean>('velora_onboarding_done_v1', false));
        setRecentSearches(
          readStorage<string[]>('velora_recent_searches_v1', ['Midnight Confessions', 'Meera Sen', 'Raga Yaman'])
        );
      }
      return;
    }

    if (hydratedUidRef.current === uid) return;
    hydratedUidRef.current = uid;
    let cancelled = false;
    setIsProfileLoading(true);
    // Clear prior user display immediately on switch
    const email = user?.email ?? '';
    setProfile({
      id: uid,
      displayName: (user?.user_metadata?.full_name as string | undefined) || email.split('@')[0] || 'Listener',
      handle: `@${(email.split('@')[0] || 'listener').toLowerCase()}`,
      email,
      avatarUrl: (user?.user_metadata?.avatar_url as string | undefined) || '/artwork/user-avatar.jpg',
      accountMode: 'Supabase Account',
      favouriteGenres: [],
      memberSince: '2026',
    });

    void Promise.all([
      fetchOwnProfile(uid, email),
      fetchUserSettingsFromDb(uid),
      registerCurrentDevice(uid),
    ])
      .then(([profileRes, dbSettings, deviceId]) => {
        if (cancelled) return;
        if (profileRes.profile) {
          setProfile(profileRes.profile);
          setOnboardingCompleted(true);
        }
        if (deviceId) {
          setCurrentDeviceId(deviceId);
        }
        if (dbSettings) {
          setTheme(dbSettings.theme);
          setSettings((prev) => ({
            ...prev,
            general: { ...prev.general, ...dbSettings.settings.general },
            appearance: { ...prev.appearance, ...dbSettings.settings.appearance, theme: dbSettings.theme },
            playback: { ...prev.playback, ...dbSettings.settings.playback },
            audioQuality: { ...prev.audioQuality, ...dbSettings.settings.audioQuality },
            library: { ...prev.library, ...dbSettings.settings.library },
            notifications: { ...prev.notifications, ...dbSettings.settings.notifications },
            privacy: { ...prev.privacy, ...dbSettings.settings.privacy },
          }));
          setRemoteEqState(dbSettings.eqState);
          setRemotePlaybackSnapshot(dbSettings.playbackSnapshot ?? null);
          if (dbSettings.recentSearches) {
            setRecentSearches(dbSettings.recentSearches);
          }
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const normalized = logBackendError('appState.hydrate', err);
        notify(normalized.message, 'error');
      })
      .finally(() => {
        if (!cancelled) setIsProfileLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user, isAuthenticated, notify, setTheme]);

  const scheduleCloudSettingsSync = useCallback(
    (nextTheme: typeof themeRef.current, nextSettings: AppSettings, nextEq: EqualizerState, nextSearches: string[]) => {
      if (!isAuthenticated || !user?.id) return;
      if (settingsTimerRef.current) window.clearTimeout(settingsTimerRef.current);
      const targetUserId = user.id;
      const playbackSnap = playbackLatestRef.current;
      settingsTimerRef.current = window.setTimeout(() => {
        void saveUserSettingsToDb({
          userId: targetUserId,
          theme: nextTheme,
          settings: nextSettings,
          eqState: nextEq,
          playbackSnapshot: playbackSnap,
          recentSearches: nextSearches,
        }).catch((err) => {
          const normalized = logBackendError('settings.debouncedSync', err);
          notify(normalized.message, 'error');
        });
      }, 550);
    },
    [isAuthenticated, user?.id, notify]
  );

  const persistCloudPreferences = useCallback(
    (eqState: EqualizerState, playbackSnapshot?: Partial<CloudPlaybackSnapshot>) => {
      eqLatestRef.current = eqState;
      if (playbackSnapshot) {
        playbackLatestRef.current = playbackSnapshot;
      }
      scheduleCloudSettingsSync(themeRef.current, settingsRef.current, eqState, recentSearchesRef.current);
    },
    [scheduleCloudSettingsSync]
  );

  const persistCloudPlaybackState = useCallback(
    (playbackSnapshot: Partial<CloudPlaybackSnapshot>) => {
      playbackLatestRef.current = playbackSnapshot;
      scheduleCloudSettingsSync(
        themeRef.current,
        settingsRef.current,
        eqLatestRef.current,
        recentSearchesRef.current
      );
    },
    [scheduleCloudSettingsSync]
  );

  const completeOnboarding = useCallback(() => {
    setOnboardingCompleted(true);
    if (isAuthenticated && user?.id) {
      void updateOwnProfile(user.id, user.email ?? '', { onboardingCompleted: true }).catch(() => {});
    }
  }, [isAuthenticated, user?.id, user?.email]);

  const resetOnboarding = useCallback(() => setOnboardingCompleted(false), []);

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile> & ProfileUpdatePatch): Promise<boolean> => {
      const prevSnapshot = profile;
      setProfile((prev) => ({ ...prev, ...patch }));

      if (!isAuthenticated || !user?.id) return true;

      try {
        const updated = await updateOwnProfile(user.id, user.email ?? '', {
          displayName: patch.displayName,
          username: patch.username,
          bio: patch.bio,
          countryCode: patch.countryCode,
          avatarUrl: patch.avatarUrl,
          favouriteGenres: patch.favouriteGenres,
          onboardingCompleted: patch.onboardingCompleted,
        });
        setProfile(updated);
        return true;
      } catch (err) {
        setProfile(prevSnapshot);
        const normalized = logBackendError('profile.update', err);
        notify(normalized.message, 'error');
        return false;
      }
    },
    [isAuthenticated, user?.id, user?.email, profile, notify]
  );

  const uploadProfileAvatar = useCallback(
    async (file: File): Promise<boolean> => {
      if (!isAuthenticated || !user?.id) {
        notify('Sign in to upload a cloud profile avatar.', 'warning');
        return false;
      }
      setIsUploadingAvatar(true);
      try {
        const { publicUrl } = await uploadUserImageAsset({
          bucket: 'avatars',
          userId: user.id,
          file,
          assetPrefix: 'avatar',
          previousUrl: profile.avatarUrl,
        });
        const ok = await updateProfile({ avatarUrl: publicUrl });
        if (ok) notify('Profile photo updated', 'success');
        return ok;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to upload avatar.';
        notify(msg, 'error');
        return false;
      } finally {
        setIsUploadingAvatar(false);
      }
    },
    [isAuthenticated, user?.id, profile.avatarUrl, updateProfile, notify]
  );

  const updateSettings = useCallback(
    <K extends keyof AppSettings>(section: K, patch: Partial<AppSettings[K]>) => {
      setSettings((prev) => {
        const next: AppSettings = {
          ...prev,
          [section]: { ...prev[section], ...patch },
        };
        const nextTheme: ThemeId =
          section === 'appearance' && 'theme' in patch && patch.theme
            ? (patch.theme as ThemeId)
            : themeRef.current;
        scheduleCloudSettingsSync(nextTheme, next, eqLatestRef.current, recentSearchesRef.current);
        return next;
      });
    },
    [scheduleCloudSettingsSync]
  );

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_APP_SETTINGS);
    setTheme('velora-crimson');
    scheduleCloudSettingsSync('velora-crimson', DEFAULT_APP_SETTINGS, eqLatestRef.current, recentSearchesRef.current);
    notify('Settings reset to defaults', 'info');
  }, [notify, setTheme, scheduleCloudSettingsSync]);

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
      if (!trimmed || !settingsRef.current.privacy.saveRecentSearches) return;
      setRecentSearches((prev) => {
        const next = [trimmed, ...prev.filter((q) => q.toLowerCase() !== trimmed.toLowerCase())].slice(0, 8);
        scheduleCloudSettingsSync(themeRef.current, settingsRef.current, eqLatestRef.current, next);
        return next;
      });
    },
    [scheduleCloudSettingsSync]
  );

  const clearRecentSearches = useCallback(() => {
    setRecentSearches([]);
    scheduleCloudSettingsSync(themeRef.current, settingsRef.current, eqLatestRef.current, []);
    notify('Search history cleared', 'info');
  }, [notify, scheduleCloudSettingsSync]);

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
        isProfileLoading,
        isUploadingAvatar,
        currentDeviceId,
        remoteEqState,
        remotePlaybackSnapshot,
        updateProfile,
        uploadProfileAvatar,
        settings,
        updateSettings,
        persistCloudPreferences,
        persistCloudPlaybackState,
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
