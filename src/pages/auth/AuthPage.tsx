import { ArrowRight, KeyRound, Lock, Mail, User as UserIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { VeloraLogo } from '../../components/ui/VeloraLogo';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';

type AuthMode = 'signin' | 'signup' | 'forgot';
const SUPABASE_MISSING_MESSAGE =
  'Supabase environment variables are missing. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.';

export function AuthPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { notify, completeOnboarding } = useAppState();
  const { signIn, signUp, signInWithGoogle, requestPasswordReset, supabaseReady } = useAuthContext();

  const initialMode = (location.state as { mode?: AuthMode } | null)?.mode ?? 'signin';
  const redirectTarget = (location.state as { from?: string } | null)?.from ?? '/home';

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }

    if (mode === 'forgot') {
      if (!supabaseReady) {
        setErrorMsg(SUPABASE_MISSING_MESSAGE);
        return;
      }
      setSubmitting(true);
      const err = await requestPasswordReset(cleanEmail);
      setSubmitting(false);
      if (err) {
        setErrorMsg(err);
      } else {
        setInfoMsg('If an account exists for that email, a password recovery link has been sent.');
      }
      return;
    }

    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    if (mode === 'signup') {
      if (displayName.trim().length < 2) {
        setErrorMsg('Display name must be at least 2 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }

      if (!supabaseReady) {
        setErrorMsg(SUPABASE_MISSING_MESSAGE);
        return;
      }

      setSubmitting(true);
      const res = await signUp(cleanEmail, password, displayName);
      setSubmitting(false);
      if (res.errorMessage) {
        setErrorMsg(res.errorMessage);
        return;
      }
      if (res.needsEmailVerification) {
        setInfoMsg(
          'Account created. Check your inbox to verify your email address, then return here to sign in.'
        );
        return;
      }
      completeOnboarding();
      notify('Welcome to VELORA', 'success');
      navigate(redirectTarget, { replace: true });
      return;
    }

    if (!supabaseReady) {
      setErrorMsg(SUPABASE_MISSING_MESSAGE);
      return;
    }

    setSubmitting(true);
    const err = await signIn(cleanEmail, password);
    setSubmitting(false);
    if (err) {
      setErrorMsg(err);
      return;
    }
    completeOnboarding();
    notify('Signed in to VELORA', 'success');
    navigate(redirectTarget, { replace: true });
  };

  const handleGoogle = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!supabaseReady) {
      setErrorMsg('Supabase configuration missing.');
      return;
    }
    setGoogleLoading(true);
    const err = await signInWithGoogle(redirectTarget);
    if (err) {
      setGoogleLoading(false);
      setErrorMsg(err);
    }
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        padding: '20px 12px',
        boxSizing: 'border-box',
        background:
          'radial-gradient(circle at 75% 15%, rgba(76, 30, 34, 0.72) 0%, rgba(22, 10, 14, 0.94) 55%, #0c0709 100%)',
      }}
    >
      <section
        className="v-glass v-glass--strong"
        style={{
          width: 'min(460px, 100%)',
          maxWidth: '100%',
          boxSizing: 'border-box',
          borderRadius: 24,
          padding: 'clamp(16px, 4vw, 26px)',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <Link to="/home" aria-label="VELORA Home">
            <VeloraLogo size="md" />
          </Link>
          <Link to="/home" className="v-pill" onClick={() => completeOnboarding()}>
            Continue as Guest
          </Link>
        </div>

        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em' }}>
            {mode === 'signin'
              ? 'Sign in to VELORA'
              : mode === 'signup'
              ? 'Create your VELORA account'
              : 'Reset your password'}
          </h1>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
            Synchronize playlists, liked songs, listening history, and equalizer presets across devices.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }} role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            className={`v-pill ${mode === 'signin' ? 'v-pill--active' : ''}`}
            onClick={() => {
              setMode('signin');
              setErrorMsg(null);
              setInfoMsg(null);
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={`v-pill ${mode === 'signup' ? 'v-pill--active' : ''}`}
            onClick={() => {
              setMode('signup');
              setErrorMsg(null);
              setInfoMsg(null);
            }}
          >
            Create Account
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'forgot'}
            className={`v-pill ${mode === 'forgot' ? 'v-pill--active' : ''}`}
            onClick={() => {
              setMode('forgot');
              setErrorMsg(null);
              setInfoMsg(null);
            }}
          >
            Recovery
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="v-card"
            style={{
              padding: '10px 12px',
              borderColor: 'var(--v-error)',
              color: 'var(--v-error)',
              fontSize: 13,
            }}
          >
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div
            role="status"
            className="v-card"
            style={{
              padding: '10px 12px',
              borderColor: 'var(--v-success)',
              color: 'var(--v-success)',
              fontSize: 13,
            }}
          >
            {infoMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {mode === 'signup' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label htmlFor="auth-display-name" style={{ fontSize: 13, fontWeight: 500 }}>
                Display name
              </label>
              <div className="v-input-wrap">
                <UserIcon
                  size={16}
                  aria-hidden="true"
                  style={{ position: 'absolute', left: 13, color: 'var(--v-text-muted)', pointerEvents: 'none' }}
                />
                <input
                  id="auth-display-name"
                  type="text"
                  required
                  className="v-input v-input--with-icon"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your display name"
                  autoComplete="name"
                />
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label htmlFor="auth-email" style={{ fontSize: 13, fontWeight: 500 }}>
              Email address
            </label>
            <div className="v-input-wrap">
              <Mail
                size={16}
                aria-hidden="true"
                style={{ position: 'absolute', left: 13, color: 'var(--v-text-muted)', pointerEvents: 'none' }}
              />
              <input
                id="auth-email"
                type="email"
                required
                className="v-input v-input--with-icon"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>
          </div>

          {mode !== 'forgot' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label htmlFor="auth-password" style={{ fontSize: 13, fontWeight: 500 }}>
                Password
              </label>
              <div className="v-input-wrap">
                <Lock
                  size={16}
                  aria-hidden="true"
                  style={{ position: 'absolute', left: 13, color: 'var(--v-text-muted)', pointerEvents: 'none' }}
                />
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={8}
                  className="v-input v-input--with-icon"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                />
              </div>
            </div>
          )}

          {mode === 'signup' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label htmlFor="auth-confirm-password" style={{ fontSize: 13, fontWeight: 500 }}>
                Confirm password
              </label>
              <div className="v-input-wrap">
                <KeyRound
                  size={16}
                  aria-hidden="true"
                  style={{ position: 'absolute', left: 13, color: 'var(--v-text-muted)', pointerEvents: 'none' }}
                />
                <input
                  id="auth-confirm-password"
                  type="password"
                  required
                  minLength={8}
                  className="v-input v-input--with-icon"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  autoComplete="new-password"
                />
              </div>
            </div>
          )}

          <button type="submit" className="v-btn v-btn--primary" disabled={submitting} style={{ marginTop: 4 }}>
            <span>
              {submitting
                ? 'Please wait...'
                : mode === 'signin'
                ? 'Sign In'
                : mode === 'signup'
                ? 'Create Account'
                : 'Send Recovery Link'}
            </span>
            <ArrowRight size={16} />
          </button>
        </form>

        {mode !== 'forgot' && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--v-text-muted)', fontSize: 12 }}>
              <span style={{ flex: 1, height: 1, background: 'var(--v-divider)' }} />
              <span>or</span>
              <span style={{ flex: 1, height: 1, background: 'var(--v-divider)' }} />
            </div>

            <button
              type="button"
              className="v-btn v-btn--secondary"
              disabled={googleLoading}
              onClick={() => void handleGoogle()}
            >
              {googleLoading ? 'Connecting to Google...' : 'Continue with Google'}
            </button>
          </>
        )}
      </section>
    </div>
  );
}
