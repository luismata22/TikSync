import { useId } from 'react';
import { useTranslation } from '../i18n';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  subtitle?: string;
  stacked?: boolean;
  className?: string;
}

const ICON_SIZES: Record<NonNullable<LogoProps['size']>, string> = {
  sm: 'h-9 w-9',
  md: 'h-11 w-11',
  lg: 'h-14 w-14',
  xl: 'h-20 w-20',
};

const TEXT_SIZES: Record<NonNullable<LogoProps['size']>, string> = {
  sm: 'text-xl',
  md: 'text-2xl',
  lg: 'text-3xl',
  xl: 'text-5xl',
};

/**
 * Logo oficial vectorial de TikSync:
 * Combina estética gamer/neon con anillos de sincronización en tiempo real
 * y un rayo central en tonos cian, violeta y magenta.
 */
export function Logo({
  size = 'md',
  showText = true,
  subtitle,
  stacked = false,
  className = '',
}: LogoProps) {
  const uid = useId().replace(/:/g, '');
  const { t } = useTranslation();
  const bgId = `ts-bg-${uid}`;
  const borderId = `ts-border-${uid}`;
  const boltId = `ts-bolt-${uid}`;
  const glowId = `ts-glow-${uid}`;

  return (
    <div
      className={`inline-flex items-center ${
        stacked ? 'flex-col justify-center gap-3 text-center' : 'gap-3'
      } ${className}`}
    >
      <div className="relative shrink-0">
        <div
          aria-hidden="true"
          className="absolute -inset-1 rounded-2xl bg-gradient-to-tr from-cyan-400/40 via-violet-500/40 to-fuchsia-500/40 blur-md"
        />
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={`relative ${ICON_SIZES[size]} drop-shadow-[0_0_16px_rgba(217,70,239,0.45)]`}
          role="img"
          aria-label={t('app.logoAria')}
        >
          <defs>
            <linearGradient id={bgId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#09090b" />
              <stop offset="50%" stopColor="#1a1033" />
              <stop offset="100%" stopColor="#0b132b" />
            </linearGradient>
            <linearGradient id={borderId} x1="4" y1="6" x2="60" y2="58" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="50%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#ec4899" />
            </linearGradient>
            <linearGradient id={boltId} x1="22" y1="15" x2="44" y2="49" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="50%" stopColor="#c084fc" />
              <stop offset="100%" stopColor="#f472b6" />
            </linearGradient>
            <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="1.6" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Placa hexagonal/redondeada gamer */}
          <rect
            x="3"
            y="3"
            width="58"
            height="58"
            rx="16"
            fill={`url(#${bgId})`}
            stroke={`url(#${borderId})`}
            strokeWidth="2.5"
          />

          {/* Halo orbital sutil */}
          <circle
            cx="32"
            cy="32"
            r="22"
            stroke="#a855f7"
            strokeOpacity="0.18"
            strokeWidth="1.2"
            strokeDasharray="3 4"
          />

          {/* Arco superior de sincronización (Cian) */}
          <path
            d="M16.5 27.5C18.6 18.2 27.8 13 37.2 15.8C41.4 17 44.8 19.8 46.8 23.6"
            stroke="#22d3ee"
            strokeWidth="3.2"
            strokeLinecap="round"
            filter={`url(#${glowId})`}
          />
          <path
            d="M44 18.8L47.6 24.7L41 25"
            stroke="#22d3ee"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Arco inferior de sincronización (Magenta) */}
          <path
            d="M47.5 36.5C45.4 45.8 36.2 51 26.8 48.2C22.6 47 19.2 44.2 17.2 40.4"
            stroke="#e879f9"
            strokeWidth="3.2"
            strokeLinecap="round"
            filter={`url(#${glowId})`}
          />
          <path
            d="M20 45.2L16.4 39.3L23 39"
            stroke="#e879f9"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Rayo Live-Sync central */}
          <path
            d="M35.5 18.5L23.5 33.5H32L28.5 45.5L40.5 30.5H32L35.5 18.5Z"
            fill={`url(#${boltId})`}
            filter={`url(#${glowId})`}
          />
        </svg>
      </div>

      {showText && (
        <div className={stacked ? 'flex flex-col items-center' : 'min-w-0'}>
          <span
            className={`block font-black tracking-tight leading-none ${TEXT_SIZES[size]} select-none`}
          >
            <span className="bg-gradient-to-r from-cyan-600 via-slate-900 to-cyan-700 bg-clip-text text-transparent dark:from-cyan-300 dark:via-white dark:to-cyan-200">
              Tik
            </span>
            <span className="bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 bg-clip-text text-transparent dark:from-violet-400 dark:via-fuchsia-400 dark:to-pink-400">
              Sync
            </span>
          </span>
          {subtitle && (
            <span className="mt-1 block text-xs font-medium tracking-wide text-zinc-400">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
