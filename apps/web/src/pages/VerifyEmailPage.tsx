import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, Mail, RefreshCw } from 'lucide-react';
import { AuthBackground } from '../components/AuthBackground';
import { Logo } from '../components/Logo';
import { useTranslation } from '../i18n';
import { api } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

export function VerifyEmailPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();
  const verifyEmail = useTikSyncStore((s) => s.verifyEmail);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const initialEmail = searchParams.get('email') ?? '';
  const stateMessage =
    (location.state as { infoMessage?: string } | null)?.infoMessage ?? null;

  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [infoMessage, setInfoMessage] = useState<string | null>(stateMessage);
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    const cleanCode = code.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setError(t('verifyEmail.errorCodeLength'));
      return;
    }

    setIsVerifying(true);
    try {
      const user = await verifyEmail({
        email: email.trim().toLowerCase(),
        code: cleanCode,
      });
      pushToast('success', t('verifyEmail.successToast', { username: user.username }));
      navigate(user.role === 'ADMIN' ? '/admin' : '/dashboard', { replace: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('verifyEmail.errorVerify');
      setError(msg);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async (): Promise<void> => {
    if (!email.trim() || resendCooldown > 0) return;
    setError(null);
    setIsResending(true);
    try {
      const res = await api.resendVerification({ email: email.trim().toLowerCase() });
      setInfoMessage(res.message);
      pushToast('info', res.message);
      setResendCooldown(30);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('verifyEmail.errorResend');
      setError(msg);
    } finally {
      setIsResending(false);
    }
  };

  return (
    <AuthBackground>
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <Logo size="lg" stacked />
          <h1 className="mt-3 text-xl font-bold text-white">{t('verifyEmail.title')}</h1>
          <p className="mt-1 text-xs text-zinc-400">
            {t('verifyEmail.subtitle')}
          </p>
        </div>

        <div className="space-y-4 rounded-3xl border border-zinc-800/90 bg-zinc-900/75 p-7 shadow-2xl shadow-fuchsia-950/25 backdrop-blur-xl">
          {infoMessage && (
            <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/40 px-3.5 py-2.5 text-xs text-cyan-200">
              {infoMessage}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">{t('verifyEmail.registeredEmail')}</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('auth.emailPlaceholder')}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 py-2.5 pr-3 pl-10 text-sm text-zinc-100 focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                {t('verifyEmail.codeLabel')}
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 py-3 pr-3 pl-10 text-center font-mono text-2xl font-bold tracking-[0.5em] text-cyan-300 placeholder:text-zinc-700 focus:border-fuchsia-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isVerifying}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-fuchsia-600/25 transition hover:brightness-110 disabled:opacity-50"
            >
              {isVerifying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {t('verifyEmail.submit')}
            </button>
          </form>

          <div className="flex items-center justify-between pt-2 text-xs">
            <Link
              to="/login"
              className="inline-flex items-center gap-1 text-zinc-400 transition hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t('verifyEmail.backToLogin')}
            </Link>

            <button
              type="button"
              disabled={isResending || resendCooldown > 0 || !email.trim()}
              onClick={() => void handleResend()}
              className="inline-flex items-center gap-1.5 font-semibold text-cyan-300 transition hover:text-cyan-200 disabled:opacity-40"
            >
              {isResending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {resendCooldown > 0
                ? t('verifyEmail.resendIn', { seconds: resendCooldown })
                : t('verifyEmail.resend')}
            </button>
          </div>
        </div>
      </div>
    </AuthBackground>
  );
}
