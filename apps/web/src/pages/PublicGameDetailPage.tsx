import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { PublicGameDetailDto, SocialLinkItem } from '@tiksync/shared';
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Flame,
  FlaskConical,
  Gamepad2,
  Globe,
  Layers,
  Loader2,
  Play,
  Shield,
  Sparkles,
} from 'lucide-react';
import { LandingFooter, LandingNavbar } from '../components/LandingLayout';
import { useTranslation } from '../i18n';
import { api } from '../lib/api';
import { applyPageSeo, restoreDefaultSeo, setJsonLd, SITE_ORIGIN } from '../lib/seo';
import { useTikSyncStore } from '../store/useTikSyncStore';

export function PublicGameDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { language, tr } = useTranslation();
  const user = useTikSyncStore((s) => s.user);

  const [game, setGame] = useState<PublicGameDetailDto | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [imageBroken, setImageBroken] = useState(false);
  const [socialLinks, setSocialLinks] = useState<SocialLinkItem[]>([]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [slug]);

  useEffect(() => {
    let cancelled = false;
    api
      .getPublicPlatformConfig()
      .then((cfg) => {
        if (!cancelled) setSocialLinks(cfg.socialLinks ?? []);
      })
      .catch(() => {
        // Ignorar fallo secundario del footer
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!slug) {
      setNotFound(true);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setNotFound(false);
    setImageBroken(false);

    api
      .getPublicGameBySlug(slug)
      .then((detail) => {
        if (!cancelled) {
          setGame(detail);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGame(null);
          setNotFound(true);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  // Metadatos SEO dinámicos + JSON-LD VideoGame
  useEffect(() => {
    if (game) {
      const canonical = `${SITE_ORIGIN}/juegos/${game.slug}`;
      const description =
        game.description?.trim() ||
        tr(
          `Juega ${game.name} en tu TikTok Live conectado en tiempo real con regalos y comentarios mediante TikSync.`,
          `Play ${game.name} on your TikTok Live connected in real time with gifts and comments powered by TikSync.`,
        );

      applyPageSeo({
        title: `${game.name} | ${tr('Juegos para TikTok Live - TikSync', 'Games for TikTok Live - TikSync')}`,
        description,
        canonical,
        ogImage: game.imageUrl || `${SITE_ORIGIN}/og-image.png`,
        robots: 'index, follow',
      });

      setJsonLd('video-game', {
        '@context': 'https://schema.org',
        '@type': 'VideoGame',
        name: game.name,
        description,
        url: canonical,
        image: game.imageUrl || `${SITE_ORIGIN}/og-image.png`,
        gamePlatform: game.platform === 'WEB' ? 'Web Browser' : 'Roblox',
        applicationCategory: 'Game',
        publisher: {
          '@type': 'Organization',
          name: 'TikSync',
          url: `${SITE_ORIGIN}/`,
        },
      });
    } else if (notFound) {
      applyPageSeo({
        title: `${tr('Juego no encontrado', 'Game not found')} | TikSync`,
        description: tr(
          'El juego que buscas no está disponible en TikSync.',
          'The game you are looking for is not available on TikSync.',
        ),
        canonical: `${SITE_ORIGIN}/`,
        robots: 'noindex, follow',
      });
      setJsonLd('video-game', null);
    }

    return () => {
      setJsonLd('video-game', null);
      restoreDefaultSeo(language);
    };
  }, [game, notFound, language, tr]);

  const groupedActions = useMemo(() => {
    if (!game) return { sabotages: [], helps: [], others: [] };
    const sabotages = game.actions.filter((a) =>
      a.category.toLowerCase().includes('sabotaj'),
    );
    const helps = game.actions.filter((a) =>
      a.category.toLowerCase().includes('ayuda'),
    );
    const others = game.actions.filter(
      (a) =>
        !a.category.toLowerCase().includes('sabotaj') &&
        !a.category.toLowerCase().includes('ayuda'),
    );
    return { sabotages, helps, others };
  }, [game]);

  const tryGameHref = user ? '/dashboard?tab=games' : '/register';

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <LandingNavbar />

      <main className="flex-1">
        {isLoading ? (
          <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-zinc-400">
            <Loader2 className="h-8 w-8 animate-spin text-fuchsia-400" />
            <p className="text-sm">{tr('Cargando ficha del juego...', 'Loading game details...')}</p>
          </div>
        ) : notFound || !game ? (
          <section className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-500">
              <Gamepad2 className="h-8 w-8" />
            </div>
            <h1 className="mt-5 text-2xl font-black text-white sm:text-3xl">
              {tr('Juego no encontrado', 'Game not found')}
            </h1>
            <p className="mt-2 text-sm text-zinc-400">
              {tr(
                'Es posible que este juego haya cambiado de nombre o ya no esté activo en el catálogo público.',
                'This game may have been renamed or is no longer active in the public catalog.',
              )}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                to="/"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-5 py-2.5 text-xs font-bold text-white transition hover:brightness-110 tiksync-on-solid"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {tr('Volver al inicio', 'Back to home')}
              </Link>
              <a
                href="/#juegos"
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-2.5 text-xs font-semibold text-zinc-200 transition hover:border-cyan-400/50"
              >
                {tr('Ver catálogo de juegos', 'Browse game catalog')}
              </a>
            </div>
          </section>
        ) : (
          <article className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
            {/* Migas de pan / Volver */}
            <nav aria-label="Breadcrumb" className="mb-6">
              <a
                href="/#juegos"
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/70 px-3.5 py-2 text-xs font-semibold text-zinc-300 transition hover:border-cyan-400/50 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-cyan-400" />
                <span>{tr('Volver al catálogo', 'Back to catalog')}</span>
              </a>
            </nav>

            {/* Encabezado del juego */}
            <section className="overflow-hidden rounded-3xl border border-zinc-800/90 bg-zinc-900/75 shadow-2xl">
              <div className="grid lg:grid-cols-12">
                {/* Portada */}
                <div className="relative h-64 w-full overflow-hidden bg-zinc-950 sm:h-80 lg:col-span-5 lg:h-full">
                  {game.imageUrl && !imageBroken ? (
                    <img
                      src={game.imageUrl}
                      alt={tr(
                        `Portada oficial de ${game.name} en TikSync`,
                        `Official cover of ${game.name} on TikSync`,
                      )}
                      className="h-full w-full object-cover"
                      onError={() => setImageBroken(true)}
                    />
                  ) : (
                    <div
                      className={`flex h-full w-full flex-col items-center justify-center gap-3 ${
                        game.platform === 'WEB'
                          ? 'bg-gradient-to-br from-emerald-500/20 via-cyan-500/15 to-zinc-950'
                          : 'bg-gradient-to-br from-violet-500/25 via-fuchsia-500/15 to-zinc-950'
                      }`}
                    >
                      {game.platform === 'WEB' ? (
                        <Globe className="h-14 w-14 text-emerald-300/80" />
                      ) : (
                        <Gamepad2 className="h-14 w-14 text-violet-300/80" />
                      )}
                      <span className="font-mono text-xs font-bold text-zinc-400 uppercase">
                        {game.slug}
                      </span>
                    </div>
                  )}
                </div>

                {/* Detalles + CTA */}
                <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {game.platform === 'WEB' ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-3 py-1 text-[11px] font-extrabold tracking-wide text-emerald-300 uppercase">
                          <Globe className="h-3 w-3" />
                          {tr('Juego Web Instantáneo', 'Instant Web Game')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/50 bg-violet-500/15 px-3 py-1 text-[11px] font-extrabold tracking-wide text-violet-300 uppercase">
                          <Box className="h-3 w-3" />
                          ROBLOX
                        </span>
                      )}
                      {game.isBeta && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/60 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold tracking-wide text-amber-300 uppercase">
                          <FlaskConical className="h-3 w-3" />
                          BETA
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1 text-[11px] font-semibold text-zinc-300">
                        <Layers className="h-3 w-3 text-fuchsia-400" />
                        {tr(`${game.actions.length} acciones interactivas`, `${game.actions.length} interactive actions`)}
                      </span>
                    </div>

                    <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
                      {game.name}
                    </h1>

                    <p className="text-sm leading-relaxed text-zinc-300 sm:text-base">
                      {game.description ||
                        tr(
                          'Experiencia interactiva conectada a regalos, likes y comentarios de TikTok Live en tiempo real.',
                          'Interactive experience connected to TikTok Live gifts, likes, and comments in real time.',
                        )}
                    </p>

                    <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/70 p-4 text-xs leading-relaxed text-zinc-400">
                      {game.platform === 'WEB'
                        ? tr(
                            'Este juego funciona directamente en el navegador sin descargar ni instalar programas. Captúralo en OBS Studio o TikTok LIVE Studio y mapea tus regalos desde el panel de TikSync.',
                            'This game runs directly in your browser with zero downloads or installers. Capture it in OBS Studio or TikTok LIVE Studio and map your gifts in the TikSync dashboard.',
                          )
                        : tr(
                            'Esta experiencia de Roblox se sincroniza en tiempo real con tu directo de TikTok Live. Vincula tu usuario de Roblox en TikSync y asigna cada regalo a poderes y sabotajes.',
                            'This Roblox experience syncs in real time with your TikTok Live stream. Link your Roblox username in TikSync and assign every gift to powers and sabotages.',
                          )}
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-zinc-800/80 pt-5">
                    <Link
                      to={tryGameHref}
                      className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-6 py-3.5 text-sm font-bold text-white shadow-xl shadow-fuchsia-950/30 transition hover:brightness-110 tiksync-on-solid"
                    >
                      <Play className="h-4 w-4" />
                      <span>{tr('Probar este juego', 'Try this game')}</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    {!user && (
                      <Link
                        to="/login"
                        className="inline-flex items-center gap-2 rounded-2xl border border-zinc-700 bg-zinc-950 px-5 py-3.5 text-sm font-semibold text-zinc-200 transition hover:border-cyan-400/60"
                      >
                        {tr('Ya tengo cuenta', 'I already have an account')}
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Catálogo de Acciones del Juego */}
            <section className="mt-10 space-y-6">
              <div>
                <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                  {tr('Acciones interactivas disponibles', 'Available interactive actions')}
                </h2>
                <p className="mt-1 text-sm text-zinc-400">
                  {tr(
                    'Puedes asignar cualquiera de estas acciones a regalos de TikTok Live, metas de likes, compartidos o comandos del chat.',
                    'You can map any of these actions to TikTok Live gifts, like milestones, shares, or chat commands.',
                  )}
                </p>
              </div>

              {game.actions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-8 text-center text-sm text-zinc-400">
                  {tr(
                    'Este juego aún no tiene acciones públicas detalladas.',
                    'This game has no public actions listed yet.',
                  )}
                </div>
              ) : (
                <div className="grid gap-6 lg:grid-cols-2">
                  {/* Sabotajes / Bando 1 */}
                  {groupedActions.sabotages.length > 0 && (
                    <div className="rounded-2xl border border-rose-500/25 bg-zinc-900/60 p-5 sm:p-6">
                      <div className="flex items-center gap-2 border-b border-zinc-800/80 pb-3">
                        <Flame className="h-5 w-5 text-rose-400" />
                        <h3 className="text-base font-extrabold text-white">
                          {tr('Sabotajes / Bando 1', 'Sabotages / Side 1')}
                        </h3>
                        <span className="ml-auto rounded-full bg-rose-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-rose-300">
                          {groupedActions.sabotages.length}
                        </span>
                      </div>
                      <ul className="mt-4 space-y-3">
                        {groupedActions.sabotages.map((action) => (
                          <li
                            key={action.id}
                            className="rounded-xl border border-zinc-800/80 bg-zinc-950/75 p-3.5"
                          >
                            <p className="text-sm font-bold text-white">{action.displayName}</p>
                            {action.description && (
                              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                                {action.description}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Ayudas / Bando 2 */}
                  {groupedActions.helps.length > 0 && (
                    <div className="rounded-2xl border border-emerald-500/25 bg-zinc-900/60 p-5 sm:p-6">
                      <div className="flex items-center gap-2 border-b border-zinc-800/80 pb-3">
                        <Shield className="h-5 w-5 text-emerald-400" />
                        <h3 className="text-base font-extrabold text-white">
                          {tr('Ayudas / Bando 2', 'Boosts / Side 2')}
                        </h3>
                        <span className="ml-auto rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                          {groupedActions.helps.length}
                        </span>
                      </div>
                      <ul className="mt-4 space-y-3">
                        {groupedActions.helps.map((action) => (
                          <li
                            key={action.id}
                            className="rounded-xl border border-zinc-800/80 bg-zinc-950/75 p-3.5"
                          >
                            <p className="text-sm font-bold text-white">{action.displayName}</p>
                            {action.description && (
                              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                                {action.description}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Otras acciones */}
                  {groupedActions.others.length > 0 && (
                    <div className="rounded-2xl border border-cyan-500/25 bg-zinc-900/60 p-5 sm:p-6 lg:col-span-2">
                      <div className="flex items-center gap-2 border-b border-zinc-800/80 pb-3">
                        <Sparkles className="h-5 w-5 text-cyan-400" />
                        <h3 className="text-base font-extrabold text-white">
                          {tr('Acciones Generales', 'General Actions')}
                        </h3>
                        <span className="ml-auto rounded-full bg-cyan-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-cyan-300">
                          {groupedActions.others.length}
                        </span>
                      </div>
                      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                        {groupedActions.others.map((action) => (
                          <li
                            key={action.id}
                            className="rounded-xl border border-zinc-800/80 bg-zinc-950/75 p-3.5"
                          >
                            <p className="text-sm font-bold text-white">{action.displayName}</p>
                            {action.description && (
                              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                                {action.description}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </section>
          </article>
        )}
      </main>

      <LandingFooter socialLinks={socialLinks} />
    </div>
  );
}
