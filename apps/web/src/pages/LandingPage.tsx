import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type TouchEvent,
} from 'react';
import { Link } from 'react-router-dom';
import type {
  GamePlatform,
  LandingLocalizedContent,
  LandingSectionConfig,
  LandingSectionDto,
  PublicAnnouncementSummaryDto,
  PublicGameSummaryDto,
  PublicPlanSummaryDto,
  PublicStatsDto,
  SocialLinkItem,
} from '@tiksync/shared';
import {
  ArrowRight,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  FlaskConical,
  Gamepad2,
  Gift,
  Globe,
  Layers,
  LayoutDashboard,
  Link2,
  LogIn,
  Megaphone,
  Monitor,
  Play,
  Radio,
  Shield,
  Sliders,
  Smartphone,
  Sparkles,
  UserPlus,
  Users,
  Video,
  Zap,
} from 'lucide-react';
import { LandingFooter, LandingNavbar } from '../components/LandingLayout';
import {
  FALLBACK_LANDING_SECTIONS,
  FALLBACK_PUBLIC_GAMES,
} from '../data/landingFallbacks';
import { useTranslation, type Language } from '../i18n';
import { api } from '../lib/api';
import { restoreDefaultSeo, setJsonLd } from '../lib/seo';
import { useTikSyncStore } from '../store/useTikSyncStore';

function pickLocalizedContent(
  config: LandingSectionConfig,
  language: Language,
): LandingLocalizedContent {
  const primary = config[language];
  const fallback = language === 'en' ? config.es : config.en;
  if (primary && fallback) {
    return { ...fallback, ...primary };
  }
  return primary ?? fallback ?? {};
}

function resolveIcon(name?: string) {
  switch (name) {
    case 'radio':
      return Radio;
    case 'monitor':
      return Monitor;
    case 'video':
      return Video;
    case 'globe':
      return Globe;
    case 'box':
      return Box;
    case 'user-plus':
      return UserPlus;
    case 'link':
      return Link2;
    case 'sliders':
      return Sliders;
    case 'zap':
      return Zap;
    case 'smartphone':
      return Smartphone;
    case 'layers':
      return Layers;
    case 'shield':
      return Shield;
    case 'flame':
      return Flame;
    case 'gift':
      return Gift;
    default:
      return Sparkles;
  }
}

function RevealBlock({
  children,
  className = '',
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -40px 0px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      id={id}
      ref={ref}
      className={`transition-all duration-700 ease-out ${
        visible ? 'translate-y-0 opacity-100' : 'translate-y-5 opacity-0'
      } ${className}`}
    >
      {children}
    </section>
  );
}

function AnimatedNumber({ target, locale }: { target: number; locale: string }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (target <= 0) {
      setDisplay(0);
      return;
    }
    const duration = 900;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(target * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target]);

  return <>{display.toLocaleString(locale)}</>;
}

function SmartActionLink({
  href,
  children,
  className,
}: {
  href?: string;
  children: ReactNode;
  className: string;
}) {
  const target = (href || '/register').trim();
  if (target.startsWith('http://') || target.startsWith('https://')) {
    return (
      <a href={target} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
      </a>
    );
  }
  if (target.startsWith('#') || target.startsWith('/#')) {
    return (
      <a href={target} className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link to={target} className={className}>
      {children}
    </Link>
  );
}

// ============================================================================
// Renderizadores de Secciones Individuales
// ============================================================================

function HeroSection({
  content,
  games,
  isPrimaryH1,
}: {
  content: LandingLocalizedContent;
  games: readonly PublicGameSummaryDto[];
  isPrimaryH1: boolean;
}) {
  const { tr } = useTranslation();
  const user = useTikSyncStore((s) => s.user);
  const featured = games.slice(0, 4);

  const HeadingTag = isPrimaryH1 ? 'h1' : 'h2';

  return (
    <section className="relative overflow-hidden border-b border-zinc-800/70">
      {/* Fondo cibernético sutil */}
      <div
        aria-hidden="true"
        className="tiksync-cyber-grid pointer-events-none absolute inset-0 opacity-45 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_80%)]"
      />
      <div
        aria-hidden="true"
        className="tiksync-orb-1 pointer-events-none absolute -top-28 -left-24 h-80 w-80 rounded-full bg-cyan-500/20 blur-[120px]"
      />
      <div
        aria-hidden="true"
        className="tiksync-orb-2 pointer-events-none absolute -right-24 bottom-0 h-96 w-96 rounded-full bg-fuchsia-600/20 blur-[130px]"
      />

      <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Columna izquierda: copy SEO + CTAs */}
          <div className="space-y-6 lg:col-span-7">
            {content.badge && (
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-1.5 text-xs font-bold text-cyan-300">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-fuchsia-400" />
                <span>{content.badge}</span>
              </div>
            )}

            <HeadingTag className="text-3xl leading-[1.1] font-black tracking-tight text-white sm:text-5xl lg:text-[3.25rem]">
              {content.title ||
                tr(
                  'Juegos Interactivos para TikTok Live en Tiempo Real',
                  'Interactive Games for TikTok Live in Real Time',
                )}
              {content.highlight && (
                <span className="mt-2 block bg-gradient-to-r from-cyan-400 via-violet-400 to-fuchsia-400 bg-clip-text text-transparent">
                  {content.highlight}
                </span>
              )}
            </HeadingTag>

            <p className="max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
              {content.subtitle ||
                tr(
                  'Convierte regalos, likes y comentarios en acción en vivo desde tu navegador o Roblox.',
                  'Turn gifts, likes, and chat commands into live action in your browser or Roblox.',
                )}
            </p>

            {/* Botones principales de acceso / panel */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {user ? (
                <>
                  <Link
                    to={user.role === 'ADMIN' ? '/admin' : '/dashboard'}
                    className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-6 py-3.5 text-sm font-bold text-white shadow-xl shadow-fuchsia-950/35 transition hover:brightness-110 tiksync-on-solid"
                  >
                    <LayoutDashboard className="h-4 w-4" />
                    <span>{tr('Ir al Panel de Control', 'Go to Dashboard')}</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <a
                    href="#juegos"
                    className="inline-flex items-center gap-2 rounded-2xl border border-zinc-700/90 bg-zinc-900/80 px-5 py-3.5 text-sm font-semibold text-zinc-100 transition hover:border-cyan-400/50 hover:bg-zinc-800"
                  >
                    <Gamepad2 className="h-4 w-4 text-cyan-400" />
                    <span>{tr('Explorar Juegos', 'Explore Games')}</span>
                  </a>
                </>
              ) : (
                <>
                  <SmartActionLink
                    href={content.primaryCtaHref || '/register'}
                    className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-6 py-3.5 text-sm font-bold text-white shadow-xl shadow-fuchsia-950/35 transition hover:brightness-110 tiksync-on-solid"
                  >
                    <UserPlus className="h-4 w-4" />
                    <span>{content.primaryCtaText || tr('Crear Cuenta Gratis', 'Create Free Account')}</span>
                    <ArrowRight className="h-4 w-4" />
                  </SmartActionLink>
                  <SmartActionLink
                    href={content.secondaryCtaHref || '/login'}
                    className="inline-flex items-center gap-2 rounded-2xl border border-zinc-700/90 bg-zinc-900/90 px-6 py-3.5 text-sm font-semibold text-zinc-100 transition hover:border-cyan-400/60 hover:bg-zinc-800"
                  >
                    <LogIn className="h-4 w-4 text-cyan-400" />
                    <span>{content.secondaryCtaText || tr('Iniciar Sesión', 'Sign In')}</span>
                  </SmartActionLink>
                </>
              )}
            </div>

            {/* Indicadores rápidos */}
            <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-emerald-400" />
                {tr('Juegos Web sin descargas', 'Zero-download Web Games')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Box className="h-3.5 w-3.5 text-violet-400" />
                {tr('Experiencias Roblox', 'Roblox Experiences')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-cyan-400" />
                {tr('Regalos y chat en tiempo real', 'Real-time gifts & chat')}
              </span>
            </div>
          </div>

          {/* Columna derecha: tarjeta visual de acceso rápido + composición de juegos */}
          <div className="space-y-4 lg:col-span-5">
            {/* Bloque visual de Acceso Rápido / Live Preview */}
            <div className="relative overflow-hidden rounded-3xl border border-zinc-800/90 bg-zinc-900/85 p-5 shadow-2xl shadow-fuchsia-950/20 backdrop-blur-xl sm:p-6">
              <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 pb-4">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  </span>
                  <span className="text-xs font-bold tracking-wide text-emerald-300 uppercase">
                    TikTok Live Sync
                  </span>
                </div>
                <span className="rounded-full border border-fuchsia-500/30 bg-fuchsia-500/10 px-2.5 py-0.5 text-[10px] font-bold text-fuchsia-300">
                  60 FPS · OBS Ready
                </span>
              </div>

              {/* Composición visual de juegos activos */}
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                {featured.map((game) => {
                  const isWeb = game.platform === 'WEB';
                  return (
                    <Link
                      key={game.id}
                      to={`/juegos/${game.slug}`}
                      className="group relative overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-950/90 p-3 transition hover:border-cyan-400/50"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase ${
                            isWeb
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-violet-500/15 text-violet-300'
                          }`}
                        >
                          {isWeb ? <Globe className="h-2.5 w-2.5" /> : <Box className="h-2.5 w-2.5" />}
                          {game.platform}
                        </span>
                        <ArrowRight className="h-3 w-3 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-cyan-400" />
                      </div>
                      <p className="mt-2 truncate text-xs font-bold text-white">{game.name}</p>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-zinc-400">
                        {game.description || tr('Interactivo en vivo', 'Live interactive')}
                      </p>
                    </Link>
                  );
                })}
              </div>

              {/* Tarjeta de acceso rápido al login/registro o panel */}
              <div className="mt-4 rounded-2xl border border-cyan-500/25 bg-gradient-to-br from-cyan-500/10 via-violet-500/10 to-fuchsia-500/10 p-4">
                <p className="text-xs font-bold text-white">
                  {content.quickAccessTitle ||
                    tr('Acceso rápido para streamers', 'Quick streamer access')}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                  {content.quickAccessSubtitle ||
                    tr(
                      'Conecta tu TikTok Live y empieza a recibir interacciones en menos de 2 minutos.',
                      'Connect your TikTok Live and start receiving interactions in under 2 minutes.',
                    )}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {user ? (
                    <Link
                      to={user.role === 'ADMIN' ? '/admin' : '/dashboard'}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-fuchsia-600 px-3.5 py-2 text-xs font-bold text-white transition hover:brightness-110 tiksync-on-solid"
                    >
                      <LayoutDashboard className="h-3.5 w-3.5" />
                      {tr('Abrir mi Panel', 'Open my Dashboard')}
                    </Link>
                  ) : (
                    <>
                      <Link
                        to="/login"
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-100 transition hover:border-cyan-400/60"
                      >
                        <LogIn className="h-3.5 w-3.5 text-cyan-400" />
                        {tr('Iniciar Sesión', 'Sign In')}
                      </Link>
                      <Link
                        to="/register"
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-fuchsia-600 px-3 py-2 text-xs font-bold text-white transition hover:brightness-110 tiksync-on-solid"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        {tr('Crear Cuenta', 'Sign Up')}
                      </Link>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function CompatibilitySection({ content }: { content: LandingLocalizedContent }) {
  const { tr } = useTranslation();
  const platforms = content.platforms ?? [];

  return (
    <RevealBlock className="border-b border-zinc-800/70 bg-zinc-900/40 py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center">
          <h2 className="text-xs font-bold tracking-widest text-zinc-400 uppercase">
            {content.title ||
              tr('Compatible con todo tu setup de transmisión', 'Compatible with your streaming setup')}
          </h2>
          {content.subtitle && (
            <p className="mt-1.5 text-xs text-zinc-500">{content.subtitle}</p>
          )}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {platforms.map((item, idx) => {
            const Icon = resolveIcon(item.icon);
            return (
              <div
                key={item.id ?? `${item.name}-${idx}`}
                className="flex items-center gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-950/70 px-4 py-3.5 transition hover:border-cyan-400/40"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/15 to-fuchsia-500/15 text-cyan-300">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-white">{item.name}</p>
                  {item.subtitle && (
                    <p className="truncate text-[11px] text-zinc-400">{item.subtitle}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </RevealBlock>
  );
}

function StatsSection({
  content,
  stats,
}: {
  content: LandingLocalizedContent;
  stats: PublicStatsDto | null;
}) {
  const { tr, locale } = useTranslation();
  const labels = content.statLabels ?? {};

  const cards = [
    {
      key: 'users',
      label: labels.users || tr('Usuarios Registrados', 'Registered Streamers'),
      value: stats?.totalUsers ?? 0,
      icon: Users,
      accent: 'from-cyan-500/20 to-sky-500/10 text-cyan-300 border-cyan-500/30',
    },
    {
      key: 'events',
      label: labels.events || tr('Eventos Enviados', 'Events Sent'),
      value: stats?.totalEvents ?? 0,
      icon: Zap,
      accent: 'from-fuchsia-500/20 to-pink-500/10 text-fuchsia-300 border-fuchsia-500/30',
    },
    {
      key: 'games',
      label: labels.games || tr('Juegos Disponibles', 'Available Games'),
      value: stats?.activeGames ?? 11,
      icon: Gamepad2,
      accent: 'from-emerald-500/20 to-cyan-500/10 text-emerald-300 border-emerald-500/30',
    },
    {
      key: 'gifts',
      label: labels.gifts || tr('Regalos Sincronizados', 'Synced Gifts'),
      value: stats?.syncedGifts ?? 36,
      icon: Gift,
      accent: 'from-violet-500/20 to-indigo-500/10 text-violet-300 border-violet-500/30',
    },
  ];

  return (
    <RevealBlock className="py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          {content.badge && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-500/35 bg-fuchsia-500/10 px-3 py-1 text-[11px] font-bold text-fuchsia-300 uppercase">
              {content.badge}
            </span>
          )}
          <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-3xl">
            {content.title || tr('Métricas en vivo de la plataforma', 'Live platform metrics')}
          </h2>
          {content.subtitle && (
            <p className="mt-2 text-sm text-zinc-400">{content.subtitle}</p>
          )}
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.key}
                className="relative overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-6 transition hover:-translate-y-0.5 hover:border-zinc-700"
              >
                <div
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border bg-gradient-to-br ${card.accent}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <p className="mt-4 text-3xl font-black tracking-tight text-white sm:text-4xl">
                  <AnimatedNumber target={card.value} locale={locale} />
                </p>
                <p className="mt-1 text-xs font-semibold text-zinc-400">{card.label}</p>
              </div>
            );
          })}
        </div>
      </div>
    </RevealBlock>
  );
}

function HowItWorksSection({ content }: { content: LandingLocalizedContent }) {
  const { tr } = useTranslation();
  const steps = content.steps ?? [];

  return (
    <RevealBlock id="como-funciona" className="border-y border-zinc-800/70 bg-zinc-900/35 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          {content.badge && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 text-[11px] font-bold text-cyan-300 uppercase">
              {content.badge}
            </span>
          )}
          <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-3xl">
            {content.title || tr('¿Cómo funciona TikSync?', 'How does TikSync work?')}
          </h2>
          {content.subtitle && (
            <p className="mt-2 text-sm text-zinc-400">{content.subtitle}</p>
          )}
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => {
            const Icon = resolveIcon(step.icon);
            return (
              <article
                key={step.id ?? `step-${index}`}
                className="relative flex flex-col rounded-2xl border border-zinc-800/90 bg-zinc-950/80 p-6 transition hover:-translate-y-0.5 hover:border-cyan-400/40"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/20 to-fuchsia-500/20 text-cyan-300">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-2xl font-black text-zinc-700">
                    {step.stepNumber || String(index + 1).padStart(2, '0')}
                  </span>
                </div>
                <h3 className="mt-4 text-base font-bold text-white">{step.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">{step.description}</p>
              </article>
            );
          })}
        </div>
      </div>
    </RevealBlock>
  );
}

function GamesCatalogSection({
  content,
  games,
}: {
  content: LandingLocalizedContent;
  games: readonly PublicGameSummaryDto[];
}) {
  const { tr } = useTranslation();
  const user = useTikSyncStore((s) => s.user);
  const [filter, setFilter] = useState<'ALL' | GamePlatform>('ALL');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const webCount = useMemo(() => games.filter((g) => g.platform === 'WEB').length, [games]);
  const robloxCount = useMemo(() => games.filter((g) => g.platform === 'ROBLOX').length, [games]);

  const visibleGames = useMemo(() => {
    if (filter === 'ALL') return games;
    return games.filter((g) => g.platform === filter);
  }, [games, filter]);

  const playTarget = user ? '/dashboard?tab=games' : '/register';

  return (
    <RevealBlock id="juegos" className="py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            {content.badge && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-300 uppercase">
                <Gamepad2 className="h-3 w-3" />
                {content.badge}
              </span>
            )}
            <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-3xl">
              {content.title || tr('Catálogo de Juegos Interactivos', 'Interactive Games Catalog')}
            </h2>
            {content.subtitle && (
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{content.subtitle}</p>
            )}
          </div>

          {/* Pestañas de filtro: Todos / Juegos Web / Juegos Roblox */}
          <div
            role="tablist"
            aria-label={tr('Filtrar catálogo por plataforma', 'Filter catalog by platform')}
            className="inline-flex w-fit flex-wrap items-center gap-1 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'ALL'}
              onClick={() => setFilter('ALL')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                filter === 'ALL'
                  ? 'bg-gradient-to-r from-cyan-500 to-fuchsia-600 text-white shadow-sm tiksync-on-solid'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>{tr('Todos', 'All')}</span>
              <span className="rounded-full bg-black/20 px-1.5 py-0.5 font-mono text-[10px]">
                {games.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={filter === 'WEB'}
              onClick={() => setFilter('WEB')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                filter === 'WEB'
                  ? 'bg-emerald-600 text-white shadow-sm tiksync-on-solid'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{tr('Juegos Web', 'Web Games')}</span>
              <span className="rounded-full bg-black/20 px-1.5 py-0.5 font-mono text-[10px]">
                {webCount}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={filter === 'ROBLOX'}
              onClick={() => setFilter('ROBLOX')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                filter === 'ROBLOX'
                  ? 'bg-violet-600 text-white shadow-sm tiksync-on-solid'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>{tr('Juegos Roblox', 'Roblox Games')}</span>
              <span className="rounded-full bg-black/20 px-1.5 py-0.5 font-mono text-[10px]">
                {robloxCount}
              </span>
            </button>
          </div>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleGames.map((game) => {
            const isWeb = game.platform === 'WEB';
            const showImage = Boolean(game.imageUrl) && !brokenImages[game.id];

            return (
              <article
                key={game.id}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-900/70 transition hover:-translate-y-1 hover:border-cyan-400/45 hover:shadow-xl hover:shadow-cyan-950/20"
              >
                <div>
                  <div className="relative h-44 w-full overflow-hidden border-b border-zinc-800/80 bg-zinc-950">
                    {showImage && game.imageUrl ? (
                      <img
                        src={game.imageUrl}
                        alt={tr(
                          `Portada de ${game.name} — Juego interactivo para TikTok Live`,
                          `${game.name} cover — Interactive TikTok Live game`,
                        )}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        onError={() =>
                          setBrokenImages((prev) => ({ ...prev, [game.id]: true }))
                        }
                      />
                    ) : (
                      <div
                        className={`flex h-full w-full flex-col items-center justify-center gap-2 ${
                          isWeb
                            ? 'bg-gradient-to-br from-emerald-500/20 via-cyan-500/15 to-zinc-950'
                            : 'bg-gradient-to-br from-violet-500/25 via-fuchsia-500/15 to-zinc-950'
                        }`}
                      >
                        {isWeb ? (
                          <Globe className="h-10 w-10 text-emerald-300/80" />
                        ) : (
                          <Gamepad2 className="h-10 w-10 text-violet-300/80" />
                        )}
                        <span className="font-mono text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
                          {game.slug}
                        </span>
                      </div>
                    )}

                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />

                    <div className="absolute top-3 left-3 flex items-center gap-1.5">
                      {isWeb ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/60 bg-zinc-950/85 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide text-emerald-300 uppercase backdrop-blur-sm">
                          <Globe className="h-2.5 w-2.5" />
                          WEB
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/60 bg-zinc-950/85 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide text-violet-300 uppercase backdrop-blur-sm">
                          <Box className="h-2.5 w-2.5" />
                          ROBLOX
                        </span>
                      )}
                      {game.isBeta && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/70 bg-amber-600/90 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white uppercase backdrop-blur-sm tiksync-on-solid">
                          <FlaskConical className="h-2.5 w-2.5" />
                          BETA
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-5 pb-0">
                    <h3 className="text-base font-bold text-white transition group-hover:text-cyan-300">
                      {game.name}
                    </h3>
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-zinc-400">
                      {game.description ||
                        tr(
                          'Experiencia interactiva conectada a regalos y comentarios de TikTok Live.',
                          'Interactive experience connected to TikTok Live gifts and comments.',
                        )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 p-5 pt-4">
                  <Link
                    to={`/juegos/${game.slug}`}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-cyan-400/60 hover:text-white"
                  >
                    <span>{tr('Ver detalles', 'View details')}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    to={playTarget}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-3.5 py-2 text-xs font-bold text-white shadow-md shadow-fuchsia-950/30 transition hover:brightness-110 tiksync-on-solid"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>{tr('Jugar', 'Play')}</span>
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </RevealBlock>
  );
}

function CarouselSection({
  content,
  autoplayMs,
}: {
  content: LandingLocalizedContent;
  autoplayMs?: number;
}) {
  const { tr } = useTranslation();
  const slides = content.slides ?? [];
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (slides.length <= 1 || paused) return;
    const interval = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, autoplayMs && autoplayMs >= 2000 ? autoplayMs : 5500);
    return () => window.clearInterval(interval);
  }, [slides.length, paused, autoplayMs]);

  useEffect(() => {
    if (activeIndex >= slides.length && slides.length > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, slides.length]);

  if (slides.length === 0) return null;

  const goPrev = () => setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % slides.length);

  const handleTouchStart = (e: TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    setPaused(true);
  };

  const handleTouchEnd = (e: TouchEvent) => {
    const startX = touchStartX.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    if (startX !== null && endX !== null) {
      const delta = startX - endX;
      if (Math.abs(delta) > 45) {
        if (delta > 0) goNext();
        else goPrev();
      }
    }
    touchStartX.current = null;
    setPaused(false);
  };

  const currentSlide = slides[activeIndex] ?? slides[0]!;

  return (
    <RevealBlock className="border-y border-zinc-800/70 bg-zinc-900/35 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          {content.badge && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-500/35 bg-fuchsia-500/10 px-3 py-1 text-[11px] font-bold text-fuchsia-300 uppercase">
              {content.badge}
            </span>
          )}
          <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-3xl">
            {content.title || tr('Galería Destacada', 'Featured Showcase')}
          </h2>
          {content.subtitle && (
            <p className="mt-2 text-sm text-zinc-400">{content.subtitle}</p>
          )}
        </div>

        <div
          className="relative mt-10 overflow-hidden rounded-3xl border border-zinc-800/90 bg-zinc-950 shadow-2xl"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div className="grid items-center lg:grid-cols-12">
            {/* Imagen del slide */}
            <div className="relative h-64 w-full overflow-hidden bg-zinc-900 sm:h-80 lg:col-span-7 lg:h-[400px]">
              {currentSlide.imageUrl ? (
                <img
                  src={currentSlide.imageUrl}
                  alt={
                    currentSlide.alt ||
                    currentSlide.title ||
                    tr('Captura de pantalla de TikSync', 'TikSync screenshot')
                  }
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-500"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-cyan-500/20 via-violet-600/20 to-fuchsia-600/20">
                  <Sparkles className="h-14 w-14 text-cyan-300/70" />
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-zinc-950/80" />
            </div>

            {/* Contenido del slide */}
            <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-5 lg:p-10">
              <div className="space-y-4">
                {currentSlide.badge && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3 py-1 text-[11px] font-bold text-cyan-300 uppercase">
                    {currentSlide.badge}
                  </span>
                )}
                {currentSlide.title && (
                  <h3 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                    {currentSlide.title}
                  </h3>
                )}
                {currentSlide.description && (
                  <p className="text-sm leading-relaxed text-zinc-400">
                    {currentSlide.description}
                  </p>
                )}
                {currentSlide.ctaText && (
                  <div className="pt-2">
                    <SmartActionLink
                      href={currentSlide.ctaHref || '/register'}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-5 py-2.5 text-xs font-bold text-white transition hover:brightness-110 tiksync-on-solid"
                    >
                      <span>{currentSlide.ctaText}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </SmartActionLink>
                  </div>
                )}
              </div>

              {/* Controles de navegación */}
              {slides.length > 1 && (
                <div className="mt-8 flex items-center justify-between gap-4 border-t border-zinc-800/80 pt-5">
                  <div className="flex items-center gap-2">
                    {slides.map((slide, idx) => (
                      <button
                        key={slide.id ?? `dot-${idx}`}
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        aria-label={tr(`Ir al slide ${idx + 1}`, `Go to slide ${idx + 1}`)}
                        className={`h-2 rounded-full transition-all ${
                          idx === activeIndex
                            ? 'w-7 bg-gradient-to-r from-cyan-400 to-fuchsia-500'
                            : 'w-2 bg-zinc-700 hover:bg-zinc-500'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={goPrev}
                      aria-label={tr('Anterior', 'Previous')}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 transition hover:border-cyan-400/50 hover:text-white"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={goNext}
                      aria-label={tr('Siguiente', 'Next')}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 transition hover:border-cyan-400/50 hover:text-white"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </RevealBlock>
  );
}

function FeaturesSection({ content }: { content: LandingLocalizedContent }) {
  const { tr } = useTranslation();
  const features = content.features ?? [];

  return (
    <RevealBlock className="py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          {content.badge && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 text-[11px] font-bold text-cyan-300 uppercase">
              {content.badge}
            </span>
          )}
          <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-3xl">
            {content.title || tr('Características Clave', 'Key Features')}
          </h2>
          {content.subtitle && (
            <p className="mt-2 text-sm text-zinc-400">{content.subtitle}</p>
          )}
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feat, idx) => {
            const Icon = resolveIcon(feat.icon);
            return (
              <article
                key={feat.id ?? `feat-${idx}`}
                className="rounded-2xl border border-zinc-800/90 bg-zinc-900/65 p-6 transition hover:-translate-y-0.5 hover:border-fuchsia-500/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/20 via-violet-500/20 to-fuchsia-500/20 text-cyan-300">
                    <Icon className="h-5 w-5" />
                  </div>
                  {feat.badge && (
                    <span className="rounded-full border border-zinc-700/80 bg-zinc-950 px-2.5 py-0.5 text-[10px] font-bold text-zinc-300 uppercase">
                      {feat.badge}
                    </span>
                  )}
                </div>
                <h3 className="mt-4 text-base font-bold text-white">{feat.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">{feat.description}</p>
              </article>
            );
          })}
        </div>
      </div>
    </RevealBlock>
  );
}

function PricingSection({
  content,
  plans,
}: {
  content: LandingLocalizedContent;
  plans: readonly PublicPlanSummaryDto[];
}) {
  const { tr } = useTranslation();
  const user = useTikSyncStore((s) => s.user);
  const ctaHref = user ? '/dashboard?tab=subscriptions' : '/register';

  return (
    <RevealBlock id="planes" className="border-y border-zinc-800/70 bg-zinc-900/35 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          {content.badge && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/10 px-3 py-1 text-[11px] font-bold text-amber-300 uppercase">
              <Crown className="h-3 w-3" />
              {content.badge}
            </span>
          )}
          <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-3xl">
            {content.title || tr('Planes y Suscripciones', 'Plans & Pricing')}
          </h2>
          {content.subtitle && (
            <p className="mt-2 text-sm text-zinc-400">{content.subtitle}</p>
          )}
        </div>

        {plans.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-zinc-800 bg-zinc-950/60 p-8 text-center text-sm text-zinc-400">
            {tr(
              'Crea tu cuenta gratis para consultar los planes y promociones vigentes.',
              'Create a free account to see current plans and promotions.',
            )}
          </div>
        ) : (
          <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {plans.map((plan, idx) => {
              const isHighlighted = idx === plans.length - 1 || plan.discountPercent > 0;
              const hasDiscount = plan.discountPercent > 0 && plan.discountedPrice < plan.price;

              return (
                <article
                  key={plan.id}
                  className={`flex flex-col justify-between rounded-3xl border p-6 transition ${
                    isHighlighted
                      ? 'border-fuchsia-500/50 bg-gradient-to-b from-fuchsia-500/10 via-zinc-900/90 to-zinc-950 shadow-xl shadow-fuchsia-950/25'
                      : 'border-zinc-800/90 bg-zinc-950/85 hover:border-zinc-700'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-lg font-extrabold text-white">{plan.name}</h3>
                      {hasDiscount && (
                        <span className="rounded-full bg-gradient-to-r from-fuchsia-600 to-amber-500 px-2.5 py-0.5 text-[10px] font-extrabold text-white uppercase tiksync-on-solid">
                          -{plan.discountPercent}%
                        </span>
                      )}
                    </div>

                    {plan.description && (
                      <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                        {plan.description}
                      </p>
                    )}

                    <div className="mt-5 flex items-baseline gap-2">
                      <span className="text-4xl font-black text-white">
                        ${plan.discountedPrice.toFixed(2)}
                      </span>
                      {hasDiscount && (
                        <span className="text-sm text-zinc-500 line-through">
                          ${plan.price.toFixed(2)}
                        </span>
                      )}
                      <span className="text-xs text-zinc-400">
                        USD / {plan.durationDays} {tr('días', 'days')}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {plan.trialDays > 0 && plan.trialCondition !== 'NONE' && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-bold text-cyan-200">
                          <Sparkles className="h-3 w-3" />
                          {tr(`${plan.trialDays} días de prueba gratis`, `${plan.trialDays}-day free trial`)}
                        </span>
                      )}
                      {plan.freeDays > 0 && plan.freeDaysCondition !== 'NONE' && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200">
                          <Gift className="h-3 w-3" />
                          {tr(`+${plan.freeDays} días extra`, `+${plan.freeDays} bonus days`)}
                        </span>
                      )}
                    </div>

                    <div className="mt-6 border-t border-zinc-800/80 pt-5">
                      <p className="text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
                        {tr(
                          `Juegos incluidos (${plan.planGames.length})`,
                          `Included games (${plan.planGames.length})`,
                        )}
                      </p>
                      <ul className="mt-3 space-y-2 text-xs text-zinc-300">
                        {plan.planGames.slice(0, 7).map((g) => (
                          <li key={g.id} className="flex items-center gap-2">
                            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            <span className="truncate">{g.name}</span>
                            <span className="ml-auto rounded bg-zinc-800/90 px-1.5 py-0.5 text-[9px] font-bold text-zinc-400 uppercase">
                              {g.platform}
                            </span>
                          </li>
                        ))}
                        {plan.planGames.length > 7 && (
                          <li className="text-[11px] font-semibold text-cyan-300">
                            {tr(
                              `+ ${plan.planGames.length - 7} juegos adicionales incluidos`,
                              `+ ${plan.planGames.length - 7} more games included`,
                            )}
                          </li>
                        )}
                      </ul>
                    </div>
                  </div>

                  <div className="mt-6 pt-2">
                    <Link
                      to={ctaHref}
                      className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition ${
                        isHighlighted
                          ? 'bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 text-white shadow-lg shadow-fuchsia-950/35 hover:brightness-110 tiksync-on-solid'
                          : 'border border-zinc-700 bg-zinc-900 text-white hover:border-cyan-400/60 hover:bg-zinc-800'
                      }`}
                    >
                      <span>
                        {content.primaryCtaText || tr('Comenzar con este plan', 'Start with this plan')}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </RevealBlock>
  );
}

function AnnouncementsSection({
  content,
  announcements,
}: {
  content: LandingLocalizedContent;
  announcements: readonly PublicAnnouncementSummaryDto[];
}) {
  const { tr, locale } = useTranslation();

  if (announcements.length === 0) return null;

  const categoryLabel = (cat: PublicAnnouncementSummaryDto['category']): string => {
    switch (cat) {
      case 'NEW_GAME':
        return tr('Nuevo Juego', 'New Game');
      case 'GAME_UPDATE':
        return tr('Actualización', 'Game Update');
      case 'EVENT':
        return tr('Evento', 'Event');
      default:
        return tr('Plataforma', 'Platform');
    }
  };

  return (
    <RevealBlock className="py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          {content.badge && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/35 bg-violet-500/10 px-3 py-1 text-[11px] font-bold text-violet-300 uppercase">
              <Megaphone className="h-3 w-3" />
              {content.badge}
            </span>
          )}
          <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-3xl">
            {content.title || tr('Últimas Novedades', 'Latest Updates')}
          </h2>
          {content.subtitle && (
            <p className="mt-2 text-sm text-zinc-400">{content.subtitle}</p>
          )}
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {announcements.slice(0, 3).map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-6 transition hover:border-violet-400/45"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full border border-violet-500/35 bg-violet-500/15 px-2.5 py-0.5 text-[10px] font-bold text-violet-200 uppercase">
                    {categoryLabel(item.category)}
                  </span>
                  <time
                    dateTime={item.createdAt}
                    className="text-[11px] text-zinc-500"
                  >
                    {new Date(item.createdAt).toLocaleDateString(locale, {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </time>
                </div>

                <h3 className="mt-3 text-base font-bold text-white">{item.title}</h3>
                <p className="mt-2 line-clamp-4 text-xs leading-relaxed text-zinc-400">
                  {item.content}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-800/70 pt-3 text-[11px]">
                {item.version ? (
                  <span className="font-mono font-semibold text-cyan-300">{item.version}</span>
                ) : (
                  <span />
                )}
                {item.game && (
                  <Link
                    to={`/juegos/${item.game.slug}`}
                    className="inline-flex items-center gap-1 font-semibold text-fuchsia-300 transition hover:text-fuchsia-200"
                  >
                    <span>{item.game.name}</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </RevealBlock>
  );
}

function FaqSection({ content }: { content: LandingLocalizedContent }) {
  const { tr } = useTranslation();
  const faqs = content.faqs ?? [];
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  if (faqs.length === 0) return null;

  return (
    <RevealBlock id="faq" className="border-y border-zinc-800/70 bg-zinc-900/35 py-16 sm:py-20">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="text-center">
          {content.badge && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 text-[11px] font-bold text-cyan-300 uppercase">
              {content.badge}
            </span>
          )}
          <h2 className="mt-3 text-2xl font-black tracking-tight text-white sm:text-3xl">
            {content.title || tr('Preguntas Frecuentes', 'Frequently Asked Questions')}
          </h2>
          {content.subtitle && (
            <p className="mt-2 text-sm text-zinc-400">{content.subtitle}</p>
          )}
        </div>

        <div className="mt-10 space-y-3">
          {faqs.map((faq, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div
                key={faq.id ?? `faq-${idx}`}
                className="overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-950/80 transition hover:border-zinc-700"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                >
                  <h3 className="text-sm font-bold text-white sm:text-base">{faq.question}</h3>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-cyan-400 transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="border-t border-zinc-800/70 px-5 py-4 text-xs leading-relaxed text-zinc-400 sm:text-sm">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </RevealBlock>
  );
}

function CtaSection({ content }: { content: LandingLocalizedContent }) {
  const { tr } = useTranslation();
  const user = useTikSyncStore((s) => s.user);

  return (
    <RevealBlock className="py-16 sm:py-20">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-3xl border border-fuchsia-500/35 bg-gradient-to-r from-cyan-500/15 via-violet-600/20 to-fuchsia-600/20 p-8 text-center shadow-2xl sm:p-12">
          {content.badge && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-zinc-950/60 px-3 py-1 text-[11px] font-bold text-cyan-300 uppercase">
              <Sparkles className="h-3 w-3 text-fuchsia-400" />
              {content.badge}
            </span>
          )}
          <h2 className="mx-auto mt-4 max-w-2xl text-2xl font-black tracking-tight text-white sm:text-4xl">
            {content.title || tr('Lleva tu TikTok Live al siguiente nivel', 'Take your TikTok Live to the next level')}
          </h2>
          {content.subtitle && (
            <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">
              {content.subtitle}
            </p>
          )}

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            {user ? (
              <Link
                to={user.role === 'ADMIN' ? '/admin' : '/dashboard'}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-7 py-3.5 text-sm font-bold text-white shadow-xl transition hover:brightness-110 tiksync-on-solid"
              >
                <LayoutDashboard className="h-4 w-4" />
                <span>{tr('Ir al Panel', 'Go to Dashboard')}</span>
              </Link>
            ) : (
              <>
                <SmartActionLink
                  href={content.primaryCtaHref || '/register'}
                  className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-7 py-3.5 text-sm font-bold text-white shadow-xl transition hover:brightness-110 tiksync-on-solid"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>{content.primaryCtaText || tr('Crear Cuenta Gratis', 'Create Free Account')}</span>
                  <ArrowRight className="h-4 w-4" />
                </SmartActionLink>
                {content.secondaryCtaText && (
                  <SmartActionLink
                    href={content.secondaryCtaHref || '/login'}
                    className="inline-flex items-center gap-2 rounded-2xl border border-zinc-700 bg-zinc-950/80 px-6 py-3.5 text-sm font-semibold text-zinc-100 transition hover:border-cyan-400/60"
                  >
                    <LogIn className="h-4 w-4 text-cyan-400" />
                    <span>{content.secondaryCtaText}</span>
                  </SmartActionLink>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </RevealBlock>
  );
}

function CustomSection({ content }: { content: LandingLocalizedContent }) {
  const hasImage = Boolean(content.imageUrl && content.imageUrl.trim().length > 0);

  return (
    <RevealBlock className="py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div
          className={`grid items-center gap-8 rounded-3xl border border-zinc-800/90 bg-zinc-900/60 p-6 sm:p-10 ${
            hasImage ? 'lg:grid-cols-12' : ''
          }`}
        >
          <div className={hasImage ? 'space-y-4 lg:col-span-7' : 'mx-auto max-w-3xl space-y-4 text-center'}>
            {content.badge && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 text-[11px] font-bold text-cyan-300 uppercase">
                {content.badge}
              </span>
            )}
            {content.title && (
              <h2 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
                {content.title}
              </h2>
            )}
            {content.subtitle && (
              <p className="text-sm font-medium text-zinc-300">{content.subtitle}</p>
            )}
            {content.description && (
              <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-400">
                {content.description}
              </p>
            )}
            {content.primaryCtaText && (
              <div className="pt-2">
                <SmartActionLink
                  href={content.primaryCtaHref || '/register'}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-5 py-2.5 text-xs font-bold text-white transition hover:brightness-110 tiksync-on-solid"
                >
                  <span>{content.primaryCtaText}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </SmartActionLink>
              </div>
            )}
          </div>

          {hasImage && content.imageUrl && (
            <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 lg:col-span-5">
              <img
                src={content.imageUrl}
                alt={content.imageAlt || content.title || 'TikSync'}
                loading="lazy"
                className="h-64 w-full object-cover sm:h-72"
              />
            </div>
          )}
        </div>
      </div>
    </RevealBlock>
  );
}

// ============================================================================
// Página Principal de Landing Dinámica (`/`)
// ============================================================================

export function LandingPage() {
  const { language, tr } = useTranslation();

  const [sections, setSections] = useState<LandingSectionDto[]>(() => [...FALLBACK_LANDING_SECTIONS]);
  const [stats, setStats] = useState<PublicStatsDto | null>(null);
  const [games, setGames] = useState<PublicGameSummaryDto[]>(() => [...FALLBACK_PUBLIC_GAMES]);
  const [plans, setPlans] = useState<PublicPlanSummaryDto[]>([]);
  const [announcements, setAnnouncements] = useState<PublicAnnouncementSummaryDto[]>([]);
  const [socialLinks, setSocialLinks] = useState<SocialLinkItem[]>([]);

  useEffect(() => {
    restoreDefaultSeo(language);
  }, [language]);

  useEffect(() => {
    let cancelled = false;

    void Promise.allSettled([
      api.getPublicLanding(),
      api.getPublicStats(),
      api.getPublicGames(),
      api.getPublicPlans(),
      api.getPublicAnnouncements(3),
      api.getPublicPlatformConfig(),
    ]).then(([landingRes, statsRes, gamesRes, plansRes, announcementsRes, platformRes]) => {
      if (cancelled) return;

      if (landingRes.status === 'fulfilled' && landingRes.value.length > 0) {
        const sorted = [...landingRes.value].sort((a, b) => a.order - b.order);
        setSections(sorted);
      }
      if (statsRes.status === 'fulfilled') {
        setStats(statsRes.value);
      }
      if (gamesRes.status === 'fulfilled' && gamesRes.value.length > 0) {
        setGames(gamesRes.value);
      }
      if (plansRes.status === 'fulfilled') {
        setPlans(plansRes.value);
      }
      if (announcementsRes.status === 'fulfilled') {
        setAnnouncements(announcementsRes.value);
      }
      if (platformRes.status === 'fulfilled') {
        setSocialLinks(platformRes.value.socialLinks ?? []);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // JSON-LD dinámico de FAQPage a partir de las secciones FAQ visibles
  const visibleFaqEntries = useMemo(() => {
    const entries: Array<{ question: string; answer: string }> = [];
    for (const sec of sections) {
      if (!sec.isVisible || sec.type !== 'FAQ') continue;
      const localized = pickLocalizedContent(sec.config, language);
      for (const item of localized.faqs ?? []) {
        if (item.question.trim() && item.answer.trim()) {
          entries.push({ question: item.question.trim(), answer: item.answer.trim() });
        }
      }
    }
    return entries;
  }, [sections, language]);

  useEffect(() => {
    if (visibleFaqEntries.length === 0) {
      setJsonLd('faq-page', null);
      return;
    }

    setJsonLd('faq-page', {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: visibleFaqEntries.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });

    return () => {
      setJsonLd('faq-page', null);
    };
  }, [visibleFaqEntries]);

  const orderedVisibleSections = useMemo(
    () =>
      [...sections]
        .filter((s) => s.isVisible)
        .sort((a, b) => a.order - b.order),
    [sections],
  );

  const firstHeroId = useMemo(
    () => orderedVisibleSections.find((s) => s.type === 'HERO')?.id ?? null,
    [orderedVisibleSections],
  );

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <LandingNavbar />

      <main className="flex-1">
        {!firstHeroId && (
          <h1 className="sr-only">
            {tr(
              'TikSync — Juegos Interactivos para TikTok Live (Web y Roblox)',
              'TikSync — Interactive Games for TikTok Live (Web & Roblox)',
            )}
          </h1>
        )}

        {orderedVisibleSections.map((section) => {
          const content = pickLocalizedContent(section.config, language);

          switch (section.type) {
            case 'HERO':
              return (
                <HeroSection
                  key={section.id}
                  content={content}
                  games={games}
                  isPrimaryH1={section.id === firstHeroId}
                />
              );
            case 'COMPATIBILITY':
              return <CompatibilitySection key={section.id} content={content} />;
            case 'STATS':
              return <StatsSection key={section.id} content={content} stats={stats} />;
            case 'HOW_IT_WORKS':
              return <HowItWorksSection key={section.id} content={content} />;
            case 'GAMES_CATALOG':
              return <GamesCatalogSection key={section.id} content={content} games={games} />;
            case 'CAROUSEL':
              return (
                <CarouselSection
                  key={section.id}
                  content={content}
                  autoplayMs={section.config.autoplayMs}
                />
              );
            case 'FEATURES':
              return <FeaturesSection key={section.id} content={content} />;
            case 'PRICING':
              return <PricingSection key={section.id} content={content} plans={plans} />;
            case 'ANNOUNCEMENTS':
              return (
                <AnnouncementsSection
                  key={section.id}
                  content={content}
                  announcements={announcements}
                />
              );
            case 'FAQ':
              return <FaqSection key={section.id} content={content} />;
            case 'CTA':
              return <CtaSection key={section.id} content={content} />;
            case 'CUSTOM':
            default:
              return <CustomSection key={section.id} content={content} />;
          }
        })}
      </main>

      <LandingFooter socialLinks={socialLinks} />
    </div>
  );
}
