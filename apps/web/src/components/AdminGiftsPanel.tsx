import { useCallback, useEffect, useMemo, useState } from 'react';
import { SUPPORTED_COUNTRIES, type GiftCatalogItem } from '@tiksync/shared';
import { Coins, Gift, Loader2, RefreshCw, Save, Search } from 'lucide-react';
import { api } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { GiftAvatar } from './GiftAvatar';

export function AdminGiftsPanel() {
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [countryCode, setCountryCode] = useState<string>('VE');
  const [search, setSearch] = useState<string>('');
  const [gifts, setGifts] = useState<GiftCatalogItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [draftAssets, setDraftAssets] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadGifts = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.adminListGifts({ countryCode });
      setGifts(res.gifts);
      const nextDrafts: Record<string, string> = {};
      for (const g of res.gifts) {
        nextDrafts[g.id] = g.robloxAssetId ?? '';
      }
      setDraftAssets(nextDrafts);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo cargar el catálogo de regalos.';
      pushToast('error', msg);
    } finally {
      setIsLoading(false);
    }
  }, [countryCode, pushToast]);

  useEffect(() => {
    void loadGifts();
  }, [loadGifts]);

  const filteredGifts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return gifts;
    return gifts.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        String(g.giftId).includes(q) ||
        (g.robloxAssetId ?? '').toLowerCase().includes(q),
    );
  }, [gifts, search]);

  const handleSaveAssetId = async (gift: GiftCatalogItem): Promise<void> => {
    const rawValue = (draftAssets[gift.id] ?? '').trim();
    setSavingId(gift.id);
    try {
      const updated = await api.adminUpdateGift(gift.id, {
        robloxAssetId: rawValue.length > 0 ? rawValue : null,
        applyAllRegions: true,
      });
      setGifts((prev) =>
        prev.map((item) => (item.id === gift.id ? { ...item, robloxAssetId: updated.robloxAssetId } : item)),
      );
      setDraftAssets((prev) => ({
        ...prev,
        [gift.id]: updated.robloxAssetId ?? '',
      }));
      pushToast('success', `Icono de Roblox actualizado para "${gift.name}".`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar el Asset ID de Roblox.';
      pushToast('error', msg);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Gift className="h-5 w-5 text-fuchsia-400" />
              Catálogo Global de Regalos (Imágenes Roblox)
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Asigna o personaliza el <code className="text-fuchsia-300">robloxAssetId</code>{' '}
              (<code className="text-zinc-300">rbxassetid://...</code>) que Roblox usa
              automáticamente en las columnas overlay cuando los streamers pulsan{' '}
              <strong className="text-zinc-200">Sincronizar Web</strong>. Los streamers nunca
              necesitan ingresar IDs técnicos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
            >
              {SUPPORTED_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar regalo o ID..."
                className="w-52 rounded-xl border border-zinc-800 bg-zinc-950 py-2 pr-3 pl-8 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => void loadGifts()}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-fuchsia-500/60 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Recargar
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/50">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-fuchsia-400" />
            Cargando catálogo de regalos...
          </div>
        ) : filteredGifts.length === 0 ? (
          <div className="py-12 text-center text-sm text-zinc-500">
            No se encontraron regalos para los filtros aplicados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-zinc-950/70 text-[11px] tracking-wider text-zinc-400 uppercase">
                <tr>
                  <th className="px-4 py-3">Regalo TikTok</th>
                  <th className="px-4 py-3">Gift ID</th>
                  <th className="px-4 py-3">Monedas</th>
                  <th className="px-4 py-3">Roblox Asset ID (Overlay en Juego)</th>
                  <th className="px-4 py-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredGifts.map((gift) => {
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
                            <p className="font-semibold text-zinc-100">{gift.name}</p>
                            {gift.isCustom && (
                              <span className="text-[10px] text-fuchsia-400">Personalizado</span>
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
                          Guardar
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
