import { useMemo, useState } from 'react';
import type { GiftCatalogItem } from '@tiksync/shared';
import { Check, Coins, Search, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { GiftAvatar } from './GiftAvatar';

type CoinFilterKey = 'all' | 'low' | 'mid' | 'high' | 'vip';

const COIN_FILTERS: ReadonlyArray<{ key: CoinFilterKey; label: string }> = [
  { key: 'all', label: 'Todos' },
  { key: 'low', label: '1–10' },
  { key: 'mid', label: '11–100' },
  { key: 'high', label: '101–1K' },
  { key: 'vip', label: '1K+' },
];

const INITIAL_VISIBLE_LIMIT = 48;

interface GiftPickerProps {
  gifts: GiftCatalogItem[];
  countryCode: string;
  selectedGiftId: string;
  selectedGiftName: string;
  selectedGiftCoins: string;
  selectedGiftImageUrl: string;
  onSelectGift: (gift: GiftCatalogItem) => void;
}

function matchesCoinFilter(diamonds: number, filter: CoinFilterKey): boolean {
  switch (filter) {
    case 'low':
      return diamonds <= 10;
    case 'mid':
      return diamonds >= 11 && diamonds <= 100;
    case 'high':
      return diamonds >= 101 && diamonds <= 1000;
    case 'vip':
      return diamonds > 1000;
    default:
      return true;
  }
}

/**
 * Selector visual y buscador instantáneo de regalos oficiales de TikTok
 * por nombre, costo en monedas o ID, mostrando imágenes reales con fallback elegante.
 */
export function GiftPicker({
  gifts,
  countryCode,
  selectedGiftId,
  selectedGiftName,
  selectedGiftCoins,
  selectedGiftImageUrl,
  onSelectGift,
}: GiftPickerProps) {
  const { t, tr } = useTranslation();
  const [query, setQuery] = useState('');
  const [coinFilter, setCoinFilter] = useState<CoinFilterKey>('all');
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE_LIMIT);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return gifts.filter((gift) => {
      if (!matchesCoinFilter(gift.diamondCount, coinFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        gift.name.toLowerCase().includes(q) ||
        String(gift.diamondCount).includes(q) ||
        String(gift.giftId).includes(q)
      );
    });
  }, [gifts, query, coinFilter]);

  const visibleGifts = useMemo(
    () => filtered.slice(0, visibleLimit),
    [filtered, visibleLimit],
  );

  const hasMore = filtered.length > visibleLimit;

  return (
    <div className="space-y-3">
      {/* Vista previa del regalo actualmente seleccionado */}
      <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
        <GiftAvatar
          name={selectedGiftName || tr('Regalo', 'Gift')}
          imageUrl={selectedGiftImageUrl || null}
          diamondCount={Number(selectedGiftCoins) || 1}
          size="md"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-sm font-bold text-white">
              {selectedGiftName || tr('Selecciona un regalo del catálogo', 'Select a gift from the catalog')}
            </p>
            {selectedGiftCoins !== '' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                <Coins className="h-3 w-3" />
                {t('giftPicker.coins', { count: Number(selectedGiftCoins || 0).toLocaleString() })}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-zinc-400">
            {selectedGiftId
              ? tr(
                  `Regalo oficial seleccionado · Catálogo ${countryCode} (${gifts.length} regalos)`,
                  `Official gift selected · ${countryCode} catalog (${gifts.length} gifts)`,
                )
              : tr(
                  `Busca por nombre o monedas entre los ${gifts.length} regalos disponibles (${countryCode})`,
                  `Search by name or coins among ${gifts.length} available gifts (${countryCode})`,
                )}
          </p>
        </div>
      </div>

      {/* Buscador rápido + filtros de costo en monedas */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleLimit(INITIAL_VISIBLE_LIMIT);
            }}
            placeholder={tr(
              'Buscar regalo por nombre o monedas (ej: Rosa, 1, 100)...',
              'Search gift by name or coins (e.g. Rose, 1, 100)...',
            )}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2 pr-8 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-fuchsia-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setVisibleLimit(INITIAL_VISIBLE_LIMIT);
              }}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-zinc-500 hover:text-zinc-200"
              title={t('country.clearSearch')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {COIN_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => {
                setCoinFilter(f.key);
                setVisibleLimit(INITIAL_VISIBLE_LIMIT);
              }}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                coinFilter === f.key
                  ? 'bg-fuchsia-600 text-white'
                  : 'border border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
              }`}
            >
              {f.key === 'all' ? t('common.all') : f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Cuadrícula visual con imágenes reales de TikTok */}
      <div className="max-h-56 overflow-y-auto rounded-xl border border-zinc-800/90 bg-zinc-950/90 p-2">
        {visibleGifts.length === 0 ? (
          <div className="py-8 text-center text-xs text-zinc-500">
            {t('giftPicker.empty', { query })}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4">
              {visibleGifts.map((gift) => {
                const isSelected = String(gift.giftId) === selectedGiftId;
                return (
                  <button
                    key={gift.id}
                    type="button"
                    onClick={() => onSelectGift(gift)}
                    title={`${gift.name} — ${t('giftPicker.coins', { count: gift.diamondCount.toLocaleString() })}`}
                    className={`relative flex items-center gap-2 rounded-lg border p-2 text-left transition ${
                      isSelected
                        ? 'border-fuchsia-500 bg-fuchsia-500/15 ring-1 ring-fuchsia-500/40'
                        : 'border-zinc-800/80 bg-zinc-900/75 hover:border-fuchsia-500/50 hover:bg-zinc-900'
                    }`}
                  >
                    <GiftAvatar
                      name={gift.name}
                      imageUrl={gift.imageUrl}
                      diamondCount={gift.diamondCount}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-semibold text-zinc-100">
                        {gift.name}
                      </p>
                      <p className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-300">
                        <Coins className="h-2.5 w-2.5" />
                        {gift.diamondCount.toLocaleString()}
                      </p>
                    </div>
                    {isSelected && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-fuchsia-400" />
                    )}
                  </button>
                );
              })}
            </div>

            {hasMore && (
              <div className="mt-2 flex items-center justify-between border-t border-zinc-800/70 pt-2 px-1">
                <span className="text-[11px] text-zinc-500">
                  {tr(
                    `Mostrando ${visibleGifts.length} de ${filtered.length} regalos`,
                    `Showing ${visibleGifts.length} of ${filtered.length} gifts`,
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + 60)}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 transition hover:border-fuchsia-500/60 hover:text-white"
                >
                  {tr('Mostrar más (+60)', 'Show more (+60)')}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
