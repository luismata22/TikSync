import type { BoardSizePreset, StreamerPreferences } from './types';

const STORAGE_KEY = 'tiksync_plinko_chaos_prefs_v1';

export const DEFAULT_WIN_TIMER_ENABLED = true;
export const DEFAULT_WIN_TIMER_DURATION_SEC = 15;
export const MIN_WIN_TIMER_DURATION_SEC = 3;
export const MAX_WIN_TIMER_DURATION_SEC = 120;

export const DEFAULT_PREFERENCES: StreamerPreferences = {
  targetWins: 25,
  wins: 0,
  winTimerEnabled: DEFAULT_WIN_TIMER_ENABLED,
  winTimerDurationSec: DEFAULT_WIN_TIMER_DURATION_SEC,
  boardSize: 'mega',
  autoChatBalls: true,
  showOverlay: true,
  muted: false,
  hideCornerControls: false,
};

function sanitizeBoardSize(value: unknown): BoardSizePreset {
  if (value === 'compact' || value === 'standard' || value === 'mega') {
    return value;
  }
  return DEFAULT_PREFERENCES.boardSize;
}

export function loadPreferences(): StreamerPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<StreamerPreferences>;
    return {
      targetWins:
        typeof parsed.targetWins === 'number' && Number.isFinite(parsed.targetWins)
          ? Math.max(1, Math.min(500, Math.round(parsed.targetWins)))
          : DEFAULT_PREFERENCES.targetWins,
      wins:
        typeof parsed.wins === 'number' && Number.isFinite(parsed.wins)
          ? Math.max(0, Math.round(parsed.wins))
          : DEFAULT_PREFERENCES.wins,
      winTimerEnabled:
        typeof parsed.winTimerEnabled === 'boolean'
          ? parsed.winTimerEnabled
          : DEFAULT_WIN_TIMER_ENABLED,
      winTimerDurationSec:
        typeof parsed.winTimerDurationSec === 'number' && Number.isFinite(parsed.winTimerDurationSec)
          ? Math.max(
              MIN_WIN_TIMER_DURATION_SEC,
              Math.min(MAX_WIN_TIMER_DURATION_SEC, Math.round(parsed.winTimerDurationSec)),
            )
          : DEFAULT_WIN_TIMER_DURATION_SEC,
      boardSize: sanitizeBoardSize(parsed.boardSize),
      autoChatBalls:
        typeof parsed.autoChatBalls === 'boolean'
          ? parsed.autoChatBalls
          : DEFAULT_PREFERENCES.autoChatBalls,
      showOverlay:
        typeof parsed.showOverlay === 'boolean'
          ? parsed.showOverlay
          : DEFAULT_PREFERENCES.showOverlay,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_PREFERENCES.muted,
      hideCornerControls:
        typeof parsed.hideCornerControls === 'boolean'
          ? parsed.hideCornerControls
          : DEFAULT_PREFERENCES.hideCornerControls,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: StreamerPreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignorar errores de almacenamiento restringido en iframes / OBS
  }
}
