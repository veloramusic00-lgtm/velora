import type { PersistedPlaybackQueue } from '../audio/queue/QueuePersistence';
import { getSupabaseClient, logBackendError } from '../lib/supabase';
import type { Json } from '../lib/supabase/database.types';
import type { AppSettings, EqualizerState, RepeatMode, ThemeId } from '../types/velora';

export type CloudPlaybackSnapshot = PersistedPlaybackQueue & {
  activeOutputDeviceId?: string;
};

export interface HydratedUserSettings {
  theme: ThemeId;
  settings: Partial<AppSettings>;
  eqState: Partial<EqualizerState>;
  playbackSnapshot?: Partial<CloudPlaybackSnapshot>;
  recentSearches?: string[];
  followedArtistIds?: string[];
  savedAlbumIds?: string[];
  pinnedPlaylistIds?: string[];
}

export async function fetchUserSettingsFromDb(userId: string): Promise<HydratedUserSettings | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw logBackendError('settings.fetch', error);
  }
  if (!data) return null;

  const audio = (data.audio_preferences ?? {}) as Record<string, unknown>;
  const playback = (data.playback_preferences ?? {}) as Record<string, unknown>;
  const iface = (data.interface_preferences ?? {}) as Record<string, unknown>;
  const notif = (data.notification_preferences ?? {}) as Record<string, unknown>;

  const theme: ThemeId =
    data.theme === 'ember-glass'
      ? 'ember-glass'
      : data.theme === 'velora-crimson'
        ? 'velora-crimson'
        : 'spotify-android';

  return {
    theme,
    settings: {
      general: {
        language: iface.language === 'Hindi' ? 'Hindi' : 'English',
        startScreen:
          iface.startScreen === 'Explore' || iface.startScreen === 'Library' ? iface.startScreen : 'Home',
        demoOfflineMode: Boolean(iface.demoOfflineMode),
      },
      appearance: {
        theme,
        followSystemPreference: Boolean(iface.followSystemPreference),
        reducedMotionOverride: Boolean(iface.reducedMotionOverride),
        compactDensity: Boolean(iface.compactDensity),
      },
      playback: {
        autoplay: playback.autoplay !== false,
        crossfadeSec: typeof playback.crossfadeSec === 'number' ? playback.crossfadeSec : 0,
        gaplessPlayback: playback.gaplessPlayback !== false,
        volumeNormalisation: Boolean(playback.volumeNormalisation),
        defaultQualityPreference:
          playback.defaultQualityPreference === 'Lossless (Demo)' ||
          playback.defaultQualityPreference === 'Lossless Preferred'
            ? 'Lossless Preferred'
            : playback.defaultQualityPreference === 'Balanced (AAC/Opus)'
              ? 'Balanced (AAC/Opus)'
              : 'High Quality',
        demoAudioSynthEnabled: false,
      },
      audioQuality: {
        preferLosslessBadges: audio.preferLosslessBadges !== false,
        showCodecInPlayerBar: audio.showCodecInPlayerBar !== false,
        puristMode: audio.puristMode === true,
      },
      library: {
        defaultViewMode: iface.defaultViewMode === 'list' ? 'list' : 'grid',
        showDemoItemsInLibrary: false,
      },
      storage: {
        maxDemoCacheMb:
          typeof iface.maxDemoCacheMb === 'number' && iface.maxDemoCacheMb >= 128
            ? iface.maxDemoCacheMb
            : 512,
        automaticallySyncLocalMusic: iface.automaticallySyncLocalMusic === true,
      },
      downloads: {
        wifiOnlyPreference: iface.wifiOnlyPreference !== false,
        preferredFormat:
          iface.preferredFormat === 'AAC 320 kbps' || iface.preferredFormat === 'AAC 320 (Demo)'
            ? 'AAC 320 kbps'
            : 'FLAC (Lossless)',
      },
      notifications: {
        showActionToasts: notif.showActionToasts === true,
        newReleaseAlerts: notif.newReleaseAlerts === true,
      },
      privacy: {
        saveListeningHistory: iface.saveListeningHistory !== false,
        saveRecentSearches: iface.saveRecentSearches !== false,
      },
    },
    eqState: (audio.eq as Partial<EqualizerState> | undefined) ?? {},
    playbackSnapshot: {
      currentTrackId:
        typeof playback.currentTrackId === 'string' && !playback.currentTrackId.startsWith('local-')
          ? playback.currentTrackId
          : null,
      upNextIds: Array.isArray(playback.queueTrackIds)
        ? playback.queueTrackIds.filter(
            (id): id is string => typeof id === 'string' && !id.startsWith('local-')
          )
        : undefined,
      shuffle: typeof playback.shuffle === 'boolean' ? playback.shuffle : undefined,
      repeat:
        playback.repeat === 'off' || playback.repeat === 'all' || playback.repeat === 'one'
          ? (playback.repeat as RepeatMode)
          : undefined,
      positionSec: typeof playback.positionSec === 'number' ? playback.positionSec : undefined,
      volume: typeof playback.volume === 'number' ? playback.volume : undefined,
      muted: typeof playback.muted === 'boolean' ? playback.muted : undefined,
      playbackRate: typeof playback.playbackRate === 'number' ? playback.playbackRate : undefined,
      activeOutputDeviceId:
        typeof playback.activeOutputDeviceId === 'string'
          ? playback.activeOutputDeviceId
          : undefined,
    },
    recentSearches: Array.isArray(iface.recentSearches)
      ? iface.recentSearches.filter((x): x is string => typeof x === 'string')
      : undefined,
    followedArtistIds: Array.isArray(iface.followedArtistIds)
      ? iface.followedArtistIds.filter((x): x is string => typeof x === 'string')
      : undefined,
    savedAlbumIds: Array.isArray(iface.savedAlbumIds)
      ? iface.savedAlbumIds.filter((x): x is string => typeof x === 'string')
      : undefined,
    pinnedPlaylistIds: Array.isArray(iface.pinnedPlaylistIds)
      ? iface.pinnedPlaylistIds.filter((x): x is string => typeof x === 'string')
      : undefined,
  };
}

export async function saveUserSettingsToDb(params: {
  userId: string;
  theme: ThemeId;
  settings: AppSettings;
  eqState: EqualizerState;
  playbackSnapshot?: Partial<CloudPlaybackSnapshot>;
  recentSearches?: string[];
  followedArtistIds?: string[];
  savedAlbumIds?: string[];
  pinnedPlaylistIds?: string[];
}): Promise<void> {
  const supabase = getSupabaseClient();
  const {
    userId,
    theme,
    settings,
    eqState,
    playbackSnapshot,
    recentSearches,
    followedArtistIds,
    savedAlbumIds,
    pinnedPlaylistIds,
  } = params;

  const { error } = await supabase.from('user_settings').upsert(
    {
      user_id: userId,
      theme,
      audio_preferences: {
        preferLosslessBadges: settings.audioQuality.preferLosslessBadges,
        showCodecInPlayerBar: settings.audioQuality.showCodecInPlayerBar,
        puristMode: settings.audioQuality.puristMode,
        eq: {
          enabled: eqState.enabled,
          activePresetId: eqState.activePresetId,
          gains: eqState.gains,
          customPresets: eqState.customPresets,
        },
      } as unknown as NonNullable<Json>,
      playback_preferences: {
        autoplay: settings.playback.autoplay,
        crossfadeSec: settings.playback.crossfadeSec,
        gaplessPlayback: settings.playback.gaplessPlayback,
        volumeNormalisation: settings.playback.volumeNormalisation,
        defaultQualityPreference: settings.playback.defaultQualityPreference,
        demoAudioSynthEnabled: settings.playback.demoAudioSynthEnabled,
        ...(playbackSnapshot
          ? {
              currentTrackId: playbackSnapshot.currentTrackId ?? null,
              queueTrackIds: playbackSnapshot.upNextIds ?? [],
              shuffle: Boolean(playbackSnapshot.shuffle),
              repeat: playbackSnapshot.repeat ?? 'off',
              positionSec: playbackSnapshot.positionSec ?? 0,
              volume: playbackSnapshot.volume ?? 0.85,
              muted: Boolean(playbackSnapshot.muted),
              playbackRate: playbackSnapshot.playbackRate ?? 1,
              activeOutputDeviceId: playbackSnapshot.activeOutputDeviceId ?? 'default',
            }
          : {}),
      } as unknown as NonNullable<Json>,
      interface_preferences: {
        language: settings.general.language,
        startScreen: settings.general.startScreen,
        demoOfflineMode: settings.general.demoOfflineMode,
        followSystemPreference: settings.appearance.followSystemPreference,
        reducedMotionOverride: settings.appearance.reducedMotionOverride,
        compactDensity: settings.appearance.compactDensity,
        defaultViewMode: settings.library.defaultViewMode,
        showDemoItemsInLibrary: settings.library.showDemoItemsInLibrary,
        maxDemoCacheMb: settings.storage.maxDemoCacheMb,
        automaticallySyncLocalMusic: settings.storage.automaticallySyncLocalMusic,
        wifiOnlyPreference: settings.downloads.wifiOnlyPreference,
        preferredFormat: settings.downloads.preferredFormat,
        saveListeningHistory: settings.privacy.saveListeningHistory,
        saveRecentSearches: settings.privacy.saveRecentSearches,
        ...(recentSearches ? { recentSearches: recentSearches.slice(0, 8) } : {}),
        ...(followedArtistIds ? { followedArtistIds } : {}),
        ...(savedAlbumIds ? { savedAlbumIds } : {}),
        ...(pinnedPlaylistIds ? { pinnedPlaylistIds } : {}),
      } as unknown as NonNullable<Json>,
      notification_preferences: {
        showActionToasts: settings.notifications.showActionToasts,
        newReleaseAlerts: settings.notifications.newReleaseAlerts,
      } as unknown as NonNullable<Json>,
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    throw logBackendError('settings.save', error);
  }
}
