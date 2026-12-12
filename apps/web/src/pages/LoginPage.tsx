import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, Loader2, Lock, LogIn, Mail, MailCheck } from 'lucide-react';
import { AuthBackground } from '../components/AuthBackground';
import { ForgotPasswordModal } from '../components/ForgotPasswordModal';
import { Logo } from '../components/Logo';
import { OAuthButtons } from '../components/OAuthButtons';
import { useTranslation } from '../i18n';
import { ApiError } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

const REMEMBERED_EMAIL_KEY = 'tiksync_remembered_email';

function readRememberedEmail(): string {
  try {
    return window.localStorage.getItem(REMEMBERED_EMAIL_KEY) ?? '';
  } catch {
    return '';
  }
}

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const login = useTikSyncStore((s) => s.login);
  const completeOAuthLogin = useTikSyncStore((s) => s.completeOAuthLogin);
  const pushToast = useTikSyncStore((s) => s.pushToast);
  const sessionExpiredMessage = useTikSyncStore((s) => s.sessionExpiredMessage);
  const clearSessionExpiredMessage = useTikSyncStore((s) => s.clearSessionExpiredMessage);

  const [email, setEmail] = useState<string>(() => readRememberedEmail());
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState<boolean>(() => Boolean(readRememberedEmail()));
  const [hasOAuthProviders, setHasOAuthProviders] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);

  const handleOAuthVisibility = useCallback((visible: boolean) => {
    setHasOAuthProviders(visible);
  }, []);

  // Procesar retorno de OAuth 2.0 (Google / Discord) si viene en la URL
  useEffect(() => {
    const oauthToken = searchParams.get('oauth_token');
    const oauthError = searchParams.get('oauth_error');

    if (oauthError) {
      setError(oauthError);
      setSearchParams({}, { replace: true });
      return;
    }

    if (oauthToken) {
      setIsSubmitting(true);
      void completeOAuthLogin(oauthToken)
        .then((user) => {
          pushToast('success', t('auth.welcomeOAuth', { username: user.username }));
          navigate(user.role === 'ADMIN' ? '/admin' : '/dashboard', { replace: true });
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : t('auth.oauthFailed');
          setError(msg);
          setSearchParams({}, { replace: true });
        })
        .finally(() => {
          setIsSubmitting(false);
        });
    }
  }, [searchParams, setSearchParams, completeOAuthLogin, navigate, pushToast]);

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setUnverifiedEmail(null);
    clearSessionExpiredMessage();
    setIsSubmitting(true);

    try {
      const normalizedEmail = email.trim();
      const user = await login({ email: normalizedEmail, password, rememberMe });

      try {
        if (rememberMe) {
          window.localStorage.setItem(REMEMBERED_EMAIL_KEY, normalizedEmail);
        } else {
          window.localStorage.removeItem(REMEMBERED_EMAIL_KEY);
        }
      } catch {
        // Ignorar si localStorage no está disponible
      }

      pushToast('success', t('auth.welcomeBack', { username: user.username }));
      navigate(user.role === 'ADMIN' ? '/admin' : '/dashboard', { replace: true });
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        setUnverifiedEmail(email.trim().toLowerCase());
      }
      const msg = err instanceof Error ? err.message : t('auth.loginFailed');
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthBackground>
      <div className="mx-auto w-full max-w-md space-y-7">
        {/* Marca Protagonista */}
        <div className="flex flex-col items-center text-center">
          <Logo size="xl" stacked />
          <p className="mt-3 max-w-sm text-sm font-medium text-zinc-300">
            {t('auth.taglinePrefix')}{' '}
            <span className="text-cyan-300">TikTok Live</span> {t('auth.taglineMiddle')}{' '}
            <span className="text-fuchsia-300">{t('auth.taglineHighlight')}</span>{' '}
            {t('auth.taglineSuffix')}
          </p>
        </div>

        {/* Tarjeta de Login */}
        <div className="space-y-5 rounded-3xl border border-zinc-800/90 bg-zinc-900/75 p-7 shadow-2xl shadow-fuchsia-950/25 backdrop-blur-xl">
          <div>
            <h1 className="text-xl font-bold text-white">{t('auth.loginTitle')}</h1>
            <p className="mt-0.5 text-xs text-zinc-400">
              {t('auth.loginSubtitle')}
            </p>
          </div>

          {sessionExpiredMessage && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-950/50 px-3.5 py-2.5 text-xs text-amber-200">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <p>{sessionExpiredMessage}</p>
            </div>
          )}

          {successMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/50 px-3.5 py-2.5 text-xs text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <p>{successMessage}</p>
            </div>
          )}

          {error && (
            <div className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200">
              <p>{error}</p>
              {unverifiedEmail && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/verify-email?email=${encodeURIComponent(unverifiedEmail)}`)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-100 transition hover:bg-rose-500/30"
                >
                  <MailCheck className="h-3.5 w-3.5" />
                  {t('auth.enterVerificationCodeNow')}
                </button>
              )}
            </div>
          )}

          {/* OAuth 2.0 (Google y Discord, se ocultan automáticamente si están deshabilitados) */}
          <OAuthButtons mode="login" onVisibilityChange={handleOAuthVisibility} />

          {hasOAuthProviders && (
            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-zinc-800" />
              <span className="mx-3 shrink-0 text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
                {t('auth.orWithEmail')}
              </span>
              <div className="flex-grow border-t border-zinc-800" />
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="text-xs font-medium text-zinc-300">
                {t('auth.email')}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('auth.emailPlaceholder')}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 py-2.5 pr-3 pl-10 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="text-xs font-medium text-zinc-300">
                {t('auth.password')}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 py-2.5 pr-3 pl-10 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300 select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded accent-cyan-400"
                  />
                  <span>{t('auth.rememberMe')}</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setShowForgotModal(true);
                  }}
                  className="text-xs font-medium text-cyan-300 transition hover:text-cyan-200 hover:underline"
                >
                  {t('auth.forgotPassword')}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-fuchsia-600/25 transition hover:brightness-110 disabled:opacity-50"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogIn className="h-4 w-4" />
              )}
              {t('auth.enterPanel')}
            </button>
          </form>

          <p className="pt-1 text-center text-xs text-zinc-400">
            {t('auth.noAccount')}{' '}
            <Link
              to="/register"
              className="font-semibold text-cyan-300 transition hover:text-cyan-200"
            >
              {t('auth.createFreeAccount')}
            </Link>
          </p>
        </div>
      </div>

      <ForgotPasswordModal
        open={showForgotModal}
        initialEmail={email}
        onClose={() => setShowForgotModal(false)}
        onSuccess={(recoveredEmail, message) => {
          setShowForgotModal(false);
          setEmail(recoveredEmail);
          setPassword('');
          setError(null);
          setSuccessMessage(message);
          pushToast('success', message);
        }}
      />
    </AuthBackground>
  );
}
