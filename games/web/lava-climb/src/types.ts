export type ActionCategory = 'help' | 'sabotage';

export type LavaClimbActionKey =
  | 'CLIMB_BOOST_25M'
  | 'JETPACK_FLIGHT_100M'
  | 'COOL_DOWN_LAVA'
  | 'MAGIC_ESCALATOR'
  | 'HEAT_SHIELD'
  | 'RISE_LAVA_60M'
  | 'DROP_ANVIL'
  | 'FREEZE_CLIMBER'
  | 'SLIPPERY_STEPS'
  | 'METEOR_BARRAGE';

export interface LavaClimbActionMeta {
  key: LavaClimbActionKey;
  label: string;
  shortLabel: string;
  emoji: string;
  category: ActionCategory;
  accentColor: string;
  defaultCoins: number;
}

export const ALL_LAVA_CLIMB_ACTIONS: readonly LavaClimbActionKey[] = [
  'CLIMB_BOOST_25M',
  'JETPACK_FLIGHT_100M',
  'COOL_DOWN_LAVA',
  'MAGIC_ESCALATOR',
  'HEAT_SHIELD',
  'RISE_LAVA_60M',
  'DROP_ANVIL',
  'FREEZE_CLIMBER',
  'SLIPPERY_STEPS',
  'METEOR_BARRAGE',
];

export const LAVA_CLIMB_ACTIONS_META: Record<LavaClimbActionKey, LavaClimbActionMeta> = {
  CLIMB_BOOST_25M: {
    key: 'CLIMB_BOOST_25M',
    label: 'Impulso +25m',
    shortLabel: '+25m IMPULSO',
    emoji: '⚡',
    category: 'help',
    accentColor: '#22d3ee',
    defaultCoins: 1,
  },
  JETPACK_FLIGHT_100M: {
    key: 'JETPACK_FLIGHT_100M',
    label: 'Jetpack +100m',
    shortLabel: 'JETPACK +100m',
    emoji: '🚀',
    category: 'help',
    accentColor: '#38bdf8',
    defaultCoins: 99,
  },
  COOL_DOWN_LAVA: {
    key: 'COOL_DOWN_LAVA',
    label: 'Congelar Lava -80m',
    shortLabel: 'LAVA -80m',
    emoji: '🧊',
    category: 'help',
    accentColor: '#67e8f9',
    defaultCoins: 30,
  },
  MAGIC_ESCALATOR: {
    key: 'MAGIC_ESCALATOR',
    label: 'Escalera Mágica (15s)',
    shortLabel: 'ESCALERA x2',
    emoji: '✨',
    category: 'help',
    accentColor: '#facc15',
    defaultCoins: 100,
  },
  HEAT_SHIELD: {
    key: 'HEAT_SHIELD',
    label: 'Escudo Térmico',
    shortLabel: 'ESCUDO LAVA',
    emoji: '🛡️',
    category: 'help',
    accentColor: '#34d399',
    defaultCoins: 20,
  },
  RISE_LAVA_60M: {
    key: 'RISE_LAVA_60M',
    label: 'Erupción Lava +60m',
    shortLabel: 'LAVA +60m',
    emoji: '🌋',
    category: 'sabotage',
    accentColor: '#f97316',
    defaultCoins: 30,
  },
  DROP_ANVIL: {
    key: 'DROP_ANVIL',
    label: 'Yunque Gigante -40m',
    shortLabel: 'YUNQUE -40m',
    emoji: '🔨',
    category: 'sabotage',
    accentColor: '#f43f5e',
    defaultCoins: 20,
  },
  FREEZE_CLIMBER: {
    key: 'FREEZE_CLIMBER',
    label: 'Congelar Escalador (4s)',
    shortLabel: 'CONGELAR 4s',
    emoji: '❄️',
    category: 'sabotage',
    accentColor: '#e879f9',
    defaultCoins: 10,
  },
  SLIPPERY_STEPS: {
    key: 'SLIPPERY_STEPS',
    label: 'Escalones Aceite (12s)',
    shortLabel: 'ACEITE 12s',
    emoji: '🛢️',
    category: 'sabotage',
    accentColor: '#fb7185',
    defaultCoins: 5,
  },
  METEOR_BARRAGE: {
    key: 'METEOR_BARRAGE',
    label: 'Lluvia Meteoritos -75m',
    shortLabel: 'METEOROS -75m',
    emoji: '☄️',
    category: 'sabotage',
    accentColor: '#ef4444',
    defaultCoins: 500,
  },
};

export function resolveLavaClimbActionKey(raw: string): LavaClimbActionKey | null {
  const key = raw.trim().toUpperCase();
  if (key in LAVA_CLIMB_ACTIONS_META) {
    return key as LavaClimbActionKey;
  }
  return null;
}

export interface ViewerAttribution {
  username: string;
  displayName?: string;
  avatarUrl?: string | null;
}

export interface StreamerPreferences {
  /** Altura de la cima para conseguir +1 WIN (metros) */
  targetHeight: number;
  /** Activar temporizador de suspenso al llegar a la cima */
  winTimerEnabled: boolean;
  /** Duración en segundos del temporizador de suspenso (3..120) */
  winTimerDurationSec: number;
  /** Velocidad base de subida de la lava (metros por segundo) */
  lavaBaseSpeed: number;
  /** Velocidad base del escalador (metros por segundo) */
  climberBaseSpeed: number;
  /** Vidas por intento (1 = reinicio directo a 0m al tocar lava) */
  maxLives: number;
  /** Mostrar columnas translúcidas de regalos */
  showOverlay: boolean;
  /** Mostrar burbujas flotantes de comentarios del chat */
  showChatBubbles: boolean;
  /** Silenciar audio Web Audio API */
  muted: boolean;
  /** Ocultar botones discretos de esquina para OBS */
  hideCornerControls: boolean;
  /** Mostrar controles táctiles en pantalla para móvil/tablet */
  showTouchControls: boolean;
  /** Contador acumulado de Wins */
  wins: number;
  /** Récord de altura alcanzada */
  bestHeight: number;
}

export const DEFAULT_PREFERENCES: StreamerPreferences = {
  targetHeight: 1000,
  winTimerEnabled: true,
  winTimerDurationSec: 15,
  lavaBaseSpeed: 6.5,
  climberBaseSpeed: 9.2,
  maxLives: 1,
  showOverlay: true,
  showChatBubbles: true,
  muted: false,
  hideCornerControls: false,
  showTouchControls: false,
  wins: 0,
  bestHeight: 0,
};

export interface ActiveEffectView {
  id: string;
  label: string;
  emoji: string;
  category: ActionCategory;
  color: string;
  remainingSec: number;
  totalSec: number;
  charges?: number;
}

export interface LavaHudSnapshot {
  climberHeight: number;
  lavaHeight: number;
  targetHeight: number;
  lavaGap: number;
  dangerRatio: number; // 0 (seguro >=50m) .. 1 (contacto 0m)
  climberSpeed: number;
  lavaSpeed: number;
  wins: number;
  bestHeight: number;
  lives: number;
  maxLives: number;
  heatShieldCharges: number;
  isAutoMode: boolean;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  isCountdownActive: boolean;
  winTimerRemainingSec: number;
  activeEffects: ActiveEffectView[];
}

export interface ActionAlertPayload {
  id: string;
  actionKey: LavaClimbActionKey;
  title: string;
  subtitle: string;
  emoji: string;
  category: ActionCategory;
  username: string;
  avatarUrl: string | null;
  giftImageUrl: string | null;
}

export interface RunOutcomePayload {
  type: 'WIN' | 'LAVA_DEATH' | 'LIFE_LOST';
  wins: number;
  heightReached: number;
  targetHeight: number;
  livesRemaining: number;
  durationSec: number;
}
