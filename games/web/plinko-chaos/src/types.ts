export type PlinkoActionKey =
  | 'DROP_1_BALL'
  | 'DROP_5_BALLS'
  | 'DROP_20_MEGA_RAIN'
  | 'GIANT_GOLD_BALL'
  | 'ACTIVATE_X2_BOARD'
  | 'MAGNET_JACKPOT'
  | 'SHUFFLE_SLOTS'
  | 'ADD_BOMB_SLOTS'
  | 'REVERSE_GRAVITY_PULSE'
  | 'SHRINK_JACKPOT';

export type ActionCategoryKind = 'help' | 'sabotage';

export interface PlinkoActionMeta {
  key: PlinkoActionKey;
  label: string;
  shortLabel: string;
  emoji: string;
  category: ActionCategoryKind;
  color: string;
  defaultParams: Record<string, number | string | boolean>;
}

export const PLINKO_ACTIONS_META: Readonly<Record<PlinkoActionKey, PlinkoActionMeta>> = {
  // --- 6 AYUDAS ---
  DROP_1_BALL: {
    key: 'DROP_1_BALL',
    label: 'Lanzar 1 Bola',
    shortLabel: '+1 BOLA',
    emoji: '⚪',
    category: 'help',
    color: '#22d3ee',
    defaultParams: { count: 1 },
  },
  DROP_5_BALLS: {
    key: 'DROP_5_BALLS',
    label: 'Ráfaga 5 Bolas',
    shortLabel: '5 BOLAS',
    emoji: '🔵',
    category: 'help',
    color: '#38bdf8',
    defaultParams: { count: 5 },
  },
  DROP_20_MEGA_RAIN: {
    key: 'DROP_20_MEGA_RAIN',
    label: 'Lluvia 20 Doradas',
    shortLabel: '20 DORADAS',
    emoji: '🌟',
    category: 'help',
    color: '#facc15',
    defaultParams: { count: 20 },
  },
  GIANT_GOLD_BALL: {
    key: 'GIANT_GOLD_BALL',
    label: 'Bola Gigante x5',
    shortLabel: 'GIGANTE x5',
    emoji: '🟡',
    category: 'help',
    color: '#fbbf24',
    defaultParams: { multiplier: 5 },
  },
  ACTIVATE_X2_BOARD: {
    key: 'ACTIVATE_X2_BOARD',
    label: 'Tablero x2 (20s)',
    shortLabel: 'TABLERO x2',
    emoji: '⚡',
    category: 'help',
    color: '#34d399',
    defaultParams: { duration: 20, multiplier: 2 },
  },
  MAGNET_JACKPOT: {
    key: 'MAGNET_JACKPOT',
    label: 'Imán Jackpot (12s)',
    shortLabel: 'IMÁN JACKPOT',
    emoji: '🧲',
    category: 'help',
    color: '#a855f7',
    defaultParams: { duration: 12 },
  },

  // --- 4 SABOTAJES ---
  SHUFFLE_SLOTS: {
    key: 'SHUFFLE_SLOTS',
    label: 'Mezclar Casillas',
    shortLabel: 'MEZCLAR',
    emoji: '🔀',
    category: 'sabotage',
    color: '#f472b6',
    defaultParams: {},
  },
  ADD_BOMB_SLOTS: {
    key: 'ADD_BOMB_SLOTS',
    label: '3 Bombas -2 (20s)',
    shortLabel: '3 BOMBAS -2',
    emoji: '💣',
    category: 'sabotage',
    color: '#f43f5e',
    defaultParams: { count: 3, duration: 20, penalty: 2 },
  },
  REVERSE_GRAVITY_PULSE: {
    key: 'REVERSE_GRAVITY_PULSE',
    label: 'Pulso Gravedad ↑',
    shortLabel: 'GRAVEDAD ↑',
    emoji: '🌀',
    category: 'sabotage',
    color: '#ec4899',
    defaultParams: { impulse: 920 },
  },
  SHRINK_JACKPOT: {
    key: 'SHRINK_JACKPOT',
    label: 'Encoger Premios (15s)',
    shortLabel: 'ENCOGER JACKPOT',
    emoji: '🔻',
    category: 'sabotage',
    color: '#fb7185',
    defaultParams: { duration: 15 },
  },
};

export const ALL_PLINKO_ACTIONS: readonly PlinkoActionKey[] = [
  'DROP_1_BALL',
  'DROP_5_BALLS',
  'DROP_20_MEGA_RAIN',
  'GIANT_GOLD_BALL',
  'ACTIVATE_X2_BOARD',
  'MAGNET_JACKPOT',
  'SHUFFLE_SLOTS',
  'ADD_BOMB_SLOTS',
  'REVERSE_GRAVITY_PULSE',
  'SHRINK_JACKPOT',
];

export function resolvePlinkoActionKey(raw: string): PlinkoActionKey | null {
  const normalized = raw.trim().toUpperCase();
  if (normalized in PLINKO_ACTIONS_META) {
    return normalized as PlinkoActionKey;
  }
  return null;
}

export type BoardSizePreset = 'compact' | 'standard' | 'mega';

export interface BoardPresetConfig {
  id: BoardSizePreset;
  label: string;
  rows: number;
  slotCount: 7 | 8 | 9;
}

export const BOARD_PRESETS: Readonly<Record<BoardSizePreset, BoardPresetConfig>> = {
  compact: {
    id: 'compact',
    label: 'Compacto (7 ranuras · 9 filas)',
    rows: 9,
    slotCount: 7,
  },
  standard: {
    id: 'standard',
    label: 'Estándar (8 ranuras · 10 filas)',
    rows: 10,
    slotCount: 8,
  },
  mega: {
    id: 'mega',
    label: 'Arcade Pro (9 ranuras · 12 filas)',
    rows: 12,
    slotCount: 9,
  },
};

export type SlotKind =
  | 'WIN_1'
  | 'WIN_3'
  | 'MULT_X2'
  | 'RESET_STREAK'
  | 'BOMB_CHAOS'
  | 'JACKPOT';

export interface SlotSpec {
  id: string;
  kind: SlotKind;
  baseKind: SlotKind;
  label: string;
  subLabel: string;
  emoji: string;
  winsDelta: number;
  isPrize: boolean;
  color: string;
  glowColor: string;
  /** Peso relativo de ancho animado (1 = normal) */
  widthWeight: number;
  targetWidthWeight: number;
  /** Animación de rebote cuando cae una bola */
  hitFlash: number;
  /** Offset horizontal temporal al mezclar casillas */
  shuffleAnimOffset: number;
  /** Si fue convertida temporalmente en bomba por ADD_BOMB_SLOTS */
  isTempBomb: boolean;
}

export interface ViewerAttribution {
  username: string;
  displayName?: string;
  avatarUrl?: string | null;
}

export interface ActiveEffectView {
  id: string;
  label: string;
  emoji: string;
  category: ActionCategoryKind;
  remainingSec: number;
  totalSec: number;
  color: string;
}

export interface LeaderboardEntry {
  username: string;
  avatarUrl: string | null;
  winsContributed: number;
  ballsDropped: number;
}

export interface PlinkoHudSnapshot {
  wins: number;
  targetWins: number;
  roundsWon: number;
  streak: number;
  bestStreak: number;
  multiplier: number;
  activeBalls: number;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  isCountdownActive: boolean;
  winTimerRemainingSec: number;
  activeEffects: ActiveEffectView[];
  topViewers: LeaderboardEntry[];
}

export interface ActionAlertPayload {
  id: string;
  actionKey: PlinkoActionKey;
  title: string;
  subtitle: string;
  emoji: string;
  category: ActionCategoryKind;
  username: string;
  avatarUrl?: string | null;
  giftImageUrl?: string | null;
}

export interface GoalReachedPayload {
  wins: number;
  targetWins: number;
  roundsWon: number;
  topViewer: LeaderboardEntry | null;
}

export interface StreamerPreferences {
  targetWins: number;
  wins: number;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  boardSize: BoardSizePreset;
  autoChatBalls: boolean;
  showOverlay: boolean;
  muted: boolean;
  hideCornerControls: boolean;
}
