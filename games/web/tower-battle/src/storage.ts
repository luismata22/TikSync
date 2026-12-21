import type { TowerBattlePreferences } from './types';

const STORAGE_KEY = 'tiksync_tower_battle_prefs_v1';

export const DEFAULT_WIN_TIMER_ENABLED = true;
export const DEFAULT_WIN_TIMER_DURATION_SEC = 15;
export const MIN_WIN_TIMER_DURATION_SEC = 3;
export const MAX_WIN_TIMER_DURATION_SEC = 120;

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export const DEFAULT_PREFERENCES: TowerBattlePreferences = {
  team1Label: '13',
  team1Color: '#ff2e5b',
  team2Label: '22',
  team2Color: '#1e90ff',
  chatPoints: 4,
  roundGoalPoints: 10000,
  targetWins: 10,
  team1Wins: 0,
  team2Wins: 0,
  roundNumber: 1,
  showOverlay: true,
  muted: false,
  hideCornerControls: false,
  winTimerEnabled: DEFAULT_WIN_TIMER_ENABLED,
  winTimerDurationSec: DEFAULT_WIN_TIMER_DURATION_SEC,
};

function sanitizeColor(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

function sanitizeLabel(raw: unknown, fallback: string): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim().slice(0, 18);
    if (trimmed.length > 0) return trimmed;
  }
  return fallback;
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(min, Math.min(max, Math.round(raw)));
  }
  return fallback;
}

export function loadPreferences(): TowerBattlePreferences {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_PREFERENCES };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<TowerBattlePreferences>;
    return {
      team1Label: sanitizeLabel(parsed.team1Label, DEFAULT_PREFERENCES.team1Label),
      team1Color: sanitizeColor(parsed.team1Color, DEFAULT_PREFERENCES.team1Color),
      team2Label: sanitizeLabel(parsed.team2Label, DEFAULT_PREFERENCES.team2Label),
      team2Color: sanitizeColor(parsed.team2Color, DEFAULT_PREFERENCES.team2Color),
      chatPoints: clampInt(parsed.chatPoints, 1, 500, DEFAULT_PREFERENCES.chatPoints),
      roundGoalPoints: clampInt(parsed.roundGoalPoints, 100, 500000, DEFAULT_PREFERENCES.roundGoalPoints),
      targetWins: clampInt(parsed.targetWins, 1, 50, DEFAULT_PREFERENCES.targetWins),
      team1Wins: clampInt(parsed.team1Wins, 0, 999, DEFAULT_PREFERENCES.team1Wins),
      team2Wins: clampInt(parsed.team2Wins, 0, 999, DEFAULT_PREFERENCES.team2Wins),
      roundNumber: clampInt(parsed.roundNumber, 1, 9999, DEFAULT_PREFERENCES.roundNumber),
      showOverlay:
        typeof parsed.showOverlay === 'boolean'
          ? parsed.showOverlay
          : DEFAULT_PREFERENCES.showOverlay,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_PREFERENCES.muted,
      hideCornerControls:
        typeof parsed.hideCornerControls === 'boolean'
          ? parsed.hideCornerControls
          : DEFAULT_PREFERENCES.hideCornerControls,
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
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: TowerBattlePreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignorar errores de cuota o modo privado
  }
}
