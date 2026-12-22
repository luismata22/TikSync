import { useMemo, useState } from 'react';
import type { GamePlatform } from '@tiksync/shared';
import {
  Box,
  CheckCircle2,
  Crown,
  ExternalLink,
  FlaskConical,
  Gamepad2,
  Globe,
  Layers,
  LayoutGrid,
  List,
  Lock,
  MessageSquareWarning,
  Play,
  Sliders,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { buildWebGameLaunchUrl, type StreamerGameSummary } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { GameFeedbackModal, type FeedbackTargetGame } from './GameFeedbackModal';
import { TutorialButton } from './TutorialButton';

interface GamesCatalogViewProps {
  onOpenLive?: () => void;
  onOpenConfigurator?: () => void;
  onSubscribe?: () => void;
}

type PlatformFilterTab = 'ALL' | GamePlatform;
type GamesViewMode = 'grid' | 'list';

const GAMES_VIEW_MODE_STORAGE_KEY = 'tiksync_games_view_mode';

function readStoredViewMode(): GamesViewMode {
  try {
    const stored = window.localStorage.getItem(GAMES_VIEW_MODE_STORAGE_KEY);
    return stored === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function resolveGamePlatform(game: StreamerGameSummary): GamePlatform {
  if (game.platform === 'WEB' || game.platform === 'ROBLOX') {
    return game.platform;
  }
  return game.isWebGame || Boolean(game.playUrl) ? 'WEB' : 'ROBLOX';
}

/**
 * Vista "Juegos Disponibles" (sección `games` del menú granular):
 * Pestañas de filtro por plataforma (`Todos`, `Juegos Web`, `Juegos Roblox`),
 * badge discreto por tarjeta (`WEB` / `ROBLOX`) y botones condicionales según plataforma y suscripción.
 */
export function GamesCatalogView({
  onOpenLive,
  onOpenConfigurator,
  onSubscribe,
}: GamesCatalogViewProps) {
  const { t, tr } = useTranslation();
  const user = useTikSyncStore((s) => s.user);
  const games = useTikSyncStore((s) => s.games);
  const token = useTikSyncStore((s) => s.token);
  const selectedGameId = useTikSyncStore((s) => s.selectedGameId);
  const selectGame = useTikSyncStore((s) => s.selectGame);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [activeTab, setActiveTab] = useState<PlatformFilterTab>('ALL');
  const [viewMode, setViewMode] = useState<GamesViewMode>(() => readStoredViewMode());
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [feedbackGame, setFeedbackGame] = useState<FeedbackTargetGame | null>(null);

  const handleChangeViewMode = (mode: GamesViewMode): void => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(GAMES_VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignorar si localStorage no está disponible
    }
  };

  const webGamesCount = useMemo(
    () => games.filter((g) => resolveGamePlatform(g) === 'WEB').length,
    [games],
  );
  const robloxGamesCount = useMemo(
    () => games.filter((g) => resolveGamePlatform(g) === 'ROBLOX').length,
    [games],
  );

  const filteredGames = useMemo(() => {
    if (activeTab === 'ALL') return games;
    return games.filter((g) => resolveGamePlatform(g) === activeTab);
  }, [games, activeTab]);

  const handleSelectAndGo = async (
    gameId: string,
    gameName: string,
    next?: () => void,
  ): Promise<void> => {
    await selectGame(gameId, true);
    pushToast(
      'success',
      tr(`Juego activo seleccionado: ${gameName}`, `Active game selected: ${gameName}`),
    );
    next?.();
  };

  const handleOpenWebGame = (gameId: string, gameName: string, playUrl: string): void => {
    const streamerHandle = user?.tiktokUsername ?? user?.username ?? null;
    const launchUrl = buildWebGameLaunchUrl(playUrl, gameId, token, streamerHandle);
    // Abrir sincrónicamente en el evento de clic para evitar bloqueo de popups del navegador
    window.open(launchUrl, '_blank', 'noopener');
    void selectGame(gameId, true);
    pushToast(
      'success',
      tr(
        `Abriendo "${gameName}" sincronizado con tu sesión...`,
        `Opening "${gameName}" synced with your session...`,
      ),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">{t('games.title')}</h2>
          <p className="mt-1 text-sm text-zinc-400">{t('games.subtitle')}</p>
        </div>

        <TutorialButton section="games" />
      </div>

      {/* Barra de Tabs / Pestañas de Filtro por Plataforma + Selector de Vista (Cards / Lista) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={tr('Filtrar juegos por plataforma', 'Filter games by platform')}
          className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ALL'}
            onClick={() => setActiveTab('ALL')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'ALL'
                ? 'bg-gradient-to-r from-cyan-500/25 via-violet-500/25 to-fuchsia-500/25 text-white shadow-sm ring-1 ring-cyan-400/40'
                : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5 text-cyan-400" />
            <span>{t('games.tabAll')}</span>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                activeTab === 'ALL'
                  ? 'bg-cyan-400/20 text-cyan-200'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {games.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'WEB'}
            onClick={() => setActiveTab('WEB')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'WEB'
                ? 'bg-emerald-500/20 text-emerald-100 shadow-sm ring-1 ring-emerald-400/50'
                : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200'
            }`}
          >
            <Globe className="h-3.5 w-3.5 text-emerald-400" />
            <span>{t('games.tabWeb')}</span>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                activeTab === 'WEB'
                  ? 'bg-emerald-400/20 text-emerald-200'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {webGamesCount}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ROBLOX'}
            onClick={() => setActiveTab('ROBLOX')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'ROBLOX'
                ? 'bg-violet-500/20 text-violet-100 shadow-sm ring-1 ring-violet-400/50'
                : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200'
            }`}
          >
            <Box className="h-3.5 w-3.5 text-violet-400" />
            <span>{t('games.tabRoblox')}</span>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                activeTab === 'ROBLOX'
                  ? 'bg-violet-400/20 text-violet-200'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {robloxGamesCount}
            </span>
          </button>
        </div>

        {/* Selector de vista: Cards (Cuadrícula) vs Lista compacta */}
        <div
          role="group"
          aria-label={tr('Cambiar vista del catálogo', 'Change catalog view mode')}
          className="inline-flex items-center gap-1 rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-1.5"
        >
          <button
            type="button"
            onClick={() => handleChangeViewMode('grid')}
            aria-pressed={viewMode === 'grid'}
            title={tr('Vista de tarjetas (cuadrícula)', 'Card grid view')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              viewMode === 'grid'
                ? 'bg-gradient-to-r from-cyan-500 to-fuchsia-600 text-white shadow-sm tiksync-on-solid'
                : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{tr('Tarjetas', 'Cards')}</span>
          </button>
          <button
            type="button"
            onClick={() => handleChangeViewMode('list')}
            aria-pressed={viewMode === 'list'}
            title={tr('Vista de lista compacta', 'Compact list view')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              viewMode === 'list'
                ? 'bg-gradient-to-r from-cyan-500 to-fuchsia-600 text-white shadow-sm tiksync-on-solid'
                : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{tr('Lista', 'List')}</span>
          </button>
        </div>
      </div>

      {filteredGames.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
          {activeTab === 'WEB' ? (
            <Globe className="mx-auto h-10 w-10 text-zinc-600" />
          ) : (
            <Gamepad2 className="mx-auto h-10 w-10 text-zinc-600" />
          )}
          <p className="mt-3 text-sm text-zinc-400">
            {games.length === 0 ? t('games.empty') : t('games.emptyTab')}
          </p>
        </div>
      ) : viewMode === 'list' ? (
        <div className="space-y-3">
          {filteredGames.map((game) => {
            const platform = resolveGamePlatform(game);
            const isWebGame = platform === 'WEB';
            const isSelected = game.id === selectedGameId && game.hasAccess;
            const showCoverImage = Boolean(game.imageUrl) && !brokenImages[game.id];

            return (
              <div
                key={game.id}
                className={`flex flex-col gap-4 overflow-hidden rounded-2xl border p-4 transition lg:flex-row lg:items-center lg:justify-between ${
                  isSelected
                    ? 'border-cyan-400/50 bg-gradient-to-r from-cyan-500/10 via-zinc-900/85 to-zinc-900/90 shadow-lg shadow-cyan-950/20'
                    : game.hasAccess
                      ? 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-700'
                      : 'border-zinc-800/90 bg-zinc-900/50 hover:border-fuchsia-500/40'
                }`}
              >
                {/* Bloque Izquierdo: Miniatura + Información */}
                <div className="flex min-w-0 flex-1 items-start gap-3.5 sm:items-center">
                  <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl border border-zinc-800/90 bg-zinc-950 sm:h-20 sm:w-28">
                    {showCoverImage && game.imageUrl ? (
                      <img
                        src={game.imageUrl}
                        alt={tr(`Portada de ${game.name}`, `${game.name} cover`)}
                        loading="lazy"
                        className="h-full w-full object-cover"
                        onError={() =>
                          setBrokenImages((prev) => ({ ...prev, [game.id]: true }))
                        }
                      />
                    ) : (
                      <div
                        className={`flex h-full w-full items-center justify-center ${
                          isWebGame
                            ? 'bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 text-emerald-300'
                            : 'bg-gradient-to-br from-fuchsia-500/20 to-violet-500/20 text-violet-300'
                        }`}
                      >
                        {isWebGame ? (
                          <Globe className="h-6 w-6" />
                        ) : (
                          <Gamepad2 className="h-6 w-6" />
                        )}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-sm font-bold text-white sm:text-base">
                        {game.name}
                      </h3>
                      {isWebGame ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-emerald-300 uppercase">
                          <Globe className="h-2.5 w-2.5" />
                          WEB
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/40 bg-violet-500/15 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-violet-300 uppercase">
                          <Box className="h-2.5 w-2.5" />
                          ROBLOX
                        </span>
                      )}
                      {game.isBeta && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-amber-300 uppercase">
                          <FlaskConical className="h-2.5 w-2.5" />
                          {t('common.beta')}
                        </span>
                      )}
                      {isSelected && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-200 uppercase">
                          <CheckCircle2 className="h-2.5 w-2.5" />
                          {tr('Seleccionado', 'Selected')}
                        </span>
                      )}
                    </div>

                    <p className="line-clamp-2 text-xs leading-relaxed text-zinc-400">
                      {game.description ||
                        tr(
                          'Experiencia interactiva conectada a TikSync.',
                          'Interactive experience powered by TikSync.',
                        )}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                      {game.includedInPlans.length > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/10 px-2 py-0.5 font-medium text-fuchsia-200">
                          <Crown className="h-3 w-3 shrink-0 text-amber-300" />
                          <span className="truncate">
                            {t('games.includedIn')}{' '}
                            {game.includedInPlans.map((p) => p.name).join(' · ')}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-zinc-400">
                          <Lock className="h-3 w-3 text-zinc-500" />
                          {tr('Sin plan asignado aún', 'No plan assigned yet')}
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-zinc-300">
                        <Layers className="h-3 w-3 text-fuchsia-400" />
                        {t('games.actionsCount', { count: game._count.actions })}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-zinc-300">
                        <Sliders className="h-3 w-3 text-cyan-400" />
                        {tr(
                          `${game._count.mappings} reglas tuyas`,
                          `${game._count.mappings} your rules`,
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Bloque Derecho: Botones de acción (mismos que en Cards) */}
                <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800/70 pt-3 lg:shrink-0 lg:justify-end lg:border-t-0 lg:pt-0">
                  {game.hasAccess ? (
                    <>
                      {isWebGame && game.playUrl && (
                        <button
                          type="button"
                          onClick={() => handleOpenWebGame(game.id, game.name, game.playUrl!)}
                          title={tr(
                            'Abrir este juego web en una pestaña nueva con tu sesión sincronizada',
                            'Open this web game in a new tab synced with your session',
                          )}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-3 py-2 text-xs font-bold text-zinc-950 shadow-md shadow-emerald-950/30 transition hover:brightness-110"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {t('games.playWebGame')}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleSelectAndGo(game.id, game.name, onOpenLive)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                          isWebGame && game.playUrl
                            ? 'border border-cyan-500/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25 hover:text-white'
                            : 'bg-gradient-to-r from-cyan-500 to-violet-600 text-white hover:brightness-110 tiksync-on-solid'
                        }`}
                      >
                        <Play className="h-3.5 w-3.5" />
                        {tr('Usar en Vivo', 'Use Live')}
                      </button>

                      {onOpenConfigurator && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleSelectAndGo(game.id, game.name, onOpenConfigurator)
                          }
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-fuchsia-500/50 hover:text-white"
                        >
                          <Sliders className="h-3.5 w-3.5" />
                          {tr('Reglas', 'Rules')}
                        </button>
                      )}

                      {!isWebGame && game.robloxUrl && (
                        <a
                          href={game.robloxUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={tr('Abrir este juego en Roblox', 'Open this game on Roblox')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/10 px-3 py-2 text-xs font-medium text-violet-200 transition hover:border-violet-400/60 hover:bg-violet-500/20 hover:text-white"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {t('games.openInRoblox')}
                        </a>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (onSubscribe) {
                          onSubscribe();
                        } else {
                          pushToast(
                            'warning',
                            tr(
                              'Necesitas una suscripción activa para desbloquear este juego.',
                              'You need an active subscription to unlock this game.',
                            ),
                          );
                        }
                      }}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-amber-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-fuchsia-950/40 transition hover:brightness-110 tiksync-on-solid"
                    >
                      <Crown className="h-3.5 w-3.5" />
                      {tr('Suscribirme', 'Subscribe')}
                    </button>
                  )}

                  {game.hasAccess && (
                    <button
                      type="button"
                      onClick={() =>
                        setFeedbackGame({
                          id: game.id,
                          name: game.name,
                          slug: game.slug,
                          isBeta: game.isBeta,
                        })
                      }
                      title={tr(
                        'Reportar un error o sugerir una mejora para este juego',
                        'Report a bug or suggest an improvement for this game',
                      )}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/90 px-3 py-2 text-xs font-medium text-zinc-400 transition hover:border-amber-500/40 hover:bg-amber-500/10 hover:text-amber-200"
                    >
                      <MessageSquareWarning className="h-3.5 w-3.5" />
                      <span className="hidden xl:inline">{t('games.reportOrSuggest')}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredGames.map((game) => {
            const platform = resolveGamePlatform(game);
            const isWebGame = platform === 'WEB';
            const isSelected = game.id === selectedGameId && game.hasAccess;
            const showCoverImage = Boolean(game.imageUrl) && !brokenImages[game.id];

            return (
              <div
                key={game.id}
                className={`flex flex-col justify-between overflow-hidden rounded-2xl border transition ${
                  isSelected
                    ? 'border-cyan-400/50 bg-gradient-to-b from-cyan-500/10 via-zinc-900/80 to-zinc-900/90 shadow-lg shadow-cyan-950/25'
                    : game.hasAccess
                      ? 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-700'
                      : 'border-zinc-800/90 bg-zinc-900/50 hover:border-fuchsia-500/40'
                }`}
              >
                <div>
                  {/* Banner / Portada superior opcional */}
                  {showCoverImage && game.imageUrl && (
                    <div className="relative h-36 w-full overflow-hidden border-b border-zinc-800/80 bg-zinc-950">
                      <img
                        src={game.imageUrl}
                        alt={tr(`Portada de ${game.name}`, `${game.name} cover`)}
                        className="h-full w-full object-cover"
                        onError={() =>
                          setBrokenImages((prev) => ({ ...prev, [game.id]: true }))
                        }
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                      <div className="absolute top-3 left-3">
                        {isWebGame ? (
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
                      </div>
                      <div className="absolute top-3 right-3 flex items-center gap-1.5">
                        {game.isBeta && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/70 bg-amber-600/90 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white uppercase backdrop-blur-sm tiksync-on-solid">
                            <FlaskConical className="h-3 w-3" />
                            {t('common.beta')}
                          </span>
                        )}
                        {isSelected && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/70 bg-cyan-600/90 px-2.5 py-0.5 text-[10px] font-bold text-white uppercase backdrop-blur-sm tiksync-on-solid">
                            <CheckCircle2 className="h-3 w-3" /> {tr('Seleccionado', 'Selected')}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-3 p-5 pb-0">
                    {/* Cabecera con ícono fallback cuando no hay portada */}
                    {!showCoverImage && (
                      <div className="flex items-start justify-between gap-3">
                        <div
                          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                            isWebGame
                              ? 'bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 text-emerald-300'
                              : 'bg-gradient-to-br from-fuchsia-500/20 to-violet-500/20 text-violet-300'
                          }`}
                        >
                          {isWebGame ? (
                            <Globe className="h-6 w-6" />
                          ) : (
                            <Gamepad2 className="h-6 w-6" />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {isWebGame ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide text-emerald-300 uppercase">
                              <Globe className="h-2.5 w-2.5" />
                              WEB
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/40 bg-violet-500/15 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide text-violet-300 uppercase">
                              <Box className="h-2.5 w-2.5" />
                              ROBLOX
                            </span>
                          )}
                          {game.isBeta && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide text-amber-300 uppercase">
                              <FlaskConical className="h-3 w-3" />
                              {t('common.beta')}
                            </span>
                          )}
                          {isSelected && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-bold text-cyan-200 uppercase">
                              <CheckCircle2 className="h-3 w-3" /> {tr('Seleccionado', 'Selected')}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-white">{game.name}</h3>
                      </div>
                      <p className="font-mono text-[11px] text-zinc-500">{game.slug}</p>
                      <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                        {game.description ||
                          tr(
                            'Experiencia interactiva conectada a TikSync.',
                            'Interactive experience powered by TikSync.',
                          )}
                      </p>
                    </div>

                    {/* Etiqueta del Plan(es) que activan este juego */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {game.includedInPlans.length > 0 ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/10 px-2.5 py-1 text-[11px] font-medium text-fuchsia-200">
                          <Crown className="h-3 w-3 shrink-0 text-amber-300" />
                          {t('games.includedIn')}{' '}
                          {game.includedInPlans.map((p) => p.name).join(' · ')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-400">
                          <Lock className="h-3 w-3 text-zinc-500" />
                          {tr('Sin plan asignado aún', 'No plan assigned yet')}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                      <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-zinc-300">
                        <Layers className="h-3 w-3 text-fuchsia-400" />
                        {t('games.actionsCount', { count: game._count.actions })}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-zinc-300">
                        <Sliders className="h-3 w-3 text-cyan-400" />
                        {tr(
                          `${game._count.mappings} reglas tuyas`,
                          `${game._count.mappings} your rules`,
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Botones de acción condicionales por plataforma y suscripción */}
                <div className="p-5 pt-0">
                  <div className="mt-5 flex flex-wrap gap-2 border-t border-zinc-800/80 pt-4">
                    {game.hasAccess ? (
                      <>
                        {isWebGame && game.playUrl && (
                          <button
                            type="button"
                            onClick={() => handleOpenWebGame(game.id, game.name, game.playUrl!)}
                            title={tr(
                              'Abrir este juego web en una pestaña nueva con tu sesión sincronizada',
                              'Open this web game in a new tab synced with your session',
                            )}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-3 py-2 text-xs font-bold text-zinc-950 shadow-md shadow-emerald-950/30 transition hover:brightness-110"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {t('games.playWebGame')}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleSelectAndGo(game.id, game.name, onOpenLive)}
                          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                            isWebGame && game.playUrl
                              ? 'border border-cyan-500/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25 hover:text-white'
                              : 'bg-gradient-to-r from-cyan-500 to-violet-600 text-white hover:brightness-110'
                          }`}
                        >
                          <Play className="h-3.5 w-3.5" />
                          {tr('Usar en Vivo', 'Use Live')}
                        </button>

                        {onOpenConfigurator && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleSelectAndGo(game.id, game.name, onOpenConfigurator)
                            }
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-fuchsia-500/50 hover:text-white"
                          >
                            <Sliders className="h-3.5 w-3.5" />
                            {tr('Reglas', 'Rules')}
                          </button>
                        )}

                        {!isWebGame && game.robloxUrl && (
                          <a
                            href={game.robloxUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={tr('Abrir este juego en Roblox', 'Open this game on Roblox')}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/10 px-3 py-2 text-xs font-medium text-violet-200 transition hover:border-violet-400/60 hover:bg-violet-500/20 hover:text-white"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {t('games.openInRoblox')}
                          </a>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (onSubscribe) {
                            onSubscribe();
                          } else {
                            pushToast(
                              'warning',
                              tr(
                                'Necesitas una suscripción activa para desbloquear este juego.',
                                'You need an active subscription to unlock this game.',
                              ),
                            );
                          }
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-amber-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-fuchsia-950/40 transition hover:brightness-110"
                      >
                        <Crown className="h-3.5 w-3.5" />
                        {tr('Suscribirme', 'Subscribe')}
                      </button>
                    )}

                    {/* Botón de Reportar Error / Sugerir Mejora: solo visible si tiene suscripción activa con acceso al juego (o ADMIN) */}
                    {game.hasAccess && (
                      <button
                        type="button"
                        onClick={() =>
                          setFeedbackGame({
                            id: game.id,
                            name: game.name,
                            slug: game.slug,
                            isBeta: game.isBeta,
                          })
                        }
                        title={tr(
                          'Reportar un error o sugerir una mejora para este juego',
                          'Report a bug or suggest an improvement for this game',
                        )}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/90 px-3 py-2 text-xs font-medium text-zinc-400 transition hover:border-amber-500/40 hover:bg-amber-500/10 hover:text-amber-200"
                      >
                        <MessageSquareWarning className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{t('games.reportOrSuggest')}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <GameFeedbackModal
        open={Boolean(feedbackGame)}
        game={feedbackGame}
        onClose={() => setFeedbackGame(null)}
      />
    </div>
  );
}
