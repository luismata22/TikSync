import type {
  AnimeStyle,
  ArenaThemeId,
  CountryFlagCode,
  FootballKitStyle,
  StreamerPreferences,
} from './types';

const STORAGE_KEY = 'tiksync_versus_arena_prefs_v1';

export const DEFAULT_WIN_TIMER_ENABLED = true;
export const DEFAULT_WIN_TIMER_DURATION_SEC = 15;
export const MIN_WIN_TIMER_DURATION_SEC = 3;
export const MAX_WIN_TIMER_DURATION_SEC = 120;

const VALID_THEMES: ReadonlySet<ArenaThemeId> = new Set(['football', 'gender', 'flags', 'anime']);
const VALID_KITS: ReadonlySet<FootballKitStyle> = new Set(['club', 'national']);
const VALID_ANIME: ReadonlySet<AnimeStyle> = new Set(['saiyan', 'ninja']);
const VALID_FLAGS: ReadonlySet<CountryFlagCode> = new Set(['VE', 'CO', 'AR', 'BR', 'MX', 'ES']);

export const DEFAULT_PREFERENCES: StreamerPreferences = {
  team1Label: 'MESSI',
  team2Label: 'CR7',
  team1Color: '#ff2e5b',
  team2Color: '#1e90ff',
  theme: 'football',
  footballKit: 'national',
  animeStyle: 'saiyan',
  team1Flag: 'VE',
  team2Flag: 'CO',
  chatPoints: 4,
  roundGoalPoints: 5000,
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

function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

function sanitizeLabel(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, 18);
  return trimmed.length > 0 ? trimmed : fallback;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function loadPreferences(): StreamerPreferences {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<StreamerPreferences>;
    const theme =
      typeof parsed.theme === 'string' && VALID_THEMES.has(parsed.theme as ArenaThemeId)
        ? (parsed.theme as ArenaThemeId)
        : DEFAULT_PREFERENCES.theme;
    const footballKit =
      typeof parsed.footballKit === 'string' &&
      VALID_KITS.has(parsed.footballKit as FootballKitStyle)
        ? (parsed.footballKit as FootballKitStyle)
        : DEFAULT_PREFERENCES.footballKit;
    const animeStyle =
      typeof parsed.animeStyle === 'string' && VALID_ANIME.has(parsed.animeStyle as AnimeStyle)
        ? (parsed.animeStyle as AnimeStyle)
        : DEFAULT_PREFERENCES.animeStyle;
    const team1Flag =
      typeof parsed.team1Flag === 'string' && VALID_FLAGS.has(parsed.team1Flag as CountryFlagCode)
        ? (parsed.team1Flag as CountryFlagCode)
        : DEFAULT_PREFERENCES.team1Flag;
    const team2Flag =
      typeof parsed.team2Flag === 'string' && VALID_FLAGS.has(parsed.team2Flag as CountryFlagCode)
        ? (parsed.team2Flag as CountryFlagCode)
        : DEFAULT_PREFERENCES.team2Flag;

    return {
      team1Label: sanitizeLabel(parsed.team1Label, DEFAULT_PREFERENCES.team1Label),
      team2Label: sanitizeLabel(parsed.team2Label, DEFAULT_PREFERENCES.team2Label),
      team1Color: sanitizeHexColor(parsed.team1Color, DEFAULT_PREFERENCES.team1Color),
      team2Color: sanitizeHexColor(parsed.team2Color, DEFAULT_PREFERENCES.team2Color),
      theme,
      footballKit,
      animeStyle,
      team1Flag,
      team2Flag,
      chatPoints: clampInt(parsed.chatPoints, 1, 500, DEFAULT_PREFERENCES.chatPoints),
      roundGoalPoints: clampInt(
        parsed.roundGoalPoints,
        100,
        500000,
        DEFAULT_PREFERENCES.roundGoalPoints,
      ),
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

export function savePreferences(prefs: StreamerPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignorar errores de cuota en contextos restringidos
  }
}
