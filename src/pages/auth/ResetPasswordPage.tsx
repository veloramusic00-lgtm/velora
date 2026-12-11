import { Check, KeyRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { VeloraLogo } from '../../components/ui/VeloraLogo';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const { notify } = useAppState();
  const { isAuthenticated, isLoading, isPasswordRecovery, updatePassword } = useAuthContext();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canReset = isAuthenticated || isPasswordRecovery;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 8) {
      setErrorMsg('New password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    const err = await updatePassword(password);
    setSubmitting(false);
    if (err) {
      setErrorMsg(err);
      return;
    }
    notify('Password updated successfully', 'success');
    navigate('/home', { replace: true });
  };

  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: '20px 12px' }}>
      <section className="v-glass v-glass--strong" style={{ width: 'min(440px, 100%)', borderRadius: 24, padding: 'clamp(16px, 4vw, 26px)', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <VeloraLogo size="md" />
        <h1 style={{ fontSize: 22, fontWeight: 700 }}>Update Password</h1>

        {isLoading ? (
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>Verifying recovery session...</p>
        ) : !canReset ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ fontSize: 13, color: 'var(--v-error)' }}>
              Your recovery link has expired or no active session was found. Request a fresh password recovery email.
            </p>
            <Link to="/auth" state={{ mode: 'forgot' }} className="v-btn v-btn--primary">
              Request New Recovery Link
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {errorMsg && (
              <div role="alert" className="v-card" style={{ padding: '10px 12px', borderColor: 'var(--v-error)', color: 'var(--v-error)', fontSize: 13 }}>
                {errorMsg}
              </div>
            )}
            <label htmlFor="reset-new-pw" style={{ fontSize: 13, fontWeight: 500 }}>New password</label>
            <div className="v-input-wrap">
              <KeyRound size={16} aria-hidden="true" style={{ position: 'absolute', left: 13, color: 'var(--v-text-muted)' }} />
              <input
                id="reset-new-pw"
                type="password"
                required
                minLength={8}
                className="v-input v-input--with-icon"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
              />
            </div>

            <label htmlFor="reset-confirm-pw" style={{ fontSize: 13, fontWeight: 500 }}>Confirm new password</label>
            <input
              id="reset-confirm-pw"
              type="password"
              required
              minLength={8}
              className="v-input"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Re-enter new password"
            />

            <button type="submit" className="v-btn v-btn--primary" disabled={submitting}>
              <Check size={16} />
              <span>{submitting ? 'Updating...' : 'Save New Password'}</span>
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
