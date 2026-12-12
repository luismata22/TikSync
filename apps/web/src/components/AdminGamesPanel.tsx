import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  parseActionParamsJson,
  type DeliveryMode,
  type GameAction,
  type GamePlatform,
} from '@tiksync/shared';
import {
  Box,
  Check,
  Code2,
  Copy,
  Edit3,
  ExternalLink,
  Flame,
  FlaskConical,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import {
  api,
  buildWebGameLaunchUrl,
  type AdminGameDetail,
  type AdminGameSummary,
} from '../lib/api';
import {
  formatFileSizeKb,
  optimizeGameCoverImage,
  type OptimizedCoverImage,
} from '../lib/imageOptimizer';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { ConfirmModal } from './ConfirmModal';
import { ParamEditor } from './ParamEditor';

interface GameFormState {
  id: string | null;
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  coverImageData?: string | null;
  isBeta: boolean;
  platform: GamePlatform;
  robloxPlaceId: string;
  robloxUniverseId: string;
  robloxUrl: string;
  playUrl: string;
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
  coverImageData: undefined,
  isBeta: false,
  platform: 'WEB',
  robloxPlaceId: '',
  robloxUniverseId: '',
  robloxUrl: '',
  playUrl: '',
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
  const { t, tr } = useTranslation();
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const formatCategory = (category: string): string => {
    const lower = category.toLowerCase();
    if (lower.includes('sabot')) return tr('Sabotaje', 'Sabotage');
    if (lower === 'ayuda' || lower === 'help') return tr('Ayuda', 'Help');
    if (lower === 'general') return tr('General', 'General');
    return category;
  };

  const [games, setGames] = useState<AdminGameSummary[]>([]);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<AdminGameDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [snippetModal, setSnippetModal] = useState<{ title: string; code: string } | null>(null);

  const [gameModalOpen, setGameModalOpen] = useState(false);
  const [gameForm, setGameForm] = useState<GameFormState>(EMPTY_GAME_FORM);
  const [isSavingGame, setIsSavingGame] = useState(false);
  const [coverMeta, setCoverMeta] = useState<Omit<OptimizedCoverImage, 'dataUrl'> | null>(null);
  const [previousImageUrl, setPreviousImageUrl] = useState('');
  const [isOptimizingCover, setIsOptimizingCover] = useState(false);
  const [isDraggingCover, setIsDraggingCover] = useState(false);
  const [coverPreviewError, setCoverPreviewError] = useState(false);
  const coverFileInputRef = useRef<HTMLInputElement | null>(null);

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
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudieron cargar los juegos.', 'Could not load games.');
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
      const msg =
        err instanceof Error ? err.message : tr('Error cargando el juego.', 'Error loading game.');
      pushToast('error', msg);
    }
  };

  const handleCopyText = async (key: string, text: string, label: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      pushToast(
        'success',
        tr(`${label} copiado al portapapeles.`, `${label} copied to clipboard.`),
      );
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      pushToast(
        'error',
        tr('No se pudo copiar al portapapeles.', 'Could not copy to clipboard.'),
      );
    }
  };

  const handleToggleGameActive = async (game: AdminGameSummary): Promise<void> => {
    try {
      await api.adminUpdateGame(game.id, { isActive: !game.isActive });
      pushToast(
        !game.isActive ? 'success' : 'warning',
        !game.isActive
          ? tr(
              `Juego "${game.name}" habilitado para streamers.`,
              `Game "${game.name}" enabled for streamers.`,
            )
          : tr(
              `Juego "${game.name}" ocultado/deshabilitado globalmente.`,
              `Game "${game.name}" hidden/disabled globally.`,
            ),
      );
      await loadGames(game.id);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo actualizar el estado.', 'Could not update status.');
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
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo obtener Config.luau.', 'Could not fetch Config.luau.');
      pushToast('error', msg);
    }
  };

  const resetCoverUploadState = (initialUrl = ''): void => {
    setCoverMeta(null);
    setPreviousImageUrl(initialUrl);
    setIsOptimizingCover(false);
    setIsDraggingCover(false);
    setCoverPreviewError(false);
    if (coverFileInputRef.current) {
      coverFileInputRef.current.value = '';
    }
  };

  const openCreateGameModal = (): void => {
    setGameForm(EMPTY_GAME_FORM);
    resetCoverUploadState('');
    setGameModalOpen(true);
  };

  const openEditGameModal = (detail: AdminGameDetail): void => {
    const initialUrl = detail.imageUrl ?? '';
    const resolvedPlatform: GamePlatform =
      detail.platform ?? (detail.playUrl ? 'WEB' : 'ROBLOX');
    setGameForm({
      id: detail.id,
      name: detail.name,
      slug: detail.slug,
      description: detail.description ?? '',
      imageUrl: initialUrl,
      coverImageData: undefined,
      isBeta: detail.isBeta,
      platform: resolvedPlatform,
      robloxPlaceId: detail.robloxPlaceId ?? '',
      robloxUniverseId: detail.robloxUniverseId ?? '',
      robloxUrl: detail.robloxUrl ?? '',
      playUrl: detail.playUrl ?? '',
      deliveryMode: detail.deliveryMode,
      isActive: detail.isActive,
    });
    resetCoverUploadState(initialUrl);
    setGameModalOpen(true);
  };

  const processSelectedCoverFile = async (file: File | null): Promise<void> => {
    if (!file) return;
    setIsOptimizingCover(true);
    setCoverPreviewError(false);
    try {
      const optimized = await optimizeGameCoverImage(file, {
        maxWidth: 1280,
        quality: 0.85,
      });
      setGameForm((prev) => {
        if (!prev.coverImageData && prev.imageUrl.trim()) {
          setPreviousImageUrl(prev.imageUrl.trim());
        }
        return {
          ...prev,
          coverImageData: optimized.dataUrl,
          imageUrl: '',
        };
      });
      setCoverMeta({
        mime: optimized.mime,
        width: optimized.width,
        height: optimized.height,
        sizeBytes: optimized.sizeBytes,
        fileName: optimized.fileName,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo procesar la imagen seleccionada.', 'Could not process the selected image.');
      pushToast('error', msg);
    } finally {
      setIsOptimizingCover(false);
      if (coverFileInputRef.current) {
        coverFileInputRef.current.value = '';
      }
    }
  };

  const handleCoverInputChange = (e: ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0] ?? null;
    void processSelectedCoverFile(file);
  };

  const handleCoverDrop = (e: DragEvent<HTMLDivElement>): void => {
    e.preventDefault();
    setIsDraggingCover(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    void processSelectedCoverFile(file);
  };

  const handleClearUploadedCover = (): void => {
    setCoverMeta(null);
    setCoverPreviewError(false);
    if (coverFileInputRef.current) {
      coverFileInputRef.current.value = '';
    }
    setGameForm((prev) => ({
      ...prev,
      coverImageData: undefined,
      imageUrl: previousImageUrl,
    }));
  };

  const handleRemoveAllCover = (): void => {
    setCoverMeta(null);
    setPreviousImageUrl('');
    setCoverPreviewError(false);
    if (coverFileInputRef.current) {
      coverFileInputRef.current.value = '';
    }
    setGameForm((prev) => ({
      ...prev,
      imageUrl: '',
      coverImageData: prev.id ? null : undefined,
    }));
  };

  const handleSaveGame = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setIsSavingGame(true);
    try {
      const trimmedImageUrl = gameForm.imageUrl.trim();
      const hasUploadedCover =
        typeof gameForm.coverImageData === 'string' && gameForm.coverImageData.length > 0;

      const isWeb = gameForm.platform === 'WEB';

      const payload = {
        name: gameForm.name.trim(),
        slug: gameForm.slug.trim(),
        description: gameForm.description.trim() || null,
        imageUrl: hasUploadedCover ? null : trimmedImageUrl || null,
        ...(gameForm.coverImageData !== undefined
          ? { coverImageData: gameForm.coverImageData }
          : {}),
        isBeta: gameForm.isBeta,
        platform: gameForm.platform,
        robloxPlaceId: isWeb ? null : gameForm.robloxPlaceId.trim() || null,
        robloxUniverseId: isWeb ? null : gameForm.robloxUniverseId.trim() || null,
        robloxUrl: isWeb ? null : gameForm.robloxUrl.trim() || null,
        playUrl: isWeb ? gameForm.playUrl.trim() || null : null,
        deliveryMode: isWeb ? ('POLLING' as DeliveryMode) : gameForm.deliveryMode,
        isActive: gameForm.isActive,
      };

      if (gameForm.id) {
        await api.adminUpdateGame(gameForm.id, payload);
        pushToast(
          'success',
          tr('Juego actualizado correctamente.', 'Game updated successfully.'),
        );
        setGameModalOpen(false);
        resetCoverUploadState('');
        await loadGames(gameForm.id);
      } else {
        const created = await api.adminCreateGame(payload);
        pushToast(
          'success',
          tr(`Juego "${created.name}" creado.`, `Game "${created.name}" created.`),
        );
        setGameModalOpen(false);
        resetCoverUploadState('');
        await loadGames(created.id);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo guardar el juego.', 'Could not save game.');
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
        pushToast('success', tr('Acción actualizada.', 'Action updated.'));
      } else {
        await api.adminCreateAction(selectedGameId, payload);
        pushToast(
          'success',
          tr('Acción agregada al catálogo del juego.', 'Action added to the game catalog.'),
        );
      }
      setActionModalOpen(false);
      await loadGames(selectedGameId);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo guardar la acción.', 'Could not save action.');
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
        pushToast(
          'warning',
          tr('API Key regenerada correctamente.', 'API Key regenerated successfully.'),
        );
        await loadGames(pendingConfirm.game.id);
      } else if (pendingConfirm.kind === 'delete-game') {
        await api.adminDeleteGame(pendingConfirm.game.id);
        pushToast(
          'info',
          tr(
            `Juego "${pendingConfirm.game.name}" eliminado.`,
            `Game "${pendingConfirm.game.name}" deleted.`,
          ),
        );
        await loadGames(null);
      } else if (pendingConfirm.kind === 'delete-action' && selectedGameId) {
        await api.adminDeleteAction(selectedGameId, pendingConfirm.action.id);
        pushToast('info', tr('Acción eliminada.', 'Action deleted.'));
        await loadGames(selectedGameId);
      }
      setPendingConfirm(null);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo completar la operación.', 'Could not complete the operation.');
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
            {tr('Juegos y Catálogo de Acciones', 'Games & Actions Catalog')}
          </h2>
          <p className="mt-0.5 text-sm text-zinc-400">
            {tr(
              'Registra juegos Web y juegos de Roblox, activa o desactiva su disponibilidad global para streamers, administra sus acciones y copia el `apiKey` para integrarlos.',
              'Register Web and Roblox games, enable or disable their global availability for streamers, manage their actions, and copy the `apiKey` for integration.',
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateGameModal}
          className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white tiksync-on-solid transition hover:bg-fuchsia-500"
        >
          <Plus className="h-4 w-4" />
          {tr('Nuevo Juego', 'New Game')}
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
                        {(g.platform ?? (g.playUrl ? 'WEB' : 'ROBLOX')) === 'WEB' ? (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-300 uppercase">
                            <Globe className="h-2.5 w-2.5" />
                            WEB
                          </span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-violet-400/40 bg-violet-500/15 px-1.5 py-0.5 text-[9px] font-extrabold text-violet-300 uppercase">
                            <Box className="h-2.5 w-2.5" />
                            ROBLOX
                          </span>
                        )}
                        {g.isBeta && (
                          <span className="shrink-0 rounded-full border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-300 uppercase">
                            {t('common.beta')}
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
                      {g.isActive ? tr('ACTIVO', 'ACTIVE') : tr('OCULTO', 'HIDDEN')}
                    </button>
                  </div>
                  <div className="mt-3 flex items-center gap-3 text-[11px] text-zinc-400">
                    <span>
                      {g._count.actions} {tr('acciones', 'actions')}
                    </span>
                    <span>·</span>
                    <span>
                      {g._count.mappings} {tr('reglas', 'rules')}
                    </span>
                    <span>·</span>
                    <span className="font-mono text-cyan-300">
                      {(g.platform ?? (g.playUrl ? 'WEB' : 'ROBLOX')) === 'WEB'
                        ? 'Socket.IO'
                        : g.deliveryMode}
                    </span>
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
                      <div className="flex flex-wrap items-center gap-2">
                        {(selectedDetail.platform ?? (selectedDetail.playUrl ? 'WEB' : 'ROBLOX')) ===
                        'WEB' ? (
                          <Globe className="h-5 w-5 text-emerald-400" />
                        ) : (
                          <Gamepad2 className="h-5 w-5 text-fuchsia-400" />
                        )}
                        <h3 className="text-lg font-bold text-white">{selectedDetail.name}</h3>
                        {(selectedDetail.platform ?? (selectedDetail.playUrl ? 'WEB' : 'ROBLOX')) ===
                        'WEB' ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300 uppercase">
                            <Globe className="h-3 w-3" />
                            WEB
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/40 bg-violet-500/15 px-2 py-0.5 text-[10px] font-extrabold text-violet-300 uppercase">
                            <Box className="h-3 w-3" />
                            ROBLOX
                          </span>
                        )}
                        {selectedDetail.isBeta && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-300 uppercase">
                            <FlaskConical className="h-3 w-3" />
                            {t('common.beta')}
                          </span>
                        )}
                      </div>
                      {selectedDetail.description && (
                        <p className="mt-1 text-xs text-zinc-400">{selectedDetail.description}</p>
                      )}
                      {(selectedDetail.platform ?? (selectedDetail.playUrl ? 'WEB' : 'ROBLOX')) ===
                        'ROBLOX' &&
                        selectedDetail.robloxUrl && (
                          <a
                            href={selectedDetail.robloxUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200 hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {tr('Ver en Roblox', 'View on Roblox')}
                          </a>
                        )}
                      {(selectedDetail.platform ?? (selectedDetail.playUrl ? 'WEB' : 'ROBLOX')) ===
                        'WEB' &&
                        selectedDetail.playUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              const url = buildWebGameLaunchUrl(
                                selectedDetail.playUrl!,
                                selectedDetail.id,
                                null,
                              );
                              window.open(url, '_blank', 'noopener');
                            }}
                            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-emerald-300 hover:text-emerald-200 hover:underline"
                          >
                            <Globe className="h-3.5 w-3.5" />
                            {t('games.playWebGame')} ({selectedDetail.playUrl})
                          </button>
                        )}
                      {selectedDetail.imageUrl && (
                        <div className="mt-3 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
                          <img
                            src={selectedDetail.imageUrl}
                            alt={tr(
                              `Portada de ${selectedDetail.name}`,
                              `Cover of ${selectedDetail.name}`,
                            )}
                            className="h-28 w-full object-cover"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditGameModal(selectedDetail)}
                        className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        {t('common.edit')}
                      </button>

                      {(selectedDetail.platform ?? (selectedDetail.playUrl ? 'WEB' : 'ROBLOX')) ===
                        'ROBLOX' && (
                        <button
                          type="button"
                          onClick={() => void handleOpenSnippet(selectedDetail)}
                          className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
                        >
                          <Code2 className="h-3.5 w-3.5" />
                          Config.luau
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleDeleteGame(selectedDetail)}
                        className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                        title={tr('Eliminar juego', 'Delete game')}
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
                        {tr('Copiar Key', 'Copy Key')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRegenerateKey(selectedDetail)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {tr('Regenerar', 'Regenerate')}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Catálogo de acciones */}
                <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white">
                        {tr('Catálogo de Acciones', 'Actions Catalog')} (
                        {selectedDetail.actions.length})
                      </h4>
                      <p className="text-xs text-zinc-400">
                        {tr(
                          'Acciones que los streamers podrán asignar a sus regalos y eventos.',
                          'Actions that streamers can bind to their gifts and events.',
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openCreateActionModal}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {tr('Agregar Acción', 'Add Action')}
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
                                {formatCategory(action.category)}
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
                                {tr(
                                  'Sin parámetros técnicos configurados',
                                  'No technical parameters configured',
                                )}
                              </p>
                            )}
                          </div>

                          <div className="flex shrink-0 flex-col gap-1">
                            <button
                              type="button"
                              onClick={() => openEditActionModal(action)}
                              title={tr(
                                'Editar acción y parámetros técnicos',
                                'Edit action and technical parameters',
                              )}
                              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteAction(action)}
                              title={tr('Eliminar acción', 'Delete action')}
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
                {tr(
                  'Selecciona o crea un juego para administrar sus acciones y claves.',
                  'Select or create a game to manage its actions and keys.',
                )}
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
                {gameForm.id
                  ? tr('Editar Juego', 'Edit Game')
                  : tr('Registrar Nuevo Juego', 'Register New Game')}
              </h3>
              <button
                type="button"
                aria-label={t('common.closeModal')}
                onClick={() => setGameModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveGame(e)} className="space-y-3.5">
              {/* Selector de Plataforma (WEB vs ROBLOX) */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-200">
                  {tr('Plataforma del Juego', 'Game Platform')}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setGameForm((p) => ({
                        ...p,
                        platform: 'WEB',
                      }))
                    }
                    className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                      gameForm.platform === 'WEB'
                        ? 'border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400/40'
                        : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                    }`}
                  >
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        gameForm.platform === 'WEB'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      <Globe className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">
                        {tr('Juego Web', 'Web Game')}
                      </p>
                      <p className="text-[10px] text-zinc-400">
                        {tr('Navegador · Tiempo real', 'Browser · Real-time')}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setGameForm((p) => ({
                        ...p,
                        platform: 'ROBLOX',
                      }))
                    }
                    className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                      gameForm.platform === 'ROBLOX'
                        ? 'border-violet-400 bg-violet-500/15 ring-1 ring-violet-400/40'
                        : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                    }`}
                  >
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        gameForm.platform === 'ROBLOX'
                          ? 'bg-violet-500/20 text-violet-300'
                          : 'bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      <Box className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">
                        {tr('Juego Roblox', 'Roblox Game')}
                      </p>
                      <p className="text-[10px] text-zinc-400">
                        {tr('Polling / Open Cloud', 'Polling / Open Cloud')}
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">
                    {tr('Nombre del Juego', 'Game Name')}
                  </label>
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
                  <label className="text-xs text-zinc-300">
                    {tr('Slug único', 'Unique Slug')}
                  </label>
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
                <label className="text-xs text-zinc-300">{tr('Descripción', 'Description')}</label>
                <textarea
                  rows={2}
                  value={gameForm.description}
                  onChange={(e) => setGameForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>

              <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                    <ImageIcon className="h-3.5 w-3.5 text-cyan-400" />
                    {tr('Imagen de Portada (opcional)', 'Cover Image (optional)')}
                  </label>
                  {(gameForm.coverImageData || gameForm.imageUrl.trim()) && (
                    <button
                      type="button"
                      onClick={handleRemoveAllCover}
                      className="text-[11px] font-medium text-rose-400 transition hover:text-rose-300"
                    >
                      {tr('Quitar portada', 'Remove cover')}
                    </button>
                  )}
                </div>

                {/* Área de subida directa con compresión WebP en navegador */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingCover(true);
                  }}
                  onDragLeave={() => setIsDraggingCover(false)}
                  onDrop={handleCoverDrop}
                  onClick={() => coverFileInputRef.current?.click()}
                  className={`group flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-4 text-center transition ${
                    isDraggingCover
                      ? 'border-fuchsia-400 bg-fuchsia-500/10'
                      : 'border-zinc-700 bg-zinc-950 hover:border-cyan-500/60 hover:bg-zinc-900/70'
                  }`}
                >
                  <input
                    ref={coverFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleCoverInputChange}
                    className="hidden"
                  />
                  {isOptimizingCover ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin text-fuchsia-400" />
                      <p className="text-xs font-medium text-zinc-300">
                        {tr('Optimizando portada a WebP...', 'Optimizing cover to WebP...')}
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-cyan-400 transition group-hover:border-cyan-500/40 group-hover:text-cyan-300">
                        <Upload className="h-4 w-4" />
                      </div>
                      <p className="text-xs font-medium text-zinc-200">
                        {tr(
                          'Haz clic o arrastra una imagen aquí para subirla',
                          'Click or drag an image here to upload',
                        )}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {tr(
                          'PNG, JPG o WebP · Se redimensiona a máx. 1280px y comprime a WebP (85%)',
                          'PNG, JPG or WebP · Auto-resized to max 1280px and compressed to WebP (85%)',
                        )}
                      </p>
                    </>
                  )}
                </div>

                {/* Vista previa inmediata (archivo subido o URL externa) */}
                {(() => {
                  const previewSrc = gameForm.coverImageData || gameForm.imageUrl.trim();
                  if (!previewSrc) return null;
                  return (
                    <div className="space-y-2">
                      <div className="relative overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
                        {!coverPreviewError ? (
                          <img
                            key={previewSrc}
                            src={previewSrc}
                            alt={tr('Vista previa de portada', 'Cover preview')}
                            className="h-32 w-full object-cover"
                            onError={() => setCoverPreviewError(true)}
                          />
                        ) : (
                          <div className="flex h-24 items-center justify-center text-xs text-zinc-500">
                            {tr(
                              'No se pudo cargar la vista previa de esta URL.',
                              'Could not load preview for this URL.',
                            )}
                          </div>
                        )}
                        {gameForm.coverImageData && (
                          <span className="absolute top-2 left-2 rounded-full border border-emerald-400/40 bg-zinc-950/85 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 backdrop-blur-sm">
                            {tr('Lista para subir', 'Ready to upload')}
                          </span>
                        )}
                      </div>

                      {coverMeta && gameForm.coverImageData && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 text-[11px]">
                          <span className="truncate text-zinc-300">
                            <span className="font-medium text-white">{coverMeta.fileName}</span>
                            {' · '}
                            <span className="font-mono text-cyan-300">
                              {coverMeta.width}×{coverMeta.height}
                            </span>
                            {' · '}
                            <span className="font-mono text-emerald-300">
                              {coverMeta.mime === 'image/webp' ? 'WebP' : 'JPEG'}{' '}
                              {formatFileSizeKb(coverMeta.sizeBytes)}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={handleClearUploadedCover}
                            className="shrink-0 font-medium text-zinc-400 hover:text-white"
                          >
                            {previousImageUrl
                              ? tr('Restaurar URL anterior', 'Restore previous URL')
                              : tr('Descartar archivo', 'Discard file')}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* URL externa opcional sincronizada con la subida */}
                <div className="space-y-1 pt-0.5">
                  <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <Link2 className="h-3 w-3 text-zinc-500" />
                    {tr('O pega una URL externa (`imageUrl`)', 'Or paste an external URL (`imageUrl`)')}
                  </label>
                  <input
                    type="url"
                    value={gameForm.imageUrl}
                    onChange={(e) => {
                      const nextUrl = e.target.value;
                      setCoverPreviewError(false);
                      setCoverMeta(null);
                      if (coverFileInputRef.current) {
                        coverFileInputRef.current.value = '';
                      }
                      setGameForm((p) => ({
                        ...p,
                        imageUrl: nextUrl,
                        coverImageData: p.id ? null : undefined,
                      }));
                    }}
                    placeholder={
                      gameForm.coverImageData
                        ? tr(
                            'Se generará automáticamente al guardar la imagen subida (o pega una URL para reemplazarla)',
                            'Will be auto-generated when saving uploaded image (or paste a URL to override)',
                          )
                        : tr(
                            'https://cdn.ejemplo.com/portada-juego.jpg',
                            'https://cdn.example.com/game-cover.jpg',
                          )
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600"
                  />
                </div>
              </div>

              {/* Campos condicionales según plataforma */}
              {gameForm.platform === 'WEB' ? (
                <div className="space-y-1.5 rounded-xl border border-emerald-500/25 bg-emerald-950/15 p-3.5">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                    <Globe className="h-3.5 w-3.5 text-emerald-400" />
                    {tr('URL del Juego Web (`playUrl`)', 'Web Game URL (`playUrl`)')}
                  </label>
                  <input
                    type="text"
                    value={gameForm.playUrl}
                    onChange={(e) => setGameForm((p) => ({ ...p, playUrl: e.target.value }))}
                    placeholder="https://cleaner2d.apptiksync.com"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                  />
                  <p className="text-[11px] text-zinc-400">
                    {tr(
                      'URL desplegada (ej. https://cleaner2d.apptiksync.com) o ruta interna (ej. /play/robot-cleaner/). Se abre autenticada con el token del streamer.',
                      'Deployed URL (e.g. https://cleaner2d.apptiksync.com) or relative path (e.g. /play/robot-cleaner/). Opens authenticated with the streamer token.',
                    )}
                  </p>
                </div>
              ) : (
                <div className="space-y-3 rounded-xl border border-violet-500/25 bg-violet-950/15 p-3.5">
                  <div className="space-y-1">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-violet-200">
                      <ExternalLink className="h-3.5 w-3.5 text-cyan-400" />
                      {tr('URL del Juego en Roblox (opcional)', 'Roblox Game URL (optional)')}
                    </label>
                    <input
                      type="url"
                      value={gameForm.robloxUrl}
                      onChange={(e) => setGameForm((p) => ({ ...p, robloxUrl: e.target.value }))}
                      placeholder="https://www.roblox.com/games/..."
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-violet-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-300">
                        {tr('Modo de Entrega', 'Delivery Mode')}
                      </label>
                      <select
                        value={gameForm.deliveryMode}
                        onChange={(e) =>
                          setGameForm((p) => ({
                            ...p,
                            deliveryMode: e.target.value as DeliveryMode,
                          }))
                        }
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                      >
                        <option value="POLLING">POLLING (Batch)</option>
                        <option value="OPEN_CLOUD">OPEN_CLOUD</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-300">
                        {tr('Place ID (opc.)', 'Place ID (opt.)')}
                      </label>
                      <input
                        type="text"
                        value={gameForm.robloxPlaceId}
                        onChange={(e) =>
                          setGameForm((p) => ({ ...p, robloxPlaceId: e.target.value }))
                        }
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-zinc-300">
                        {tr('Universe ID (opc.)', 'Universe ID (opt.)')}
                      </label>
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
                </div>
              )}

              <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={gameForm.isActive}
                    onChange={(e) => setGameForm((p) => ({ ...p, isActive: e.target.checked }))}
                    className="h-4 w-4 rounded accent-fuchsia-500"
                  />
                  {tr(
                    'Disponible globalmente para los streamers',
                    'Globally available for streamers',
                  )}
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
                    {tr('Juego en Fase Beta (`isBeta`)', 'Game in Beta Phase (`isBeta`)')}
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setGameModalOpen(false)}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSavingGame || isOptimizingCover}
                  className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white tiksync-on-solid hover:bg-fuchsia-500 disabled:opacity-50"
                >
                  {isSavingGame && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {tr('Guardar Juego', 'Save Game')}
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
                {actionForm.id
                  ? tr('Editar Acción', 'Edit Action')
                  : tr('Nueva Acción del Juego', 'New Game Action')}
              </h3>
              <button
                type="button"
                aria-label={t('common.closeModal')}
                onClick={() => setActionModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveAction(e)} className="space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">
                    {tr('Clave (`actionKey`)', 'Key (`actionKey`)')}
                  </label>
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
                  <label className="text-xs text-zinc-300">
                    {tr('Categoría / Bando', 'Category / Side')}
                  </label>
                  <select
                    value={actionForm.category}
                    onChange={(e) => setActionForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value="Sabotaje">{tr('Sabotaje', 'Sabotage')}</option>
                    <option value="Ayuda">{tr('Ayuda', 'Help')}</option>
                    <option value="General">{tr('General', 'General')}</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-300">
                  {tr('Nombre visible', 'Display Name')}
                </label>
                <input
                  type="text"
                  required
                  value={actionForm.displayName}
                  onChange={(e) => setActionForm((p) => ({ ...p, displayName: e.target.value }))}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-300">{tr('Descripción', 'Description')}</label>
                <input
                  type="text"
                  value={actionForm.description}
                  onChange={(e) => setActionForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>

              <ParamEditor
                label={tr(
                  'Parámetros técnicos globales de la acción (duración, intensidad, velocidad, etc.)',
                  'Global technical parameters for this action (duration, intensity, speed, etc.)',
                )}
                helperText={tr(
                  'Estos valores los controla únicamente el Administrador y son heredados automáticamente por todas las reglas de los streamers.',
                  'These values are controlled exclusively by the Administrator and are automatically inherited by all streamer rules.',
                )}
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
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSavingAction}
                  className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white tiksync-on-solid hover:bg-fuchsia-500 disabled:opacity-50"
                >
                  {isSavingAction && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {tr('Guardar Acción', 'Save Action')}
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
                aria-label={t('common.closeModal')}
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
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white tiksync-on-solid hover:bg-cyan-500"
              >
                <Copy className="h-3.5 w-3.5" />
                {tr('Copiar Snippet', 'Copy Snippet')}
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
            ? tr('Regenerar API Key del Juego', 'Regenerate Game API Key')
            : pendingConfirm?.kind === 'delete-game'
              ? tr('Eliminar Juego', 'Delete Game')
              : tr('Eliminar Acción', 'Delete Action')
        }
        description={
          pendingConfirm?.kind === 'regenerate-key'
            ? (pendingConfirm.game.platform ?? (pendingConfirm.game.playUrl ? 'WEB' : 'ROBLOX')) ===
              'WEB'
              ? tr(
                  `¿Regenerar la API Key de "${pendingConfirm.game.name}"? La clave anterior dejará de funcionar inmediatamente en cualquier integración externa que la utilice.`,
                  `Regenerate the API Key for "${pendingConfirm.game.name}"? The previous key will immediately stop working in any external integration using it.`,
                )
              : tr(
                  `¿Regenerar la API Key de "${pendingConfirm.game.name}"? La clave anterior dejará de funcionar inmediatamente y deberás actualizar Config.luau en Roblox Studio.`,
                  `Regenerate the API Key for "${pendingConfirm.game.name}"? The previous key will stop working immediately and you will need to update Config.luau in Roblox Studio.`,
                )
            : pendingConfirm?.kind === 'delete-game'
              ? tr(
                  `¿Eliminar permanentemente el juego "${pendingConfirm.game.name}" junto con todas sus acciones, reglas y registros asociados?`,
                  `Permanently delete the game "${pendingConfirm.game.name}" along with all its associated actions, rules, and logs?`,
                )
              : pendingConfirm?.kind === 'delete-action'
                ? tr(
                    `¿Eliminar la acción "${pendingConfirm.action.displayName}" (${pendingConfirm.action.actionKey}) del catálogo del juego?`,
                    `Delete the action "${pendingConfirm.action.displayName}" (${pendingConfirm.action.actionKey}) from the game catalog?`,
                  )
                : ''
        }
        confirmLabel={
          pendingConfirm?.kind === 'regenerate-key'
            ? tr('Regenerar Clave', 'Regenerate Key')
            : t('common.delete')
        }
        isLoading={isConfirming}
        onConfirm={executePendingConfirm}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}
