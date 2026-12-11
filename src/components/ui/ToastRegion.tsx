import { CheckCircle2, Info, X } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';

export function ToastRegion() {
  const { toasts, dismissToast } = useAppState();

  if (toasts.length === 0) return null;

  return (
    <div className="v-toast-region" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div key={toast.id} className="v-toast v-glass v-glass--strong" role="status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {toast.tone === 'success' ? (
              <CheckCircle2 size={16} color="var(--v-success)" aria-hidden="true" />
            ) : (
              <Info size={16} color="var(--v-accent-soft)" aria-hidden="true" />
            )}
            <span>{toast.text}</span>
          </span>
          <button
            type="button"
            className="v-icon-btn v-icon-btn--plain"
            style={{ width: 28, height: 28, minWidth: 28, minHeight: 28 }}
            aria-label="Dismiss notification"
            onClick={() => dismissToast(toast.id)}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
