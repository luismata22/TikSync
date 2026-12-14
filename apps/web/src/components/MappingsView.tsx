import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  parseActionParamsJson,
  type EventType,
  type GameAction,
  type GiftCatalogItem,
} from '@tiksync/shared';
import {
  Check,
  Coins,
  Edit3,
  Flame,
  Gift,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { api, type EventMappingWithAction } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { ConfirmModal } from './ConfirmModal';
import { GiftAvatar } from './GiftAvatar';
import { GiftPicker } from './GiftPicker';
import { TutorialButton } from './TutorialButton';

const EVENT_TYPE_LABELS: Record<EventType, string> = {
  GIFT: 'Regalo (Gift)',
  LIKE_THRESHOLD: 'Meta de Likes',
  FOLLOW: 'Nuevo Seguidor',
  SHARE: 'Compartido',
  CHAT_COMMAND: 'Comando en Chat',
  JOIN: 'Ingreso al Live',
};

const ROBOT_CLEANER_3D_SLUG = 'robot-cleaner-3d';

const ROBOT_3D_AMOUNT_PRESETS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '100', value: 100 },
  { label: '1K', value: 1_000 },
  { label: '10K', value: 10_000 },
  { label: '100K', value: 100_000 },
  { label: '300K', value: 300_000 },
  { label: '1M', value: 1_000_000 },
  { label: '5M', value: 5_000_000 },
  { label: '30M', value: 30_000_000 },
];

function readPositiveAmount(paramsJson: string | null | undefined): number | null {
  const parsed = parseActionParamsJson(paramsJson);
  const raw = parsed['amount'];
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  return null;
}

function resolveActionDefaultAmount(action: GameAction | null | undefined): number | null {
  if (!action) return null;
  const parsed = parseActionParamsJson(action.defaultParamsJson);
  for (const key of ['amount', 'dirtAmount', 'cleanAmount'] as const) {
    const raw = parsed[key];
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      return Math.round(raw);
    }
  }
  return null;
}

function resolveMappingAmount(mapping: EventMappingWithAction): number | null {
  return readPositiveAmount(mapping.paramsOverrideJson) ?? resolveActionDefaultAmount(mapping.gameAction);
}

function formatCompactAmount(value: number): string {
  const abs = Math.abs(Math.round(value));
  if (abs >= 1_000_000_000) {
    const n = abs / 1_000_000_000;
    return `${Number.isInteger(n) ? n : Number(n.toFixed(2))}B`;
  }
  if (abs >= 1_000_000) {
    const n = abs / 1_000_000;
    return `${Number.isInteger(n) ? n : Number(n.toFixed(2))}M`;
  }
  if (abs >= 1_000) {
    const n = abs / 1_000;
    return `${Number.isInteger(n) ? n : Number(n.toFixed(2))}K`;
  }
  return String(abs);
}

function formatSignedDirtAmount(amount: number, category: string): string {
  const isSabotage = category.toLowerCase().includes('sabot');
  return `${isSabotage ? '+' : '-'}${formatCompactAmount(amount)}`;
}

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
  dirtAmount: string;
  dirtAmountTouched: boolean;
  existingParamsOverrideJson: string | null;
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
  dirtAmount: '10000',
  dirtAmountTouched: false,
  existingParamsOverrideJson: null,
  isEnabled: true,
};

export function MappingsView() {
  const { t, tr } = useTranslation();
  const games = useTikSyncStore((s) => s.games);

  const eventTypeLabel = (type: EventType): string => {
    switch (type) {
      case 'GIFT':
        return t('mappings.event.GIFT');
      case 'LIKE_THRESHOLD':
        return t('mappings.event.LIKE_THRESHOLD');
      case 'FOLLOW':
        return t('mappings.event.FOLLOW');
      case 'SHARE':
        return t('mappings.event.SHARE');
      case 'CHAT_COMMAND':
        return t('mappings.event.CHAT_COMMAND');
      case 'JOIN':
        return t('mappings.event.JOIN');
    }
  };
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
  const [visibleCatalogLimit, setVisibleCatalogLimit] = useState(60);
  const [isSyncingCatalog, setIsSyncingCatalog] = useState(false);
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
      (g) =>
        g.name.toLowerCase().includes(q) ||
        String(g.diamondCount).includes(q) ||
        String(g.giftId).includes(q),
    );
  }, [gifts, giftSearch]);

  const visibleCatalogGifts = useMemo(
    () => filteredGifts.slice(0, visibleCatalogLimit),
    [filteredGifts, visibleCatalogLimit],
  );

  const handleSyncCatalogGifts = async (): Promise<void> => {
    setIsSyncingCatalog(true);
    try {
      const res = await api.syncTikTokGifts({
        countryCode: giftsCountryCode,
        force: true,
      });
      await refreshGifts(res.countryCode);
      if (selectedGameId) {
        await refreshSelectedGame(selectedGameId);
      }
      pushToast('success', res.message);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo sincronizar el catálogo de TikTok.', 'Could not sync TikTok gift catalog.');
      pushToast('error', msg);
    } finally {
      setIsSyncingCatalog(false);
    }
  };

  const actions = selectedGameDetail?.actions ?? [];
  const mappings = selectedGameDetail?.mappings ?? [];
  const isRobotCleaner3D = selectedGameDetail?.slug === ROBOT_CLEANER_3D_SLUG;

  const sabotageActions = useMemo(
    () => actions.filter((a) => a.category.toLowerCase().includes('sabot')),
    [actions],
  );
  const helpActions = useMemo(
    () => actions.filter((a) => !a.category.toLowerCase().includes('sabot')),
    [actions],
  );

  const mappedActionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of mappings) {
      counts.set(m.gameActionId, (counts.get(m.gameActionId) ?? 0) + 1);
    }
    return counts;
  }, [mappings]);

  const selectedFormAction = useMemo(
    () => actions.find((a) => a.id === form.gameActionId) ?? null,
    [actions, form.gameActionId],
  );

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
      pushToast('success', t('mappings.titlesSaved'));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('mappings.titlesError');
      pushToast('error', msg);
    } finally {
      setIsSavingTitles(false);
    }
  };

  const openCreateModal = (
    preselectedGift?: GiftCatalogItem,
    preferredBand?: 'sabotage' | 'help',
    preselectedActionId?: string,
  ): void => {
    const explicitAction = preselectedActionId
      ? actions.find((a) => a.id === preselectedActionId)
      : undefined;
    const preferredAction =
      explicitAction ??
      (preferredBand === 'sabotage'
        ? sabotageActions[0]
        : preferredBand === 'help'
          ? helpActions[0]
          : undefined);

    const firstAction = preferredAction ?? actions[0];
    const defaultAmount = resolveActionDefaultAmount(firstAction) ?? 10_000;
    setForm({
      ...EMPTY_FORM,
      gameActionId: firstAction?.id ?? '',
      dirtAmount: String(defaultAmount),
      dirtAmountTouched: false,
      existingParamsOverrideJson: null,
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
    const resolvedAmount = resolveMappingAmount(mapping) ?? 10_000;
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
      dirtAmount: String(resolvedAmount),
      dirtAmountTouched: true,
      existingParamsOverrideJson: mapping.paramsOverrideJson,
      isEnabled: mapping.isEnabled,
    });
    setIsModalOpen(true);
  };

  const handleSelectActionInForm = (action: GameAction): void => {
    setForm((prev) => ({
      ...prev,
      gameActionId: action.id,
      ...(isRobotCleaner3D && !prev.dirtAmountTouched
        ? { dirtAmount: String(resolveActionDefaultAmount(action) ?? 10_000) }
        : {}),
    }));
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

    if (form.eventType === 'GIFT' && !form.tiktokGiftId.trim()) {
      pushToast('warning', t('mappings.selectGiftError'));
      return;
    }

    if (!form.gameActionId) {
      pushToast('warning', t('mappings.selectActionError'));
      return;
    }

    let resolvedParamsOverrideJson: string | null = null;
    if (isRobotCleaner3D) {
      const parsedAmount = Number(form.dirtAmount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        pushToast(
          'warning',
          tr(
            'Ingresa una cantidad válida de puntos de suciedad / limpieza mayor a 0.',
            'Enter a valid dirt / cleaning amount greater than 0.',
          ),
        );
        return;
      }
      const existingOverride = parseActionParamsJson(form.existingParamsOverrideJson);
      resolvedParamsOverrideJson = JSON.stringify({
        ...existingOverride,
        amount: Math.round(parsedAmount),
      });
    }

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
        paramsOverrideJson: resolvedParamsOverrideJson,
        cooldownMs: 1500,
        priority: 10,
        streakMode: 'ON_REPEAT_END' as const,
        isEnabled: form.isEnabled,
      };

      if (form.id) {
        await api.updateMapping(selectedGameId, form.id, {
          gameActionId: payload.gameActionId,
          eventType: payload.eventType,
          tiktokGiftId: payload.tiktokGiftId,
          tiktokGiftName: payload.tiktokGiftName,
          giftCoinValue: payload.giftCoinValue,
          giftImageUrl: payload.giftImageUrl,
          threshold: payload.threshold,
          chatKeyword: payload.chatKeyword,
          paramsOverrideJson: resolvedParamsOverrideJson,
          isEnabled: payload.isEnabled,
        });
        pushToast('success', t('mappings.ruleUpdated'));
      } else {
        await api.createMapping(selectedGameId, payload);
        pushToast('success', t('mappings.ruleCreated'));
      }

      setIsModalOpen(false);
      await refreshSelectedGame(selectedGameId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('mappings.saveRuleError');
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
      const msg = err instanceof Error ? err.message : t('mappings.toggleRuleError');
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
      pushToast('info', t('mappings.ruleDeleted'));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('mappings.deleteRuleError');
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
      pushToast(
        'success',
        tr(
          'Regalo personalizado agregado a tu catálogo regional.',
          'Custom gift added to your regional catalog.',
        ),
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo agregar el regalo.', 'Could not add custom gift.');
      pushToast('error', msg);
    }
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            {tr('Configurador de Regalos y Eventos', 'Gifts & Events Configurator')}
          </h2>
          <p className="mt-0.5 text-sm text-zinc-400">
            {tr(
              `Personaliza tus títulos de bandos, sincroniza regalos de tu país (${giftsCountryCode}) y asigna acciones exclusivas para tu canal.`,
              `Customize your team column titles, sync gifts for your country (${giftsCountryCode}), and map actions for your channel.`,
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TutorialButton section="rules" />
          <select
            value={selectedGameId ?? ''}
            onChange={(e) => void selectGame(e.target.value || null, true)}
            className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm font-medium text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
          >
            {games.filter((g) => g.hasAccess).length === 0 ? (
              <option value="">
                {tr('Sin juegos desbloqueados (revisa Suscripción)', 'No unlocked games (check Subscription)')}
              </option>
            ) : (
              games.map((g) => (
                <option key={g.id} value={g.id} disabled={!g.hasAccess}>
                  {g.hasAccess ? g.name : `${g.name} (${t('games.locked')})`}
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
              {tr(
                'Título de Columna Sabotajes (ej. SABOTAJES, VILLANOS)',
                'Sabotages Column Title (e.g. SABOTAGES, VILLAINS)',
              )}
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
              {tr(
                'Título de Columna Ayudas (ej. AYUDAS, HÉROES)',
                'Boosts Column Title (e.g. BOOSTS, HEROES)',
              )}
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
              {t('mappings.saveTitles')}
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
                  {column.items.length} {tr('reglas', 'rules')}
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
                {tr(`+ Nueva Regla para ${column.title}`, `+ New Rule for ${column.title}`)}
              </button>

              {column.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/40 p-6 text-center text-xs text-zinc-500">
                  {tr('Aún no tienes reglas en', 'No rules yet in')} <strong>{column.title}</strong>.{' '}
                  {tr(
                    'Usa el botón superior o elige un regalo del catálogo.',
                    'Use the button above or pick a gift from the catalog.',
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {column.items.map((mapping) => {
                    const configuredAmount = isRobotCleaner3D ? resolveMappingAmount(mapping) : null;
                    const isSabotageMapping = mapping.gameAction.category
                      .toLowerCase()
                      .includes('sabot');
                    return (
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
                            name={mapping.tiktokGiftName ?? tr('Regalo', 'Gift')}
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
                                ? mapping.tiktokGiftName ?? `${tr('Regalo', 'Gift')} #${mapping.tiktokGiftId}`
                                : mapping.eventType === 'LIKE_THRESHOLD'
                                  ? tr(`Cada ${mapping.threshold} Likes`, `Every ${mapping.threshold} Likes`)
                                  : mapping.eventType === 'CHAT_COMMAND'
                                    ? `Chat: ${mapping.chatKeyword}`
                                    : eventTypeLabel(mapping.eventType)}
                            </span>
                            {mapping.giftCoinValue !== null && mapping.eventType === 'GIFT' && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                <Coins className="h-2.5 w-2.5" />
                                {mapping.giftCoinValue}
                              </span>
                            )}
                            {configuredAmount !== null && (
                              <span
                                title={
                                  isSabotageMapping
                                    ? tr(
                                        `+${configuredAmount.toLocaleString()} puntos de suciedad`,
                                        `+${configuredAmount.toLocaleString()} dirt points`,
                                      )
                                    : tr(
                                        `-${configuredAmount.toLocaleString()} puntos de limpieza`,
                                        `-${configuredAmount.toLocaleString()} cleaning points`,
                                      )
                                }
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-extrabold ${
                                  isSabotageMapping
                                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                }`}
                              >
                                {formatSignedDirtAmount(configuredAmount, mapping.gameAction.category)}
                              </span>
                            )}
                          </div>

                          <p className="mt-0.5 truncate text-xs text-zinc-200">
                            → <strong>{mapping.gameAction.displayName}</strong>
                          </p>
                          {mapping.gameAction.description && (
                            <p className="mt-0.5 line-clamp-1 text-[11px] text-zinc-500">
                              {mapping.gameAction.description}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleToggleMapping(mapping)}
                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                              mapping.isEnabled ? 'bg-emerald-500' : 'bg-zinc-700'
                            }`}
                            title={
                              mapping.isEnabled
                                ? tr('Desactivar regla', 'Disable rule')
                                : tr('Activar regla', 'Enable rule')
                            }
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
                            title={t('mappings.editRuleTitle')}
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleDeleteMapping(mapping)}
                            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-400"
                            title={tr('Eliminar regla', 'Delete rule')}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Catálogo de Acciones del Juego organizadas en Sabotajes y Ayudas */}
      {selectedGameId && actions.length > 0 && (
        <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">
                {tr(
                  `Catálogo de Acciones de ${selectedGameDetail?.name ?? 'este juego'} (${actions.length} disponibles)`,
                  `Actions Catalog for ${selectedGameDetail?.name ?? 'this game'} (${actions.length} available)`,
                )}
              </h3>
              <p className="text-xs text-zinc-400">
                {tr('Haz clic en cualquier acción de', 'Click any action under')}{' '}
                <span className="font-semibold text-rose-300">{sabotageTitle || 'SABOTAJES'}</span>{' '}
                {tr('o', 'or')}{' '}
                <span className="font-semibold text-emerald-300">{helpTitle || 'AYUDAS'}</span>{' '}
                {tr(
                  'para asignarla directamente a un regalo o evento de TikTok.',
                  'to assign it directly to a TikTok gift or event.',
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-300">
                <Flame className="h-3 w-3" />
                {sabotageActions.length} {t('mappings.sabotagesCol')}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
                <Shield className="h-3 w-3" />
                {helpActions.length} {t('mappings.helpsCol')}
              </span>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {(
              [
                {
                  key: 'sabotage' as const,
                  heading: sabotageTitle || 'SABOTAJES',
                  list: sabotageActions,
                  borderClass: 'border-rose-500/25',
                  bgClass: 'bg-rose-950/15',
                  headingColor: 'text-rose-300',
                  badgeClass: 'bg-rose-500/15 text-rose-200',
                  hoverClass: 'hover:border-rose-500/55 hover:bg-rose-950/30',
                  Icon: Flame,
                },
                {
                  key: 'help' as const,
                  heading: helpTitle || 'AYUDAS',
                  list: helpActions,
                  borderClass: 'border-emerald-500/25',
                  bgClass: 'bg-emerald-950/15',
                  headingColor: 'text-emerald-300',
                  badgeClass: 'bg-emerald-500/15 text-emerald-200',
                  hoverClass: 'hover:border-emerald-500/55 hover:bg-emerald-950/30',
                  Icon: Shield,
                },
              ] as const
            ).map((group) => {
              const GroupIcon = group.Icon;
              return (
                <div
                  key={group.key}
                  className={`space-y-2.5 rounded-xl border ${group.borderClass} ${group.bgClass} p-3.5`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wide uppercase ${group.headingColor}`}
                    >
                      <GroupIcon className="h-3.5 w-3.5" />
                      {group.heading} ({group.list.length})
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {group.list.map((action) => {
                      const assignedCount = mappedActionCounts.get(action.id) ?? 0;
                      const defaultActionAmount = isRobotCleaner3D
                        ? resolveActionDefaultAmount(action)
                        : null;
                      return (
                        <button
                          key={action.id}
                          type="button"
                          onClick={() => openCreateModal(undefined, group.key, action.id)}
                          className={`group flex flex-col justify-between rounded-xl border border-zinc-800/90 bg-zinc-950/80 p-3 text-left transition ${group.hoverClass}`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-bold text-white">{action.displayName}</p>
                              {assignedCount > 0 && (
                                <span
                                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${group.badgeClass}`}
                                >
                                  {assignedCount}{' '}
                                  {assignedCount === 1 ? tr('regla', 'rule') : tr('reglas', 'rules')}
                                </span>
                              )}
                            </div>
                            {action.description && (
                              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-zinc-400">
                                {action.description}
                              </p>
                            )}
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-2 pt-1">
                            {defaultActionAmount !== null ? (
                              <span
                                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${group.badgeClass}`}
                              >
                                {tr('Base', 'Base')}{' '}
                                {formatSignedDirtAmount(defaultActionAmount, action.category)}
                              </span>
                            ) : (
                              <span />
                            )}
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-fuchsia-300 opacity-80 group-hover:opacity-100">
                              <Plus className="h-3 w-3" />
                              {tr('Asignar regalo', 'Assign gift')}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Catálogo visual de regalos por país */}
      <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">
              {tr(
                `Catálogo Visual de Regalos TikTok (${giftsCountryCode}) — ${gifts.length} disponibles`,
                `Visual TikTok Gift Catalog (${giftsCountryCode}) — ${gifts.length} available`,
              )}
            </h3>
            <p className="text-xs text-zinc-400">
              {tr(
                'Haz clic en cualquier regalo para crear rápidamente una regla asignada a una acción.',
                'Click any gift to quickly create a rule mapped to a game action.',
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={giftSearch}
                onChange={(e) => {
                  setGiftSearch(e.target.value);
                  setVisibleCatalogLimit(60);
                }}
                placeholder={tr(
                  'Buscar por nombre, monedas o ID...',
                  'Search by name, coins, or ID...',
                )}
                className="w-56 rounded-xl border border-zinc-800 bg-zinc-950 py-1.5 pr-3 pl-8 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={isSyncingCatalog}
              onClick={() => void handleSyncCatalogGifts()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/15 px-3 py-1.5 text-xs font-semibold text-fuchsia-200 transition hover:bg-fuchsia-500/25 disabled:opacity-50"
            >
              {isSyncingCatalog ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {tr('Sincronizar TikTok', 'Sync TikTok')}
            </button>

            <button
              type="button"
              onClick={() => setShowCustomGiftModal(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-fuchsia-500/50"
            >
              <Plus className="h-3.5 w-3.5" />
              {tr('Regalo Personalizado', 'Custom Gift')}
            </button>
          </div>
        </div>

        {visibleCatalogGifts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/40 py-10 text-center text-xs text-zinc-500">
            {t('giftPicker.empty', { query: giftSearch })}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {visibleCatalogGifts.map((gift) => (
                <button
                  key={gift.id}
                  type="button"
                  onClick={() => openCreateModal(gift)}
                  title={`${gift.name} — ${t('giftPicker.coins', { count: gift.diamondCount.toLocaleString() })} (ID ${gift.giftId})`}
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

            {filteredGifts.length > visibleCatalogLimit && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/70 pt-3">
                <span className="text-xs text-zinc-400">
                  {tr(
                    `Mostrando ${visibleCatalogGifts.length} de ${filteredGifts.length} regalos`,
                    `Showing ${visibleCatalogGifts.length} of ${filteredGifts.length} gifts`,
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibleCatalogLimit((prev) => prev + 60)}
                    className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-fuchsia-500/60 hover:text-white"
                  >
                    {tr('Cargar más (+60)', 'Load more (+60)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleCatalogLimit(filteredGifts.length)}
                    className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-400 transition hover:text-zinc-200"
                  >
                    {tr(`Ver todos (${filteredGifts.length})`, `View all (${filteredGifts.length})`)}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal Simplificado: Crear / Editar Regla */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white">
                  {form.id ? t('mappings.editRuleTitle') : tr('Nueva Regla Interactiva', 'New Interactive Rule')}
                </h3>
                <p className="text-xs text-zinc-400">
                  {tr(
                    'Elige el regalo o evento de TikTok y selecciona qué ocurrirá en tu partida en vivo.',
                    'Choose the TikTok gift or event and pick what happens in your live game session.',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveMapping(e)} className="space-y-5">
              {/* Paso 1: Disparador de TikTok */}
              <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <label className="text-xs font-bold tracking-wide text-cyan-300 uppercase">
                    {tr(
                      '1. ¿Qué dispara esta regla en TikTok Live?',
                      '1. What triggers this rule on TikTok Live?',
                    )}
                  </label>
                  <select
                    value={form.eventType}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, eventType: e.target.value as EventType }))
                    }
                    className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                  >
                    {(Object.keys(EVENT_TYPE_LABELS) as EventType[]).map((k) => (
                      <option key={k} value={k}>
                        {eventTypeLabel(k)}
                      </option>
                    ))}
                  </select>
                </div>

                {form.eventType === 'GIFT' && (
                  <GiftPicker
                    gifts={gifts}
                    countryCode={giftsCountryCode}
                    selectedGiftId={form.tiktokGiftId}
                    selectedGiftName={form.tiktokGiftName}
                    selectedGiftCoins={form.giftCoinValue}
                    selectedGiftImageUrl={form.giftImageUrl}
                    onSelectGift={handleSelectGiftInForm}
                  />
                )}

                {form.eventType === 'LIKE_THRESHOLD' && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-300">
                      {tr(
                        '¿Cada cuántos likes acumulados se activa?',
                        'Trigger every how many accumulated likes?',
                      )}
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={form.threshold}
                      onChange={(e) => setForm((prev) => ({ ...prev, threshold: e.target.value }))}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                    />
                  </div>
                )}

                {form.eventType === 'CHAT_COMMAND' && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-300">
                      {tr(
                        'Palabra o comando en el chat (ej: !saltar)',
                        'Chat word or command (e.g. !jump)',
                      )}
                    </label>
                    <input
                      type="text"
                      required
                      value={form.chatKeyword}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, chatKeyword: e.target.value }))
                      }
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Paso 2: Selector visual de Acción del Juego agrupada en Ayudas y Sabotajes */}
              <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold tracking-wide text-fuchsia-300 uppercase">
                    {tr('2. ¿Qué acción ocurrirá en el juego?', '2. What action will happen in-game?')}
                  </label>
                  <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                    <Sparkles className="h-3 w-3 text-cyan-400" />
                    {tr('Parámetros equilibrados automáticamente', 'Parameters balanced automatically')}
                  </span>
                </div>

                <div className="max-h-64 space-y-4 overflow-y-auto pr-1">
                  {helpActions.length > 0 && (
                    <div className="space-y-2">
                      <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wide text-emerald-300 uppercase">
                        <Shield className="h-3.5 w-3.5" />
                        {helpTitle || 'AYUDAS'} ({helpActions.length})
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {helpActions.map((action) => {
                          const selected = form.gameActionId === action.id;
                          return (
                            <button
                              key={action.id}
                              type="button"
                              onClick={() => handleSelectActionInForm(action)}
                              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                                selected
                                  ? 'border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400/40'
                                  : 'border-zinc-800 bg-zinc-900/75 hover:border-emerald-500/40'
                              }`}
                            >
                              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300">
                                <Shield className="h-4 w-4" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1.5">
                                  <p className="truncate text-xs font-bold text-white">
                                    {action.displayName}
                                  </p>
                                  {selected && (
                                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                                  )}
                                </div>
                                <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-zinc-400">
                                  {action.description ||
                                    tr(
                                      'Otorga una ventaja al jugador dentro del juego.',
                                      'Grants an advantage to the player in-game.',
                                    )}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {sabotageActions.length > 0 && (
                    <div className="space-y-2">
                      <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wide text-rose-300 uppercase">
                        <Flame className="h-3.5 w-3.5" />
                        {sabotageTitle || 'SABOTAJES'} ({sabotageActions.length})
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {sabotageActions.map((action) => {
                          const selected = form.gameActionId === action.id;
                          return (
                            <button
                              key={action.id}
                              type="button"
                              onClick={() => handleSelectActionInForm(action)}
                              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                                selected
                                  ? 'border-rose-400 bg-rose-500/15 ring-1 ring-rose-400/40'
                                  : 'border-zinc-800 bg-zinc-900/75 hover:border-rose-500/40'
                              }`}
                            >
                              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 text-rose-300">
                                <Flame className="h-4 w-4" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1.5">
                                  <p className="truncate text-xs font-bold text-white">
                                    {action.displayName}
                                  </p>
                                  {selected && (
                                    <Check className="h-3.5 w-3.5 shrink-0 text-rose-300" />
                                  )}
                                </div>
                                <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-zinc-400">
                                  {action.description ||
                                    tr(
                                      'Lanza un obstáculo o trampa contra el jugador dentro del juego.',
                                      'Launches an obstacle or trap against the player in-game.',
                                    )}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {selectedFormAction?.description && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                      selectedFormAction.category.toLowerCase().includes('sabot')
                        ? 'border-rose-500/25 bg-rose-950/20 text-rose-200'
                        : 'border-emerald-500/25 bg-emerald-950/20 text-emerald-200'
                    }`}
                  >
                    {selectedFormAction.category.toLowerCase().includes('sabot') ? (
                      <Flame className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                    ) : (
                      <Shield className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    )}
                    <p className="leading-relaxed">
                      <strong>{selectedFormAction.displayName}:</strong>{' '}
                      {selectedFormAction.description}
                    </p>
                  </div>
                )}
              </div>

              {/* Campo visual de Cantidad (Suciedad / Limpieza) exclusivo para Robot Cleaner 3D */}
              {isRobotCleaner3D && (() => {
                const isSabotageSelected = selectedFormAction
                  ? selectedFormAction.category.toLowerCase().includes('sabot')
                  : true;
                const parsedPreview = Number(form.dirtAmount);
                const hasValidPreview = Number.isFinite(parsedPreview) && parsedPreview > 0;
                const signedPreview = hasValidPreview
                  ? `${isSabotageSelected ? '+' : '-'}${formatCompactAmount(parsedPreview)}`
                  : null;

                return (
                  <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950/70 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="robot3d-dirt-amount"
                        className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-amber-300 uppercase"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        {tr(
                          '3. Cantidad (puntos de suciedad / limpieza)',
                          '3. Amount (dirt / cleaning points)',
                        )}
                      </label>
                      {signedPreview && (
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-xs font-extrabold ${
                            isSabotageSelected
                              ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                              : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {signedPreview}{' '}
                          {isSabotageSelected
                            ? tr('suciedad', 'dirt')
                            : tr('limpieza', 'clean')}
                        </span>
                      )}
                    </div>

                    <div className="relative">
                      <input
                        id="robot3d-dirt-amount"
                        type="number"
                        min={1}
                        step={1}
                        required
                        value={form.dirtAmount}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            dirtAmount: e.target.value,
                            dirtAmountTouched: true,
                          }))
                        }
                        placeholder="10000"
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 pr-16 pl-3.5 font-mono text-sm font-bold text-white focus:border-fuchsia-500 focus:outline-none"
                      />
                      <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[11px] font-semibold text-zinc-400">
                        {tr('pts', 'pts')}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                      {ROBOT_3D_AMOUNT_PRESETS.map((preset) => {
                        const isActive = Number(form.dirtAmount) === preset.value;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() =>
                              setForm((prev) => ({
                                ...prev,
                                dirtAmount: String(preset.value),
                                dirtAmountTouched: true,
                              }))
                            }
                            className={`rounded-lg border px-2 py-1.5 font-mono text-xs font-bold transition ${
                              isActive
                                ? isSabotageSelected
                                  ? 'border-rose-400 bg-rose-500/25 text-rose-200 shadow-sm shadow-rose-500/20'
                                  : 'border-emerald-400 bg-emerald-500/25 text-emerald-200 shadow-sm shadow-emerald-500/20'
                                : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-fuchsia-500/50 hover:text-white'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <p className="text-[11px] leading-relaxed text-zinc-400">
                      {isSabotageSelected
                        ? tr(
                            'Esta acción es de sabotaje: al activarse sumará esta cantidad de suciedad al contador del juego.',
                            'This is a sabotage action: when triggered it will add this amount of dirt to the game counter.',
                          )
                        : tr(
                            'Esta acción es de ayuda: al activarse restará esta cantidad de suciedad del contador del juego.',
                            'This is a boost action: when triggered it will subtract this amount of dirt from the game counter.',
                          )}
                    </p>
                  </div>
                );
              })()}

              {/* Paso 3: Interruptor simple Activa / Inactiva */}
              <div className="flex items-center justify-between rounded-2xl border border-zinc-800 bg-zinc-950/70 px-4 py-3.5">
                <div>
                  <p className="text-xs font-bold text-white">
                    {tr('Estado de la regla', 'Rule status')}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    {form.isEnabled
                      ? tr(
                          'Activa: se ejecutará inmediatamente cuando llegue el evento en tu live.',
                          'Active: will trigger immediately when the event arrives in your live.',
                        )
                      : tr(
                          'Inactiva: guardada pero pausada temporalmente.',
                          'Inactive: saved but temporarily paused.',
                        )}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.isEnabled}
                  onClick={() => setForm((prev) => ({ ...prev, isEnabled: !prev.isEnabled }))}
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                    form.isEnabled
                      ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      form.isEnabled ? 'bg-emerald-400' : 'bg-zinc-600'
                    }`}
                  />
                  {form.isEnabled ? t('common.active') : t('common.inactive')}
                </button>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSavingMapping}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 px-5 py-2 text-xs font-bold text-white shadow-md shadow-fuchsia-600/20 hover:brightness-110 disabled:opacity-50"
                >
                  {isSavingMapping && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {form.id ? t('common.saveChanges') : t('mappings.createRule')}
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
              <h3 className="text-base font-bold text-white">
                {tr('Agregar Regalo Personalizado', 'Add Custom Gift')}
              </h3>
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
                  <label className="text-xs text-zinc-300">{tr('ID TikTok', 'TikTok ID')}</label>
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
                  <label className="text-xs text-zinc-300">{tr('Diamantes', 'Diamonds')}</label>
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
                <label className="text-xs text-zinc-300">{tr('Nombre del Regalo', 'Gift Name')}</label>
                <input
                  type="text"
                  required
                  value={customGiftName}
                  onChange={(e) => setCustomGiftName(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-300">
                  {tr('URL de Imagen (opcional)', 'Image URL (optional)')}
                </label>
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
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500"
                >
                  {tr('Guardar Regalo', 'Save Gift')}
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
        title={t('mappings.ruleDeleteTitle')}
        description={
          mappingToDelete
            ? tr(
                `¿Eliminar la regla asociada a "${mappingToDelete.gameAction.displayName}"${mappingToDelete.tiktokGiftName ? ` (${mappingToDelete.tiktokGiftName})` : ''}? Esta acción no se puede deshacer.`,
                `Delete the rule linked to "${mappingToDelete.gameAction.displayName}"${mappingToDelete.tiktokGiftName ? ` (${mappingToDelete.tiktokGiftName})` : ''}? This action cannot be undone.`,
              )
            : ''
        }
        confirmLabel={tr('Eliminar Regla', 'Delete Rule')}
        isLoading={isDeletingMapping}
        onConfirm={confirmDeleteMapping}
        onCancel={() => setMappingToDelete(null)}
      />
    </div>
  );
}
