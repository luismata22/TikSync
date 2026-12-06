import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { EventType, GiftCatalogItem, StreakMode } from '@tiksync/shared';
import {
  Coins,
  Edit3,
  Flame,
  Gift,
  Loader2,
  Plus,
  Save,
  Search,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { api, type EventMappingWithAction } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { GiftAvatar } from './GiftAvatar';
import { ConfirmModal } from './ConfirmModal';
import { ParamEditor } from './ParamEditor';

const EVENT_TYPE_LABELS: Record<EventType, string> = {
  GIFT: 'Regalo (Gift)',
  LIKE_THRESHOLD: 'Meta de Likes',
  FOLLOW: 'Nuevo Seguidor',
  SHARE: 'Compartido',
  CHAT_COMMAND: 'Comando en Chat',
  JOIN: 'Ingreso al Live',
};

interface MappingFormState {
  id: string | null;
  gameActionId: string;
  eventType: EventType;
  tiktokGiftId: string;
  tiktokGiftName: string;
  giftCoinValue: string;
  giftImageUrl: string;
  threshold: string;
  chatKeyword: string;
  paramsOverrideJson: string;
  cooldownMs: string;
  priority: string;
  streakMode: StreakMode;
  isEnabled: boolean;
}

const EMPTY_FORM: MappingFormState = {
  id: null,
  gameActionId: '',
  eventType: 'GIFT',
  tiktokGiftId: '',
  tiktokGiftName: '',
  giftCoinValue: '',
  giftImageUrl: '',
  threshold: '100',
  chatKeyword: '!caos',
  paramsOverrideJson: '{}',
  cooldownMs: '1500',
  priority: '10',
  streakMode: 'ON_REPEAT_END',
  isEnabled: true,
};

export function MappingsView() {
  const games = useTikSyncStore((s) => s.games);
  const selectedGameId = useTikSyncStore((s) => s.selectedGameId);
  const selectedGameDetail = useTikSyncStore((s) => s.selectedGameDetail);
  const gifts = useTikSyncStore((s) => s.gifts);
  const giftsCountryCode = useTikSyncStore((s) => s.giftsCountryCode);
  const selectGame = useTikSyncStore((s) => s.selectGame);
  const refreshSelectedGame = useTikSyncStore((s) => s.refreshSelectedGame);
  const refreshGifts = useTikSyncStore((s) => s.refreshGifts);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  // Títulos editables en caliente (Sabotajes / Ayudas)
  const [sabotageTitle, setSabotageTitle] = useState('SABOTAJES');
  const [helpTitle, setHelpTitle] = useState('AYUDAS');
  const [isSavingTitles, setIsSavingTitles] = useState(false);

  // Filtro de catálogo visual y modal de regla
  const [giftSearch, setGiftSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState<MappingFormState>(EMPTY_FORM);
  const [isSavingMapping, setIsSavingMapping] = useState(false);

  // Modal de regalo personalizado
  const [showCustomGiftModal, setShowCustomGiftModal] = useState(false);
  const [customGiftId, setCustomGiftId] = useState('');
  const [customGiftName, setCustomGiftName] = useState('');
  const [customGiftDiamonds, setCustomGiftDiamonds] = useState('1');
  const [customGiftUrl, setCustomGiftUrl] = useState('');

  // Modal de confirmación para eliminar regla
  const [mappingToDelete, setMappingToDelete] = useState<EventMappingWithAction | null>(null);
  const [isDeletingMapping, setIsDeletingMapping] = useState(false);

  useEffect(() => {
    if (selectedGameDetail?.config) {
      setSabotageTitle(selectedGameDetail.config.sabotageColumnTitle);
      setHelpTitle(selectedGameDetail.config.helpColumnTitle);
    }
  }, [selectedGameDetail?.config]);

  const filteredGifts = useMemo(() => {
    const q = giftSearch.trim().toLowerCase();
    if (!q) return gifts;
    return gifts.filter(
      (g) => g.name.toLowerCase().includes(q) || String(g.giftId).includes(q),
    );
  }, [gifts, giftSearch]);

  const actions = selectedGameDetail?.actions ?? [];
  const mappings = selectedGameDetail?.mappings ?? [];

  const sabotageMappings = useMemo(
    () => mappings.filter((m) => m.gameAction.category.toLowerCase().includes('sabot')),
    [mappings],
  );
  const helpMappings = useMemo(
    () => mappings.filter((m) => !m.gameAction.category.toLowerCase().includes('sabot')),
    [mappings],
  );

  const handleSaveColumnTitles = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!selectedGameId) return;
    setIsSavingTitles(true);
    try {
      await api.updateGameConfig(selectedGameId, {
        sabotageColumnTitle: sabotageTitle.trim() || 'SABOTAJES',
        helpColumnTitle: helpTitle.trim() || 'AYUDAS',
      });
      await refreshSelectedGame(selectedGameId);
      pushToast('success', 'Títulos de bandos actualizados en caliente.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudieron guardar los títulos.';
      pushToast('error', msg);
    } finally {
      setIsSavingTitles(false);
    }
  };

  const openCreateModal = (
    preselectedGift?: GiftCatalogItem,
    preferredBand?: 'sabotage' | 'help',
  ): void => {
    const preferredAction =
      preferredBand === 'sabotage'
        ? actions.find((a) => a.category.toLowerCase().includes('sabot'))
        : preferredBand === 'help'
          ? actions.find((a) => !a.category.toLowerCase().includes('sabot'))
          : undefined;

    const firstAction = preferredAction ?? actions[0];
    setForm({
      ...EMPTY_FORM,
      gameActionId: firstAction?.id ?? '',
      paramsOverrideJson: firstAction?.defaultParamsJson ?? '{}',
      ...(preselectedGift
        ? {
            eventType: 'GIFT',
            tiktokGiftId: String(preselectedGift.giftId),
            tiktokGiftName: preselectedGift.name,
            giftCoinValue: String(preselectedGift.diamondCount),
            giftImageUrl: preselectedGift.imageUrl ?? '',
          }
        : {}),
    });
    setIsModalOpen(true);
  };

  const openEditModal = (mapping: EventMappingWithAction): void => {
    setForm({
      id: mapping.id,
      gameActionId: mapping.gameActionId,
      eventType: mapping.eventType,
      tiktokGiftId: mapping.tiktokGiftId !== null ? String(mapping.tiktokGiftId) : '',
      tiktokGiftName: mapping.tiktokGiftName ?? '',
      giftCoinValue: mapping.giftCoinValue !== null ? String(mapping.giftCoinValue) : '',
      giftImageUrl: mapping.giftImageUrl ?? '',
      threshold: mapping.threshold !== null ? String(mapping.threshold) : '100',
      chatKeyword: mapping.chatKeyword ?? '',
      paramsOverrideJson: mapping.paramsOverrideJson ?? mapping.gameAction.defaultParamsJson ?? '{}',
      cooldownMs: String(mapping.cooldownMs),
      priority: String(mapping.priority),
      streakMode: mapping.streakMode,
      isEnabled: mapping.isEnabled,
    });
    setIsModalOpen(true);
  };

  const handleSelectGiftInForm = (gift: GiftCatalogItem): void => {
    setForm((prev) => ({
      ...prev,
      tiktokGiftId: String(gift.giftId),
      tiktokGiftName: gift.name,
      giftCoinValue: String(gift.diamondCount),
      giftImageUrl: gift.imageUrl ?? '',
    }));
  };

  const handleSaveMapping = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!selectedGameId) return;

    setIsSavingMapping(true);
    try {
      const payload = {
        gameActionId: form.gameActionId,
        eventType: form.eventType,
        tiktokGiftId:
          form.eventType === 'GIFT' && form.tiktokGiftId.trim()
            ? Number(form.tiktokGiftId)
            : null,
        tiktokGiftName:
          form.eventType === 'GIFT' && form.tiktokGiftName.trim()
            ? form.tiktokGiftName.trim()
            : null,
        giftCoinValue:
          form.eventType === 'GIFT' && form.giftCoinValue.trim()
            ? Number(form.giftCoinValue)
            : null,
        giftImageUrl:
          form.eventType === 'GIFT' && form.giftImageUrl.trim()
            ? form.giftImageUrl.trim()
            : null,
        threshold:
          form.eventType === 'LIKE_THRESHOLD' && form.threshold.trim()
            ? Number(form.threshold)
            : null,
        chatKeyword:
          form.eventType === 'CHAT_COMMAND' && form.chatKeyword.trim()
            ? form.chatKeyword.trim()
            : null,
        paramsOverrideJson: form.paramsOverrideJson.trim() || '{}',
        cooldownMs: Number(form.cooldownMs) || 0,
        priority: Number(form.priority) || 0,
        streakMode: form.streakMode,
        isEnabled: form.isEnabled,
      };

      if (form.id) {
        await api.updateMapping(selectedGameId, form.id, payload);
        pushToast('success', 'Regla actualizada correctamente.');
      } else {
        await api.createMapping(selectedGameId, payload);
        pushToast('success', 'Nueva regla creada correctamente.');
      }

      setIsModalOpen(false);
      await refreshSelectedGame(selectedGameId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar la regla.';
      pushToast('error', msg);
    } finally {
      setIsSavingMapping(false);
    }
  };

  const handleToggleMapping = async (mapping: EventMappingWithAction): Promise<void> => {
    if (!selectedGameId) return;
    try {
      await api.updateMapping(selectedGameId, mapping.id, { isEnabled: !mapping.isEnabled });
      await refreshSelectedGame(selectedGameId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo cambiar el estado de la regla.';
      pushToast('error', msg);
    }
  };

  const handleDeleteMapping = (mapping: EventMappingWithAction): void => {
    if (!selectedGameId) return;
    setMappingToDelete(mapping);
  };

  const confirmDeleteMapping = async (): Promise<void> => {
    if (!selectedGameId || !mappingToDelete) return;
    setIsDeletingMapping(true);
    try {
      await api.deleteMapping(selectedGameId, mappingToDelete.id);
      await refreshSelectedGame(selectedGameId);
      setMappingToDelete(null);
      pushToast('info', 'Regla eliminada.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo eliminar la regla.';
      pushToast('error', msg);
    } finally {
      setIsDeletingMapping(false);
    }
  };

  const handleAddCustomGift = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    try {
      await api.createGift({
        giftId: Number(customGiftId),
        name: customGiftName.trim(),
        diamondCount: Number(customGiftDiamonds) || 1,
        imageUrl: customGiftUrl.trim() || null,
        countryCode: giftsCountryCode,
        isCustom: true,
      });
      await refreshGifts(giftsCountryCode);
      setShowCustomGiftModal(false);
      setCustomGiftId('');
      setCustomGiftName('');
      setCustomGiftDiamonds('1');
      setCustomGiftUrl('');
      pushToast('success', 'Regalo personalizado agregado a tu catálogo regional.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo agregar el regalo.';
      pushToast('error', msg);
    }
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Configurador de Regalos y Eventos
          </h2>
          <p className="mt-0.5 text-sm text-zinc-400">
            Personaliza tus títulos de bandos, sincroniza regalos de tu país ({giftsCountryCode}) y
            asigna acciones exclusivas para tu canal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedGameId ?? ''}
            onChange={(e) => void selectGame(e.target.value || null, true)}
            className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm font-medium text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
          >
            {games.filter((g) => g.hasAccess).length === 0 ? (
              <option value="">Sin juegos desbloqueados (revisa Suscripción)</option>
            ) : (
              games.map((g) => (
                <option key={g.id} value={g.id} disabled={!g.hasAccess}>
                  {g.hasAccess ? g.name : `${g.name} (Requiere suscripción)`}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {/* Edición en caliente de Títulos de Bandos / Columnas */}
      {selectedGameId && (
        <form
          onSubmit={(e) => void handleSaveColumnTitles(e)}
          className="grid gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:grid-cols-12 sm:items-end"
        >
          <div className="space-y-1 sm:col-span-5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-rose-300">
              <Flame className="h-3.5 w-3.5" />
              Título de Columna Sabotajes (ej. SABOTAJES, VILLANOS)
            </label>
            <input
              type="text"
              required
              maxLength={40}
              value={sabotageTitle}
              onChange={(e) => setSabotageTitle(e.target.value)}
              className="w-full rounded-xl border border-rose-500/30 bg-zinc-950 px-3 py-2 text-sm font-semibold text-white focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1 sm:col-span-5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
              <Shield className="h-3.5 w-3.5" />
              Título de Columna Ayudas (ej. AYUDAS, HÉROES)
            </label>
            <input
              type="text"
              required
              maxLength={40}
              value={helpTitle}
              onChange={(e) => setHelpTitle(e.target.value)}
              className="w-full rounded-xl border border-emerald-500/30 bg-zinc-950 px-3 py-2 text-sm font-semibold text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={isSavingTitles}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-800 px-3 py-2 text-xs font-semibold text-white transition hover:bg-zinc-700 disabled:opacity-50"
            >
              {isSavingTitles ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Guardar Títulos
            </button>
          </div>
        </form>
      )}

      {/* Columnas de Bandos (SABOTAJES / AYUDAS) con botón "+ Nueva Regla" debajo de los títulos */}
      <div className="grid gap-5 lg:grid-cols-2">
        {(
          [
            {
              key: 'sabotage' as const,
              title: sabotageTitle || 'SABOTAJES',
              items: sabotageMappings,
              accentBorder: 'border-rose-500/30',
              headerBg: 'bg-rose-500/10',
              titleColor: 'text-rose-300',
              btnClass:
                'border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25',
              Icon: Flame,
            },
            {
              key: 'help' as const,
              title: helpTitle || 'AYUDAS',
              items: helpMappings,
              accentBorder: 'border-emerald-500/30',
              headerBg: 'bg-emerald-500/10',
              titleColor: 'text-emerald-300',
              btnClass:
                'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25',
              Icon: Shield,
            },
          ] as const
        ).map((column) => {
          const BandIcon = column.Icon;
          return (
            <div
              key={column.key}
              className={`flex flex-col space-y-3 rounded-2xl border ${column.accentBorder} bg-zinc-900/50 p-4`}
            >
              {/* Título de la columna */}
              <div
                className={`flex items-center justify-between rounded-xl ${column.headerBg} px-4 py-2.5`}
              >
                <div className={`flex items-center gap-2 text-sm font-extrabold tracking-wide uppercase ${column.titleColor}`}>
                  <BandIcon className="h-4 w-4" />
                  <span>{column.title}</span>
                </div>
                <span className="rounded-full bg-zinc-950/70 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-300">
                  {column.items.length} reglas
                </span>
              </div>

              {/* Botón "+ Nueva Regla" ubicado debajo del título de cada columna */}
              <button
                type="button"
                disabled={!selectedGameId || actions.length === 0}
                onClick={() => openCreateModal(undefined, column.key)}
                className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-bold transition disabled:opacity-50 ${column.btnClass}`}
              >
                <Plus className="h-4 w-4" />
                + Nueva Regla para {column.title}
              </button>

              {column.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/40 p-6 text-center text-xs text-zinc-500">
                  Aún no tienes reglas en <strong>{column.title}</strong>. Usa el botón superior o
                  elige un regalo del catálogo.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {column.items.map((mapping) => (
                    <div
                      key={mapping.id}
                      className={`flex items-center gap-3 rounded-xl border p-3.5 transition ${
                        mapping.isEnabled
                          ? 'border-zinc-800 bg-zinc-950/70'
                          : 'border-zinc-800/50 bg-zinc-950/40 opacity-60'
                      }`}
                    >
                      {mapping.eventType === 'GIFT' ? (
                        <GiftAvatar
                          name={mapping.tiktokGiftName ?? 'Regalo'}
                          imageUrl={mapping.giftImageUrl}
                          diamondCount={mapping.giftCoinValue}
                          size="md"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-fuchsia-400">
                          <Gift className="h-5 w-5" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-white">
                            {mapping.eventType === 'GIFT'
                              ? mapping.tiktokGiftName ?? `Regalo #${mapping.tiktokGiftId}`
                              : mapping.eventType === 'LIKE_THRESHOLD'
                                ? `Cada ${mapping.threshold} Likes`
                                : mapping.eventType === 'CHAT_COMMAND'
                                  ? `Chat: ${mapping.chatKeyword}`
                                  : EVENT_TYPE_LABELS[mapping.eventType]}
                          </span>
                          {mapping.giftCoinValue !== null && mapping.eventType === 'GIFT' && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                              <Coins className="h-2.5 w-2.5" />
                              {mapping.giftCoinValue}
                            </span>
                          )}
                        </div>

                        <p className="mt-0.5 truncate text-xs text-zinc-300">
                          → <strong>{mapping.gameAction.displayName}</strong>{' '}
                          <span className="font-mono text-[10px] text-zinc-500">
                            ({mapping.gameAction.actionKey})
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-500">
                          Prioridad {mapping.priority} · Cooldown {mapping.cooldownMs}ms ·{' '}
                          {mapping.streakMode === 'PER_UNIT' ? 'Por unidad' : 'Al terminar combo'}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleMapping(mapping)}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                            mapping.isEnabled ? 'bg-emerald-500' : 'bg-zinc-700'
                          }`}
                          title={mapping.isEnabled ? 'Desactivar regla' : 'Activar regla'}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                              mapping.isEnabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(mapping)}
                          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
                          title="Editar regla"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDeleteMapping(mapping)}
                          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-400"
                          title="Eliminar regla"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Catálogo visual de regalos por país */}
      <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Catálogo Visual de Regalos TikTok ({giftsCountryCode}) — {gifts.length} disponibles
            </h3>
            <p className="text-xs text-zinc-400">
              Haz clic en cualquier regalo para crear rápidamente una regla asignada a una acción.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={giftSearch}
                onChange={(e) => setGiftSearch(e.target.value)}
                placeholder="Buscar regalo o ID..."
                className="w-48 rounded-xl border border-zinc-800 bg-zinc-950 py-1.5 pr-3 pl-8 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowCustomGiftModal(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-fuchsia-500/50"
            >
              <Plus className="h-3.5 w-3.5" />
              Regalo Personalizado
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {filteredGifts.map((gift) => (
            <button
              key={gift.id}
              type="button"
              onClick={() => openCreateModal(gift)}
              className="group flex flex-col items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3 text-center transition hover:border-fuchsia-500/60 hover:bg-zinc-900"
            >
              <GiftAvatar
                name={gift.name}
                imageUrl={gift.imageUrl}
                diamondCount={gift.diamondCount}
                size="lg"
              />
              <div className="w-full">
                <p className="truncate text-xs font-semibold text-zinc-100 group-hover:text-white">
                  {gift.name}
                </p>
                <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-amber-300">
                  <Coins className="h-3 w-3" />
                  {gift.diamondCount.toLocaleString()}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Modal Crear / Editar Regla */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                {form.id ? 'Editar Regla de Evento' : 'Nueva Regla de Evento'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveMapping(e)} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Tipo de Evento TikTok</label>
                  <select
                    value={form.eventType}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, eventType: e.target.value as EventType }))
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                  >
                    {Object.entries(EVENT_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Acción en Roblox</label>
                  <select
                    required
                    value={form.gameActionId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const found = actions.find((a) => a.id === nextId);
                      setForm((prev) => ({
                        ...prev,
                        gameActionId: nextId,
                        paramsOverrideJson: found?.defaultParamsJson ?? prev.paramsOverrideJson,
                      }));
                    }}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                  >
                    {actions.map((a) => (
                      <option key={a.id} value={a.id}>
                        [{a.category}] {a.displayName} ({a.actionKey})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {form.eventType === 'GIFT' && (
                <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
                  <div className="flex items-center gap-3">
                    <GiftAvatar
                      name={form.tiktokGiftName || 'Regalo'}
                      imageUrl={form.giftImageUrl || null}
                      diamondCount={Number(form.giftCoinValue) || 1}
                      size="md"
                    />
                    <div className="flex-1">
                      <label className="text-xs font-medium text-zinc-300">
                        Elegir rápido del catálogo ({giftsCountryCode})
                      </label>
                      <select
                        value={form.tiktokGiftId}
                        onChange={(e) => {
                          const found = gifts.find((g) => String(g.giftId) === e.target.value);
                          if (found) handleSelectGiftInForm(found);
                        }}
                        className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                      >
                        <option value="">-- Seleccionar regalo --</option>
                        {gifts.map((g) => (
                          <option key={g.id} value={String(g.giftId)}>
                            {g.name} ({g.diamondCount} diamantes — ID {g.giftId})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <label className="text-[11px] text-zinc-400">Gift ID</label>
                      <input
                        type="number"
                        value={form.tiktokGiftId}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, tiktokGiftId: e.target.value }))
                        }
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-zinc-400">Nombre Regalo</label>
                      <input
                        type="text"
                        value={form.tiktokGiftName}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, tiktokGiftName: e.target.value }))
                        }
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-zinc-400">Diamantes</label>
                      <input
                        type="number"
                        value={form.giftCoinValue}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, giftCoinValue: e.target.value }))
                        }
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
                      />
                    </div>
                  </div>
                </div>
              )}

              {form.eventType === 'LIKE_THRESHOLD' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">
                    Umbral de likes acumulados
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={form.threshold}
                    onChange={(e) => setForm((prev) => ({ ...prev, threshold: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
              )}

              {form.eventType === 'CHAT_COMMAND' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">
                    Comando en chat (ej: !tnt)
                  </label>
                  <input
                    type="text"
                    required
                    value={form.chatKeyword}
                    onChange={(e) => setForm((prev) => ({ ...prev, chatKeyword: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">Cooldown (ms)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.cooldownMs}
                    onChange={(e) => setForm((prev) => ({ ...prev, cooldownMs: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">Prioridad (0-100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.priority}
                    onChange={(e) => setForm((prev) => ({ ...prev, priority: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">Modo Racha (Streaks)</label>
                  <select
                    value={form.streakMode}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, streakMode: e.target.value as StreakMode }))
                    }
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value="ON_REPEAT_END">Al finalizar combo</option>
                    <option value="PER_UNIT">Por cada unidad</option>
                  </select>
                </div>
              </div>

              <ParamEditor
                label="Parámetros personalizados de la acción"
                valueJson={form.paramsOverrideJson}
                onChangeJson={(nextJson) =>
                  setForm((prev) => ({ ...prev, paramsOverrideJson: nextJson }))
                }
              />

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingMapping}
                  className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
                >
                  {isSavingMapping && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {form.id ? 'Guardar Cambios' : 'Crear Regla'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Regalo Personalizado */}
      {showCustomGiftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Agregar Regalo Personalizado</h3>
              <button
                type="button"
                onClick={() => setShowCustomGiftModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleAddCustomGift(e)} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">ID TikTok</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={customGiftId}
                    onChange={(e) => setCustomGiftId(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-300">Diamantes</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={customGiftDiamonds}
                    onChange={(e) => setCustomGiftDiamonds(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-300">Nombre del Regalo</label>
                <input
                  type="text"
                  required
                  value={customGiftName}
                  onChange={(e) => setCustomGiftName(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-300">URL de Imagen (opcional)</label>
                <input
                  type="url"
                  value={customGiftUrl}
                  onChange={(e) => setCustomGiftUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCustomGiftModal(false)}
                  className="rounded-xl border border-zinc-700 px-3 py-2 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500"
                >
                  Guardar Regalo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Confirmación para Eliminar Regla */}
      <ConfirmModal
        open={mappingToDelete !== null}
        variant="danger"
        title="Eliminar Regla"
        description={
          mappingToDelete
            ? `¿Eliminar la regla asociada a "${mappingToDelete.gameAction.displayName}"${mappingToDelete.tiktokGiftName ? ` (${mappingToDelete.tiktokGiftName})` : ''}? Esta acción no se puede deshacer.`
            : ''
        }
        confirmLabel="Eliminar Regla"
        isLoading={isDeletingMapping}
        onConfirm={confirmDeleteMapping}
        onCancel={() => setMappingToDelete(null)}
      />
    </div>
  );
}
