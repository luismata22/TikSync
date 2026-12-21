import { DEFAULT_PREFERENCES, type StreamerPreferences } from './types';

const STORAGE_KEY = 'tiksync_lava_climb_prefs_v1';

export const DEFAULT_WIN_TIMER_ENABLED = true;
export const DEFAULT_WIN_TIMER_DURATION_SEC = 15;
export const MIN_WIN_TIMER_DURATION_SEC = 3;
export const MAX_WIN_TIMER_DURATION_SEC = 120;

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)
  );
}

export function loadPreferences(): StreamerPreferences {
  const defaultTouch = detectTouchDevice();
  if (typeof window === 'undefined') {
    return { ...DEFAULT_PREFERENCES, showTouchControls: defaultTouch };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES, showTouchControls: defaultTouch };
    const parsed = JSON.parse(raw) as Partial<StreamerPreferences>;
    return {
      targetHeight: Math.round(clampNumber(parsed.targetHeight, 200, 10000, DEFAULT_PREFERENCES.targetHeight)),
      winTimerEnabled:
        typeof parsed.winTimerEnabled === 'boolean'
          ? parsed.winTimerEnabled
          : DEFAULT_WIN_TIMER_ENABLED,
      winTimerDurationSec: Math.round(
        clampNumber(
          parsed.winTimerDurationSec,
          MIN_WIN_TIMER_DURATION_SEC,
          MAX_WIN_TIMER_DURATION_SEC,
          DEFAULT_WIN_TIMER_DURATION_SEC,
        ),
      ),
      lavaBaseSpeed: Number(
        clampNumber(parsed.lavaBaseSpeed, 2, 22, DEFAULT_PREFERENCES.lavaBaseSpeed).toFixed(1),
      ),
      climberBaseSpeed: Number(
        clampNumber(parsed.climberBaseSpeed, 4, 24, DEFAULT_PREFERENCES.climberBaseSpeed).toFixed(1),
      ),
      maxLives: Math.round(clampNumber(parsed.maxLives, 1, 5, DEFAULT_PREFERENCES.maxLives)),
      showOverlay:
        typeof parsed.showOverlay === 'boolean' ? parsed.showOverlay : DEFAULT_PREFERENCES.showOverlay,
      showChatBubbles:
        typeof parsed.showChatBubbles === 'boolean'
          ? parsed.showChatBubbles
          : DEFAULT_PREFERENCES.showChatBubbles,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_PREFERENCES.muted,
      hideCornerControls:
        typeof parsed.hideCornerControls === 'boolean'
          ? parsed.hideCornerControls
          : DEFAULT_PREFERENCES.hideCornerControls,
      showTouchControls:
        typeof parsed.showTouchControls === 'boolean' ? parsed.showTouchControls : defaultTouch,
      wins: Math.max(0, Math.round(clampNumber(parsed.wins, 0, 99999, 0))),
      bestHeight: Math.max(0, Math.round(clampNumber(parsed.bestHeight, 0, 999999, 0))),
    };
  } catch {
    return { ...DEFAULT_PREFERENCES, showTouchControls: defaultTouch };
  }
}

export function savePreferences(prefs: StreamerPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignorar errores de cuota de almacenamiento
  }
}
