import { useEffect, useState } from 'react';
import { FileText, Loader2, X } from 'lucide-react';
import type { PlatformPublicConfig } from '@tiksync/shared';
import { useTranslation } from '../i18n';
import { api } from '../lib/api';

interface TermsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccept?: () => void;
}

/**
 * Modal que carga en tiempo real los Términos y Condiciones vigentes desde `GET /api/platform/public`.
 */
export function TermsModal({ isOpen, onClose, onAccept }: TermsModalProps) {
  const { t, locale } = useTranslation();
  const [config, setConfig] = useState<PlatformPublicConfig | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    api
      .getPublicPlatformConfig()
      .then((data) => {
        if (!cancelled) setConfig(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t('terms.loadError'));
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl shadow-fuchsia-950/30">
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-fuchsia-500/15 text-fuchsia-300">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">{t('terms.title')}</h3>
              {config?.termsUpdatedAt && (
                <p className="text-[11px] text-zinc-400">
                  {t('terms.lastUpdated', {
                    date: new Date(config.termsUpdatedAt).toLocaleDateString(locale, {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                    }),
                  })}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
            aria-label={t('common.closeModal')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {isLoading ? (
            <div className="flex h-48 flex-col items-center justify-center gap-2 text-zinc-400">
              <Loader2 className="h-6 w-6 animate-spin text-fuchsia-400" />
              <p className="text-xs">{t('terms.loading')}</p>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 p-4 text-xs text-rose-200">
              {error}
            </div>
          ) : (
            <div className="space-y-3 text-sm leading-relaxed text-zinc-300">
              {(config?.termsAndConditions ?? '').split('\n').map((line, index) => {
                const trimmed = line.trim();
                if (!trimmed) return <div key={index} className="h-1.5" />;
                if (trimmed.startsWith('### ')) {
                  return (
                    <h5 key={index} className="pt-2 text-sm font-bold text-cyan-300">
                      {trimmed.slice(4)}
                    </h5>
                  );
                }
                if (trimmed.startsWith('## ')) {
                  return (
                    <h4 key={index} className="pt-3 text-base font-bold text-white">
                      {trimmed.slice(3)}
                    </h4>
                  );
                }
                if (trimmed.startsWith('# ')) {
                  return (
                    <h3 key={index} className="text-lg font-extrabold text-white">
                      {trimmed.slice(2)}
                    </h3>
                  );
                }
                if (trimmed.startsWith('- ')) {
                  return (
                    <p key={index} className="pl-4 text-zinc-300 before:mr-2 before:text-fuchsia-400 before:content-['•']">
                      {trimmed.slice(2).replace(/\*\*(.*?)\*\*/g, '$1')}
                    </p>
                  );
                }
                return (
                  <p key={index} className="text-zinc-300">
                    {trimmed.replace(/\*\*(.*?)\*\*/g, '$1')}
                  </p>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-zinc-800 bg-zinc-950/60 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
          >
            {t('common.close')}
          </button>
          {onAccept && (
            <button
              type="button"
              onClick={() => {
                onAccept();
                onClose();
              }}
              className="rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white transition hover:from-fuchsia-500 hover:to-violet-500"
            >
              {t('terms.accept')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
