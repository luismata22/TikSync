import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  LogOut,
  Radio,
  ShieldCheck,
  Wifi,
  WifiOff,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useTikSyncStore } from '../store/useTikSyncStore';

export interface ShellNavItem {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

interface AppShellProps {
  sectionTitle: string;
  navItems: ShellNavItem[];
  activeNavId: string;
  onSelectNav: (id: string) => void;
  showLiveStatus?: boolean;
  children: ReactNode;
}

/**
 * Contenedor principal con barra lateral oscura, cambio de vista Admin/Streamer
 * y botón de Cerrar Sesión siempre visible.
 */
export function AppShell({
  sectionTitle,
  navItems,
  activeNavId,
  onSelectNav,
  showLiveStatus = false,
  children,
}: AppShellProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useTikSyncStore((s) => s.user);
  const logout = useTikSyncStore((s) => s.logout);
  const socketConnected = useTikSyncStore((s) => s.socketConnected);
  const sessionState = useTikSyncStore((s) => s.sessionState);

  const isInAdminRoute = location.pathname.startsWith('/admin');

  const handleLogout = (): void => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100 lg:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-zinc-800 bg-zinc-950/95 lg:w-72 lg:border-r lg:border-b-0">
        {/* Marca */}
        <div className="flex items-center justify-between gap-3 border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-cyan-400 text-zinc-950 shadow-lg shadow-fuchsia-500/20">
              <Zap className="h-5 w-5 fill-current" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">TikSync</h1>
              <p className="text-[11px] font-medium text-zinc-400">{sectionTitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 lg:hidden"
            title="Cerrar Sesión"
          >
            <LogOut className="h-3.5 w-3.5" />
            Salir
          </button>
        </div>

        {/* Tarjeta del usuario autenticado */}
        {user && (
          <div className="border-b border-zinc-800/80 px-4 py-3">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold text-white">{user.name}</p>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase ${
                    user.role === 'ADMIN'
                      ? 'border border-amber-500/40 bg-amber-500/15 text-amber-300'
                      : 'border border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300'
                  }`}
                >
                  {user.role}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-zinc-400">{user.email}</p>
              {user.robloxUsername && (
                <p className="mt-1.5 truncate text-[11px] text-cyan-300">
                  Roblox: <span className="font-mono font-semibold">{user.robloxUsername}</span>
                </p>
              )}
            </div>

            {user.role === 'ADMIN' && (
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => navigate('/admin')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    isInAdminRoute
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Admin
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    !isInAdminRoute
                      ? 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  <Radio className="h-3.5 w-3.5" />
                  Streamer
                </button>
              </div>
            )}
          </div>
        )}

        {/* Navegación contextual */}
        <nav className="flex flex-1 gap-1.5 overflow-x-auto p-3 lg:flex-col">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeNavId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNav(item.id)}
                className={`flex shrink-0 items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition lg:w-full ${
                  isActive
                    ? 'border border-fuchsia-500/40 bg-fuchsia-500/15 text-white shadow-sm'
                    : 'border border-transparent text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-fuchsia-400' : 'text-zinc-500'}`} />
                <div className="min-w-0">
                  <div className="text-sm font-medium leading-tight">{item.label}</div>
                  <div className="hidden truncate text-[11px] text-zinc-500 lg:block">
                    {item.description}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Estado en vivo + Cerrar sesión (siempre visible en escritorio) */}
        <div className="hidden space-y-2.5 border-t border-zinc-800 p-4 lg:block">
          {showLiveStatus && (
            <div className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Tiempo real</span>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    socketConnected ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {socketConnected ? (
                    <>
                      <Wifi className="h-3.5 w-3.5" /> Conectado
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3.5 w-3.5" /> Sin conexión
                    </>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">TikTok Live</span>
                <span className="font-mono text-[11px] font-semibold text-zinc-200">
                  {sessionState.connectionStatus === 'CONNECTED' && sessionState.tiktokUsername
                    ? `@${sessionState.tiktokUsername}`
                    : sessionState.connectionStatus}
                </span>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-xs font-semibold text-zinc-300 transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-200"
          >
            <LogOut className="h-4 w-4" />
            Cerrar Sesión
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
    </div>
  );
}
