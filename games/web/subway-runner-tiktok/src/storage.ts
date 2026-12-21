import type { CharacterSkinId, StreamerPreferences } from './types';

const STORAGE_KEY = 'tiksync_subway_runner_prefs_v1';

export const DEFAULT_WIN_TIMER_ENABLED = true;
export const DEFAULT_WIN_TIMER_DURATION_SEC = 15;
export const MIN_WIN_TIMER_DURATION_SEC = 3;
export const MAX_WIN_TIMER_DURATION_SEC = 120;

export const DEFAULT_PREFERENCES: StreamerPreferences = {
  targetDistance: 10000,
  targetWins: 15,
  wins: 0,
  winTimerEnabled: DEFAULT_WIN_TIMER_ENABLED,
  winTimerDurationSec: DEFAULT_WIN_TIMER_DURATION_SEC,
  initialSpeed: 28,
  difficultyRamp: 1.0,
  characterSkin: 'classic',
  autoPilot: false,
  showOverlay: true,
  muted: false,
  hideCornerControls: false,
};

function isValidSkin(value: unknown): value is CharacterSkinId {
  return value === 'classic' || value === 'football' || value === 'anime' || value === 'cyber';
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function loadPreferences(): StreamerPreferences {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_PREFERENCES };
    const rec = parsed as Record<string, unknown>;

    return {
      targetDistance: Math.round(clampNumber(rec['targetDistance'], 500, 100000, DEFAULT_PREFERENCES.targetDistance)),
      targetWins: Math.round(clampNumber(rec['targetWins'], 1, 200, DEFAULT_PREFERENCES.targetWins)),
      wins: Math.round(clampNumber(rec['wins'], 0, 9999, DEFAULT_PREFERENCES.wins)),
      winTimerEnabled:
        typeof rec['winTimerEnabled'] === 'boolean'
          ? rec['winTimerEnabled']
          : DEFAULT_WIN_TIMER_ENABLED,
      winTimerDurationSec: Math.round(
        clampNumber(
          rec['winTimerDurationSec'],
          MIN_WIN_TIMER_DURATION_SEC,
          MAX_WIN_TIMER_DURATION_SEC,
          DEFAULT_WIN_TIMER_DURATION_SEC,
        ),
      ),
      initialSpeed: Math.round(clampNumber(rec['initialSpeed'], 16, 55, DEFAULT_PREFERENCES.initialSpeed)),
      difficultyRamp: Number(clampNumber(rec['difficultyRamp'], 0, 3, DEFAULT_PREFERENCES.difficultyRamp).toFixed(2)),
      characterSkin: isValidSkin(rec['characterSkin']) ? rec['characterSkin'] : DEFAULT_PREFERENCES.characterSkin,
      autoPilot: typeof rec['autoPilot'] === 'boolean' ? rec['autoPilot'] : DEFAULT_PREFERENCES.autoPilot,
      showOverlay: typeof rec['showOverlay'] === 'boolean' ? rec['showOverlay'] : DEFAULT_PREFERENCES.showOverlay,
      muted: typeof rec['muted'] === 'boolean' ? rec['muted'] : DEFAULT_PREFERENCES.muted,
      hideCornerControls:
        typeof rec['hideCornerControls'] === 'boolean'
          ? rec['hideCornerControls']
          : DEFAULT_PREFERENCES.hideCornerControls,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: StreamerPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignorar errores de almacenamiento en iframes restringidos
  }
}
