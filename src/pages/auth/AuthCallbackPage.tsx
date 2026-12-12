import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { VeloraLogo } from '../../components/ui/VeloraLogo';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { getOptionalSupabaseClient } from '../../lib/supabase';

export function AuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isAuthenticated, isLoading } = useAuthContext();
  const { completeOnboarding, notify } = useAppState();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const nextPath = searchParams.get('next');
  const safeNext = nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/home';

  useEffect(() => {
    let active = true;
    const errorParam = searchParams.get('error_description') || searchParams.get('error');
    if (errorParam) {
      setErrorMsg(decodeURIComponent(errorParam.replace(/\+/g, ' ')));
      return;
    }

    const code = searchParams.get('code');
    const supabase = getOptionalSupabaseClient();
    if (!supabase) {
      setErrorMsg('Authentication backend is not configured.');
      return;
    }

    if (code) {
      void supabase.auth.getSession().then(({ data }) => {
        if (!active || data.session) return;
        return supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
          if (active && error) {
            setErrorMsg(error.message || 'Authentication callback could not be completed.');
          }
        });
      });
    } else if (!isLoading && !isAuthenticated) {
      setErrorMsg('No active authentication callback code or session found. Please sign in again.');
    }

    const fallbackTimer = window.setTimeout(() => {
      if (active && !isAuthenticated) {
        setErrorMsg((prev) => prev ?? 'Sign-in callback timed out. Please try signing in again.');
      }
    }, 6000);

    return () => {
      active = false;
      window.clearTimeout(fallbackTimer);
    };
  }, [searchParams, isLoading, isAuthenticated]);

  useEffect(() => {
    if (!errorMsg && !isLoading && isAuthenticated) {
      completeOnboarding();
      notify('Signed in cleanly', 'success');
      navigate(safeNext, { replace: true });
    }
  }, [errorMsg, isLoading, isAuthenticated, completeOnboarding, notify, navigate, safeNext]);

  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: '20px 12px' }}>
      <section className="v-glass v-glass--strong" style={{ width: 'min(420px, 100%)', borderRadius: 24, padding: 'clamp(16px, 4vw, 26px)', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center' }}>
        <VeloraLogo size="md" />
        {errorMsg ? (
          <>
            <h1 style={{ fontSize: 20, fontWeight: 600 }}>Authentication Cancelled or Failed</h1>
            <p style={{ fontSize: 13, color: 'var(--v-error)', lineHeight: 1.5 }}>{errorMsg}</p>
            <div style={{ display: 'flex', gap: 10 }}>
              <Link to="/auth" className="v-btn v-btn--primary">Back to Sign In</Link>
              <Link to="/home" className="v-btn v-btn--secondary">Browse as Guest</Link>
            </div>
          </>
        ) : (
          <>
            <h1 style={{ fontSize: 20, fontWeight: 600 }}>Completing Sign-In...</h1>
            <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
              Restoring your VELORA account session securely.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
