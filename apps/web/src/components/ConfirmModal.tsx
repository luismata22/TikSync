import { useEffect, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Info, Loader2, ShieldAlert, X } from 'lucide-react';
import { useTranslation } from '../i18n';

export type ConfirmModalVariant = 'danger' | 'warning' | 'info';

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmModalVariant;
  isLoading?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  children?: ReactNode;
}

const VARIANT_STYLES: Record<
  ConfirmModalVariant,
  {
    iconBg: string;
    ring: string;
    button: string;
    Icon: typeof ShieldAlert;
  }
> = {
  danger: {
    iconBg: 'border-rose-500/40 bg-rose-500/15 text-rose-400',
    ring: 'border-rose-500/30 shadow-rose-950/40',
    button:
      'bg-gradient-to-r from-rose-600 to-pink-600 text-white hover:brightness-110 shadow-lg shadow-rose-950/40',
    Icon: ShieldAlert,
  },
  warning: {
    iconBg: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    ring: 'border-amber-500/30 shadow-amber-950/30',
    button:
      'bg-gradient-to-r from-amber-500 to-orange-500 text-white hover:brightness-110 shadow-lg shadow-amber-950/30 tiksync-on-solid',
    Icon: AlertTriangle,
  },
  info: {
    iconBg: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
    ring: 'border-cyan-500/30 shadow-cyan-950/30',
    button:
      'bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 text-white hover:brightness-110 shadow-lg shadow-fuchsia-950/30',
    Icon: Info,
  },
};

/**
 * Modal de confirmación propio con estética oscura/neon de TikSync.
 * Reemplaza todos los cuadros nativos (`window.confirm` / `alert`) del navegador
 * y admite contenido personalizado (ej. motivo de rechazo en suscripciones).
 */
export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  variant = 'danger',
  isLoading = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
  children,
}: ConfirmModalProps) {
  const { t } = useTranslation();
  const resolvedConfirmLabel = confirmLabel ?? t('common.confirm');
  const resolvedCancelLabel = cancelLabel ?? t('common.cancel');
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !isLoading) {
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, isLoading, onCancel]);

  if (!open) return null;

  const style = VARIANT_STYLES[variant];
  const Icon = style.Icon;

  const handleSubmit = (e: FormEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    if (isLoading || confirmDisabled) return;
    void onConfirm();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isLoading) {
          onCancel();
        }
      }}
    >
      <div
        className={`w-full max-w-md overflow-hidden rounded-2xl border bg-zinc-900 shadow-2xl ${style.ring}`}
      >
        <form onSubmit={handleSubmit} className="p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${style.iconBg}`}
              >
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 id="confirm-modal-title" className="text-base font-bold text-white">
                  {title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">{description}</p>
              </div>
            </div>

            <button
              type="button"
              disabled={isLoading}
              onClick={onCancel}
              className="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-white disabled:opacity-40"
              aria-label={t('common.close')}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {children && <div className="mt-4">{children}</div>}

          <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-zinc-800/80 pt-4">
            <button
              type="button"
              disabled={isLoading}
              onClick={onCancel}
              className="rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-zinc-800 hover:text-white disabled:opacity-40"
            >
              {resolvedCancelLabel}
            </button>
            <button
              type="submit"
              disabled={isLoading || confirmDisabled}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${style.button}`}
            >
              {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {resolvedConfirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
