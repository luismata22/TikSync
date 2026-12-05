import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Crown,
  LogOut,
  Menu,
  Radio,
  ShieldCheck,
  Wifi,
  WifiOff,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { Logo } from './Logo';
import { SocialLinksBar } from './SocialLinksBar';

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

function getUserInitials(name: string, username: string): string {
  const source = (name || username || 'TS').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

const SUBSCRIPTION_STYLES = {
  FREE: {
    label: 'Plan Free',
    className: 'border-zinc-700 bg-zinc-800/80 text-zinc-300',
  },
  PRO: {
    label: 'Plan PRO',
    className: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
  },
  VIP: {
    label: 'Plan VIP',
    className: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
} as const;

/**
 * Layout SaaS Fijo de TikSync:
 * - Sidebar lateral fijo (`fixed`) con Logo protagonista arriba, menú dinámico en medio y Redes Sociales abajo.
 * - Topbar fija (`sticky`) a lo ancho del área de contenido con datos del usuario, estado de suscripción y Cerrar Sesión a la derecha.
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
  const platformConfig = useTikSyncStore((s) => s.platformConfig);
  const loadPlatformConfig = useTikSyncStore((s) => s.loadPlatformConfig);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!platformConfig) {
      void loadPlatformConfig();
    }
  }, [platformConfig, loadPlatformConfig]);

  const isInAdminRoute = location.pathname.startsWith('/admin');

  const handleLogout = (): void => {
    logout();
    navigate('/login', { replace: true });
  };

  const handleNavClick = (id: string): void => {
    onSelectNav(id);
    setMobileMenuOpen(false);
  };

  const subBadge = user ? SUBSCRIPTION_STYLES[user.subscriptionStatus] : SUBSCRIPTION_STYLES.FREE;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-zinc-950/95">
      {/* Parte superior del Sidebar: ÚNICAMENTE Logo y Nombre grande de TikSync */}
      <div className="flex items-center justify-between border-b border-zinc-800/90 px-5 py-5">
        <Logo size="md" />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-white lg:hidden"
          aria-label="Cerrar menú"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navegación principal dinámica con scroll interno propio */}
      <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
        <p className="px-3 pb-1 text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
          {sectionTitle}
        </p>

        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeNavId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition ${
                isActive
                  ? 'border border-fuchsia-500/40 bg-gradient-to-r from-fuchsia-500/15 via-violet-500/10 to-transparent text-white shadow-sm'
                  : 'border border-transparent text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${isActive ? 'text-cyan-300' : 'text-zinc-500'}`}
              />
              <div className="min-w-0">
                <div className="truncate text-sm font-medium leading-tight">{item.label}</div>
                <div className="truncate text-[11px] text-zinc-500">{item.description}</div>
              </div>
            </button>
          );
        })}

        {showLiveStatus && (
          <div className="pt-4">
            <div className="space-y-1.5 rounded-xl border border-zinc-800/90 bg-zinc-900/60 p-3 text-xs">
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
                <span className="truncate font-mono text-[11px] font-semibold text-zinc-200">
                  {sessionState.connectionStatus === 'CONNECTED' && sessionState.tiktokUsername
                    ? `@${sessionState.tiktokUsername}`
                    : sessionState.connectionStatus}
                </span>
              </div>
            </div>
          </div>
        )}
      </nav>

      {/* Sección inferior: Redes Sociales Oficiales de TikSync */}
      <SocialLinksBar links={platformConfig?.socialLinks ?? []} />
    </div>
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Sidebar Lateral Fijo en Escritorio */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-72 border-r border-zinc-800/90 lg:block">
        {sidebarContent}
      </aside>

      {/* Drawer Móvil */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] border-r border-zinc-800 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Columna de Contenido desplazada a la derecha del Sidebar Fijo */}
      <div className="flex min-h-screen flex-col lg:pl-72">
        {/* Franja Superior (Topbar Fija) */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-zinc-800/90 bg-zinc-950/90 px-4 backdrop-blur-md sm:px-6">
          {/* Izquierda: Menú móvil + Selector de panel para Admin */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 hover:bg-zinc-800 hover:text-white lg:hidden"
              aria-label="Abrir menú lateral"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="lg:hidden">
              <Logo size="sm" />
            </div>

            {user?.role === 'ADMIN' && (
              <div className="hidden items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900/80 p-1 sm:inline-flex">
                <button
                  type="button"
                  onClick={() => navigate('/admin')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    isInAdminRoute
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Admin
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    !isInAdminRoute
                      ? 'bg-fuchsia-500/20 text-fuchsia-200'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Radio className="h-3.5 w-3.5" />
                  Streamer
                </button>
              </div>
            )}
          </div>

          {/* Derecha de la Topbar: Datos del usuario (avatar/iniciales, alias, rol, suscripción) + Cerrar Sesión */}
          {user && (
            <div className="flex items-center gap-2.5 sm:gap-3">
              {/* Mobile admin/streamer quick toggle */}
              {user.role === 'ADMIN' && (
                <button
                  type="button"
                  onClick={() => navigate(isInAdminRoute ? '/dashboard' : '/admin')}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] font-semibold text-zinc-200 sm:hidden"
                  title="Cambiar vista Admin / Streamer"
                >
                  {isInAdminRoute ? (
                    <>
                      <Radio className="h-3.5 w-3.5 text-fuchsia-400" /> Streamer
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5 text-amber-400" /> Admin
                    </>
                  )}
                </button>
              )}

              <div className="flex items-center gap-2.5 rounded-2xl border border-zinc-800/90 bg-zinc-900/75 px-3 py-1.5">
                {/* Avatar con iniciales */}
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 via-violet-500 to-fuchsia-500 text-xs font-extrabold text-zinc-950 shadow-sm">
                  {getUserInitials(user.name, user.username)}
                </div>

                <div className="hidden min-w-0 sm:block">
                  <div className="flex items-center gap-1.5">
                    <span className="max-w-[140px] truncate text-xs font-bold text-white">
                      @{user.username}
                    </span>
                    <span
                      className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold tracking-wide uppercase ${
                        user.role === 'ADMIN'
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                          : 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300'
                      }`}
                    >
                      {user.role}
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase ${subBadge.className}`}
                    >
                      {user.subscriptionStatus !== 'FREE' && <Crown className="h-2.5 w-2.5" />}
                      {subBadge.label}
                    </span>
                  </div>
                  <p className="max-w-[220px] truncate text-[11px] text-zinc-400">{user.name}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-200"
                title="Cerrar Sesión"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden md:inline">Cerrar Sesión</span>
              </button>
            </div>
          )}
        </header>

        {/* Área Principal con Scroll Independiente */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
