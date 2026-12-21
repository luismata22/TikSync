import type { StreamerPreferences } from './types';

const STORAGE_KEY = 'tiksync_king_of_the_hill_prefs_v1';

export const DEFAULT_WIN_TIMER_ENABLED = true;
export const DEFAULT_WIN_TIMER_DURATION_SEC = 15;
export const MIN_WIN_TIMER_DURATION_SEC = 3;
export const MAX_WIN_TIMER_DURATION_SEC = 120;

export const DEFAULT_PREFERENCES: StreamerPreferences = {
  secondsToWin: 60,
  winTimerEnabled: DEFAULT_WIN_TIMER_ENABLED,
  winTimerDurationSec: DEFAULT_WIN_TIMER_DURATION_SEC,
  flagCommentsEnabled: true,
  chatCountryChallenges: false,
  showOverlay: true,
  muted: false,
  hideCornerControls: false,
};

export function loadPreferences(): StreamerPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<StreamerPreferences>;
    return {
      secondsToWin:
        typeof parsed.secondsToWin === 'number' && Number.isFinite(parsed.secondsToWin)
          ? Math.max(10, Math.min(600, Math.round(parsed.secondsToWin)))
          : DEFAULT_PREFERENCES.secondsToWin,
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
      flagCommentsEnabled:
        typeof parsed.flagCommentsEnabled === 'boolean'
          ? parsed.flagCommentsEnabled
          : DEFAULT_PREFERENCES.flagCommentsEnabled,
      chatCountryChallenges:
        typeof parsed.chatCountryChallenges === 'boolean'
          ? parsed.chatCountryChallenges
          : DEFAULT_PREFERENCES.chatCountryChallenges,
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
    // Ignorar errores de cuota o contextos restringidos sin localStorage
  }
}
