import type { StreamerGamePreferences } from './types';

const STORAGE_KEY = 'tiksync_robot_cleaner_prefs_v1';

export const DEFAULT_WIN_TIMER_ENABLED = true;
export const DEFAULT_WIN_TIMER_DURATION_SEC = 15;
export const MIN_WIN_TIMER_DURATION_SEC = 3;
export const MAX_WIN_TIMER_DURATION_SEC = 120;

export const DEFAULT_PREFERENCES: StreamerGamePreferences = {
  targetWins: 10,
  wins: 0,
  currentLevel: 1,
  maxLevels: 10,
  infiniteLevels: false,
  winTimerEnabled: DEFAULT_WIN_TIMER_ENABLED,
  winTimerDurationSec: DEFAULT_WIN_TIMER_DURATION_SEC,
  showOverlay: true,
  hideCornerControls: false,
  customSabotageTitle: '',
  customHelpTitle: '',
  syncedServerSabotageTitle: '',
  syncedServerHelpTitle: '',
  muted: false,
  autoMode: true,
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function loadStreamerPreferences(): StreamerGamePreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<StreamerGamePreferences>;
    return {
      targetWins: clampInt(parsed.targetWins, 1, 100, DEFAULT_PREFERENCES.targetWins),
      wins: clampInt(parsed.wins, 0, 9999, DEFAULT_PREFERENCES.wins),
      currentLevel: clampInt(parsed.currentLevel, 1, 999, DEFAULT_PREFERENCES.currentLevel),
      maxLevels: clampInt(parsed.maxLevels, 1, 999, DEFAULT_PREFERENCES.maxLevels),
      infiniteLevels:
        typeof parsed.infiniteLevels === 'boolean'
          ? parsed.infiniteLevels
          : DEFAULT_PREFERENCES.infiniteLevels,
      winTimerEnabled:
        typeof parsed.winTimerEnabled === 'boolean'
          ? parsed.winTimerEnabled
          : DEFAULT_WIN_TIMER_ENABLED,
      winTimerDurationSec: clampInt(
        parsed.winTimerDurationSec,
        MIN_WIN_TIMER_DURATION_SEC,
        MAX_WIN_TIMER_DURATION_SEC,
        DEFAULT_WIN_TIMER_DURATION_SEC,
      ),
      showOverlay:
        typeof parsed.showOverlay === 'boolean'
          ? parsed.showOverlay
          : DEFAULT_PREFERENCES.showOverlay,
      hideCornerControls:
        typeof parsed.hideCornerControls === 'boolean'
          ? parsed.hideCornerControls
          : DEFAULT_PREFERENCES.hideCornerControls,
      customSabotageTitle:
        typeof parsed.customSabotageTitle === 'string'
          ? parsed.customSabotageTitle.slice(0, 40)
          : '',
      customHelpTitle:
        typeof parsed.customHelpTitle === 'string' ? parsed.customHelpTitle.slice(0, 40) : '',
      syncedServerSabotageTitle:
        typeof parsed.syncedServerSabotageTitle === 'string'
          ? parsed.syncedServerSabotageTitle.slice(0, 40)
          : '',
      syncedServerHelpTitle:
        typeof parsed.syncedServerHelpTitle === 'string'
          ? parsed.syncedServerHelpTitle.slice(0, 40)
          : '',
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_PREFERENCES.muted,
      autoMode:
        typeof parsed.autoMode === 'boolean' ? parsed.autoMode : DEFAULT_PREFERENCES.autoMode,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function saveStreamerPreferences(prefs: StreamerGamePreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignorar errores de almacenamiento en navegadores sin persistencia
  }
}
