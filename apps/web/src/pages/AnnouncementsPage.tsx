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
import { useTranslation, type TranslationKey } from '../i18n';
import { api } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';

const CATEGORY_META: Record<
  AnnouncementCategory,
  {
    labelKey: TranslationKey;
    badgeClass: string;
    dotClass: string;
    Icon: typeof Sparkles;
  }
> = {
  NEW_GAME: {
    labelKey: 'announcements.category.NEW_GAME',
    badgeClass: 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300',
    dotClass: 'bg-fuchsia-400 shadow-[0_0_12px_rgba(232,121,249,0.75)]',
    Icon: Gamepad2,
  },
  GAME_UPDATE: {
    labelKey: 'announcements.category.GAME_UPDATE',
    badgeClass: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
    dotClass: 'bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.75)]',
    Icon: Wrench,
  },
  PLATFORM: {
    labelKey: 'announcements.category.PLATFORM',
    badgeClass: 'border-violet-500/40 bg-violet-500/15 text-violet-300',
    dotClass: 'bg-violet-400 shadow-[0_0_12px_rgba(167,139,250,0.75)]',
    Icon: Layers,
  },
  EVENT: {
    labelKey: 'announcements.category.EVENT',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    dotClass: 'bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.75)]',
    Icon: PartyPopper,
  },
};

function isPublishedWithin7Days(iso: string): boolean {
  const diffMs = Date.now() - new Date(iso).getTime();
  return diffMs >= 0 && diffMs <= 7 * 24 * 60 * 60 * 1000;
}

function formatLongDate(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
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
  const { t, tr, locale } = useTranslation();
  const user = useTikSyncStore((s) => s.user);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [announcements, setAnnouncements] = useState<PlatformAnnouncementDto[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<AnnouncementCategory | ''>('');
  const [isLoading, setIsLoading] = useState(true);

  const cameFromAdmin =
    user?.role === 'ADMIN' &&
    (location.state as { from?: string } | null)?.from === 'admin';

  const streamerNavItems = useMemo<Array<ShellNavItem & { id: MenuKey }>>(
    () => [
      {
        id: 'dashboard',
        label: t('nav.streamer.dashboard'),
        description: t('nav.streamer.dashboardDesc'),
        icon: Radio,
      },
      {
        id: 'games',
        label: t('nav.streamer.games'),
        description: t('nav.streamer.gamesDesc'),
        icon: Gamepad2,
      },
      {
        id: 'configurator',
        label: t('nav.streamer.configurator'),
        description: t('nav.streamer.configuratorDesc'),
        icon: Sliders,
      },
      {
        id: 'profile',
        label: t('nav.streamer.profile'),
        description: t('nav.streamer.profileDesc'),
        icon: UserCog,
      },
      {
        id: 'subscriptions',
        label: t('nav.streamer.subscriptions'),
        description: t('nav.streamer.subscriptionsDesc'),
        icon: Crown,
      },
    ],
    [t],
  );

  const adminTopNavItems = useMemo<ShellNavItem[]>(
    () => [
      {
        id: 'dashboard',
        label: t('nav.admin.dashboard'),
        description: t('nav.admin.dashboardDesc'),
        icon: LayoutDashboard,
      },
    ],
    [t],
  );

  const adminNavGroups = useMemo<ShellNavGroup[]>(
    () => [
      {
        id: 'security-users',
        label: t('nav.admin.groupSecurity'),
        icon: ShieldCheck,
        items: [
          { id: 'users', label: t('nav.admin.users'), icon: Users },
          { id: 'roles-permissions', label: t('nav.admin.roles'), icon: KeyRound },
        ],
      },
      {
        id: 'games-gifts',
        label: t('nav.admin.groupGames'),
        icon: Gamepad2,
        items: [
          { id: 'games', label: t('nav.admin.games'), icon: Gamepad2 },
          { id: 'gifts', label: t('nav.admin.gifts'), icon: Gift },
        ],
      },
      {
        id: 'billing-plans',
        label: t('nav.admin.groupBilling'),
        icon: Crown,
        items: [
          { id: 'plans', label: t('nav.admin.plans'), icon: Crown },
          { id: 'payment-methods', label: t('nav.admin.paymentMethods'), icon: CreditCard },
          { id: 'subscriptions', label: t('nav.admin.subscriptions'), icon: Receipt },
        ],
      },
      {
        id: 'community-news',
        label: t('nav.admin.groupCommunity'),
        icon: Megaphone,
        items: [
          { id: 'feedback', label: t('nav.admin.feedback'), icon: MessageSquareWarning },
          { id: 'announcements', label: t('nav.admin.announcements'), icon: Megaphone },
        ],
      },
      {
        id: 'platform-settings',
        label: t('nav.admin.groupPlatform'),
        icon: Settings,
        items: [
          { id: 'platform-general', label: t('nav.admin.platformGeneral'), icon: Globe2 },
          { id: 'platform-auth', label: t('nav.admin.platformAuth'), icon: KeyRound },
          { id: 'platform-email', label: t('nav.admin.platformEmail'), icon: Mail },
          { id: 'platform-tiktok', label: t('nav.admin.platformTiktok'), icon: Radio },
          { id: 'platform-roblox', label: t('nav.admin.platformRoblox'), icon: CloudUpload },
          { id: 'platform-payments', label: t('nav.admin.platformGateways'), icon: Webhook },
        ],
      },
    ],
    [t],
  );

  const navItems = useMemo<ShellNavItem[]>(() => {
    if (cameFromAdmin) {
      return adminTopNavItems;
    }
    const allowedSet = new Set<MenuKey>(user?.allowedMenus ?? []);
    return streamerNavItems.filter((item) => allowedSet.has(item.id));
  }, [cameFromAdmin, user?.allowedMenus, adminTopNavItems, streamerNavItems]);

  const loadAnnouncements = useCallback(
    async (category: AnnouncementCategory | ''): Promise<void> => {
      setIsLoading(true);
      try {
        const res = await api.getAnnouncements({ category });
        setAnnouncements(res.announcements);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : t('announcements.loadError');
        pushToast('error', msg);
      } finally {
        setIsLoading(false);
      }
    },
    [pushToast, t],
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
      sectionTitle={cameFromAdmin ? t('nav.adminSection') : t('nav.streamerSection')}
      navItems={navItems}
      navGroups={cameFromAdmin ? adminNavGroups : undefined}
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
              {cameFromAdmin
                ? tr('Volver al Panel Admin', 'Back to Admin Panel')
                : tr('Volver al Panel de Streamer', 'Back to Streamer Panel')}
            </button>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-500/20 to-cyan-500/20 text-cyan-300">
                <Megaphone className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white">
                  {t('announcements.title')}
                </h1>
                <p className="text-sm text-zinc-400">
                  {t('announcements.subtitle')}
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
              {t('common.refresh')}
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
            {t('announcements.category.ALL')}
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
                {t(meta.labelKey)}
              </button>
            );
          })}
        </div>

        {/* Feed / Timeline */}
        {isLoading ? (
          <div className="flex h-72 flex-col items-center justify-center gap-3 text-zinc-400">
            <Loader2 className="h-8 w-8 animate-spin text-fuchsia-400" />
            <p className="text-sm">
              {tr('Cargando tablón de novedades...', 'Loading announcements feed...')}
            </p>
          </div>
        ) : announcements.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
            <Megaphone className="mx-auto h-10 w-10 text-zinc-600" />
            <h3 className="mt-3 text-base font-bold text-white">
              {tr('Sin novedades publicadas aún', 'No announcements published yet')}
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              {selectedCategory
                ? t('announcements.empty')
                : tr(
                    'Cuando el equipo publique actualizaciones o nuevos juegos aparecerán aquí.',
                    'When the team publishes updates or new games, they will appear here.',
                  )}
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
                        {t(meta.labelKey)}
                      </span>

                      {isRecent && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-emerald-300 uppercase">
                          <Sparkles className="h-2.5 w-2.5" />
                          {t('common.new')}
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
                              {t('common.beta')}
                            </span>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
                      <CalendarDays className="h-3.5 w-3.5" />
                      <time dateTime={item.createdAt}>{formatLongDate(item.createdAt, locale)}</time>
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
