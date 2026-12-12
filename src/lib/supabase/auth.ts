import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient } from './client';
import { logBackendError } from './errors';

export interface AuthActionResult<T = void> {
  data: T | null;
  errorMessage: string | null;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string
): Promise<AuthActionResult<{ user: User | null; session: Session | null; needsEmailVerification: boolean }>> {
  try {
    const supabase = getSupabaseClient();
    const redirectTo = `${window.location.origin}/auth/callback`;
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        emailRedirectTo: redirectTo,
        data: {
          full_name: displayName.trim() || 'Listener',
        },
      },
    });
    if (error) {
      const normalized = logBackendError('auth.signUp', error);
      return { data: null, errorMessage: normalized.message };
    }
    // Supabase returns obfuscated empty identities array for duplicate confirmed signups when enumeration protection is active
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        data: null,
        errorMessage: 'An account with this email address already exists. Sign in or reset your password.',
      };
    }
    return {
      data: {
        user: data.user,
        session: data.session,
        needsEmailVerification: Boolean(data.user && !data.session),
      },
      errorMessage: null,
    };
  } catch (err) {
    const normalized = logBackendError('auth.signUp', err);
    return { data: null, errorMessage: normalized.message };
  }
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<AuthActionResult<{ user: User; session: Session }>> {
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error || !data.user || !data.session) {
      const normalized = logBackendError('auth.signIn', error ?? new Error('Invalid login credentials'));
      return { data: null, errorMessage: normalized.message };
    }
    return { data: { user: data.user, session: data.session }, errorMessage: null };
  } catch (err) {
    const normalized = logBackendError('auth.signIn', err);
    return { data: null, errorMessage: normalized.message };
  }
}

export async function signInWithGoogleOAuth(redirectPath = '/home'): Promise<AuthActionResult> {
  try {
    const supabase = getSupabaseClient();
    const safeNext =
      redirectPath.startsWith('/') && !redirectPath.startsWith('//') ? redirectPath : '/home';
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
        queryParams: {
          access_type: 'offline',
          prompt: 'select_account',
        },
      },
    });
    if (error) {
      const normalized = logBackendError('auth.googleOAuth', error);
      return { data: null, errorMessage: normalized.message };
    }
    return { data: undefined, errorMessage: null };
  } catch (err) {
    const normalized = logBackendError('auth.googleOAuth', err);
    return { data: null, errorMessage: normalized.message };
  }
}

export async function requestPasswordRecovery(email: string): Promise<AuthActionResult> {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) {
      const normalized = logBackendError('auth.resetPassword', error);
      return { data: null, errorMessage: normalized.message };
    }
    return { data: undefined, errorMessage: null };
  } catch (err) {
    const normalized = logBackendError('auth.resetPassword', err);
    return { data: null, errorMessage: normalized.message };
  }
}

export async function updateCurrentPassword(newPassword: string): Promise<AuthActionResult> {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      const normalized = logBackendError('auth.updatePassword', error);
      return { data: null, errorMessage: normalized.message };
    }
    return { data: undefined, errorMessage: null };
  } catch (err) {
    const normalized = logBackendError('auth.updatePassword', err);
    return { data: null, errorMessage: normalized.message };
  }
}

export async function signOutUser(): Promise<AuthActionResult> {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      const normalized = logBackendError('auth.signOut', error);
      return { data: null, errorMessage: normalized.message };
    }
    return { data: undefined, errorMessage: null };
  } catch (err) {
    const normalized = logBackendError('auth.signOut', err);
    return { data: null, errorMessage: normalized.message };
  }
}

export async function deleteCurrentAccount(): Promise<AuthActionResult> {
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.functions.invoke('delete-account', {
      method: 'POST',
    });
    if (error) {
      const normalized = logBackendError('auth.deleteAccount', error);
      return { data: null, errorMessage: normalized.message };
    }
    await supabase.auth.signOut({ scope: 'local' });
    return { data: undefined, errorMessage: null };
  } catch (err) {
    const normalized = logBackendError('auth.deleteAccount', err);
    return { data: null, errorMessage: normalized.message };
  }
}
