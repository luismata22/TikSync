export type LaneIndex = -1 | 0 | 1;

export type CharacterSkinId = 'classic' | 'football' | 'anime' | 'cyber';

export type ActionCategoryKind = 'sabotage' | 'help';

export type SubwayActionKey =
  // 6 Sabotajes
  | 'SPAWN_TRAIN_BLUE'
  | 'SPAWN_METEOR_MADARA'
  | 'SPAWN_DEIDARA_BOMB'
  | 'SUMMON_HULK_SMASH'
  | 'SPAWN_RHINO_CHARGE'
  | 'TORNADO_WIND'
  // 6 Ayudas
  | 'FLYING_NIMBUS'
  | 'INFINITY_SHIELD'
  | 'COIN_MAGNET'
  | 'JETPACK_ROCKET'
  | 'SPEED_BOOST'
  | 'KURAMA_SAVE_HEAL';

export interface SubwayActionMetadata {
  key: SubwayActionKey;
  category: ActionCategoryKind;
  label: string;
  shortLabel: string;
  emoji: string;
  color: string;
}

export const SUBWAY_ACTIONS_META: Readonly<Record<SubwayActionKey, SubwayActionMetadata>> = {
  SPAWN_TRAIN_BLUE: {
    key: 'SPAWN_TRAIN_BLUE',
    category: 'sabotage',
    label: 'Tren Azul Expreso',
    shortLabel: 'Tren Azul',
    emoji: '🚆',
    color: '#ef4444',
  },
  SPAWN_METEOR_MADARA: {
    key: 'SPAWN_METEOR_MADARA',
    category: 'sabotage',
    label: 'Meteorito Madara',
    shortLabel: 'Meteorito',
    emoji: '☄️',
    color: '#f97316',
  },
  SPAWN_DEIDARA_BOMB: {
    key: 'SPAWN_DEIDARA_BOMB',
    category: 'sabotage',
    label: 'Bomba Deidara',
    shortLabel: 'Bomba TNT',
    emoji: '💣',
    color: '#fb7185',
  },
  SUMMON_HULK_SMASH: {
    key: 'SUMMON_HULK_SMASH',
    category: 'sabotage',
    label: 'Hulk Smash (2 Carriles)',
    shortLabel: 'Hulk Smash',
    emoji: '💪',
    color: '#22c55e',
  },
  SPAWN_RHINO_CHARGE: {
    key: 'SPAWN_RHINO_CHARGE',
    category: 'sabotage',
    label: 'Embestida Rinoceronte',
    shortLabel: 'Rinoceronte',
    emoji: '🦏',
    color: '#f59e0b',
  },
  TORNADO_WIND: {
    key: 'TORNADO_WIND',
    category: 'sabotage',
    label: 'Tornado Central',
    shortLabel: 'Tornado',
    emoji: '🌪️',
    color: '#94a3b8',
  },
  FLYING_NIMBUS: {
    key: 'FLYING_NIMBUS',
    category: 'help',
    label: 'Nube Voladora SSJ',
    shortLabel: 'Nube SSJ',
    emoji: '☁️',
    color: '#facc15',
  },
  INFINITY_SHIELD: {
    key: 'INFINITY_SHIELD',
    category: 'help',
    label: 'Escudo Infinito Gojo',
    shortLabel: 'Escudo Gojo',
    emoji: '🛡️',
    color: '#38bdf8',
  },
  COIN_MAGNET: {
    key: 'COIN_MAGNET',
    category: 'help',
    label: 'Imán de Monedas',
    shortLabel: 'Imán x3',
    emoji: '🧲',
    color: '#ec4899',
  },
  JETPACK_ROCKET: {
    key: 'JETPACK_ROCKET',
    category: 'help',
    label: 'Jetpack Cohete',
    shortLabel: 'Jetpack',
    emoji: '🚀',
    color: '#fb923c',
  },
  SPEED_BOOST: {
    key: 'SPEED_BOOST',
    category: 'help',
    label: 'Turbo Llamas',
    shortLabel: 'Turbo Fuego',
    emoji: '🔥',
    color: '#f43f5e',
  },
  KURAMA_SAVE_HEAL: {
    key: 'KURAMA_SAVE_HEAL',
    category: 'help',
    label: 'Salvavidas Kurama',
    shortLabel: 'Vida Kurama',
    emoji: '🦊',
    color: '#ff6b00',
  },
};

export const ALL_SUBWAY_ACTIONS: readonly SubwayActionKey[] = [
  'SPAWN_TRAIN_BLUE',
  'SPAWN_METEOR_MADARA',
  'SPAWN_DEIDARA_BOMB',
  'SUMMON_HULK_SMASH',
  'SPAWN_RHINO_CHARGE',
  'TORNADO_WIND',
  'FLYING_NIMBUS',
  'INFINITY_SHIELD',
  'COIN_MAGNET',
  'JETPACK_ROCKET',
  'SPEED_BOOST',
  'KURAMA_SAVE_HEAL',
];

export const ACTION_KEY_ALIASES: Readonly<Record<string, SubwayActionKey>> = {
  SPAWN_TRAIN_BLUE: 'SPAWN_TRAIN_BLUE',
  TRAIN_BLUE: 'SPAWN_TRAIN_BLUE',
  SPAWN_METEOR_MADARA: 'SPAWN_METEOR_MADARA',
  METEOR_SHOWER: 'SPAWN_METEOR_MADARA',
  MADARA_METEOR: 'SPAWN_METEOR_MADARA',
  SPAWN_DEIDARA_BOMB: 'SPAWN_DEIDARA_BOMB',
  SPAWN_TNT: 'SPAWN_DEIDARA_BOMB',
  DEIDARA_BOMBS: 'SPAWN_DEIDARA_BOMB',
  SUMMON_HULK_SMASH: 'SUMMON_HULK_SMASH',
  HULK_SMASH: 'SUMMON_HULK_SMASH',
  SPAWN_RHINO_CHARGE: 'SPAWN_RHINO_CHARGE',
  RHINO_CHARGE: 'SPAWN_RHINO_CHARGE',
  TORNADO_WIND: 'TORNADO_WIND',
  FLYING_NIMBUS: 'FLYING_NIMBUS',
  SUPER_SPEED: 'FLYING_NIMBUS',
  SUPER_SAIYAN_BOOST: 'FLYING_NIMBUS',
  INFINITY_SHIELD: 'INFINITY_SHIELD',
  GOJO_INFINITY_SHIELD: 'INFINITY_SHIELD',
  COIN_MAGNET: 'COIN_MAGNET',
  JETPACK_ROCKET: 'JETPACK_ROCKET',
  SPEED_BOOST: 'SPEED_BOOST',
  TURBO_BOOST: 'SPEED_BOOST',
  KURAMA_SAVE_HEAL: 'KURAMA_SAVE_HEAL',
};

export function resolveSubwayActionKey(raw: string): SubwayActionKey | null {
  const normalized = raw.trim().toUpperCase();
  return ACTION_KEY_ALIASES[normalized] ?? null;
}

export interface StreamerPreferences {
  targetDistance: number;
  targetWins: number;
  wins: number;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  initialSpeed: number;
  difficultyRamp: number;
  characterSkin: CharacterSkinId;
  autoPilot: boolean;
  showOverlay: boolean;
  muted: boolean;
  hideCornerControls: boolean;
}

export interface ViewerAttribution {
  username: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  giftName?: string | null;
  giftImageUrl?: string | null;
}

export type ActiveEffectType =
  | 'FLYING_NIMBUS'
  | 'INFINITY_SHIELD'
  | 'COIN_MAGNET'
  | 'JETPACK_ROCKET'
  | 'SPEED_BOOST'
  | 'KURAMA_SAVE_HEAL'
  | 'TORNADO_SLOW';

export interface ActiveEffectHudItem {
  id: ActiveEffectType;
  label: string;
  emoji: string;
  color: string;
  remainingSec: number;
  totalSec: number;
  charges?: number;
  category: ActionCategoryKind;
}

export interface RunnerHudSnapshot {
  distance: number;
  targetDistance: number;
  wins: number;
  targetWins: number;
  speedKmh: number;
  coins: number;
  extraLives: number;
  shieldCharges: number;
  lane: LaneIndex;
  isFlying: boolean;
  isStumbled: boolean;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  isCountdownActive: boolean;
  winTimerRemainingSec: number;
  activeEffects: ActiveEffectHudItem[];
}

export interface ActionAlertPayload {
  actionKey: SubwayActionKey;
  category: ActionCategoryKind;
  title: string;
  subtitle: string;
  emoji: string;
  viewer: ViewerAttribution;
}

export interface RoundVictoryPayload {
  wins: number;
  targetWins: number;
  reachedGoal: boolean;
  distance: number;
  coins: number;
}
