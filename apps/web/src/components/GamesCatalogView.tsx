import { useState } from 'react';
import {
  CheckCircle2,
  Crown,
  ExternalLink,
  FlaskConical,
  Gamepad2,
  Globe,
  Layers,
  Lock,
  MessageSquareWarning,
  Play,
  Sliders,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { buildWebGameLaunchUrl } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { GameFeedbackModal, type FeedbackTargetGame } from './GameFeedbackModal';
import { TutorialButton } from './TutorialButton';

interface GamesCatalogViewProps {
  onOpenLive?: () => void;
  onOpenConfigurator?: () => void;
  onSubscribe?: () => void;
}

/**
 * Vista "Juegos Disponibles" (sección `games` del menú granular):
 * Conserva el diseño neon original y añade portada `imageUrl` con fallback,
 * badge `BETA`, etiqueta de planes incluidos y control de acceso por suscripción.
 */
export function GamesCatalogView({
  onOpenLive,
  onOpenConfigurator,
  onSubscribe,
}: GamesCatalogViewProps) {
  const { t, tr } = useTranslation();
  const games = useTikSyncStore((s) => s.games);
  const token = useTikSyncStore((s) => s.token);
  const selectedGameId = useTikSyncStore((s) => s.selectedGameId);
  const selectGame = useTikSyncStore((s) => s.selectGame);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [feedbackGame, setFeedbackGame] = useState<FeedbackTargetGame | null>(null);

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
    const launchUrl = buildWebGameLaunchUrl(playUrl, gameId, token);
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
          <p className="mt-1 text-sm text-zinc-400">
            {t('games.subtitle')}
          </p>
        </div>

        <TutorialButton section="games" />
      </div>

      {games.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
          <Gamepad2 className="mx-auto h-10 w-10 text-zinc-600" />
          <p className="mt-3 text-sm text-zinc-400">
            {t('games.empty')}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {games.map((game) => {
            const isSelected = game.id === selectedGameId && game.hasAccess;
            const showCoverImage = Boolean(game.imageUrl) && !brokenImages[game.id];

            const handleOpenWebGame = (gameId: string, gameName: string, playUrl: string): void => {
    const launchUrl = buildWebGameLaunchUrl(playUrl, gameId, token);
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
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500/20 to-cyan-500/20 text-cyan-300">
                          <Gamepad2 className="h-6 w-6" />
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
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
                        {(game.isWebGame || Boolean(game.playUrl)) && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300 uppercase">
                            <Globe className="h-2.5 w-2.5" />
                            WEB
                          </span>
                        )}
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

                {/* Botones de acción según acceso de suscripción */}
                <div className="p-5 pt-0">
                  <div className="mt-5 flex flex-wrap gap-2 border-t border-zinc-800/80 pt-4">
                    {game.hasAccess ? (
                      <>
                        {game.playUrl && (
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
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110"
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
                        {game.robloxUrl && (
                          <a
                            href={game.robloxUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={tr('Abrir este juego en Roblox', 'Open this game on Roblox')}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-200 transition hover:border-cyan-400/60 hover:bg-cyan-500/20 hover:text-white"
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
