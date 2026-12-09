import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Crown,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  Radio,
  ShieldCheck,
  Wifi,
  WifiOff,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { Logo } from './Logo';
import { PreferencesControls } from './PreferencesControls';
import { SocialLinksBar } from './SocialLinksBar';

export interface ShellNavItem {
  id: string;
  label: string;
  description?: string;
  icon: LucideIcon;
  badgeCount?: number;
}

export interface ShellNavGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  items: ShellNavItem[];
}

interface AppShellProps {
  sectionTitle: string;
  navItems: ShellNavItem[];
  navGroups?: ShellNavGroup[];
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
    labelKey: 'nav.planFree' as const,
    className: 'border-zinc-700 bg-zinc-800/80 text-zinc-300',
  },
  PRO: {
    labelKey: 'nav.planPro' as const,
    className: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
  },
  VIP: {
    labelKey: 'nav.planVip' as const,
    className: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
} as const;

/**
 * Layout SaaS Fijo de TikSync:
 * - Sidebar lateral fijo (`fixed`) con bloque de Logo (`h-20`), menú dinámico en medio y Redes Sociales abajo.
 * - Topbar fija (`sticky`, `h-20` exactamente alineada al bloque del logo) con tarjeta de usuario interactiva
 *   que despliega un popup moderno con datos del usuario, estado en vivo y Cerrar Sesión.
 */
export function AppShell({
  sectionTitle,
  navItems,
  navGroups,
  activeNavId,
  onSelectNav,
  children,
}: AppShellProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const user = useTikSyncStore((s) => s.user);
  const logout = useTikSyncStore((s) => s.logout);
  const socketConnected = useTikSyncStore((s) => s.socketConnected);
  const sessionState = useTikSyncStore((s) => s.sessionState);
  const platformConfig = useTikSyncStore((s) => s.platformConfig);
  const loadPlatformConfig = useTikSyncStore((s) => s.loadPlatformConfig);
  const hasRecentAnnouncements = useTikSyncStore((s) => s.hasRecentAnnouncements);
  const recentAnnouncementsCount = useTikSyncStore((s) => s.recentAnnouncementsCount);
  const hasLoadedAnnouncementsMeta = useTikSyncStore((s) => s.hasLoadedAnnouncementsMeta);
  const loadAnnouncementsMeta = useTikSyncStore((s) => s.loadAnnouncementsMeta);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const group of navGroups ?? []) {
      if (group.items.some((item) => item.id === activeNavId)) {
        initial[group.id] = true;
      }
    }
    return initial;
  });

  useEffect(() => {
    if (!navGroups) return;
    const activeGroup = navGroups.find((g) => g.items.some((item) => item.id === activeNavId));
    if (activeGroup) {
      setOpenGroups((prev) => (prev[activeGroup.id] ? prev : { ...prev, [activeGroup.id]: true }));
    }
  }, [activeNavId, navGroups]);

  const toggleGroup = (groupId: string): void => {
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  useEffect(() => {
    if (!platformConfig) {
      void loadPlatformConfig();
    }
  }, [platformConfig, loadPlatformConfig]);

  useEffect(() => {
    if (user && !hasLoadedAnnouncementsMeta) {
      void loadAnnouncementsMeta();
    }
  }, [user, hasLoadedAnnouncementsMeta, loadAnnouncementsMeta]);

  useEffect(() => {
    if (!userMenuOpen) return;

    const handleClickOutside = (event: MouseEvent): void => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setUserMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [userMenuOpen]);

  const isInAdminRoute = location.pathname.startsWith('/admin');
  const isInAnnouncementsRoute = location.pathname.startsWith('/novedades');

  const handleLogout = (): void => {
    setUserMenuOpen(false);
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
      {/* Parte superior del Sidebar: altura exacta h-20 alineada con la Topbar */}
      <div className="flex h-20 shrink-0 items-center justify-between border-b border-zinc-800/90 px-5">
        <Logo size="md" />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-white lg:hidden"
          aria-label={t('common.closeMenu')}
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
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition ${isActive
                ? 'border border-fuchsia-500/40 bg-gradient-to-r from-fuchsia-500/15 via-violet-500/10 to-transparent text-white shadow-sm'
                : 'border border-transparent text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${isActive ? 'text-cyan-300' : 'text-zinc-500'}`}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium leading-tight">{item.label}</div>
                {item.description && (
                  <div className="truncate text-[11px] text-zinc-500">{item.description}</div>
                )}
              </div>
              {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                <span className="inline-flex min-w-[22px] shrink-0 items-center justify-center rounded-full border border-rose-500/50 bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-200">
                  {item.badgeCount > 99 ? '99+' : item.badgeCount}
                </span>
              )}
            </button>
          );
        })}

        {navGroups && navGroups.length > 0 && (
          <div className="space-y-1 pt-1">
            {navGroups.map((group) => {
              const GroupIcon = group.icon;
              const isOpen = Boolean(openGroups[group.id]);
              const hasActiveChild = group.items.some((item) => item.id === activeNavId);
              const groupBadgeTotal = group.items.reduce(
                (acc, item) => acc + (item.badgeCount ?? 0),
                0,
              );

              return (
                <div
                  key={group.id}
                  className={`rounded-xl border transition ${
                    hasActiveChild
                      ? 'border-zinc-800/90 bg-zinc-900/55'
                      : 'border-transparent bg-transparent'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={isOpen}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left transition ${
                      hasActiveChild
                        ? 'text-white'
                        : 'text-zinc-300 hover:bg-zinc-900/80 hover:text-white'
                    }`}
                  >
                    <GroupIcon
                      className={`h-4 w-4 shrink-0 ${
                        hasActiveChild ? 'text-fuchsia-400' : 'text-zinc-500'
                      }`}
                    />
                    <span className="min-w-0 flex-1 truncate text-xs font-bold tracking-wide">
                      {group.label}
                    </span>
                    {groupBadgeTotal > 0 && !isOpen && (
                      <span className="inline-flex min-w-[20px] shrink-0 items-center justify-center rounded-full border border-rose-500/50 bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-200">
                        {groupBadgeTotal > 99 ? '99+' : groupBadgeTotal}
                      </span>
                    )}
                    <ChevronDown
                      className={`h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-zinc-300' : ''
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div className="space-y-0.5 px-2 pb-2 pt-0.5">
                      {group.items.map((item) => {
                        const ChildIcon = item.icon;
                        const isActive = activeNavId === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleNavClick(item.id)}
                            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs transition ${
                              isActive
                                ? 'border border-fuchsia-500/40 bg-gradient-to-r from-fuchsia-500/20 via-violet-500/10 to-transparent font-semibold text-white'
                                : 'border border-transparent text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                            }`}
                          >
                            <ChildIcon
                              className={`h-3.5 w-3.5 shrink-0 ${
                                isActive ? 'text-cyan-300' : 'text-zinc-500'
                              }`}
                            />
                            <span className="min-w-0 flex-1 truncate">{item.label}</span>
                            {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                              <span className="inline-flex min-w-[20px] shrink-0 items-center justify-center rounded-full border border-rose-500/50 bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-200">
                                {item.badgeCount > 99 ? '99+' : item.badgeCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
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
        {/* Franja Superior (Topbar Fija): altura h-20 exactamente alineada al bloque del logo */}
        <header className="sticky top-0 z-30 flex h-20 shrink-0 items-center justify-between gap-3 border-b border-zinc-800/90 bg-zinc-950/90 px-4 backdrop-blur-md sm:px-6">
          {/* Izquierda: Menú móvil + Selector de panel para Admin */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 hover:bg-zinc-800 hover:text-white lg:hidden"
              aria-label={t('common.openMenu')}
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
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${isInAdminRoute
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'text-zinc-400 hover:text-white'
                    }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {t('nav.admin')}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${!isInAdminRoute
                    ? 'bg-fuchsia-500/20 text-fuchsia-200'
                    : 'text-zinc-400 hover:text-white'
                    }`}
                >
                  <Radio className="h-3.5 w-3.5" />
                  {t('nav.streamer')}
                </button>
              </div>
            )}
          </div>

          {/* Derecha de la Topbar: Tema, Idioma, Novedades y Card interactiva del usuario */}
          {user && (
            <div className="flex items-center gap-2 sm:gap-2.5">
              {/* Selectores globales de Tema (Claro/Oscuro/Auto) e Idioma (ES/EN) */}
              <PreferencesControls compact />

              {/* Mobile admin/streamer quick toggle */}
              {user.role === 'ADMIN' && (
                <button
                  type="button"
                  onClick={() => navigate(isInAdminRoute ? '/dashboard' : '/admin')}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] font-semibold text-zinc-200 sm:hidden"
                  title={t('nav.switchViewTitle')}
                >
                  {isInAdminRoute ? (
                    <>
                      <Radio className="h-3.5 w-3.5 text-fuchsia-400" /> {t('nav.streamer')}
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5 text-amber-400" /> {t('nav.admin')}
                    </>
                  )}
                </button>
              )}

              {/* Botón de Novedades / Changelog accesible para todos los usuarios */}
              <button
                type="button"
                onClick={() =>
                  navigate('/novedades', {
                    state: { from: isInAdminRoute ? 'admin' : 'dashboard' },
                  })
                }
                title={
                  hasRecentAnnouncements
                    ? t('nav.announcementsRecentTitle', { count: recentAnnouncementsCount })
                    : t('nav.announcementsTitle')
                }
                className={`relative inline-flex items-center gap-2 rounded-2xl border px-3 py-2 text-xs font-semibold transition ${isInAnnouncementsRoute
                  ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200 shadow-md shadow-cyan-950/30'
                  : 'border-zinc-800/90 bg-zinc-900/75 text-zinc-300 hover:border-fuchsia-500/40 hover:bg-zinc-900 hover:text-white'
                  }`}
              >
                <span className="relative flex items-center justify-center">
                  <Megaphone
                    className={`h-4 w-4 ${isInAnnouncementsRoute ? 'text-cyan-300' : 'text-fuchsia-400'}`}
                  />
                  {hasRecentAnnouncements && (
                    <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-75" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-cyan-400 ring-2 ring-zinc-950" />
                    </span>
                  )}
                </span>
                <span className="hidden md:inline">{t('nav.announcements')}</span>
              </button>

              <div ref={userMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((prev) => !prev)}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  className={`flex items-center gap-2.5 rounded-2xl border px-3 py-1.5 text-left transition ${userMenuOpen
                    ? 'border-fuchsia-500/60 bg-zinc-900 shadow-lg shadow-fuchsia-950/30'
                    : 'border-zinc-800/90 bg-zinc-900/75 hover:border-zinc-700 hover:bg-zinc-900'
                    }`}
                >
                  {/* Avatar con iniciales + punto de estado en vivo */}
                  <div className="relative shrink-0">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 via-violet-500 to-fuchsia-500 text-xs font-extrabold text-white shadow-sm tiksync-on-solid">
                      {getUserInitials(user.name, user.username)}
                    </div>
                    <span
                      title={socketConnected ? t('nav.realtimeConnected') : t('nav.realtimeDisconnected')}
                      className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-zinc-900 ${socketConnected ? 'bg-emerald-400' : 'bg-zinc-500'
                        }`}
                    />
                  </div>

                  <div className="hidden min-w-0 sm:block">
                    <div className="flex items-center gap-1.5">
                      <span className="max-w-[140px] truncate text-xs font-bold text-white">
                        @{user.username}
                      </span>
                    </div>
                    <p className="max-w-[220px] truncate text-[11px] text-zinc-400">{user.name}</p>
                  </div>

                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 ${userMenuOpen ? 'rotate-180 text-fuchsia-300' : ''
                      }`}
                  />
                </button>

                {/* Popup / Dropdown moderno del Usuario */}
                {userMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2.5 w-80 max-w-[calc(100vw-2rem)] origin-top-right overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950/95 shadow-2xl shadow-black/70 ring-1 ring-fuchsia-500/15 backdrop-blur-xl"
                  >
                    {/* Cabecera con datos del usuario */}
                    <div className="border-b border-zinc-800/90 bg-gradient-to-br from-fuchsia-500/10 via-zinc-900/80 to-cyan-500/10 p-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 via-violet-500 to-fuchsia-500 text-sm font-extrabold text-white shadow-md tiksync-on-solid">
                          {getUserInitials(user.name, user.username)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-white">{user.name}</p>
                          <p className="truncate font-mono text-xs text-cyan-300">
                            @{user.username}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center gap-1.5 text-xs text-zinc-400">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                        <span className="truncate">{user.email}</span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase ${user.role === 'ADMIN'
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                            : 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300'
                            }`}
                        >
                          {user.role}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${subBadge.className}`}
                        >
                          {user.subscriptionStatus !== 'FREE' && <Crown className="h-2.5 w-2.5" />}
                          {t(subBadge.labelKey)}
                        </span>
                      </div>
                    </div>

                    {/* Estado en vivo (Tiempo real y TikTok Live) */}
                    <div className="border-b border-zinc-800/90 p-3.5">
                      <p className="mb-2 text-[10px] font-bold tracking-wider text-zinc-500 uppercase">
                        {t('nav.liveStatus')}
                      </p>
                      <div className="space-y-2 rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-zinc-400">{t('nav.realtime')}</span>
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold ${socketConnected ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                          >
                            {socketConnected ? (
                              <>
                                <Wifi className="h-3.5 w-3.5" /> {t('nav.connected')}
                              </>
                            ) : (
                              <>
                                <WifiOff className="h-3.5 w-3.5" /> {t('nav.disconnected')}
                              </>
                            )}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-zinc-400">{t('nav.tiktokLive')}</span>
                          <span
                            className={`truncate font-mono text-[11px] font-semibold ${sessionState.connectionStatus === 'CONNECTED'
                              ? 'text-cyan-300'
                              : 'text-zinc-300'
                              }`}
                          >
                            {sessionState.connectionStatus === 'CONNECTED' &&
                              sessionState.tiktokUsername
                              ? `@${sessionState.tiktokUsername}`
                              : sessionState.connectionStatus}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Acción de Cerrar Sesión al final del popup */}
                    <div className="p-2.5">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-bold text-rose-200 transition hover:border-rose-500/50 hover:bg-rose-500/20 hover:text-white"
                      >
                        <LogOut className="h-4 w-4" />
                        {t('nav.logout')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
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
