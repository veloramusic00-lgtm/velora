import { X } from 'lucide-react';
import { useEffect, useId, type ReactNode } from 'react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  headerSlot?: ReactNode;
  children: ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  headerSlot,
  children,
}: BottomSheetProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="sp-sheet-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className="sp-sheet"
      >
        <div className="sp-sheet__handle" aria-hidden="true" />
        {(title || headerSlot) && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '10px 18px 12px',
              borderBottom: '1px solid var(--v-divider)',
            }}
          >
            {headerSlot ?? (
              <div style={{ minWidth: 0 }}>
                <div
                  id={titleId}
                  style={{
                    fontSize: 15,
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {title}
                </div>
                {subtitle && (
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--v-text-secondary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {subtitle}
                  </div>
                )}
              </div>
            )}
            <button
              type="button"
              className="v-icon-btn v-icon-btn--plain"
              aria-label="Close sheet"
              onClick={onClose}
              style={{ width: 36, height: 36, minWidth: 36, minHeight: 36, flexShrink: 0 }}
            >
              <X size={18} />
            </button>
          </div>
        )}
        <div style={{ overflowY: 'auto', paddingBottom: 10 }}>{children}</div>
      </div>
    </div>
  );
}
