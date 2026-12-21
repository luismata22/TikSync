export type PenaltyActionKey =
  // 5 Acciones de Gol / Ataque (Ayuda)
  | 'SHOT_NORMAL'
  | 'FIRE_BALL_SHOT'
  | 'TRIPLE_PENALTY_BARRAGE'
  | 'TINY_GOALKEEPER'
  | 'FREEZE_GOALKEEPER'
  // 5 Acciones de Defensa / Sabotaje (Sabotaje)
  | 'GIANT_GOALKEEPER'
  | 'BRICK_WALL'
  | 'DOUBLE_KEEPER'
  | 'STRONG_WIND_CURVE'
  | 'REMOVE_GOALS_2';

export type ActionCategory = 'help' | 'sabotage';

/** 5 zonas de tiro en la portería (1 = Arriba Izq, 2 = Abajo Izq, 3 = Centro, 4 = Arriba Der, 5 = Abajo Der) */
export type ShotZoneId = 1 | 2 | 3 | 4 | 5;

export interface ShotZoneSpec {
  id: ShotZoneId;
  shortLabel: string;
  label: string;
  /** Coordenada horizontal normalizada dentro de la portería (0 = poste izquierdo, 1 = poste derecho) */
  nx: number;
  /** Coordenada vertical normalizada dentro de la portería (0 = larguero superior, 1 = césped) */
  ny: number;
  side: 'left' | 'center' | 'right';
  height: 'top' | 'mid' | 'bottom';
}

export const SHOT_ZONES: Readonly<Record<ShotZoneId, ShotZoneSpec>> = {
  1: {
    id: 1,
    shortLabel: 'ARR IZQ',
    label: 'Arriba Izq',
    nx: 0.16,
    ny: 0.24,
    side: 'left',
    height: 'top',
  },
  2: {
    id: 2,
    shortLabel: 'ABJ IZQ',
    label: 'Abajo Izq',
    nx: 0.18,
    ny: 0.78,
    side: 'left',
    height: 'bottom',
  },
  3: {
    id: 3,
    shortLabel: 'CENTRO',
    label: 'Centro',
    nx: 0.5,
    ny: 0.44,
    side: 'center',
    height: 'mid',
  },
  4: {
    id: 4,
    shortLabel: 'ARR DER',
    label: 'Arriba Der',
    nx: 0.84,
    ny: 0.24,
    side: 'right',
    height: 'top',
  },
  5: {
    id: 5,
    shortLabel: 'ABJ DER',
    label: 'Abajo Der',
    nx: 0.82,
    ny: 0.78,
    side: 'right',
    height: 'bottom',
  },
};

export const ALL_SHOT_ZONES: readonly ShotZoneId[] = [1, 2, 3, 4, 5];

export interface PenaltyActionMeta {
  key: PenaltyActionKey;
  label: string;
  shortLabel: string;
  emoji: string;
  category: ActionCategory;
  accentColor: string;
}

export const PENALTY_ACTIONS_META: Readonly<Record<PenaltyActionKey, PenaltyActionMeta>> = {
  // --- 5 GOL / ATAQUE ---
  SHOT_NORMAL: {
    key: 'SHOT_NORMAL',
    label: 'Disparo Rápido',
    shortLabel: 'DISPARO',
    emoji: '⚽',
    category: 'help',
    accentColor: '#34d399',
  },
  FIRE_BALL_SHOT: {
    key: 'FIRE_BALL_SHOT',
    label: 'Balón de Fuego (+2)',
    shortLabel: 'FUEGO +2',
    emoji: '🔥',
    category: 'help',
    accentColor: '#f97316',
  },
  TRIPLE_PENALTY_BARRAGE: {
    key: 'TRIPLE_PENALTY_BARRAGE',
    label: 'Ráfaga x3 Penales',
    shortLabel: '3 PENALES',
    emoji: '⚡',
    category: 'help',
    accentColor: '#facc15',
  },
  TINY_GOALKEEPER: {
    key: 'TINY_GOALKEEPER',
    label: 'Mini Portero (15s)',
    shortLabel: 'MINI PORTERO',
    emoji: '🐜',
    category: 'help',
    accentColor: '#22d3ee',
  },
  FREEZE_GOALKEEPER: {
    key: 'FREEZE_GOALKEEPER',
    label: 'Congelar Portero (8s)',
    shortLabel: 'CONGELAR 8S',
    emoji: '❄️',
    category: 'help',
    accentColor: '#38bdf8',
  },

  // --- 5 DEFENSA / SABOTAJE ---
  GIANT_GOALKEEPER: {
    key: 'GIANT_GOALKEEPER',
    label: 'Portero Gigante (15s)',
    shortLabel: 'GIGANTE 15S',
    emoji: '🧤',
    category: 'sabotage',
    accentColor: '#f43f5e',
  },
  BRICK_WALL: {
    key: 'BRICK_WALL',
    label: 'Muro Ladrillos (3 Tiros)',
    shortLabel: 'MURO x3',
    emoji: '🧱',
    category: 'sabotage',
    accentColor: '#fb7185',
  },
  DOUBLE_KEEPER: {
    key: 'DOUBLE_KEEPER',
    label: 'Doble Portero (15s)',
    shortLabel: 'CLON 15S',
    emoji: '👥',
    category: 'sabotage',
    accentColor: '#e879f9',
  },
  STRONG_WIND_CURVE: {
    key: 'STRONG_WIND_CURVE',
    label: 'Viento Lateral (12s)',
    shortLabel: 'VIENTO 12S',
    emoji: '💨',
    category: 'sabotage',
    accentColor: '#a78bfa',
  },
  REMOVE_GOALS_2: {
    key: 'REMOVE_GOALS_2',
    label: 'Tarjeta Roja (-2 Goles)',
    shortLabel: 'ROJA -2',
    emoji: '🟥',
    category: 'sabotage',
    accentColor: '#ef4444',
  },
};

export const ALL_PENALTY_ACTIONS: readonly PenaltyActionKey[] = [
  'SHOT_NORMAL',
  'FIRE_BALL_SHOT',
  'TRIPLE_PENALTY_BARRAGE',
  'TINY_GOALKEEPER',
  'FREEZE_GOALKEEPER',
  'GIANT_GOALKEEPER',
  'BRICK_WALL',
  'DOUBLE_KEEPER',
  'STRONG_WIND_CURVE',
  'REMOVE_GOALS_2',
];

export function resolvePenaltyActionKey(raw: string): PenaltyActionKey | null {
  const upper = raw.trim().toUpperCase();
  if (upper in PENALTY_ACTIONS_META) {
    return upper as PenaltyActionKey;
  }
  return null;
}

export type StadiumThemeId =
  | 'neon_stadium'
  | 'venezuela'
  | 'argentina'
  | 'brasil'
  | 'mexico'
  | 'colombia'
  | 'espana'
  | 'clasico';

export interface StadiumThemeSpec {
  id: StadiumThemeId;
  name: string;
  badge: string;
  /** Colores de franjas de banderas en gradas (3 franjas horizontales) */
  flagStripes: [string, string, string];
  /** Color principal de camiseta del portero */
  keeperJersey: string;
  /** Color secundario / mangas del portero */
  keeperAccent: string;
  /** Color de guantes luminosos */
  gloveGlow: string;
  /** Color de shorts del portero */
  keeperShorts: string;
  /** Color de camiseta del lanzador en primer plano */
  kickerJersey: string;
  /** Color neón principal de reflectores / LEDs del estadio */
  stadiumGlow: string;
  /** Color LED secundario */
  stadiumGlowAlt: string;
  /** Colores de camisetas del público en las gradas */
  crowdPalette: readonly string[];
}

export const STADIUM_THEMES: Readonly<Record<StadiumThemeId, StadiumThemeSpec>> = {
  neon_stadium: {
    id: 'neon_stadium',
    name: 'Estadio Neón',
    badge: '🏟️',
    flagStripes: ['#06b6d4', '#10b981', '#facc15'],
    keeperJersey: '#facc15',
    keeperAccent: '#111827',
    gloveGlow: '#22d3ee',
    keeperShorts: '#0f172a',
    kickerJersey: '#22d3ee',
    stadiumGlow: '#22d3ee',
    stadiumGlowAlt: '#34d399',
    crowdPalette: ['#22d3ee', '#34d399', '#facc15', '#f472b6', '#818cf8', '#f8fafc'],
  },
  venezuela: {
    id: 'venezuela',
    name: 'Vinotinto VE',
    badge: '🇻🇪',
    flagStripes: ['#facc15', '#1d4ed8', '#dc2626'],
    keeperJersey: '#881337',
    keeperAccent: '#facc15',
    gloveGlow: '#fde047',
    keeperShorts: '#4c0519',
    kickerJersey: '#9f1239',
    stadiumGlow: '#fbbf24',
    stadiumGlowAlt: '#e11d48',
    crowdPalette: ['#9f1239', '#facc15', '#2563eb', '#dc2626', '#fef08a'],
  },
  argentina: {
    id: 'argentina',
    name: 'Albiceleste AR',
    badge: '🇦🇷',
    flagStripes: ['#38bdf8', '#ffffff', '#38bdf8'],
    keeperJersey: '#16a34a',
    keeperAccent: '#fef08a',
    gloveGlow: '#38bdf8',
    keeperShorts: '#0f172a',
    kickerJersey: '#38bdf8',
    stadiumGlow: '#38bdf8',
    stadiumGlowAlt: '#facc15',
    crowdPalette: ['#38bdf8', '#ffffff', '#0ea5e9', '#fde047', '#bae6fd'],
  },
  brasil: {
    id: 'brasil',
    name: 'Canarinha BR',
    badge: '🇧🇷',
    flagStripes: ['#16a34a', '#facc15', '#1d4ed8'],
    keeperJersey: '#1d4ed8',
    keeperAccent: '#38bdf8',
    gloveGlow: '#facc15',
    keeperShorts: '#1e3a8a',
    kickerJersey: '#facc15',
    stadiumGlow: '#22c55e',
    stadiumGlowAlt: '#facc15',
    crowdPalette: ['#facc15', '#22c55e', '#2563eb', '#fef08a', '#ffffff'],
  },
  mexico: {
    id: 'mexico',
    name: 'Tricolor MX',
    badge: '🇲🇽',
    flagStripes: ['#16a34a', '#ffffff', '#dc2626'],
    keeperJersey: '#f97316',
    keeperAccent: '#111827',
    gloveGlow: '#4ade80',
    keeperShorts: '#0f172a',
    kickerJersey: '#16a34a',
    stadiumGlow: '#22c55e',
    stadiumGlowAlt: '#ef4444',
    crowdPalette: ['#16a34a', '#ffffff', '#dc2626', '#4ade80', '#facc15'],
  },
  colombia: {
    id: 'colombia',
    name: 'Cafeteros CO',
    badge: '🇨🇴',
    flagStripes: ['#facc15', '#1d4ed8', '#dc2626'],
    keeperJersey: '#0284c7',
    keeperAccent: '#facc15',
    gloveGlow: '#fde047',
    keeperShorts: '#1e3a8a',
    kickerJersey: '#facc15',
    stadiumGlow: '#facc15',
    stadiumGlowAlt: '#3b82f6',
    crowdPalette: ['#facc15', '#2563eb', '#dc2626', '#fde047', '#ffffff'],
  },
  espana: {
    id: 'espana',
    name: 'La Roja ES',
    badge: '🇪🇸',
    flagStripes: ['#dc2626', '#facc15', '#dc2626'],
    keeperJersey: '#0ea5e9',
    keeperAccent: '#0f172a',
    gloveGlow: '#f97316',
    keeperShorts: '#0f172a',
    kickerJersey: '#dc2626',
    stadiumGlow: '#ef4444',
    stadiumGlowAlt: '#facc15',
    crowdPalette: ['#dc2626', '#facc15', '#ef4444', '#fef08a', '#ffffff'],
  },
  clasico: {
    id: 'clasico',
    name: 'Clásico Épico',
    badge: '👑',
    flagStripes: ['#ffffff', '#facc15', '#7e22ce'],
    keeperJersey: '#a855f7',
    keeperAccent: '#f472b6',
    gloveGlow: '#facc15',
    keeperShorts: '#1e1b4b',
    kickerJersey: '#f8fafc',
    stadiumGlow: '#c084fc',
    stadiumGlowAlt: '#facc15',
    crowdPalette: ['#ffffff', '#facc15', '#3b82f6', '#dc2626', '#a855f7'],
  },
};

export const ALL_STADIUM_THEMES: readonly StadiumThemeId[] = [
  'neon_stadium',
  'venezuela',
  'argentina',
  'brasil',
  'mexico',
  'colombia',
  'espana',
  'clasico',
];

export interface ViewerAttribution {
  username: string;
  displayName?: string;
  avatarUrl?: string | null;
}

export interface LeaderboardEntry {
  username: string;
  avatarUrl: string | null;
  goalsScored: number;
}

export interface ActiveEffectView {
  id: string;
  label: string;
  emoji: string;
  remainingSec: number;
  totalSec: number;
  /** Para efectos basados en cargas (ej. Muro de Ladrillos 3/3) */
  chargesLabel?: string;
  category: ActionCategory;
  color: string;
}

export interface PenaltyHudSnapshot {
  goals: number;
  goalsPerWin: number;
  saves: number;
  wins: number;
  streak: number;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  isCountdownActive: boolean;
  winTimerRemainingSec: number;
  activeEffects: ActiveEffectView[];
  topScorers: LeaderboardEntry[];
}

export interface ActionAlertPayload {
  id: string;
  actionKey: PenaltyActionKey;
  title: string;
  subtitle: string;
  emoji: string;
  category: ActionCategory;
  username: string;
  avatarUrl: string | null;
  giftImageUrl: string | null;
}

export interface WinCelebrationPayload {
  wins: number;
  goalsPerWin: number;
  savesThisRound: number;
  mvpScorer: LeaderboardEntry | null;
}

export interface StreamerPreferences {
  goalsPerWin: number;
  wins: number;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  themeId: StadiumThemeId;
  chatEnabled: boolean;
  anyCommentShoots: boolean;
  chatKeywords: string;
  showOverlay: boolean;
  showZoneHints: boolean;
  muted: boolean;
  hideCornerControls: boolean;
}
