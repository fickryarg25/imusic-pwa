import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  variant?: 'sheet' | 'center';
}

/**
 * Native <dialog> modal / iOS bottom sheet implementing Modern Web Guidance:
 * - Uses showModal() (no redundant role="dialog" or aria-modal)
 * - Uses overscroll-behavior: contain on dialog & ::backdrop (no body scroll lock)
 * - Supports closedby="any" with Safari pointerdown/pointerup outside-click fallback
 */
export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  variant = 'sheet',
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    // Safari light-dismiss fallback when `closedBy` is unsupported
    const isOutsidePanel = (e: PointerEvent) => {
      const panel = panelRef.current;
      if (!panel) return false;
      const r = panel.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutsideRef.current = isOutsidePanel(e);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutsideRef.current && isOutsidePanel(e)) {
        dialog.close();
      }
      pressedOutsideRef.current = false;
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [onClose]);

  const alignClass =
    variant === 'sheet'
      ? 'items-end justify-center'
      : 'items-center justify-center p-4';

  const panelClass =
    variant === 'sheet'
      ? 'w-full max-w-lg rounded-t-[26px] pb-[calc(var(--safe-bottom)+1.25rem)] max-h-[88dvh]'
      : 'w-full max-w-md rounded-[22px] max-h-[85dvh]';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className={`am-dialog fixed inset-0 w-dvw h-dvh ${alignClass}`}
    >
      <div
        ref={panelRef}
        className={`${panelClass} flex flex-col overflow-hidden shadow-2xl border border-[var(--glass-border)] bg-[var(--bg-elevated)] text-[var(--text-primary)]`}
      >
        {variant === 'sheet' && (
          <div className="flex justify-center pt-2.5 pb-1 shrink-0">
            <div className="w-10 h-1 rounded-full bg-[var(--text-tertiary)]/40" />
          </div>
        )}
        <div className="flex items-start justify-between gap-3 px-5 pt-3 pb-3 border-b border-[var(--separator)] shrink-0">
          <div className="min-w-0">
            <h1 id={titleId} className="text-[19px] font-bold tracking-tight truncate">
              {title}
            </h1>
            {subtitle && (
              <p className="text-[13px] text-[var(--text-secondary)] truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close"
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4 flex-1">{children}</div>
      </div>
    </dialog>
  );
}
