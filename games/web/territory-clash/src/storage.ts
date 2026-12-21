import {
  COUNTRY_FLAGS,
  type CountryFlagCode,
  type FootballKitStyle,
  type TerritoryPreferences,
  type TerritoryThemeId,
} from './types';

const STORAGE_KEY = 'tiksync_territory_clash_prefs_v1';

export const DEFAULT_WIN_TIMER_ENABLED = true;
export const DEFAULT_WIN_TIMER_DURATION_SEC = 15;
export const MIN_WIN_TIMER_DURATION_SEC = 3;
export const MAX_WIN_TIMER_DURATION_SEC = 120;

const VALID_THEMES: ReadonlyArray<TerritoryThemeId> = ['gender', 'football', 'flags', 'anime'];
const VALID_KITS: ReadonlyArray<FootballKitStyle> = ['club', 'national'];
const VALID_FLAGS = new Set<string>(COUNTRY_FLAGS.map((c) => c.code));

export const DEFAULT_PREFERENCES: TerritoryPreferences = {
  theme: 'gender',
  footballKit: 'club',
  leftFlag: 'VE',
  rightFlag: 'CO',
  leftName: 'TEAM G',
  leftKeyword: 'GIRLS',
  leftColor: '#ec4899',
  rightName: 'TEAM B',
  rightKeyword: 'BOYS',
  rightColor: '#2563eb',
  chatPoints: 4,
  pushGoalPoints: 1000,
  targetWins: 10,
  leftWins: 0,
  rightWins: 0,
  roundNumber: 1,
  showOverlay: true,
  muted: false,
  hideCornerControls: false,
  winTimerEnabled: DEFAULT_WIN_TIMER_ENABLED,
  winTimerDurationSec: DEFAULT_WIN_TIMER_DURATION_SEC,
};

function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

function sanitizeLabel(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.trim().slice(0, 18);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeInt(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function loadPreferences(): TerritoryPreferences {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<TerritoryPreferences>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_PREFERENCES };
    }

    const theme: TerritoryThemeId = VALID_THEMES.includes(parsed.theme as TerritoryThemeId)
      ? (parsed.theme as TerritoryThemeId)
      : DEFAULT_PREFERENCES.theme;

    const footballKit: FootballKitStyle = VALID_KITS.includes(
      parsed.footballKit as FootballKitStyle,
    )
      ? (parsed.footballKit as FootballKitStyle)
      : DEFAULT_PREFERENCES.footballKit;

    const leftFlag: CountryFlagCode =
      typeof parsed.leftFlag === 'string' && VALID_FLAGS.has(parsed.leftFlag)
        ? (parsed.leftFlag as CountryFlagCode)
        : DEFAULT_PREFERENCES.leftFlag;

    const rightFlag: CountryFlagCode =
      typeof parsed.rightFlag === 'string' && VALID_FLAGS.has(parsed.rightFlag)
        ? (parsed.rightFlag as CountryFlagCode)
        : DEFAULT_PREFERENCES.rightFlag;

    return {
      theme,
      footballKit,
      leftFlag,
      rightFlag,
      leftName: sanitizeLabel(parsed.leftName, DEFAULT_PREFERENCES.leftName),
      leftKeyword: sanitizeLabel(parsed.leftKeyword, DEFAULT_PREFERENCES.leftKeyword),
      leftColor: sanitizeHexColor(parsed.leftColor, DEFAULT_PREFERENCES.leftColor),
      rightName: sanitizeLabel(parsed.rightName, DEFAULT_PREFERENCES.rightName),
      rightKeyword: sanitizeLabel(parsed.rightKeyword, DEFAULT_PREFERENCES.rightKeyword),
      rightColor: sanitizeHexColor(parsed.rightColor, DEFAULT_PREFERENCES.rightColor),
      chatPoints: sanitizeInt(parsed.chatPoints, DEFAULT_PREFERENCES.chatPoints, 1, 500),
      pushGoalPoints: sanitizeInt(
        parsed.pushGoalPoints,
        DEFAULT_PREFERENCES.pushGoalPoints,
        100,
        250000,
      ),
      targetWins: sanitizeInt(parsed.targetWins, DEFAULT_PREFERENCES.targetWins, 1, 50),
      leftWins: sanitizeInt(parsed.leftWins, 0, 0, 9999),
      rightWins: sanitizeInt(parsed.rightWins, 0, 0, 9999),
      roundNumber: sanitizeInt(parsed.roundNumber, 1, 1, 9999),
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
      winTimerDurationSec: sanitizeInt(
        parsed.winTimerDurationSec,
        DEFAULT_WIN_TIMER_DURATION_SEC,
        MIN_WIN_TIMER_DURATION_SEC,
        MAX_WIN_TIMER_DURATION_SEC,
      ),
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: TerritoryPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignorar errores de almacenamiento en iframes restringidos
  }
}
