import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { AuthPublicConfig } from '@tiksync/shared';
import { useTranslation } from '../i18n';
import { api } from '../lib/api';

interface OAuthButtonsProps {
  mode: 'login' | 'register';
  onVisibilityChange?: (hasVisibleProviders: boolean) => void;
}

/**
 * Botones de inicio de sesión / registro con Google y Discord (OAuth 2.0).
 * Consulta `/api/auth/config` y oculta automáticamente los proveedores deshabilitados por el Admin.
 */
export function OAuthButtons({ mode, onVisibilityChange }: OAuthButtonsProps) {
  const { t } = useTranslation();
  const [config, setConfig] = useState<AuthPublicConfig | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getAuthConfig()
      .then((res) => {
        if (!cancelled) {
          setConfig(res);
          onVisibilityChange?.(res.enableGoogleAuth || res.enableDiscordAuth);
        }
      })
      .catch(() => {
        if (!cancelled) {
          const fallback: AuthPublicConfig = {
            enableGoogleAuth: true,
            enableDiscordAuth: true,
            googleConfigured: false,
            discordConfigured: false,
          };
          setConfig(fallback);
          onVisibilityChange?.(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [onVisibilityChange]);

  // Mientras carga o si ambos proveedores están deshabilitados por el Administrador, ocultar bloque
  if (!config || (!config.enableGoogleAuth && !config.enableDiscordAuth)) {
    return null;
  }

  const handleOAuthClick = (provider: 'google' | 'discord'): void => {
    setNotice(null);
    const isConfigured =
      provider === 'google' ? Boolean(config.googleConfigured) : Boolean(config.discordConfigured);

    if (!isConfigured) {
      const label = provider === 'google' ? 'Google' : 'Discord';
      setNotice(t('auth.oauthNotConfigured', { provider: label }));
      return;
    }

    window.location.href = api.getOAuthStartUrl(provider);
  };

  const labelKey = mode === 'login' ? 'auth.oauthContinueWith' : 'auth.oauthRegisterWith';
  const visibleCount = Number(config.enableGoogleAuth) + Number(config.enableDiscordAuth);

  return (
    <div className="space-y-3">
      <div className={`grid gap-2.5 ${visibleCount === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {config.enableGoogleAuth && (
          <button
            type="button"
            onClick={() => handleOAuthClick('google')}
            className="flex items-center justify-center gap-2 rounded-xl border border-zinc-700/80 bg-zinc-950/80 px-3 py-2.5 text-xs font-semibold text-zinc-100 transition hover:border-cyan-400/50 hover:bg-zinc-900"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
            </svg>
            <span className="truncate">{t(labelKey, { provider: 'Google' })}</span>
          </button>
        )}

        {config.enableDiscordAuth && (
          <button
            type="button"
            onClick={() => handleOAuthClick('discord')}
            className="flex items-center justify-center gap-2 rounded-xl border border-indigo-500/30 bg-[#5865F2]/15 px-3 py-2.5 text-xs font-semibold text-indigo-100 transition hover:border-indigo-400/60 hover:bg-[#5865F2]/25"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-[#7289DA]" aria-hidden="true">
              <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
            </svg>
            <span className="truncate">{t(labelKey, { provider: 'Discord' })}</span>
          </button>
        )}
      </div>

      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-950/40 px-3 py-2.5 text-[11px] leading-relaxed text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>{notice}</span>
        </div>
      )}
    </div>
  );
}
