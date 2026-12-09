import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type GiftCatalogItem,
  type RobloxAssetUploadStatus,
} from '@tiksync/shared';
import {
  AlertTriangle,
  AtSign,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Coins,
  Gift,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Save,
  Search,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { api } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { CountrySelector } from './CountrySelector';
import { GiftAvatar } from './GiftAvatar';

const INITIAL_ADMIN_LIMIT = 50;

const INITIAL_UPLOAD_STATUS: RobloxAssetUploadStatus = {
  isUploading: false,
  total: 0,
  processed: 0,
  failed: 0,
  lastError: null,
};

export function AdminGiftsPanel() {
  const { t, tr } = useTranslation();
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [countryCode, setCountryCode] = useState<string>('VE');
  const [search, setSearch] = useState<string>('');
  const [syncUsername, setSyncUsername] = useState<string>('');
  const [gifts, setGifts] = useState<GiftCatalogItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [draftAssets, setDraftAssets] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState<number>(INITIAL_ADMIN_LIMIT);
  const [uploadStatus, setUploadStatus] = useState<RobloxAssetUploadStatus>(INITIAL_UPLOAD_STATUS);

  const wasUploadingRef = useRef<boolean>(false);
  const lastRefreshProcessedRef = useRef<number>(0);

  const applyGiftsResponse = useCallback((items: GiftCatalogItem[], preserveDirtyDrafts = false) => {
    setGifts((prevGifts) => {
      const prevById = new Map(prevGifts.map((g) => [g.id, g]));
      setDraftAssets((prevDrafts) => {
        const nextDrafts: Record<string, string> = {};
        for (const g of items) {
          const prevGift = prevById.get(g.id);
          const prevDraft = prevDrafts[g.id];
          const wasDirty =
            preserveDirtyDrafts &&
            prevGift !== undefined &&
            prevDraft !== undefined &&
            prevDraft.trim() !== (prevGift.robloxAssetId ?? '').trim();

          nextDrafts[g.id] = wasDirty ? prevDraft : (g.robloxAssetId ?? '');
        }
        return nextDrafts;
      });
      return items;
    });
  }, []);

  const loadGifts = useCallback(
    async (silent = false) => {
      if (!silent) {
        setIsLoading(true);
      }
      try {
        const res = await api.adminListGifts({ countryCode });
        applyGiftsResponse(res.gifts, silent);
        if (!silent) {
          setVisibleLimit(INITIAL_ADMIN_LIMIT);
        }
      } catch (err: unknown) {
        if (!silent) {
          const msg = err instanceof Error ? err.message : t('store.loadGiftsError');
          pushToast('error', msg);
        }
      } finally {
        if (!silent) {
          setIsLoading(false);
        }
      }
    },
    [countryCode, applyGiftsResponse, pushToast, t],
  );

  const fetchUploadStatus = useCallback(async () => {
    try {
      const status = await api.getRobloxGiftUploadStatus();
      setUploadStatus(status);

      // Refrescar silenciosamente la tabla mientras avanza la subida y al finalizar
      if (status.isUploading) {
        wasUploadingRef.current = true;
        if (status.processed - lastRefreshProcessedRef.current >= 5) {
          lastRefreshProcessedRef.current = status.processed;
          void loadGifts(true);
        }
      } else if (wasUploadingRef.current) {
        wasUploadingRef.current = false;
        lastRefreshProcessedRef.current = status.processed;
        void loadGifts(true);
        if (status.total > 0) {
          const okCount = Math.max(0, status.processed - status.failed);
          pushToast(
            status.failed > 0 ? 'info' : 'success',
            tr(
              `Subida a Roblox finalizada: ${okCount}/${status.total} imágenes creadas${status.failed > 0 ? ` (${status.failed} con error)` : ''}.`,
              `Roblox upload finished: ${okCount}/${status.total} images created${status.failed > 0 ? ` (${status.failed} failed)` : ''}.`,
            ),
          );
        }
      }
    } catch {
      // Ignorar fallos transitorios de polling de estado
    }
  }, [loadGifts, pushToast, tr]);

  useEffect(() => {
    void loadGifts();
  }, [loadGifts]);

  useEffect(() => {
    void fetchUploadStatus();
  }, [fetchUploadStatus]);

  useEffect(() => {
    if (!uploadStatus.isUploading) return;
    const timer = window.setInterval(() => {
      void fetchUploadStatus();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [uploadStatus.isUploading, fetchUploadStatus]);

  const handleSyncFromTikTok = async (): Promise<void> => {
    setIsSyncing(true);
    setSyncMessage(null);
    try {
      const cleanUser = syncUsername.trim().replace(/^@+/, '');
      const res = await api.adminSyncGifts({
        countryCode,
        username: cleanUser || undefined,
        force: true,
      });
      applyGiftsResponse(res.gifts);
      setVisibleLimit(INITIAL_ADMIN_LIMIT);
      setSyncMessage(res.message);
      pushToast('success', res.message);

      if (res.robloxUploadStatus) {
        setUploadStatus(res.robloxUploadStatus);
        if (res.robloxUploadStatus.isUploading) {
          wasUploadingRef.current = true;
          lastRefreshProcessedRef.current = res.robloxUploadStatus.processed;
        }
      } else {
        void fetchUploadStatus();
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr(
              'No se pudo sincronizar el catálogo oficial de TikTok.',
              'Could not sync official TikTok gift catalog.',
            );
      pushToast('error', msg);
    } finally {
      setIsSyncing(false);
    }
  };

  const withTikTokImageCount = useMemo(
    () => gifts.filter((g) => Boolean(g.imageUrl?.trim())).length,
    [gifts],
  );

  const syncedInRobloxCount = useMemo(
    () => gifts.filter((g) => Boolean(g.robloxAssetId?.trim())).length,
    [gifts],
  );

  const uploadPercent = useMemo(() => {
    if (uploadStatus.total <= 0) return 0;
    return Math.min(100, Math.round((uploadStatus.processed / uploadStatus.total) * 100));
  }, [uploadStatus.processed, uploadStatus.total]);

  const filteredGifts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return gifts;
    return gifts.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        String(g.giftId).includes(q) ||
        String(g.diamondCount).includes(q) ||
        (g.robloxAssetId ?? '').toLowerCase().includes(q),
    );
  }, [gifts, search]);

  const visibleGifts = useMemo(
    () => filteredGifts.slice(0, visibleLimit),
    [filteredGifts, visibleLimit],
  );

  const handleSaveAssetId = async (gift: GiftCatalogItem): Promise<void> => {
    const rawValue = (draftAssets[gift.id] ?? '').trim();
    setSavingId(gift.id);
    try {
      const updated = await api.adminUpdateGift(gift.id, {
        robloxAssetId: rawValue.length > 0 ? rawValue : null,
        applyAllRegions: true,
      });
      setGifts((prev) =>
        prev.map((item) =>
          item.id === gift.id ? { ...item, robloxAssetId: updated.robloxAssetId } : item,
        ),
      );
      setDraftAssets((prev) => ({
        ...prev,
        [gift.id]: updated.robloxAssetId ?? '',
      }));
      pushToast(
        'success',
        tr(
          `Icono de Roblox actualizado para "${gift.name}".`,
          `Roblox icon updated for "${gift.name}".`,
        ),
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : tr('No se pudo guardar el Asset ID de Roblox.', 'Could not save Roblox Asset ID.');
      pushToast('error', msg);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold text-white">
              <Gift className="h-5 w-5 text-fuchsia-400" />
              {t('admin.gifts.title')}
              <span className="rounded-full border border-fuchsia-500/40 bg-fuchsia-500/15 px-2.5 py-0.5 text-xs font-semibold text-fuchsia-200">
                {gifts.length.toLocaleString()} {tr('sincronizados', 'synced')}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300">
                <ImageIcon className="h-3 w-3" />
                {withTikTokImageCount.toLocaleString()} {tr('con imagen TikTok', 'with TikTok image')}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                {syncedInRobloxCount.toLocaleString()} {tr('en Roblox', 'in Roblox')}
              </span>
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              {t('admin.gifts.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CountrySelector
              value={countryCode}
              onChange={setCountryCode}
              compact
              className="w-56"
            />

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setVisibleLimit(INITIAL_ADMIN_LIMIT);
                }}
                placeholder={tr('Buscar nombre, monedas, ID...', 'Search name, coins, ID...')}
                className="w-56 rounded-xl border border-zinc-800 bg-zinc-950 py-2 pr-3 pl-8 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => void loadGifts()}
              disabled={isLoading || isSyncing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-fuchsia-500/60 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              {t('common.reload')}
            </button>
          </div>
        </div>

        {/* Barra de sincronización real desde TikTok */}
        <div className="flex flex-col gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <AtSign className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={syncUsername}
              onChange={(e) => setSyncUsername(e.target.value)}
              placeholder={tr(
                'Opcional: @usuario_tiktok en vivo (si omites, sincroniza el catálogo oficial global)',
                'Optional: live @tiktok_username (if omitted, syncs global official catalog)',
              )}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2 pr-3 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-fuchsia-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            disabled={isSyncing}
            onClick={() => void handleSyncFromTikTok()}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-fuchsia-500 disabled:opacity-50"
          >
            {isSyncing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CloudDownload className="h-4 w-4" />
            )}
            {isSyncing
              ? tr('Sincronizando TikTok...', 'Syncing TikTok...')
              : tr(`Sincronizar Catálogo (${countryCode})`, `Sync Catalog (${countryCode})`)}
          </button>
        </div>

        {syncMessage && (
          <p className="text-xs font-medium text-emerald-400">{syncMessage}</p>
        )}

        {/* Progreso en tiempo real de la subida automática hacia Roblox Open Cloud */}
        {(uploadStatus.isUploading || uploadStatus.total > 0) && (
          <div
            className={`space-y-2 rounded-xl border p-3.5 ${
              uploadStatus.isUploading
                ? 'border-cyan-500/35 bg-cyan-500/10'
                : uploadStatus.failed > 0
                  ? 'border-amber-500/35 bg-amber-500/10'
                  : 'border-emerald-500/35 bg-emerald-500/10'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-white">
                {uploadStatus.isUploading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
                ) : (
                  <CloudUpload className="h-4 w-4 text-emerald-300" />
                )}
                <span>
                  {uploadStatus.isUploading
                    ? tr(
                        `Subiendo imágenes a Roblox: ${uploadStatus.processed} / ${uploadStatus.total}...`,
                        `Uploading images to Roblox: ${uploadStatus.processed} / ${uploadStatus.total}...`,
                      )
                    : tr(
                        `Subida a Roblox completada: ${Math.max(0, uploadStatus.processed - uploadStatus.failed)} / ${uploadStatus.total} imágenes sincronizadas`,
                        `Roblox upload complete: ${Math.max(0, uploadStatus.processed - uploadStatus.failed)} / ${uploadStatus.total} images synced`,
                      )}
                </span>
              </div>

              <div className="flex items-center gap-3 font-mono text-[11px]">
                {uploadStatus.failed > 0 && (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {uploadStatus.failed} {tr('fallidos', 'failed')}
                  </span>
                )}
                <span className="font-bold text-cyan-200">{uploadPercent}%</span>
              </div>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-950/80">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  uploadStatus.isUploading
                    ? 'bg-gradient-to-r from-cyan-400 via-violet-500 to-fuchsia-500'
                    : uploadStatus.failed > 0
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                }`}
                style={{ width: `${uploadPercent}%` }}
              />
            </div>

            {uploadStatus.lastError && (
              <p className="truncate text-[11px] text-amber-200/90" title={uploadStatus.lastError}>
                {tr('Último aviso:', 'Last notice:')} {uploadStatus.lastError}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/50">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-fuchsia-400" />
            {tr('Cargando catálogo de regalos...', 'Loading gift catalog...')}
          </div>
        ) : filteredGifts.length === 0 ? (
          <div className="py-12 text-center text-sm text-zinc-500">
            {tr('No se encontraron regalos para los filtros aplicados.', 'No gifts found for the applied filters.')}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-950/70 text-[11px] tracking-wider text-zinc-400 uppercase">
                  <tr>
                    <th className="px-4 py-3">{tr('Regalo TikTok', 'TikTok Gift')}</th>
                    <th className="px-4 py-3">Gift ID</th>
                    <th className="px-4 py-3">{tr('Monedas', 'Coins')}</th>
                    <th className="px-4 py-3">{tr('Roblox Asset ID (Overlay en Juego)', 'Roblox Asset ID (In-Game Overlay)')}</th>
                    <th className="px-4 py-3 text-right">{tr('Acción', 'Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {visibleGifts.map((gift) => {
                    const draft = draftAssets[gift.id] ?? '';
                    const isDirty = draft.trim() !== (gift.robloxAssetId ?? '').trim();
                    const isSaving = savingId === gift.id;

                    return (
                      <tr key={gift.id} className="hover:bg-zinc-900/70">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-3">
                            <GiftAvatar
                              name={gift.name}
                              imageUrl={gift.imageUrl}
                              diamondCount={gift.diamondCount}
                              size="sm"
                            />
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-semibold text-zinc-100">{gift.name}</p>
                                {gift.robloxAssetId && gift.robloxAssetId.trim().length > 0 ? (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                    <CheckCircle2 className="h-2.5 w-2.5" />
                                    {tr('Sincronizado en Roblox', 'Synced to Roblox')}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center rounded-full border border-zinc-700 bg-zinc-800/70 px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                                    {tr('Pendiente', 'Pending')}
                                  </span>
                                )}
                              </div>
                              {gift.isCustom && (
                                <span className="text-[10px] text-fuchsia-400">
                                  {tr('Personalizado', 'Custom')}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-zinc-400">{gift.giftId}</td>
                        <td className="px-4 py-2.5">
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                            <Coins className="h-3.5 w-3.5" />
                            {gift.diamondCount.toLocaleString()}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            value={draft}
                            onChange={(e) =>
                              setDraftAssets((prev) => ({ ...prev, [gift.id]: e.target.value }))
                            }
                            placeholder="rbxassetid://123456789"
                            className="w-full min-w-[240px] rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            disabled={!isDirty || isSaving}
                            onClick={() => void handleSaveAssetId(gift)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-fuchsia-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-fuchsia-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
                          >
                            {isSaving ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Save className="h-3.5 w-3.5" />
                            )}
                            {t('common.save')}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredGifts.length > visibleLimit && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-950/50 px-4 py-3">
                <span className="text-xs text-zinc-400">
                  {tr(
                    `Mostrando ${visibleGifts.length.toLocaleString()} de ${filteredGifts.length.toLocaleString()} regalos`,
                    `Showing ${visibleGifts.length.toLocaleString()} of ${filteredGifts.length.toLocaleString()} gifts`,
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + 50)}
                    className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-fuchsia-500/60 hover:text-white"
                  >
                    {tr('Mostrar más (+50)', 'Show more (+50)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleLimit(filteredGifts.length)}
                    className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-400 transition hover:text-zinc-200"
                  >
                    {tr(
                      `Ver todos (${filteredGifts.length.toLocaleString()})`,
                      `View all (${filteredGifts.length.toLocaleString()})`,
                    )}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
