export type KingHillActionKey =
  | 'CHALLENGE_PUSH'
  | 'SUPER_KNOCKOUT'
  | 'BOMBARDMENT_CROWD'
  | 'STEAL_15_SECONDS'
  | 'KING_SHIELD'
  | 'DOUBLE_TIME_X2'
  | 'HEAL_PODIUM'
  | 'EARTHQUAKE_RESET'
  | 'FREEZE_CLOCK'
  | 'GIANT_KING_MODE';

export type ActionCategory = 'attack' | 'defense';

export interface KingHillActionMeta {
  key: KingHillActionKey;
  label: string;
  shortLabel: string;
  description: string;
  emoji: string;
  category: ActionCategory;
  badgeText: string;
  accentColor: string;
}

export const ALL_KING_HILL_ACTIONS: readonly KingHillActionKey[] = [
  'CHALLENGE_PUSH',
  'SUPER_KNOCKOUT',
  'BOMBARDMENT_CROWD',
  'STEAL_15_SECONDS',
  'EARTHQUAKE_RESET',
  'FREEZE_CLOCK',
  'KING_SHIELD',
  'DOUBLE_TIME_X2',
  'HEAL_PODIUM',
  'GIANT_KING_MODE',
];

export const KING_HILL_ACTIONS_META: Record<KingHillActionKey, KingHillActionMeta> = {
  // --- ATAQUE / CAOS / SABOTAJE AL REY (6) ---
  CHALLENGE_PUSH: {
    key: 'CHALLENGE_PUSH',
    label: 'Reto al Trono',
    shortLabel: 'RETO AL TRONO',
    description: 'Lanza una esfera/guante que golpea el podio y toma la corona si no tiene escudo.',
    emoji: '🥊',
    category: 'attack',
    badgeText: 'ATAQUE',
    accentColor: '#f43f5e',
  },
  SUPER_KNOCKOUT: {
    key: 'SUPER_KNOCKOUT',
    label: 'Rayo Destronador (+10s)',
    shortLabel: 'RAYO KO +10s',
    description: 'Rayo épico que rompe cualquier escudo, destrona al rey y te da +10s iniciales.',
    emoji: '⚡',
    category: 'attack',
    badgeText: 'SUPER KO',
    accentColor: '#fb7185',
  },
  BOMBARDMENT_CROWD: {
    key: 'BOMBARDMENT_CROWD',
    label: 'Bombardeo del Chat (×5)',
    shortLabel: 'BOMBARDEO ×5',
    description: 'Lluvia de 5 proyectiles de espectadores aleatorios disputándose el podio.',
    emoji: '☄️',
    category: 'attack',
    badgeText: 'CAOS',
    accentColor: '#f97316',
  },
  STEAL_15_SECONDS: {
    key: 'STEAL_15_SECONDS',
    label: 'Robar Corona +15s',
    shortLabel: 'ROBAR +15s',
    description: 'Toma la corona y roba hasta 15 segundos del contador del rey anterior.',
    emoji: '🏴‍☠️',
    category: 'attack',
    badgeText: 'ROBO',
    accentColor: '#d946ef',
  },
  EARTHQUAKE_RESET: {
    key: 'EARTHQUAKE_RESET',
    label: 'Terremoto Reset',
    shortLabel: 'TERREMOTO 0s',
    description: 'Terremoto que derriba al rey dejando el trono vacío y reinicia el reloj.',
    emoji: '🌋',
    category: 'attack',
    badgeText: 'CAOS',
    accentColor: '#ef4444',
  },
  FREEZE_CLOCK: {
    key: 'FREEZE_CLOCK',
    label: 'Congelar Reloj (10s)',
    shortLabel: 'CONGELAR 10s',
    description: 'Congela el cronómetro del rey actual durante 10 segundos.',
    emoji: '❄️',
    category: 'attack',
    badgeText: 'SABOTAJE',
    accentColor: '#38bdf8',
  },

  // --- DEFENSA DEL REY (4) ---
  KING_SHIELD: {
    key: 'KING_SHIELD',
    label: 'Escudo Real (3 Golpes)',
    shortLabel: 'ESCUDO ×3',
    description: 'Cúpula protectora al rey actual que bloquea los próximos 3 ataques.',
    emoji: '🛡️',
    category: 'defense',
    badgeText: 'DEFENSA',
    accentColor: '#22d3ee',
  },
  DOUBLE_TIME_X2: {
    key: 'DOUBLE_TIME_X2',
    label: 'Reloj Turbo X2 (15s)',
    shortLabel: 'RELOJ X2 (15s)',
    description: 'El reloj del rey avanza al doble de velocidad (2s por segundo) durante 15s.',
    emoji: '⏱️',
    category: 'defense',
    badgeText: 'TURBO',
    accentColor: '#10b981',
  },
  HEAL_PODIUM: {
    key: 'HEAL_PODIUM',
    label: 'Podio Dorado + Onda',
    shortLabel: 'ARMADURA + ONDA',
    description: 'Refuerza el podio con armadura dorada y envía una onda que repele ataques cercanos.',
    emoji: '✨',
    category: 'defense',
    badgeText: 'DEFENSA',
    accentColor: '#facc15',
  },
  GIANT_KING_MODE: {
    key: 'GIANT_KING_MODE',
    label: 'Rey Gigante (+20s)',
    shortLabel: 'REY GIGANTE +20s',
    description: 'Agranda al avatar del rey con aura de fuego y suma +20 segundos hacia la Win.',
    emoji: '🔥',
    category: 'defense',
    badgeText: 'MEGA REY',
    accentColor: '#fb923c',
  },
};

export function resolveKingHillActionKey(rawKey: string | null | undefined): KingHillActionKey | null {
  if (!rawKey) return null;
  const normalized = rawKey.trim().toUpperCase();
  if ((ALL_KING_HILL_ACTIONS as readonly string[]).includes(normalized)) {
    return normalized as KingHillActionKey;
  }
  return null;
}

export interface CountryBadge {
  code: string;
  name: string;
  flag: string;
}

export interface ViewerAttribution {
  username: string;
  displayName?: string;
  avatarUrl?: string | null;
  country?: CountryBadge | null;
}

export interface StreamerPreferences {
  secondsToWin: number;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  flagCommentsEnabled: boolean;
  chatCountryChallenges: boolean;
  showOverlay: boolean;
  muted: boolean;
  hideCornerControls: boolean;
}

export interface HallOfFameEntry {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  country: CountryBadge | null;
  wins: number;
  bestReignSec: number;
  lastWinAt: number;
}

export interface ActiveEffectHudItem {
  id: string;
  label: string;
  emoji: string;
  color: string;
  category: ActionCategory;
  remainingSec: number;
  totalSec: number;
  chargesLabel?: string;
}

export interface KingSnapshot {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  country: CountryBadge | null;
  reignSeconds: number;
  shieldCharges: number;
  isFrozen: boolean;
  isDoubleTime: boolean;
  isGiant: boolean;
  hasArmor: boolean;
}

export interface KingHillHudSnapshot {
  king: KingSnapshot | null;
  secondsToWin: number;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  isCountdownActive: boolean;
  winTimerRemainingSec: number;
  totalWinsAwarded: number;
  dethronesCount: number;
  hallOfFame: HallOfFameEntry[];
  activeEffects: ActiveEffectHudItem[];
}

export interface ActionAlertPayload {
  id: string;
  actionKey: KingHillActionKey;
  title: string;
  subtitle: string;
  emoji: string;
  category: ActionCategory;
  username: string;
  avatarUrl: string | null;
  giftImageUrl: string | null;
  flag: string | null;
}

export interface WinCelebrationPayload {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  country: CountryBadge | null;
  totalWinsForUser: number;
  secondsToWin: number;
}
