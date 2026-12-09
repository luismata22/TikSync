import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { api } from '../lib/api';

interface ForgotPasswordModalProps {
  open: boolean;
  initialEmail?: string;
  onClose: () => void;
  onSuccess: (email: string, message: string) => void;
}

type RecoveryStep = 1 | 2 | 3;

/**
 * Modal de recuperación de contraseña en 3 pasos con estética oscura/neon de TikSync:
 * 1. Ingresar correo electrónico y enviar código de 6 dígitos.
 * 2. Verificar código de 6 dígitos (con opción de reenviar código).
 * 3. Establecer y confirmar nueva contraseña.
 */
export function ForgotPasswordModal({
  open,
  initialEmail = '',
  onClose,
  onSuccess,
}: ForgotPasswordModalProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState<RecoveryStep>(1);
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  useEffect(() => {
    if (open) {
      setStep(1);
      setEmail(initialEmail.trim());
      setCode('');
      setNewPassword('');
      setConfirmPassword('');
      setInfoMessage(null);
      setError(null);
      setIsSubmitting(false);
      setIsResending(false);
    }
  }, [open, initialEmail]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !isSubmitting && !isResending) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, isSubmitting, isResending, onClose]);

  if (!open) return null;

  const handleRequestCode = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setIsSubmitting(true);

    try {
      const normalized = email.trim().toLowerCase();
      const res = await api.forgotPassword({ email: normalized });
      setEmail(normalized);
      setCode('');
      setInfoMessage(res.message);
      setStep(2);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('forgotPassword.errorSend'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendCode = async (): Promise<void> => {
    setError(null);
    setInfoMessage(null);
    setIsResending(true);

    try {
      const res = await api.forgotPassword({ email: email.trim().toLowerCase() });
      setCode('');
      setInfoMessage(res.message);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('forgotPassword.errorResend'));
    } finally {
      setIsResending(false);
    }
  };

  const handleVerifyCode = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const cleanCode = code.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setError(t('forgotPassword.errorCodeLength'));
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.verifyResetCode({
        email: email.trim().toLowerCase(),
        code: cleanCode,
      });
      setCode(cleanCode);
      setInfoMessage(res.message);
      setStep(3);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('forgotPassword.errorCodeInvalid'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (newPassword.length < 6) {
      setError(t('forgotPassword.errorPasswordMin'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t('forgotPassword.errorPasswordMismatch'));
      return;
    }

    setIsSubmitting(true);
    try {
      const normalized = email.trim().toLowerCase();
      const res = await api.resetPassword({
        email: normalized,
        code,
        newPassword,
      });
      onSuccess(normalized, res.message);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('forgotPassword.errorReset'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="forgot-password-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSubmitting && !isResending) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-zinc-800/90 bg-zinc-900/95 shadow-2xl shadow-fuchsia-950/40">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800/80 bg-zinc-950/60 px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-fuchsia-500/35 bg-fuchsia-500/15 text-fuchsia-300">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 id="forgot-password-title" className="text-base font-bold text-white">
                {t('forgotPassword.title')}
              </h2>
              <p className="text-xs text-zinc-400">
                {t('forgotPassword.stepOf', {
                  step,
                  label:
                    step === 1
                      ? t('forgotPassword.step1Label')
                      : step === 2
                        ? t('forgotPassword.step2Label')
                        : t('forgotPassword.step3Label'),
                })}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting || isResending}
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-white disabled:opacity-40"
            aria-label={t('common.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Indicador visual de pasos */}
        <div className="grid grid-cols-3 gap-2 px-6 pt-4">
          {([1, 2, 3] as const).map((n) => (
            <div
              key={n}
              className={`h-1.5 rounded-full transition-all ${
                n <= step
                  ? 'bg-gradient-to-r from-cyan-400 via-violet-500 to-fuchsia-500'
                  : 'bg-zinc-800'
              }`}
            />
          ))}
        </div>

        <div className="space-y-4 p-6">
          {infoMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-cyan-500/30 bg-cyan-950/40 px-3.5 py-2.5 text-xs text-cyan-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
              <p>{infoMessage}</p>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* PASO 1: Correo electrónico */}
          {step === 1 && (
            <form onSubmit={(e) => void handleRequestCode(e)} className="space-y-4">
              <p className="text-xs leading-relaxed text-zinc-400">
                {t('forgotPassword.step1Desc')}
              </p>

              <div className="space-y-1.5">
                <label htmlFor="reset-email" className="text-xs font-medium text-zinc-300">
                  {t('auth.email')}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="reset-email"
                    type="email"
                    required
                    autoFocus
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t('auth.emailPlaceholder')}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 py-2.5 pr-3 pl-10 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-fuchsia-600/25 transition hover:brightness-110 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Mail className="h-4 w-4" />
                )}
                {t('forgotPassword.sendCode')}
              </button>
            </form>
          )}

          {/* PASO 2: Código de confirmación de 6 dígitos */}
          {step === 2 && (
            <form onSubmit={(e) => void handleVerifyCode(e)} className="space-y-4">
              <p className="text-xs leading-relaxed text-zinc-400">
                {t('forgotPassword.step2DescPrefix')}{' '}
                <strong className="text-cyan-300">{email}</strong>
                {t('forgotPassword.step2DescSuffix')}
              </p>

              <div className="space-y-1.5">
                <label htmlFor="reset-code" className="text-xs font-medium text-zinc-300">
                  {t('forgotPassword.code6Digits')}
                </label>
                <input
                  id="reset-code"
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 px-4 py-3 text-center font-mono text-2xl font-extrabold tracking-[0.45em] text-cyan-300 placeholder:text-zinc-700 focus:border-fuchsia-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || code.length !== 6}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-fuchsia-600/25 transition hover:brightness-110 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                {t('forgotPassword.confirmCode')}
              </button>

              <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                <button
                  type="button"
                  disabled={isSubmitting || isResending}
                  onClick={() => {
                    setError(null);
                    setInfoMessage(null);
                    setStep(1);
                  }}
                  className="inline-flex items-center gap-1 text-zinc-400 transition hover:text-white disabled:opacity-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  {t('forgotPassword.changeEmail')}
                </button>

                <button
                  type="button"
                  disabled={isSubmitting || isResending}
                  onClick={() => void handleResendCode()}
                  className="inline-flex items-center gap-1.5 font-semibold text-cyan-300 transition hover:text-cyan-200 disabled:opacity-50"
                >
                  {isResending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  {t('forgotPassword.resendCode')}
                </button>
              </div>
            </form>
          )}

          {/* PASO 3: Nueva contraseña */}
          {step === 3 && (
            <form onSubmit={(e) => void handleResetPassword(e)} className="space-y-4">
              <p className="text-xs leading-relaxed text-zinc-400">
                {t('forgotPassword.step3Desc')}{' '}
                <strong className="text-cyan-300">{email}</strong>.
              </p>

              <div className="space-y-1.5">
                <label htmlFor="reset-new-password" className="text-xs font-medium text-zinc-300">
                  {t('forgotPassword.newPassword')}
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="reset-new-password"
                    type="password"
                    required
                    minLength={6}
                    autoFocus
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={t('forgotPassword.newPasswordPlaceholder')}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 py-2.5 pr-3 pl-10 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reset-confirm-password"
                  className="text-xs font-medium text-zinc-300"
                >
                  {t('forgotPassword.confirmPassword')}
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="reset-confirm-password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t('forgotPassword.confirmPasswordPlaceholder')}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950/90 py-2.5 pr-3 pl-10 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-fuchsia-600/25 transition hover:brightness-110 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                {t('forgotPassword.saveNewPassword')}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
