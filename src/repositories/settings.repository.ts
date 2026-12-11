import { getSupabaseClient, logBackendError } from '../lib/supabase';
import type { Json } from '../lib/supabase/database.types';
import type { AppSettings, EqualizerState, ThemeId } from '../types/velora';

export interface HydratedUserSettings {
  theme: ThemeId;
  settings: Partial<AppSettings>;
  eqState: Partial<EqualizerState>;
  recentSearches?: string[];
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

  const theme: ThemeId = data.theme === 'ember-glass' ? 'ember-glass' : 'velora-crimson';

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
        crossfadeSec: typeof playback.crossfadeSec === 'number' ? playback.crossfadeSec : 3,
        gaplessPlayback: playback.gaplessPlayback !== false,
        volumeNormalisation: Boolean(playback.volumeNormalisation),
        defaultQualityPreference:
          playback.defaultQualityPreference === 'Lossless (Demo)' ||
          playback.defaultQualityPreference === 'Balanced (AAC/Opus)'
            ? playback.defaultQualityPreference
            : 'High Resolution (Demo)',
        demoAudioSynthEnabled: playback.demoAudioSynthEnabled !== false,
      },
      audioQuality: {
        preferLosslessBadges: audio.preferLosslessBadges !== false,
        showCodecInPlayerBar: audio.showCodecInPlayerBar !== false,
      },
      library: {
        defaultViewMode: iface.defaultViewMode === 'list' ? 'list' : 'grid',
        showDemoItemsInLibrary: iface.showDemoItemsInLibrary !== false,
      },
      notifications: {
        showActionToasts: notif.showActionToasts !== false,
        newReleaseAlerts: notif.newReleaseAlerts !== false,
      },
      privacy: {
        saveListeningHistory: iface.saveListeningHistory !== false,
        saveRecentSearches: iface.saveRecentSearches !== false,
      },
    },
    eqState: (audio.eq as Partial<EqualizerState> | undefined) ?? {},
    recentSearches: Array.isArray(iface.recentSearches)
      ? iface.recentSearches.filter((x): x is string => typeof x === 'string')
      : undefined,
  };
}

export async function saveUserSettingsToDb(params: {
  userId: string;
  theme: ThemeId;
  settings: AppSettings;
  eqState: EqualizerState;
  recentSearches?: string[];
}): Promise<void> {
  const supabase = getSupabaseClient();
  const { userId, theme, settings, eqState, recentSearches } = params;

  const { error } = await supabase.from('user_settings').upsert(
    {
      user_id: userId,
      theme,
      audio_preferences: {
        preferLosslessBadges: settings.audioQuality.preferLosslessBadges,
        showCodecInPlayerBar: settings.audioQuality.showCodecInPlayerBar,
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
        saveListeningHistory: settings.privacy.saveListeningHistory,
        saveRecentSearches: settings.privacy.saveRecentSearches,
        ...(recentSearches ? { recentSearches: recentSearches.slice(0, 8) } : {}),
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
