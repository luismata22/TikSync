import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AtSign,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  User,
  UserPlus,
} from 'lucide-react';
import { AuthBackground } from '../components/AuthBackground';
import { CountrySelector } from '../components/CountrySelector';
import { Logo } from '../components/Logo';
import { OAuthButtons } from '../components/OAuthButtons';
import { TermsModal } from '../components/TermsModal';
import { useTranslation } from '../i18n';
import { api } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,30}$/;

export function RegisterPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const register = useTikSyncStore((s) => s.register);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [countryCode, setCountryCode] = useState('VE');
  const [acceptTerms, setAcceptTerms] = useState(false);

  const [isTermsOpen, setIsTermsOpen] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [usernameFeedback, setUsernameFeedback] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasOAuthProviders, setHasOAuthProviders] = useState(false);

  const handleOAuthVisibility = useCallback((visible: boolean) => {
    setHasOAuthProviders(visible);
  }, []);

  // Validación reactiva del alias único contra el backend (con debounce)
  useEffect(() => {
    const trimmed = username.trim();
    if (!trimmed) {
      setUsernameStatus('idle');
      setUsernameFeedback(null);
      return;
    }

    if (!USERNAME_REGEX.test(trimmed)) {
      setUsernameStatus('invalid');
      setUsernameFeedback(t('auth.usernameInvalid'));
      return;
    }

    setUsernameStatus('checking');
    const timer = window.setTimeout(() => {
      api
        .checkUsernameAvailability(trimmed)
        .then((res) => {
          if (res.available) {
            setUsernameStatus('available');
            setUsernameFeedback(t('auth.usernameAvailable'));
          } else {
            setUsernameStatus('taken');
            setUsernameFeedback(res.reason ?? t('auth.usernameTaken'));
          }
        })
        .catch(() => {
          setUsernameStatus('idle');
          setUsernameFeedback(null);
        });
    }, 350);

    return () => {
      window.clearTimeout(timer);
    };
  }, [username, t]);

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);

    const trimmedUsername = username.trim();
    if (!USERNAME_REGEX.test(trimmedUsername)) {
      setError(t('auth.usernameErrorInvalid'));
      return;
    }

    if (usernameStatus === 'taken') {
      setError(t('auth.usernameErrorTaken', { username: trimmedUsername }));
      return;
    }

    if (!acceptTerms) {
      setError(t('auth.acceptTermsError'));
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await register({
        username: trimmedUsername,
        name: name.trim() || trimmedUsername,
        email: email.trim(),
        password,
        countryCode,
        acceptTerms: true,
      });

      if (response.requiresEmailVerification) {
        pushToast('info', response.message);
        navigate(`/verify-email?email=${encodeURIComponent(response.email)}`, {
          replace: true,
          state: { infoMessage: response.message },
        });
        return;
      }

      pushToast('success', t('auth.accountCreated'));
      navigate('/dashboard', { replace: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('auth.registerFailed');
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthBackground>
      <div className="mx-auto w-full max-w-lg space-y-6">
        <div className="flex flex-col items-center text-center">
          <Logo size="lg" stacked />
          <h1 className="mt-3 text-xl font-bold tracking-tight text-white">
            {t('auth.registerTitle')}
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            {t('auth.registerSubtitle')}
          </p>
        </div>

        <div className="space-y-5 rounded-3xl border border-zinc-800/90 bg-zinc-900/75 p-7 shadow-2xl shadow-fuchsia-950/25 backdrop-blur-xl">
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* OAuth 2.0 (Google y Discord, se ocultan automáticamente si están deshabilitados) */}
          <OAuthButtons mode="register" onVisibilityChange={handleOAuthVisibility} />

          {hasOAuthProviders && (
            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-zinc-800" />
              <span className="mx-3 shrink-0 text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
                {t('auth.orRegisterWithEmail')}
              </span>
              <div className="flex-grow border-t border-zinc-800" />
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  {t('auth.usernameLabel')} <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <AtSign className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={30}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={t('auth.usernamePlaceholder')}
                    className={`w-full rounded-xl border bg-zinc-950/90 py-2.5 pr-8 pl-9 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none ${
                      usernameStatus === 'taken' || usernameStatus === 'invalid'
                        ? 'border-rose-500/70 focus:border-rose-500'
                        : usernameStatus === 'available'
                          ? 'border-emerald-500/60 focus:border-emerald-400'
                          : 'border-zinc-800 focus:border-cyan-400'
                    }`}
                  />
                  <div className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2">
                    {usernameStatus === 'checking' && (
                      <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
                    )}
                    {usernameStatus === 'available' && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    )}
                    {(usernameStatus === 'taken' || usernameStatus === 'invalid') && (
                      <AlertCircle className="h-4 w-4 text-rose-400" />
                    )}
                  </div>
                </div>
                {usernameFeedback && (
                  <p
                    className={`text-[11px] ${
                      usernameStatus === 'available' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {usernameFeedback}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  {t('auth.displayNameLabel')}{' '}
                  <span className="text-zinc-500">{t('common.optional')}</span>
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('auth.displayNamePlaceholder')}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 py-2.5 pr-3 pl-9 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  {t('auth.email')} <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t('auth.emailStreamerPlaceholder')}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 py-2.5 pr-3 pl-9 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  {t('auth.passwordMinLabel')} <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 py-2.5 pr-3 pl-9 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-medium text-zinc-300">
                  {t('auth.countryLabel')}
                </label>
                <CountrySelector value={countryCode} onChange={setCountryCode} />
              </div>
            </div>

            {/* Casilla obligatoria de Términos y Condiciones dinámicos */}
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={acceptTerms}
                  onChange={(e) => setAcceptTerms(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded accent-fuchsia-500"
                />
                <span>
                  {t('auth.acceptTermsPrefix')}{' '}
                  <button
                    type="button"
                    onClick={() => setIsTermsOpen(true)}
                    className="font-semibold text-cyan-300 underline decoration-cyan-400/50 underline-offset-2 transition hover:text-cyan-200"
                  >
                    {t('auth.termsLink')}
                  </button>
                  .
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || usernameStatus === 'taken' || usernameStatus === 'invalid'}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-fuchsia-600/25 transition hover:brightness-110 disabled:opacity-50"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              {t('auth.createAndVerify')}
            </button>
          </form>

          <p className="pt-1 text-center text-xs text-zinc-400">
            {t('auth.alreadyHaveAccount')}{' '}
            <Link
              to="/login"
              className="font-semibold text-fuchsia-400 transition hover:text-fuchsia-300"
            >
              {t('auth.signInHere')}
            </Link>
          </p>
        </div>
      </div>

      <TermsModal
        isOpen={isTermsOpen}
        onClose={() => setIsTermsOpen(false)}
        onAccept={() => setAcceptTerms(true)}
      />
    </AuthBackground>
  );
}
