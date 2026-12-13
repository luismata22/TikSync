import type { BoardSizePreset, StreamerPreferences } from './types';

const STORAGE_KEY = 'tiksync_plinko_chaos_prefs_v1';

export const DEFAULT_PREFERENCES: StreamerPreferences = {
  targetWins: 25,
  wins: 0,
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
