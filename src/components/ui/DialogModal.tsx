import { X } from 'lucide-react';
import { useEffect, useId, useRef, type PointerEvent, type ReactNode } from 'react';

interface DialogModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  bottomSheetOnMobile?: boolean;
  maxWidth?: number;
}

export function DialogModal({
  open,
  onClose,
  title,
  children,
  bottomSheetOnMobile = true,
  maxWidth = 520,
}: DialogModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;

    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  const isOutside = (e: PointerEvent<HTMLDialogElement>) => {
    const dlg = dialogRef.current;
    if (!dlg) return false;
    const rect = dlg.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`v-dialog ${bottomSheetOnMobile ? 'v-dialog--sheet' : ''}`}
      style={{ width: `min(${maxWidth}px, calc(100vw - 24px))` }}
      onClose={onClose}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isOutside(e);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isOutside(e)) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
    >
      <div className="v-dialog__inner">
        <header className="v-dialog__header">
          <h1 id={titleId} className="v-dialog__title">
            {title}
          </h1>
          <button
            type="button"
            className="v-icon-btn v-icon-btn--plain"
            aria-label={`Close ${title}`}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <div className="v-dialog__body">{children}</div>
      </div>
    </dialog>
  );
}
