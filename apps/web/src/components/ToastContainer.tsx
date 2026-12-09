import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useTranslation } from '../i18n';
import { useTikSyncStore, type ToastItem } from '../store/useTikSyncStore';

const STYLES: Record<ToastItem['type'], string> = {
  success: 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100',
  error: 'border-rose-500/40 bg-rose-950/90 text-rose-100',
  warning: 'border-amber-500/40 bg-amber-950/90 text-amber-100',
  info: 'border-sky-500/40 bg-sky-950/90 text-sky-100',
};

function ToastIcon({ type }: { type: ToastItem['type'] }) {
  switch (type) {
    case 'success':
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />;
    case 'error':
      return <XCircle className="h-4 w-4 shrink-0 text-rose-400" />;
    case 'warning':
      return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />;
    case 'info':
      return <Info className="h-4 w-4 shrink-0 text-sky-400" />;
  }
}

export function ToastContainer() {
  const toasts = useTikSyncStore((s) => s.toasts);
  const dismissToast = useTikSyncStore((s) => s.dismissToast);
  const { t } = useTranslation();

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex max-w-md flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-xl backdrop-blur ${STYLES[toast.type]}`}
        >
          <ToastIcon type={toast.type} />
          <p className="flex-1 leading-snug">{toast.message}</p>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            className="rounded p-0.5 text-zinc-400 transition hover:bg-zinc-800/50 hover:text-zinc-100"
            aria-label={t('common.closeNotification')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
