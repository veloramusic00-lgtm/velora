import { getSupabaseClient, logBackendError } from '../lib/supabase';
import type { Database } from '../lib/supabase/database.types';
import type { UserProfile } from '../types/velora';

type ProfileRow = Database['public']['Tables']['profiles']['Row'];

export function mapDbProfileToUserProfile(row: ProfileRow, email: string): UserProfile {
  const memberYear = row.created_at ? String(new Date(row.created_at).getUTCFullYear()) : '2026';
  return {
    id: row.id,
    displayName: row.display_name,
    username: row.username ?? undefined,
    handle: row.username ? `@${row.username}` : `@${email.split('@')[0] || 'velora'}`,
    email,
    avatarUrl: row.avatar_url || '/artwork/user-avatar.jpg',
    bio: row.bio ?? '',
    countryCode: row.country_code ?? undefined,
    accountMode: 'Supabase Account',
    favouriteGenres: row.favourite_genres ?? [],
    memberSince: memberYear,
  };
}

export async function fetchOwnProfile(
  userId: string,
  email: string
): Promise<{ profile: UserProfile | null; onboardingCompleted: boolean }> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw logBackendError('profile.fetchOwn', error);
  }
  if (!data) {
    return { profile: null, onboardingCompleted: false };
  }
  return {
    profile: mapDbProfileToUserProfile(data, email),
    onboardingCompleted: data.onboarding_completed,
  };
}

export interface ProfileUpdatePatch {
  displayName?: string;
  username?: string | null;
  bio?: string;
  countryCode?: string | null;
  avatarUrl?: string;
  favouriteGenres?: string[];
  onboardingCompleted?: boolean;
}

export async function updateOwnProfile(
  userId: string,
  email: string,
  patch: ProfileUpdatePatch
): Promise<UserProfile> {
  const supabase = getSupabaseClient();
  const payload: Database['public']['Tables']['profiles']['Update'] = {};
  if (patch.displayName !== undefined) payload.display_name = patch.displayName.trim();
  if (patch.username !== undefined) payload.username = patch.username ? patch.username.trim().toLowerCase() : null;
  if (patch.bio !== undefined) payload.bio = patch.bio;
  if (patch.countryCode !== undefined) payload.country_code = patch.countryCode ? patch.countryCode.toUpperCase() : null;
  if (patch.avatarUrl !== undefined) payload.avatar_url = patch.avatarUrl;
  if (patch.favouriteGenres !== undefined) payload.favourite_genres = patch.favouriteGenres;
  if (patch.onboardingCompleted !== undefined) payload.onboarding_completed = patch.onboardingCompleted;

  const { data, error } = await supabase
    .from('profiles')
    .update(payload)
    .eq('id', userId)
    .select('*')
    .single();

  if (error) {
    throw logBackendError('profile.updateOwn', error);
  }
  return mapDbProfileToUserProfile(data, email);
}

const DEVICE_FINGERPRINT_KEY = 'velora_device_fingerprint_v1';

function getOrCreateDeviceFingerprint(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_FINGERPRINT_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEVICE_FINGERPRINT_KEY, generated);
    return generated;
  } catch {
    return 'web-session';
  }
}

export async function registerCurrentDevice(userId: string): Promise<string | null> {
  try {
    const supabase = getSupabaseClient();
    const fingerprint = getOrCreateDeviceFingerprint();
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Browser';
    const platform =
      typeof navigator !== 'undefined'
        ? ((navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData?.platform ||
          navigator.platform ||
          'Web')
        : 'Web';
    const isMobile = /Android|iPhone|iPad|Mobile/i.test(ua);
    const deviceName = isMobile ? `VELORA Mobile (${platform})` : `VELORA Web (${platform})`;

    const { data, error } = await supabase
      .from('user_devices')
      .upsert(
        {
          user_id: userId,
          device_fingerprint: fingerprint,
          device_name: deviceName.slice(0, 120),
          platform: String(platform).slice(0, 60),
          last_active_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,device_fingerprint' }
      )
      .select('id')
      .single();

    if (error) {
      logBackendError('device.register', error);
      return null;
    }
    return data.id;
  } catch {
    return null;
  }
}
