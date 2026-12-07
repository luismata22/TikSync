import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type {
  AnnouncementCategory,
  MenuKey,
  PlatformAnnouncementDto,
} from '@tiksync/shared';
import {
  ArrowLeft,
  CalendarDays,
  CloudUpload,
  CreditCard,
  Crown,
  FlaskConical,
  Gamepad2,
  Gift,
  Globe2,
  KeyRound,
  Layers,
  LayoutDashboard,
  Loader2,
  Mail,
  Megaphone,
  MessageSquareWarning,
  PartyPopper,
  Radio,
  Receipt,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
  Tag,
  UserCog,
  Users,
  Webhook,
  Wrench,
} from 'lucide-react';
import { AppShell, type ShellNavGroup, type ShellNavItem } from '../components/AppShell';
import { TutorialButton } from '../components/TutorialButton';
import { api } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

const CATEGORY_META: Record<
  AnnouncementCategory,
  {
    label: string;
    badgeClass: string;
    dotClass: string;
    Icon: typeof Sparkles;
  }
> = {
  NEW_GAME: {
    label: 'Nuevo Juego',
    badgeClass: 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300',
    dotClass: 'bg-fuchsia-400 shadow-[0_0_12px_rgba(232,121,249,0.75)]',
    Icon: Gamepad2,
  },
  GAME_UPDATE: {
    label: 'Actualización de Juego',
    badgeClass: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
    dotClass: 'bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.75)]',
    Icon: Wrench,
  },
  PLATFORM: {
    label: 'Plataforma',
    badgeClass: 'border-violet-500/40 bg-violet-500/15 text-violet-300',
    dotClass: 'bg-violet-400 shadow-[0_0_12px_rgba(167,139,250,0.75)]',
    Icon: Layers,
  },
  EVENT: {
    label: 'Evento',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    dotClass: 'bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.75)]',
    Icon: PartyPopper,
  },
};

const STREAMER_NAV_ITEMS: Array<ShellNavItem & { id: MenuKey }> = [
  {
    id: 'dashboard',
    label: 'Control en Vivo',
    description: 'TikTok Live, cola y pruebas',
    icon: Radio,
  },
  {
    id: 'games',
    label: 'Juegos Disponibles',
    description: 'Catálogo interactivo activo',
    icon: Gamepad2,
  },
  {
    id: 'configurator',
    label: 'Regalos y Reglas',
    description: 'Catálogo visual y bandos',
    icon: Sliders,
  },
  {
    id: 'profile',
    label: 'Mi Perfil',
    description: 'Vincular TikTok ↔ Roblox',
    icon: UserCog,
  },
  {
    id: 'subscriptions',
    label: 'Suscripción',
    description: 'Estado de tu plan actual',
    icon: Crown,
  },
];

const ADMIN_TOP_NAV_ITEMS: ShellNavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'Métricas ejecutivas en vivo',
    icon: LayoutDashboard,
  },
];

const ADMIN_NAV_GROUPS: ShellNavGroup[] = [
  {
    id: 'security-users',
    label: 'Seguridad y Usuarios',
    icon: ShieldCheck,
    items: [
      { id: 'users', label: 'Usuarios', icon: Users },
      { id: 'roles-permissions', label: 'Roles y Permisos', icon: KeyRound },
    ],
  },
  {
    id: 'games-gifts',
    label: 'Juegos y Regalos',
    icon: Gamepad2,
    items: [
      { id: 'games', label: 'Juegos y Acciones', icon: Gamepad2 },
      { id: 'gifts', label: 'Catálogo de Regalos TikTok', icon: Gift },
    ],
  },
  {
    id: 'billing-plans',
    label: 'Facturación y Planes',
    icon: Crown,
    items: [
      { id: 'plans', label: 'Planes de Suscripción', icon: Crown },
      { id: 'payment-methods', label: 'Formas de Pago', icon: CreditCard },
      { id: 'subscriptions', label: 'Suscripciones y Pagos', icon: Receipt },
    ],
  },
  {
    id: 'community-news',
    label: 'Comunidad y Novedades',
    icon: Megaphone,
    items: [
      { id: 'feedback', label: 'Mejoras y Errores', icon: MessageSquareWarning },
      { id: 'announcements', label: 'Novedades / Anuncios', icon: Megaphone },
    ],
  },
  {
    id: 'platform-settings',
    label: 'Configuración de Plataforma',
    icon: Settings,
    items: [
      { id: 'platform-general', label: 'General y Marca', icon: Globe2 },
      { id: 'platform-auth', label: 'Autenticación y Sesiones', icon: KeyRound },
      { id: 'platform-email', label: 'Correo (SMTP y Plantillas)', icon: Mail },
      { id: 'platform-roblox', label: 'Integración Roblox (Open Cloud)', icon: CloudUpload },
      { id: 'platform-payments', label: 'Pasarelas y Webhooks', icon: Webhook },
    ],
  },
];

function isPublishedWithin7Days(iso: string): boolean {
  const diffMs = Date.now() - new Date(iso).getTime();
  return diffMs >= 0 && diffMs <= 7 * 24 * 60 * 60 * 1000;
}

function formatLongDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AnnouncementsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useTikSyncStore((s) => s.user);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [announcements, setAnnouncements] = useState<PlatformAnnouncementDto[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<AnnouncementCategory | ''>('');
  const [isLoading, setIsLoading] = useState(true);

  const cameFromAdmin =
    user?.role === 'ADMIN' &&
    (location.state as { from?: string } | null)?.from === 'admin';

  const navItems = useMemo<ShellNavItem[]>(() => {
    if (cameFromAdmin) {
      return ADMIN_TOP_NAV_ITEMS;
    }
    const allowedSet = new Set<MenuKey>(user?.allowedMenus ?? []);
    return STREAMER_NAV_ITEMS.filter((item) => allowedSet.has(item.id));
  }, [cameFromAdmin, user?.allowedMenus]);

  const loadAnnouncements = useCallback(
    async (category: AnnouncementCategory | ''): Promise<void> => {
      setIsLoading(true);
      try {
        const res = await api.getAnnouncements({ category });
        setAnnouncements(res.announcements);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'No se pudieron cargar las novedades.';
        pushToast('error', msg);
      } finally {
        setIsLoading(false);
      }
    },
    [pushToast],
  );

  useEffect(() => {
    void loadAnnouncements(selectedCategory);
  }, [selectedCategory, loadAnnouncements]);

  const handleSelectNav = (id: string): void => {
    if (cameFromAdmin) {
      navigate(`/admin?tab=${encodeURIComponent(id)}`);
    } else {
      navigate(`/dashboard?tab=${encodeURIComponent(id)}`);
    }
  };

  return (
    <AppShell
      sectionTitle={cameFromAdmin ? 'Panel Administrador' : 'Panel de Streamer'}
      navItems={navItems}
      navGroups={cameFromAdmin ? ADMIN_NAV_GROUPS : undefined}
      activeNavId=""
      onSelectNav={handleSelectNav}
    >
      <div className="space-y-6">
        {/* Cabecera */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={() => navigate(cameFromAdmin ? '/admin' : '/dashboard')}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 transition hover:text-cyan-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver al {cameFromAdmin ? 'Panel Admin' : 'Panel de Streamer'}
            </button>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-500/20 to-cyan-500/20 text-cyan-300">
                <Megaphone className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white">
                  Novedades y Actualizaciones
                </h1>
                <p className="text-sm text-zinc-400">
                  Nuevos juegos, parches, mejoras de la plataforma y eventos especiales de TikSync.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!cameFromAdmin && <TutorialButton section="announcements" />}
            <button
              type="button"
              onClick={() => void loadAnnouncements(selectedCategory)}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-700 hover:text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>
        </div>

        {/* Filtros por categoría */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('')}
            className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition ${
              selectedCategory === ''
                ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
            }`}
          >
            Todas
          </button>
          {(Object.keys(CATEGORY_META) as AnnouncementCategory[]).map((cat) => {
            const meta = CATEGORY_META[cat];
            const Icon = meta.Icon;
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition ${
                  isSelected
                    ? meta.badgeClass
                    : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {meta.label}
              </button>
            );
          })}
        </div>

        {/* Feed / Timeline */}
        {isLoading ? (
          <div className="flex h-72 flex-col items-center justify-center gap-3 text-zinc-400">
            <Loader2 className="h-8 w-8 animate-spin text-fuchsia-400" />
            <p className="text-sm">Cargando tablón de novedades...</p>
          </div>
        ) : announcements.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
            <Megaphone className="mx-auto h-10 w-10 text-zinc-600" />
            <h3 className="mt-3 text-base font-bold text-white">Sin novedades publicadas aún</h3>
            <p className="mt-1 text-xs text-zinc-400">
              {selectedCategory
                ? 'No hay publicaciones activas para esta categoría en este momento.'
                : 'Cuando el equipo publique actualizaciones o nuevos juegos aparecerán aquí.'}
            </p>
          </div>
        ) : (
          <div className="relative space-y-5 pl-6 before:absolute before:top-2 before:bottom-2 before:left-[9px] before:w-px before:bg-gradient-to-b before:from-cyan-500/60 before:via-fuchsia-500/40 before:to-zinc-800/40">
            {announcements.map((item) => {
              const meta = CATEGORY_META[item.category];
              const CategoryIcon = meta.Icon;
              const isRecent = isPublishedWithin7Days(item.createdAt);

              return (
                <article
                  key={item.id}
                  className="relative rounded-2xl border border-zinc-800/90 bg-zinc-900/65 p-5 shadow-lg shadow-black/20 transition hover:border-zinc-700/90"
                >
                  {/* Punto del Timeline */}
                  <span
                    className={`absolute top-6 -left-[22px] h-3.5 w-3.5 rounded-full ring-4 ring-zinc-950 ${meta.dotClass}`}
                  />

                  {/* Metadatos superiores */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                      >
                        <CategoryIcon className="h-3 w-3" />
                        {meta.label}
                      </span>

                      {isRecent && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-emerald-300 uppercase">
                          <Sparkles className="h-2.5 w-2.5" />
                          Nuevo
                        </span>
                      )}

                      {item.version && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-300">
                          <Tag className="h-3 w-3 text-zinc-500" />
                          {item.version}
                        </span>
                      )}

                      {item.game && (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/90 px-2.5 py-0.5 text-[11px] font-medium text-zinc-200">
                          <Gamepad2 className="h-3 w-3 text-fuchsia-400" />
                          {item.game.name}
                          {item.game.isBeta && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1 py-0.2 text-[9px] font-bold text-amber-300 uppercase">
                              <FlaskConical className="h-2.5 w-2.5" />
                              Beta
                            </span>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
                      <CalendarDays className="h-3.5 w-3.5" />
                      <time dateTime={item.createdAt}>{formatLongDate(item.createdAt)}</time>
                    </div>
                  </div>

                  {/* Título y contenido */}
                  <h2 className="mt-3 text-lg font-bold tracking-tight text-white">{item.title}</h2>
                  <div className="mt-2 whitespace-pre-line text-sm leading-relaxed text-zinc-300">
                    {item.content}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
