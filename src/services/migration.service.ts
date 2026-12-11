import { logBackendError } from '../lib/supabase';
import { recordPlaybackHistoryEntry } from '../repositories/history.repository';
import { likeTrackInDb } from '../repositories/library.repository';
import { createDbPlaylist } from '../repositories/playlist.repository';
import { updateOwnProfile } from '../repositories/profile.repository';
import { saveUserSettingsToDb } from '../repositories/settings.repository';
import type {
  AppSettings,
  EqualizerState,
  ListeningHistoryEntry,
  Playlist,
  ThemeId,
  UserProfile,
} from '../types/velora';
import { readStorage, writeStorage } from '../utils/format';

export interface MigrationRecord {
  status: 'completed' | 'failed';
  version: number;
  migratedAt: string;
  playlistsImported: number;
  likesImported: number;
  historyImported: number;
  error?: string;
}

const MIGRATION_VERSION = 1;

const SEED_PLAYLIST_SLUGS = new Set([
  'pl-fock-fest-2025',
  'pl-midnight-confessions',
  'pl-starlit-reverie',
  'pl-hindi-night-room',
  'pl-audiophile-reference',
]);

const SEED_LIKES = new Set([
  'trk-midnight-confessions',
  'trk-raat-ki-galiyan',
  'trk-starlit-reverie',
  'trk-raga-yaman',
]);

const SEED_HISTORY_IDS = new Set(['hist-1', 'hist-2', 'hist-3']);

function migrationMarkerKey(userId: string): string {
  return `velora_supabase_migration_v${MIGRATION_VERSION}_${userId}`;
}

export function getMigrationRecord(userId: string): MigrationRecord | null {
  return readStorage<MigrationRecord | null>(migrationMarkerKey(userId), null);
}

export async function runLocalToSupabaseMigration(params: {
  userId: string;
  email: string;
  trackUuidBySlug: Map<string, string>;
  existingDbSourceLocalIds: Set<string>;
}): Promise<MigrationRecord> {
  const { userId, email, trackUuidBySlug, existingDbSourceLocalIds } = params;
  const existing = getMigrationRecord(userId);
  if (existing?.status === 'completed') {
    return existing;
  }

  let playlistsImported = 0;
  let likesImported = 0;
  let historyImported = 0;

  try {
    // 1. Migrate custom local profile fields (preserve non-default name & favouriteGenres cleanly)
    const localProfile = readStorage<UserProfile | null>('velora_profile_v1', null);
    const onboardingDone = readStorage<boolean>('velora_onboarding_done_v1', false);
    if (localProfile) {
      const isCustomName =
        localProfile.displayName &&
        localProfile.displayName !== 'Alexander' &&
        localProfile.displayName !== 'Listener';
      await updateOwnProfile(userId, email, {
        ...(isCustomName ? { displayName: localProfile.displayName } : {}),
        ...(localProfile.favouriteGenres?.length > 0
          ? { favouriteGenres: localProfile.favouriteGenres }
          : {}),
        ...(onboardingDone ? { onboardingCompleted: true } : {}),
      });
    } else if (onboardingDone) {
      await updateOwnProfile(userId, email, { onboardingCompleted: true });
    }

    // 2. Migrate user-owned local playlists (idempotently via source_local_id)
    const localPlaylists = readStorage<Playlist[]>('velora_playlists_v1', []);
    const customPlaylists = localPlaylists.filter(
      (pl) =>
        pl.category === 'User' &&
        !SEED_PLAYLIST_SLUGS.has(pl.id) &&
        !existingDbSourceLocalIds.has(pl.id)
    );

    for (const pl of customPlaylists) {
      const mappedTrackUuids = pl.trackIds
        .map((tid) => trackUuidBySlug.get(tid))
        .filter((u): u is string => Boolean(u));

      await createDbPlaylist({
        userId,
        name: pl.title,
        description: pl.description,
        creatorName: localProfile?.displayName || pl.creatorName || 'Listener',
        artworkUrl: pl.artworkUrl || '/artwork/grand-piano.jpg',
        initialTrackUuids: mappedTrackUuids,
        visibility: 'private',
        sourceLocalId: pl.id,
      });
      playlistsImported += 1;
    }

    // 3. Migrate liked tracks (if customized beyond initial demo seed, or if custom tracks present)
    const localLikes = readStorage<string[]>('velora_liked_v1', []);
    const hasCustomLikes = localLikes.some((id) => !SEED_LIKES.has(id));
    if (localLikes.length > 0 && (hasCustomLikes || existing === null)) {
      for (const slug of localLikes) {
        const trackUuid = trackUuidBySlug.get(slug);
        if (!trackUuid) continue;
        await likeTrackInDb(userId, trackUuid);
        likesImported += 1;
      }
    }

    // 4. Migrate genuine non-seed listening history entries
    const localHistory = readStorage<ListeningHistoryEntry[]>('velora_history_v1', []);
    const genuineHistory = localHistory.filter((h) => !SEED_HISTORY_IDS.has(h.id)).slice(0, 30);
    for (const entry of genuineHistory) {
      const trackUuid = trackUuidBySlug.get(entry.trackId);
      if (!trackUuid) continue;
      await recordPlaybackHistoryEntry({
        userId,
        trackUuid,
        progressSeconds: entry.durationListenedSec,
        completed: true,
        playedAtIso: entry.playedAtIso,
      });
      historyImported += 1;
    }

    // 5. Migrate theme + settings + EQ preferences
    const localTheme = readStorage<ThemeId>('velora_theme_v1', 'velora-crimson');
    const localSettings = readStorage<AppSettings | null>('velora_settings_v1', null);
    const localEq = readStorage<EqualizerState | null>('velora_eq_v1', null);
    if (localSettings && localEq) {
      await saveUserSettingsToDb({
        userId,
        theme: localTheme,
        settings: localSettings,
        eqState: localEq,
      });
    }

    const doneRecord: MigrationRecord = {
      status: 'completed',
      version: MIGRATION_VERSION,
      migratedAt: new Date().toISOString(),
      playlistsImported,
      likesImported,
      historyImported,
    };
    writeStorage(migrationMarkerKey(userId), doneRecord);
    return doneRecord;
  } catch (err) {
    const normalized = logBackendError('migration.localToSupabase', err);
    const failRecord: MigrationRecord = {
      status: 'failed',
      version: MIGRATION_VERSION,
      migratedAt: new Date().toISOString(),
      playlistsImported,
      likesImported,
      historyImported,
      error: normalized.message,
    };
    writeStorage(migrationMarkerKey(userId), failRecord);
    return failRecord;
  }
}
