import type { ActionParams } from '@tiksync/web-sdk';

/**
 * Montos exactos por defecto (`params.amount`) sincronizados con el catálogo oficial
 * de "Robot Cleaner 3D" como respaldo cuando el Simulador local o una regla antigua
 * no incluye explícitamente `params.amount`.
 */
export const DEFAULT_ACTION_AMOUNTS: Readonly<Record<string, number>> = {
  // 11 Sabotajes (VILLANOS -> suman suciedad)
  MUD_SPLASH: 1_000,
  SOCK_JAM: 10_000,
  TRASH_RAIN: 100_000,
  SHRINK_ROBOT: 10_000,
  CONFUSE_PATH: 10_000,
  REVERSE_CONTROLS: 10_000,
  MOUSE_INVASION: 100_000,
  GARBAGE_TRUCK: 300_000,
  MUD_BUCKETS: 100_000,
  OIL_SPILL: 100_000,
  MISCHIEVOUS_PET: 10_000,
  DUST_TORNADO: 300_000,

  // 5 Ayudas (HÉROES -> restan suciedad)
  ROBOT_SQUAD: 300_000,
  TURBO_BOOST: 10_000,
  MOP_MODE: 100_000,
  CLEAN_BOMB: 1_000_000,
  SHIELD_BUBBLE: 100_000,
};

/**
 * Formatea un número entero con separador de miles estándar por comas (ej. `10,000,000`).
 */
export function formatDirtCounter(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  return safe.toLocaleString('en-US');
}

/**
 * Formatea una magnitud numérica en formato compacto legible para HUD y texto flotante
 * (ej. `100`, `5K`, `300K`, `1M`, `30M`, `1.5K`).
 */
export function formatCompactAmount(value: number): string {
  const abs = Math.abs(Number.isFinite(value) ? Math.round(value) : 0);
  if (abs >= 1_000_000_000) {
    const n = abs / 1_000_000_000;
    return `${Number(n.toFixed(2))}B`;
  }
  if (abs >= 1_000_000) {
    const n = abs / 1_000_000;
    return `${Number(n.toFixed(2))}M`;
  }
  if (abs >= 1_000) {
    const n = abs / 1_000;
    return `${Number(n.toFixed(2))}K`;
  }
  return String(abs);
}

/**
 * Formatea una variación con signo explícito (`-300K`, `+1M`, `+100`, `-100`).
 */
export function formatSignedCompactAmount(amount: number, isSabotage: boolean): string {
  const sign = isSabotage ? '+' : '-';
  return `${sign}${formatCompactAmount(amount)}`;
}

/**
 * Lee un parámetro numérico positivo desde `params`, tolerando números o cadenas numéricas.
 */
function readPositiveNumber(params: ActionParams | undefined, key: string): number | null {
  if (!params) return null;
  const raw = params[key];
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/,/g, '');
    if (cleaned.length > 0) {
      const parsed = Number(cleaned);
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.round(parsed);
      }
    }
  }
  return null;
}

/**
 * Resuelve el valor numérico exacto (`params.amount`) para una acción de Robot Cleaner 3D.
 * Prioriza siempre `params.amount` (configurado en TikSync o en el Simulador) y usa
 * respaldos seguros solo si el evento no especifica `amount`.
 */
export function resolveActionAmount(actionKey: string, params?: ActionParams): number {
  const exactAmount = readPositiveNumber(params, 'amount');
  if (exactAmount !== null) {
    return exactAmount;
  }

  const normalizedKey = actionKey.trim().toUpperCase();
  const catalogDefault = DEFAULT_ACTION_AMOUNTS[normalizedKey];
  if (typeof catalogDefault === 'number' && catalogDefault > 0) {
    return catalogDefault;
  }

  const fallbackDirt =
    readPositiveNumber(params, 'dirtAmount') ?? readPositiveNumber(params, 'cleanAmount');
  if (fallbackDirt !== null) {
    return fallbackDirt;
  }

  return 1_000;
}

/**
 * Calcula un incremento/decremento proporcional al orden de magnitud actual para el stepper.
 */
export function getDirtStepForValue(currentValue: number): number {
  if (currentValue >= 100_000_000) return 10_000_000;
  if (currentValue >= 10_000_000) return 1_000_000;
  if (currentValue >= 1_000_000) return 100_000;
  if (currentValue >= 100_000) return 10_000;
  return 1_000;
}
