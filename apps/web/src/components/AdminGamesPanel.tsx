import { useEffect, useState, type FormEvent } from 'react';
import { parseActionParamsJson, type DeliveryMode, type GameAction } from '@tiksync/shared';
import {
  Check,
  Code2,
  Copy,
  Edit3,
  ExternalLink,
  Flame,
  FlaskConical,
  Gamepad2,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { api, type AdminGameDetail, type AdminGameSummary } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { ConfirmModal } from './ConfirmModal';
import { ParamEditor } from './ParamEditor';

interface GameFormState {
  id: string | null;
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  isBeta: boolean;
  robloxPlaceId: string;
  robloxUniverseId: string;
  robloxUrl: string;
  deliveryMode: DeliveryMode;
  isActive: boolean;
}

interface ActionFormState {
  id: string | null;
  actionKey: string;
  displayName: string;
  description: string;
  category: string;
  defaultParamsJson: string;
}

const EMPTY_GAME_FORM: GameFormState = {
  id: null,
  name: '',
  slug: '',
  description: '',
  imageUrl: '',
  isBeta: false,
  robloxPlaceId: '',
  robloxUniverseId: '',
  robloxUrl: '',
  deliveryMode: 'POLLING',
  isActive: true,
};

const EMPTY_ACTION_FORM: ActionFormState = {
  id: null,
  actionKey: '',
  displayName: '',
  description: '',
  category: 'Sabotaje',
  defaultParamsJson: '{}',
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function AdminGamesPanel() {
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [games, setGames] = useState<AdminGameSummary[]>([]);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<AdminGameDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [snippetModal, setSnippetModal] = useState<{ title: string; code: string } | null>(null);

  const [gameModalOpen, setGameModalOpen] = useState(false);
  const [gameForm, setGameForm] = useState<GameFormState>(EMPTY_GAME_FORM);
  const [isSavingGame, setIsSavingGame] = useState(false);

  const [actionModalOpen, setActionModalOpen] = useState(false);
  const [actionForm, setActionForm] = useState<ActionFormState>(EMPTY_ACTION_FORM);
  const [isSavingAction, setIsSavingAction] = useState(false);

  const [pendingConfirm, setPendingConfirm] = useState<
    | { kind: 'regenerate-key'; game: AdminGameDetail }
    | { kind: 'delete-game'; game: AdminGameDetail }
    | { kind: 'delete-action'; action: GameAction }
    | null
  >(null);
  const [isConfirming, setIsConfirming] = useState(false);

  const loadGames = async (preferredId?: string | null): Promise<void> => {
    setIsLoading(true);
    try {
      const list = await api.adminGetGames();
      setGames(list);

      const targetId =
        preferredId && list.some((g) => g.id === preferredId)
          ? preferredId
          : selectedGameId && list.some((g) => g.id === selectedGameId)
            ? selectedGameId
            : (list[0]?.id ?? null);

      setSelectedGameId(targetId);
      if (targetId) {
        const detail = await api.adminGetGame(targetId);
        setSelectedDetail(detail);
      } else {
        setSelectedDetail(null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudieron cargar los juegos.';
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadGames();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectGame = async (gameId: string): Promise<void> => {
    setSelectedGameId(gameId);
    try {
      const detail = await api.adminGetGame(gameId);
      setSelectedDetail(detail);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error cargando el juego.';
      pushToast('error', msg);
    }
  };

  const handleCopyText = async (key: string, text: string, label: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      pushToast('success', `${label} copiado al portapapeles.`);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      pushToast('error', 'No se pudo copiar al portapapeles.');
    }
  };

  const handleToggleGameActive = async (game: AdminGameSummary): Promise<void> => {
    try {
      await api.adminUpdateGame(game.id, { isActive: !game.isActive });
      pushToast(
        !game.isActive ? 'success' : 'warning',
        !game.isActive
          ? `Juego "${game.name}" habilitado para streamers.`
          : `Juego "${game.name}" ocultado/deshabilitado globalmente.`,
      );
      await loadGames(game.id);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo actualizar el estado.';
      pushToast('error', msg);
    }
  };

  const handleRegenerateKey = (game: AdminGameDetail): void => {
    setPendingConfirm({ kind: 'regenerate-key', game });
  };

  const handleOpenSnippet = async (game: AdminGameDetail): Promise<void> => {
    try {
      const res = await api.adminGetRobloxSnippet(game.id);
      setSnippetModal({ title: `${game.name} — ${res.fileName}`, code: res.snippet });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo obtener Config.luau.';
      pushToast('error', msg);
    }
  };

  const handleSaveGame = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setIsSavingGame(true);
    try {
      const payload = {
        name: gameForm.name.trim(),
        slug: gameForm.slug.trim(),
        description: gameForm.description.trim() || null,
        imageUrl: gameForm.imageUrl.trim() || null,
        isBeta: gameForm.isBeta,
        robloxPlaceId: gameForm.robloxPlaceId.trim() || null,
        robloxUniverseId: gameForm.robloxUniverseId.trim() || null,
        robloxUrl: gameForm.robloxUrl.trim() || null,
        deliveryMode: gameForm.deliveryMode,
        isActive: gameForm.isActive,
      };

      if (gameForm.id) {
        await api.adminUpdateGame(gameForm.id, payload);
        pushToast('success', 'Juego actualizado correctamente.');
        setGameModalOpen(false);
        await loadGames(gameForm.id);
      } else {
        const created = await api.adminCreateGame(payload);
        pushToast('success', `Juego "${created.name}" creado.`);
        setGameModalOpen(false);
        await loadGames(created.id);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar el juego.';
      pushToast('error', msg);
    } finally {
      setIsSavingGame(false);
    }
  };

  const handleDeleteGame = (game: AdminGameDetail): void => {
    setPendingConfirm({ kind: 'delete-game', game });
  };

  const openCreateActionModal = (): void => {
    setActionForm(EMPTY_ACTION_FORM);
    setActionModalOpen(true);
  };

  const openEditActionModal = (action: GameAction): void => {
    setActionForm({
      id: action.id,
      actionKey: action.actionKey,
      displayName: action.displayName,
      description: action.description ?? '',
      category: action.category,
      defaultParamsJson: action.defaultParamsJson,
    });
    setActionModalOpen(true);
  };

  const handleSaveAction = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!selectedGameId) return;
    setIsSavingAction(true);
    try {
      const payload = {
        actionKey: actionForm.actionKey.trim().toUpperCase(),
        displayName: actionForm.displayName.trim(),
        description: actionForm.description.trim() || null,
        category: actionForm.category.trim() || 'General',
        defaultParamsJson: actionForm.defaultParamsJson || '{}',
      };

      if (actionForm.id) {
        await api.adminUpdateAction(selectedGameId, actionForm.id, payload);
        pushToast('success', 'Acción actualizada.');
      } else {
        await api.adminCreateAction(selectedGameId, payload);
        pushToast('success', 'Acción agregada al catálogo del juego.');
      }
      setActionModalOpen(false);
      await loadGames(selectedGameId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar la acción.';
      pushToast('error', msg);
    } finally {
      setIsSavingAction(false);
    }
  };

  const handleDeleteAction = (action: GameAction): void => {
    if (!selectedGameId) return;
    setPendingConfirm({ kind: 'delete-action', action });
  };

  const executePendingConfirm = async (): Promise<void> => {
    if (!pendingConfirm) return;
    setIsConfirming(true);
    try {
      if (pendingConfirm.kind === 'regenerate-key') {
        await api.adminRegenerateGameKey(pendingConfirm.game.id);
        pushToast('warning', 'API Key regenerada correctamente.');
        await loadGames(pendingConfirm.game.id);
      } else if (pendingConfirm.kind === 'delete-game') {
        await api.adminDeleteGame(pendingConfirm.game.id);
        pushToast('info', `Juego "${pendingConfirm.game.name}" eliminado.`);
        await loadGames(null);
      } else if (pendingConfirm.kind === 'delete-action' && selectedGameId) {
        await api.adminDeleteAction(selectedGameId, pendingConfirm.action.id);
        pushToast('info', 'Acción eliminada.');
        await loadGames(selectedGameId);
      }
      setPendingConfirm(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo completar la operación.';
      pushToast('error', msg);
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Juegos y Catálogo de Acciones
          </h2>
          <p className="mt-0.5 text-sm text-zinc-400">
            Registra juegos de Roblox, activa o desactiva su disponibilidad global para clientes,
            administra sus acciones y copia el `apiKey` para el servidor del juego.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setGameForm(EMPTY_GAME_FORM);
            setGameModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-fuchsia-500"
        >
          <Plus className="h-4 w-4" />
          Nuevo Juego
        </button>
      </div>

      {isLoading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-fuchsia-400" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Lista de Juegos */}
          <div className="space-y-3 lg:col-span-4">
            {games.map((g) => {
              const isSelected = g.id === selectedGameId;
              return (
                <div
                  key={g.id}
                  onClick={() => void handleSelectGame(g.id)}
                  className={`cursor-pointer rounded-2xl border p-4 transition ${
                    isSelected
                      ? 'border-fuchsia-500/60 bg-fuchsia-950/20'
                      : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-white">{g.name}</p>
                        {g.isBeta && (
                          <span className="shrink-0 rounded-full border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-300 uppercase">
                            BETA
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-zinc-400">{g.slug}</p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleGameActive(g);
                      }}
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        g.isActive
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-700 bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {g.isActive ? 'ACTIVO' : 'OCULTO'}
                    </button>
                  </div>
                  <div className="mt-3 flex items-center gap-3 text-[11px] text-zinc-400">
                    <span>{g._count.actions} acciones</span>
                    <span>·</span>
                    <span>{g._count.mappings} reglas</span>
                    <span>·</span>
                    <span className="font-mono text-cyan-300">{g.deliveryMode}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Detalle del juego + Acciones */}
          <div className="space-y-5 lg:col-span-8">
            {selectedDetail ? (
              <>
                <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Gamepad2 className="h-5 w-5 text-fuchsia-400" />
                        <h3 className="text-lg font-bold text-white">{selectedDetail.name}</h3>
                        {selectedDetail.isBeta && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-300 uppercase">
                            <FlaskConical className="h-3 w-3" />
                            BETA
                          </span>
                        )}
                      </div>
                      {selectedDetail.description && (
                        <p className="mt-1 text-xs text-zinc-400">{selectedDetail.description}</p>
                      )}
                      {selectedDetail.robloxUrl && (
                        <a
                          href={selectedDetail.robloxUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200 hover:underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Ver en Roblox
                        </a>
                      )}
                      {selectedDetail.imageUrl && (
                        <div className="mt-3 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
                          <img
                            src={selectedDetail.imageUrl}
                            alt={`Portada de ${selectedDetail.name}`}
                            className="h-28 w-full object-cover"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setGameForm({
                            id: selectedDetail.id,
                            name: selectedDetail.name,
                            slug: selectedDetail.slug,
                            description: selectedDetail.description ?? '',
                            imageUrl: selectedDetail.imageUrl ?? '',
                            isBeta: selectedDetail.isBeta,
                            robloxPlaceId: selectedDetail.robloxPlaceId ?? '',
                            robloxUniverseId: selectedDetail.robloxUniverseId ?? '',
                            robloxUrl: selectedDetail.robloxUrl ?? '',
                            deliveryMode: selectedDetail.deliveryMode,
                            isActive: selectedDetail.isActive,
                          });
                          setGameModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Editar
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleOpenSnippet(selectedDetail)}
                        className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        Config.luau
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteGame(selectedDetail)}
                        className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                        title="Eliminar juego"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* API Key del juego */}
                  <div className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-2">
                      <KeyRound className="h-4 w-4 shrink-0 text-amber-400" />
                      <code className="truncate font-mono text-xs text-amber-200">
                        {selectedDetail.apiKey}
                      </code>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText('apikey', selectedDetail.apiKey, 'API Key')
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                      >
                        {copiedId === 'apikey' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Copiar Key
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRegenerateKey(selectedDetail)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Regenerar
                      </button>
                    </div>
                  </div>
                </div>

                {/* Catálogo de acciones */}
                <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white">
                        Catálogo de Acciones ({selectedDetail.actions.length})
                      </h4>
                      <p className="text-xs text-zinc-400">
                        Acciones que los streamers podrán asignar a sus regalos y eventos.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openCreateActionModal}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Agregar Acción
                    </button>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {selectedDetail.actions.map((action) => {
                      const isSabotage = action.category.toLowerCase().includes('sabot');
                      const paramEntries = Object.entries(
                        parseActionParamsJson(action.defaultParamsJson),
                      );
                      return (
                        <div
                          key={action.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {isSabotage ? (
                                <Flame className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                              ) : (
                                <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                              )}
                              <p className="truncate text-xs font-bold text-white">
                                {action.displayName}
                              </p>
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                  isSabotage
                                    ? 'bg-rose-500/15 text-rose-300'
                                    : 'bg-emerald-500/15 text-emerald-300'
                                }`}
                              >
                                {action.category}
                              </span>
                            </div>
                            <p className="mt-1 font-mono text-[10px] text-fuchsia-300">
                              {action.actionKey}
                            </p>
                            {action.description && (
                              <p className="mt-1 text-[11px] text-zinc-400">{action.description}</p>
                            )}
                            {paramEntries.length > 0 ? (
                              <div className="mt-2 flex flex-wrap gap-1">
                                {paramEntries.map(([k, v]) => (
                                  <span
                                    key={k}
                                    className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300"
                                  >
                                    <span className="text-zinc-400">{k}:</span>
                                    <span>{String(v)}</span>
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <p className="mt-1.5 text-[10px] text-zinc-500">
                                Sin parámetros técnicos configurados
                              </p>
                            )}
                          </div>

                          <div className="flex shrink-0 flex-col gap-1">
                            <button
                              type="button"
                              onClick={() => openEditActionModal(action)}
                              title="Editar acción y parámetros técnicos"
                              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteAction(action)}
                              title="Eliminar acción"
                              className="rounded-lg p-1 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-dashed border-zinc-800 p-12 text-center text-sm text-zinc-500">
                Selecciona o crea un juego para administrar sus acciones y claves.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Juego */}
      {gameModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                {gameForm.id ? 'Editar Juego' : 'Registrar Nuevo Juego'}
              </h3>
              <button
                type="button"
                onClick={() => setGameModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveGame(e)} className="space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">Nombre del Juego</label>
                  <input
                    type="text"
                    required
                    value={gameForm.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setGameForm((p) => ({
                        ...p,
                        name: nextName,
                        slug: p.id ? p.slug : slugify(nextName),
                      }));
                    }}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">Slug único</label>
                  <input
                    type="text"
                    required
                    value={gameForm.slug}
                    onChange={(e) => setGameForm((p) => ({ ...p, slug: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-300">Descripción</label>
                <textarea
                  rows={2}
                  value={gameForm.description}
                  onChange={(e) => setGameForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs text-zinc-300">
                  <ImageIcon className="h-3.5 w-3.5 text-cyan-400" />
                  Imagen / Portada (`imageUrl`, opcional)
                </label>
                <input
                  type="url"
                  value={gameForm.imageUrl}
                  onChange={(e) => setGameForm((p) => ({ ...p, imageUrl: e.target.value }))}
                  placeholder="https://cdn.ejemplo.com/portada-juego.jpg"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600"
                />
                {gameForm.imageUrl.trim() && (
                  <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
                    <img
                      src={gameForm.imageUrl.trim()}
                      alt="Vista previa de portada"
                      className="h-24 w-full object-cover"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label className="flex items-center gap-1.5 text-xs text-zinc-300">
                  <ExternalLink className="h-3.5 w-3.5 text-cyan-400" />
                  URL del Juego en Roblox (opcional)
                </label>
                <input
                  type="url"
                  value={gameForm.robloxUrl}
                  onChange={(e) => setGameForm((p) => ({ ...p, robloxUrl: e.target.value }))}
                  placeholder="https://www.roblox.com/games/..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">Modo de Entrega</label>
                  <select
                    value={gameForm.deliveryMode}
                    onChange={(e) =>
                      setGameForm((p) => ({ ...p, deliveryMode: e.target.value as DeliveryMode }))
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                  >
                    <option value="POLLING">POLLING (Batch)</option>
                    <option value="OPEN_CLOUD">OPEN_CLOUD</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">Place ID (opc.)</label>
                  <input
                    type="text"
                    value={gameForm.robloxPlaceId}
                    onChange={(e) => setGameForm((p) => ({ ...p, robloxPlaceId: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">Universe ID (opc.)</label>
                  <input
                    type="text"
                    value={gameForm.robloxUniverseId}
                    onChange={(e) =>
                      setGameForm((p) => ({ ...p, robloxUniverseId: e.target.value }))
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={gameForm.isActive}
                    onChange={(e) => setGameForm((p) => ({ ...p, isActive: e.target.checked }))}
                    className="h-4 w-4 rounded accent-fuchsia-500"
                  />
                  Disponible globalmente para los streamers
                </label>

                <label className="flex items-center gap-2 text-xs text-amber-200">
                  <input
                    type="checkbox"
                    checked={gameForm.isBeta}
                    onChange={(e) => setGameForm((p) => ({ ...p, isBeta: e.target.checked }))}
                    className="h-4 w-4 rounded accent-amber-400"
                  />
                  <span className="inline-flex items-center gap-1 font-medium">
                    <FlaskConical className="h-3.5 w-3.5 text-amber-400" />
                    Juego en Fase Beta (`isBeta`)
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setGameModalOpen(false)}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingGame}
                  className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
                >
                  {isSavingGame && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Guardar Juego
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Acción */}
      {actionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                {actionForm.id ? 'Editar Acción' : 'Nueva Acción del Juego'}
              </h3>
              <button
                type="button"
                onClick={() => setActionModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveAction(e)} className="space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">Clave (`actionKey`)</label>
                  <input
                    type="text"
                    required
                    value={actionForm.actionKey}
                    onChange={(e) =>
                      setActionForm((p) => ({ ...p, actionKey: e.target.value.toUpperCase() }))
                    }
                    placeholder="SPAWN_TNT"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">Categoría / Bando</label>
                  <select
                    value={actionForm.category}
                    onChange={(e) => setActionForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value="Sabotaje">Sabotaje</option>
                    <option value="Ayuda">Ayuda</option>
                    <option value="General">General</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-300">Nombre visible</label>
                <input
                  type="text"
                  required
                  value={actionForm.displayName}
                  onChange={(e) => setActionForm((p) => ({ ...p, displayName: e.target.value }))}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-300">Descripción</label>
                <input
                  type="text"
                  value={actionForm.description}
                  onChange={(e) => setActionForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>

              <ParamEditor
                label="Parámetros técnicos globales de la acción (duración, intensidad, velocidad, etc.)"
                helperText="Estos valores los controla únicamente el Administrador y son heredados automáticamente por todas las reglas de los streamers."
                valueJson={actionForm.defaultParamsJson}
                onChangeJson={(next) => setActionForm((p) => ({ ...p, defaultParamsJson: next }))}
                showPresets
              />

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActionModalOpen(false)}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingAction}
                  className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
                >
                  {isSavingAction && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Guardar Acción
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Snippet Config.luau */}
      {snippetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">{snippetModal.title}</h3>
              <button
                type="button"
                onClick={() => setSnippetModal(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs text-cyan-200">
              {snippetModal.code}
            </pre>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCopyText('snippet', snippetModal.code, 'Config.luau')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500"
              >
                <Copy className="h-3.5 w-3.5" />
                Copiar Snippet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmación Propio */}
      <ConfirmModal
        open={pendingConfirm !== null}
        variant={pendingConfirm?.kind === 'regenerate-key' ? 'warning' : 'danger'}
        title={
          pendingConfirm?.kind === 'regenerate-key'
            ? 'Regenerar API Key del Juego'
            : pendingConfirm?.kind === 'delete-game'
              ? 'Eliminar Juego'
              : 'Eliminar Acción'
        }
        description={
          pendingConfirm?.kind === 'regenerate-key'
            ? `¿Regenerar la API Key de "${pendingConfirm.game.name}"? La clave anterior dejará de funcionar inmediatamente y deberás actualizar Config.luau en Roblox Studio.`
            : pendingConfirm?.kind === 'delete-game'
              ? `¿Eliminar permanentemente el juego "${pendingConfirm.game.name}" junto con todas sus acciones, reglas y registros asociados?`
              : pendingConfirm?.kind === 'delete-action'
                ? `¿Eliminar la acción "${pendingConfirm.action.displayName}" (${pendingConfirm.action.actionKey}) del catálogo del juego?`
                : ''
        }
        confirmLabel={
          pendingConfirm?.kind === 'regenerate-key' ? 'Regenerar Clave' : 'Eliminar'
        }
        isLoading={isConfirming}
        onConfirm={executePendingConfirm}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}
