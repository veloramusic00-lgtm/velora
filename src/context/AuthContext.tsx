import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  deleteCurrentAccount,
  getOptionalSupabaseClient,
  isSupabaseConfigured,
  logBackendError,
  requestPasswordRecovery,
  signInWithEmail,
  signInWithGoogleOAuth,
  signOutUser,
  signUpWithEmail,
  updateCurrentPassword,
} from '../lib/supabase';
import { fetchCatalogBundle, type CatalogBundle } from '../repositories/catalog.repository';

export interface AuthContextValue {
  user: User | null;
  session: Session | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isPasswordRecovery: boolean;
  supabaseReady: boolean;
  catalogBundle: CatalogBundle | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (
    email: string,
    password: string,
    displayName: string
  ) => Promise<{ errorMessage: string | null; needsEmailVerification: boolean }>;
  signInWithGoogle: (redirectPath?: string) => Promise<string | null>;
  requestPasswordReset: (email: string) => Promise<string | null>;
  updatePassword: (newPassword: string) => Promise<string | null>;
  signOut: () => Promise<string | null>;
  deleteAccount: () => Promise<string | null>;
  refreshSession: () => Promise<void>;
  clearPasswordRecoveryFlag: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const supabaseReady = isSupabaseConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(supabaseReady);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [catalogBundle, setCatalogBundle] = useState<CatalogBundle | null>(null);

  useEffect(() => {
    let active = true;
    void fetchCatalogBundle(user?.id ?? null).then((bundle) => {
      if (active && bundle) {
        setCatalogBundle(bundle);
      }
    });
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    let active = true;

    const supabase = getOptionalSupabaseClient();
    if (!supabase) {
      setIsLoading(false);
      return () => {
        active = false;
      };
    }

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          logBackendError('auth.getSession', error);
        }
        setSession(data.session ?? null);
        setUser(data.session?.user ?? null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    const { data: subscriptionWrapper } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      } else if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
      }
      setSession(nextSession ?? null);
      setUser(nextSession?.user ?? null);
      setIsLoading(false);
    });

    return () => {
      active = false;
      subscriptionWrapper.subscription.unsubscribe();
    };
  }, []);

  const refreshSession = useCallback(async () => {
    const supabase = getOptionalSupabaseClient();
    if (!supabase) return;
    const { data, error } = await supabase.auth.refreshSession();
    if (error) {
      logBackendError('auth.refreshSession', error);
      return;
    }
    setSession(data.session ?? null);
    setUser(data.session?.user ?? null);
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<string | null> => {
    const res = await signInWithEmail(email, password);
    if (res.errorMessage || !res.data) return res.errorMessage ?? 'Sign in failed';
    setSession(res.data.session);
    setUser(res.data.user);
    return null;
  }, []);

  const signUp = useCallback(
    async (
      email: string,
      password: string,
      displayName: string
    ): Promise<{ errorMessage: string | null; needsEmailVerification: boolean }> => {
      const res = await signUpWithEmail(email, password, displayName);
      if (res.errorMessage || !res.data) {
        return { errorMessage: res.errorMessage ?? 'Sign up failed', needsEmailVerification: false };
      }
      if (res.data.session && res.data.user) {
        setSession(res.data.session);
        setUser(res.data.user);
      }
      return { errorMessage: null, needsEmailVerification: res.data.needsEmailVerification };
    },
    []
  );

  const signInWithGoogle = useCallback(async (redirectPath?: string): Promise<string | null> => {
    const res = await signInWithGoogleOAuth(redirectPath);
    return res.errorMessage;
  }, []);

  const requestPasswordReset = useCallback(async (email: string): Promise<string | null> => {
    const res = await requestPasswordRecovery(email);
    return res.errorMessage;
  }, []);

  const updatePassword = useCallback(async (newPassword: string): Promise<string | null> => {
    const res = await updateCurrentPassword(newPassword);
    if (!res.errorMessage) {
      setIsPasswordRecovery(false);
    }
    return res.errorMessage;
  }, []);

  const signOut = useCallback(async (): Promise<string | null> => {
    const res = await signOutUser();
    if (!res.errorMessage) {
      setSession(null);
      setUser(null);
      setIsPasswordRecovery(false);
    }
    return res.errorMessage;
  }, []);

  const deleteAccount = useCallback(async (): Promise<string | null> => {
    const res = await deleteCurrentAccount();
    if (!res.errorMessage) {
      setSession(null);
      setUser(null);
      setIsPasswordRecovery(false);
    }
    return res.errorMessage;
  }, []);

  const clearPasswordRecoveryFlag = useCallback(() => setIsPasswordRecovery(false), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isAuthenticated: Boolean(user && session),
        isLoading,
        isPasswordRecovery,
        supabaseReady,
        catalogBundle,
        signIn,
        signUp,
        signInWithGoogle,
        requestPasswordReset,
        updatePassword,
        signOut,
        deleteAccount,
        refreshSession,
        clearPasswordRecoveryFlag,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuthContext must be used within AuthProvider');
  return ctx;
}
