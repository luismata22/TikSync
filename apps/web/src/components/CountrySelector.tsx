import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ALL_COUNTRIES, getCountryByCode, type CountryOption } from '@tiksync/shared';
import { Check, ChevronDown, Globe2, Search, X } from 'lucide-react';

export interface CountrySelectorProps {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  compact?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
}

function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Selector reutilizable de países con buscador integrado (nombre en español o código ISO-2),
 * utilizando el catálogo completo mundial `ALL_COUNTRIES`.
 */
export function CountrySelector({
  value,
  onChange,
  disabled = false,
  compact = false,
  placeholder = 'Selecciona un país...',
  className = '',
  id,
}: CountrySelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selectedCountry: CountryOption | undefined = useMemo(
    () => getCountryByCode(value),
    [value],
  );

  const filteredCountries = useMemo(() => {
    const cleanQuery = normalizeSearchText(query);
    if (!cleanQuery) {
      return ALL_COUNTRIES;
    }

    const exactCodeMatches: CountryOption[] = [];
    const prefixMatches: CountryOption[] = [];
    const containsMatches: CountryOption[] = [];

    for (const country of ALL_COUNTRIES) {
      const normalizedCode = country.code.toLowerCase();
      const normalizedName = normalizeSearchText(country.name);

      if (normalizedCode === cleanQuery) {
        exactCodeMatches.push(country);
      } else if (
        normalizedName.startsWith(cleanQuery) ||
        normalizedCode.startsWith(cleanQuery)
      ) {
        prefixMatches.push(country);
      } else if (normalizedName.includes(cleanQuery) || normalizedCode.includes(cleanQuery)) {
        containsMatches.push(country);
      }
    }

    return [...exactCodeMatches, ...prefixMatches, ...containsMatches];
  }, [query]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [query, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });

    const handleClickOutside = (event: MouseEvent): void => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDownGlobal = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDownGlobal);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDownGlobal);
    };
  }, [isOpen]);

  const handleSelect = (country: CountryOption): void => {
    onChange(country.code);
    setIsOpen(false);
    setQuery('');
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) =>
        filteredCountries.length === 0 ? 0 : (prev + 1) % filteredCountries.length,
      );
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) =>
        filteredCountries.length === 0
          ? 0
          : (prev - 1 + filteredCountries.length) % filteredCountries.length,
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = filteredCountries[highlightedIndex] ?? filteredCountries[0];
      if (target) {
        handleSelect(target);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setIsOpen(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLButtonElement>(
      `[data-country-index="${highlightedIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [highlightedIndex, isOpen]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => {
          if (disabled) return;
          setIsOpen((prev) => {
            if (prev) setQuery('');
            return !prev;
          });
        }}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border text-left transition focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
          isOpen
            ? 'border-fuchsia-500 bg-zinc-950 text-white'
            : 'border-zinc-800 bg-zinc-950/90 text-zinc-100 hover:border-zinc-700'
        } ${compact ? 'px-3 py-2 text-xs' : 'px-3 py-2.5 text-sm'}`}
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          {selectedCountry ? (
            <>
              <span className="shrink-0 text-base leading-none" aria-hidden="true">
                {selectedCountry.flag}
              </span>
              <span className="truncate font-medium">{selectedCountry.name}</span>
              <span className="shrink-0 rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-400">
                {selectedCountry.code}
              </span>
            </>
          ) : (
            <>
              <Globe2 className="h-4 w-4 shrink-0 text-zinc-500" />
              <span className="truncate text-zinc-500">{placeholder}</span>
            </>
          )}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform ${
            isOpen ? 'rotate-180 text-fuchsia-400' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          className={`absolute left-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-zinc-700/90 bg-zinc-950 shadow-2xl shadow-black/75 ${
            compact ? 'w-72 sm:right-0 sm:left-auto' : 'w-full min-w-[260px]'
          }`}
        >
          {/* Buscador interno */}
          <div className="border-b border-zinc-800/90 bg-zinc-900/80 p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Buscar país o código (ej: Venezuela, VE, MX)..."
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pr-7 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-fuchsia-500 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Limpiar búsqueda"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-zinc-500 hover:text-zinc-200"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* Lista filtrada */}
          <div ref={listRef} className="max-h-60 overflow-y-auto py-1">
            {filteredCountries.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-zinc-500">
                No se encontraron países para &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filteredCountries.map((country, idx) => {
                const isSelected = country.code === selectedCountry?.code;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={country.code}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-country-index={idx}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelect(country)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition ${
                      isSelected
                        ? 'bg-fuchsia-500/20 font-semibold text-fuchsia-100'
                        : isHighlighted
                          ? 'bg-zinc-800/80 text-white'
                          : 'text-zinc-300 hover:bg-zinc-900'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5 truncate">
                      <span className="shrink-0 text-base leading-none" aria-hidden="true">
                        {country.flag}
                      </span>
                      <span className="truncate">{country.name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className="font-mono text-[10px] text-zinc-400">{country.code}</span>
                      {isSelected && <Check className="h-3.5 w-3.5 text-fuchsia-400" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
