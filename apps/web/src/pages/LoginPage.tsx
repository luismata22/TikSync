import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, Lock, LogIn, Mail, Zap } from 'lucide-react';
import { useTikSyncStore } from '../store/useTikSyncStore';

export function LoginPage() {
  const navigate = useNavigate();
  const login = useTikSyncStore((s) => s.login);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const user = await login({ email: email.trim(), password });
      pushToast('success', `Bienvenido de nuevo, ${user.name}.`);
      navigate(user.role === 'ADMIN' ? '/admin' : '/dashboard', { replace: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo iniciar sesión.';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-950 px-4 py-12 text-zinc-100">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500 to-cyan-400 text-zinc-950 shadow-lg shadow-fuchsia-500/20">
            <Zap className="h-6 w-6 fill-current" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">TikSync SaaS</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Conecta tu TikTok Live con juegos interactivos de Roblox en tiempo real
          </p>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 shadow-2xl"
        >
          <div>
            <h2 className="text-lg font-semibold text-white">Iniciar Sesión</h2>
            <p className="text-xs text-zinc-400">
              Ingresa con tu cuenta de Streamer o Administrador
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="login-email" className="text-xs font-medium text-zinc-300">
              Correo electrónico
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.com"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pr-3 pl-9 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="login-password" className="text-xs font-medium text-zinc-300">
              Contraseña
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pr-3 pl-9 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:from-fuchsia-500 hover:to-violet-500 disabled:opacity-50"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LogIn className="h-4 w-4" />
            )}
            Entrar al Panel
          </button>

          <p className="pt-2 text-center text-xs text-zinc-400">
            ¿Aún no tienes cuenta de Streamer?{' '}
            <Link
              to="/register"
              className="font-semibold text-fuchsia-400 transition hover:text-fuchsia-300"
            >
              Regístrate gratis aquí
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
