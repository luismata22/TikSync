import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { es, type TranslationKey } from './es';
import { en } from './en';

export type Language = 'es' | 'en';
export type TranslationParams = Record<string, string | number>;

const LANG_STORAGE_KEY = 'tiksync_lang';

const DICTIONARIES: Record<Language, Record<TranslationKey, string>> = {
  es,
  en,
};

function detectInitialLanguage(): Language {
  if (typeof window === 'undefined') return 'es';
  try {
    const stored = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (stored === 'es' || stored === 'en') {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }

  const navLang = (
    (typeof navigator !== 'undefined' && (navigator.language || navigator.languages?.[0])) ||
    'es'
  ).toLowerCase();
  return navLang.startsWith('es') ? 'es' : 'en';
}

let activeLanguageSingleton: Language = detectInitialLanguage();

export function getCurrentLanguage(): Language {
  return activeLanguageSingleton;
}

export function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const value = params[key];
    return value !== undefined ? String(value) : `{{${key}}}`;
  });
}

/**
 * Translates a typed key using the specified language (or active singleton language).
 * Useful inside Zustand stores and API utilities outside React hooks.
 */
export function translate(
  key: TranslationKey,
  params?: TranslationParams,
  lang: Language = activeLanguageSingleton,
): string {
  const dict = DICTIONARIES[lang] ?? DICTIONARIES.es;
  const raw = dict[key] ?? DICTIONARIES.es[key] ?? key;
  return interpolate(raw, params);
}

/**
 * Convenience helper for inline bilingual strings when needed in large admin forms/tables,
 * ensuring 100% coverage in both Spanish and English while keeping type safety.
 */
export function pickLang(lang: Language, spanish: string, english: string): string {
  return lang === 'en' ? english : spanish;
}

let enRegionDisplayNames: Intl.DisplayNames | null = null;

function getEnRegionDisplayNames(): Intl.DisplayNames | null {
  if (enRegionDisplayNames) return enRegionDisplayNames;
  if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
    try {
      enRegionDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
      return enRegionDisplayNames;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Returns the localized country name:
 * - In Spanish ('es'): uses the official Spanish catalog name from ALL_COUNTRIES.
 * - In English ('en'): uses Intl.DisplayNames('en', { type: 'region' }) automatically from the ISO-2 code.
 */
export function getLocalizedCountryName(
  countryCode: string,
  spanishName: string,
  language: Language,
): string {
  if (language === 'es') {
    return spanishName;
  }
  const formatter = getEnRegionDisplayNames();
  if (!formatter) {
    return spanishName;
  }
  try {
    const resolved = formatter.of(countryCode.toUpperCase());
    return resolved && resolved.toUpperCase() !== countryCode.toUpperCase()
      ? resolved
      : spanishName;
  } catch {
    return spanishName;
  }
}

interface LanguageContextValue {
  language: Language;
  locale: string;
  setLanguage: (lang: Language) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  tr: (spanish: string, english: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => {
    const initial = detectInitialLanguage();
    activeLanguageSingleton = initial;
    return initial;
  });

  const setLanguage = useCallback((next: Language) => {
    activeLanguageSingleton = next;
    setLanguageState(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    activeLanguageSingleton = language;
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
      if (!window.location.pathname.startsWith('/juegos/')) {
        document.title = translate('app.title', undefined, language);
      }
    }
  }, [language]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent): void => {
      if (event.key !== LANG_STORAGE_KEY) return;
      if (event.newValue === 'es' || event.newValue === 'en') {
        activeLanguageSingleton = event.newValue;
        setLanguageState(event.newValue);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(key, params, language),
    [language],
  );

  const tr = useCallback(
    (spanish: string, english: string) => (language === 'en' ? english : spanish),
    [language],
  );

  const locale = language === 'en' ? 'en-US' : 'es-ES';

  const value = useMemo<LanguageContextValue>(
    () => ({ language, locale, setLanguage, t, tr }),
    [language, locale, setLanguage, t, tr],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useTranslation(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useTranslation must be used within a LanguageProvider');
  }
  return ctx;
}
