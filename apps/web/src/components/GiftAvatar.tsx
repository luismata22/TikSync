import { useEffect, useState } from 'react';
import { Gift } from 'lucide-react';

interface GiftAvatarProps {
  name: string;
  imageUrl?: string | null;
  diamondCount?: number | null;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES: Record<NonNullable<GiftAvatarProps['size']>, string> = {
  sm: 'h-7 w-7 rounded-lg text-[10px]',
  md: 'h-10 w-10 rounded-xl text-xs',
  lg: 'h-12 w-12 rounded-xl text-sm',
};

function getTierGradient(diamonds?: number | null): string {
  const val = diamonds ?? 1;
  if (val >= 10000) return 'from-amber-500/30 to-rose-500/30 border-amber-500/40 text-amber-200';
  if (val >= 1000) return 'from-fuchsia-500/30 to-violet-500/30 border-fuchsia-500/40 text-fuchsia-200';
  if (val >= 100) return 'from-sky-500/30 to-indigo-500/30 border-sky-500/40 text-sky-200';
  return 'from-emerald-500/20 to-teal-500/20 border-emerald-500/30 text-emerald-200';
}

/**
 * Muestra la imagen oficial de un regalo de TikTok Live con un fallback visual elegante
 * cuando `imageUrl` es nulo o falla al cargar (`onError`).
 */
export function GiftAvatar({ name, imageUrl, diamondCount, size = 'md' }: GiftAvatarProps) {
  const [hasError, setHasError] = useState(false);
  const cleanUrl = imageUrl?.trim() || null;

  useEffect(() => {
    setHasError(false);
  }, [cleanUrl]);

  const sizeClass = SIZE_CLASSES[size];
  const tierClass = getTierGradient(diamondCount);

  if (!cleanUrl || hasError) {
    const initials = name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');

    return (
      <div
        className={`flex shrink-0 flex-col items-center justify-center border bg-gradient-to-br font-bold ${sizeClass} ${tierClass}`}
        title={name}
      >
        <Gift className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        {size !== 'sm' && initials && (
          <span className="mt-0.5 leading-none tracking-tight">{initials}</span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden border border-zinc-800 bg-zinc-900/90 p-1 ${sizeClass}`}
      title={name}
    >
      <img
        src={cleanUrl}
        alt={name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setHasError(true)}
        className="h-full w-full object-contain"
      />
    </div>
  );
}
