import { Globe, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemeMode } from '../context/ThemeContext';
import { useTranslation, type Language } from '../i18n';

interface PreferencesControlsProps {
  compact?: boolean;
  className?: string;
}

const THEME_OPTIONS: ReadonlyArray<{
  mode: ThemeMode;
  icon: typeof Sun;
  labelKey: 'theme.light' | 'theme.dark' | 'theme.system';
}> = [
  { mode: 'light', icon: Sun, labelKey: 'theme.light' },
  { mode: 'dark', icon: Moon, labelKey: 'theme.dark' },
  { mode: 'system', icon: Monitor, labelKey: 'theme.system' },
];

const LANG_OPTIONS: ReadonlyArray<{ code: Language; short: string; labelKey: 'lang.es' | 'lang.en' }> = [
  { code: 'es', short: 'ES', labelKey: 'lang.es' },
  { code: 'en', short: 'EN', labelKey: 'lang.en' },
];

/**
 * Selector compacto y elegante de Tema (Claro / Oscuro / Automático) con iconos Sol, Luna y Monitor.
 */
export function ThemeSelector({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useTheme();
  const { t } = useTranslation();

  return (
    <div
      role="group"
      aria-label={t('theme.label')}
      className="inline-flex items-center gap-0.5 rounded-xl border border-zinc-800/90 bg-zinc-900/80 p-0.5 backdrop-blur-md"
    >
      {THEME_OPTIONS.map(({ mode, icon: Icon, labelKey }) => {
        const isActive = theme === mode;
        const label = t(labelKey);
        return (
          <button
            key={mode}
            type="button"
            onClick={() => setTheme(mode)}
            aria-pressed={isActive}
            aria-label={t('theme.switchTo', { mode: label })}
            title={label}
            className={`inline-flex items-center justify-center rounded-lg transition ${
              compact ? 'h-7 w-7' : 'h-7 w-7 sm:h-8 sm:w-8'
            } ${
              isActive
                ? 'bg-gradient-to-r from-cyan-500 to-fuchsia-600 text-white shadow-sm tiksync-on-solid'
                : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-100'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      })}
    </div>
  );
}

/**
 * Selector compacto de Idioma (ES | EN) accesible desde el banner público y la barra superior.
 */
export function LanguageSelector({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage, t } = useTranslation();

  return (
    <div
      role="group"
      aria-label={t('lang.label')}
      className="inline-flex items-center gap-0.5 rounded-xl border border-zinc-800/90 bg-zinc-900/80 p-0.5 backdrop-blur-md"
    >
      {!compact && (
        <span className="hidden items-center pl-2 pr-1 text-zinc-400 md:inline-flex" aria-hidden="true">
          <Globe className="h-3.5 w-3.5" />
        </span>
      )}
      {LANG_OPTIONS.map(({ code, short, labelKey }) => {
        const isActive = language === code;
        const label = t(labelKey);
        return (
          <button
            key={code}
            type="button"
            onClick={() => setLanguage(code)}
            aria-pressed={isActive}
            aria-label={t('lang.switchTo', { lang: label })}
            title={label}
            className={`inline-flex items-center justify-center rounded-lg px-2 text-[11px] font-bold tracking-wide transition ${
              compact ? 'h-7' : 'h-7 sm:h-8'
            } ${
              isActive
                ? 'bg-gradient-to-r from-fuchsia-600 to-cyan-500 text-white shadow-sm tiksync-on-solid'
                : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-100'
            }`}
          >
            {short}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Barra combinada de Preferencias (Tema + Idioma) reutilizable en Topbar autenticada y banner público.
 */
export function PreferencesControls({ compact = false, className = '' }: PreferencesControlsProps) {
  return (
    <div className={`inline-flex items-center gap-1.5 sm:gap-2 ${className}`}>
      <ThemeSelector compact={compact} />
      <LanguageSelector compact={compact} />
    </div>
  );
}
