import type { StreamerPreferences } from './types';

const STORAGE_KEY = 'tiksync_king_of_the_hill_prefs_v1';

export const DEFAULT_PREFERENCES: StreamerPreferences = {
  secondsToWin: 60,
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
