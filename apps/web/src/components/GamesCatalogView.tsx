import { CheckCircle2, Gamepad2, Layers, Play, Sliders } from 'lucide-react';
import { useTikSyncStore } from '../store/useTikSyncStore';

interface GamesCatalogViewProps {
  onOpenLive?: () => void;
  onOpenConfigurator?: () => void;
}

/**
 * Vista "Juegos Disponibles" (sección `games` del menú granular):
 * Permite al streamer explorar los juegos activos y seleccionarlos rápidamente.
 */
export function GamesCatalogView({ onOpenLive, onOpenConfigurator }: GamesCatalogViewProps) {
  const games = useTikSyncStore((s) => s.games);
  const selectedGameId = useTikSyncStore((s) => s.selectedGameId);
  const selectGame = useTikSyncStore((s) => s.selectGame);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const handleSelectAndGo = async (
    gameId: string,
    gameName: string,
    next?: () => void,
  ): Promise<void> => {
    await selectGame(gameId, true);
    pushToast('success', `Juego activo seleccionado: ${gameName}`);
    next?.();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">Juegos Disponibles</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Elige el juego interactivo de Roblox con el que conectarás tu transmisión de TikTok Live.
        </p>
      </div>

      {games.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
          <Gamepad2 className="mx-auto h-10 w-10 text-zinc-600" />
          <p className="mt-3 text-sm text-zinc-400">
            No hay juegos activos publicados en este momento. Consulta con un administrador.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {games.map((game) => {
            const isSelected = game.id === selectedGameId;
            return (
              <div
                key={game.id}
                className={`flex flex-col justify-between rounded-2xl border p-5 transition ${
                  isSelected
                    ? 'border-cyan-400/50 bg-gradient-to-b from-cyan-500/10 via-zinc-900/80 to-zinc-900/90 shadow-lg shadow-cyan-950/25'
                    : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-700'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500/20 to-cyan-500/20 text-cyan-300">
                      <Gamepad2 className="h-6 w-6" />
                    </div>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-bold text-cyan-200 uppercase">
                        <CheckCircle2 className="h-3 w-3" /> Seleccionado
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-white">{game.name}</h3>
                    <p className="font-mono text-[11px] text-zinc-500">{game.slug}</p>
                    <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                      {game.description || 'Experiencia interactiva conectada a TikSync.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                    <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-zinc-300">
                      <Layers className="h-3 w-3 text-fuchsia-400" />
                      {game._count.actions} acciones
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-zinc-300">
                      <Sliders className="h-3 w-3 text-cyan-400" />
                      {game._count.mappings} reglas tuyas
                    </span>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap gap-2 border-t border-zinc-800/80 pt-4">
                  <button
                    type="button"
                    onClick={() => void handleSelectAndGo(game.id, game.name, onOpenLive)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Usar en Vivo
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
                      Reglas
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
