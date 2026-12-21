import { ALL_STADIUM_THEMES, type StadiumThemeId, type StreamerPreferences } from './types';

const STORAGE_KEY = 'tiksync_penalty_shootout_vs_prefs_v1';

export const DEFAULT_WIN_TIMER_ENABLED = true;
export const DEFAULT_WIN_TIMER_DURATION_SEC = 15;
export const MIN_WIN_TIMER_DURATION_SEC = 3;
export const MAX_WIN_TIMER_DURATION_SEC = 120;

export const DEFAULT_PREFERENCES: StreamerPreferences = {
  goalsPerWin: 10,
  wins: 0,
  winTimerEnabled: DEFAULT_WIN_TIMER_ENABLED,
  winTimerDurationSec: DEFAULT_WIN_TIMER_DURATION_SEC,
  themeId: 'neon_stadium',
  chatEnabled: true,
  anyCommentShoots: false,
  chatKeywords: 'gol, penal, tiro, chutar, shoot',
  showOverlay: true,
  showZoneHints: true,
  muted: false,
  hideCornerControls: false,
};

function isValidTheme(value: unknown): value is StadiumThemeId {
  return typeof value === 'string' && (ALL_STADIUM_THEMES as readonly string[]).includes(value);
}

export function loadPreferences(): StreamerPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<StreamerPreferences>;
    return {
      goalsPerWin:
        typeof parsed.goalsPerWin === 'number' && Number.isFinite(parsed.goalsPerWin)
          ? Math.max(1, Math.min(100, Math.round(parsed.goalsPerWin)))
          : DEFAULT_PREFERENCES.goalsPerWin,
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
      themeId: isValidTheme(parsed.themeId) ? parsed.themeId : DEFAULT_PREFERENCES.themeId,
      chatEnabled:
        typeof parsed.chatEnabled === 'boolean'
          ? parsed.chatEnabled
          : DEFAULT_PREFERENCES.chatEnabled,
      anyCommentShoots:
        typeof parsed.anyCommentShoots === 'boolean'
          ? parsed.anyCommentShoots
          : DEFAULT_PREFERENCES.anyCommentShoots,
      chatKeywords:
        typeof parsed.chatKeywords === 'string'
          ? parsed.chatKeywords.slice(0, 180)
          : DEFAULT_PREFERENCES.chatKeywords,
      showOverlay:
        typeof parsed.showOverlay === 'boolean'
          ? parsed.showOverlay
          : DEFAULT_PREFERENCES.showOverlay,
      showZoneHints:
        typeof parsed.showZoneHints === 'boolean'
          ? parsed.showZoneHints
          : DEFAULT_PREFERENCES.showZoneHints,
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
    // Ignorar errores de cuota o contextos sin localStorage
  }
}
