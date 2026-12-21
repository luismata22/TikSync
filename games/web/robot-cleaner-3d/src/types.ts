export type RobotCleaner3DActionKey =
  | 'MUD_SPLASH'
  | 'SOCK_JAM'
  | 'TRASH_RAIN'
  | 'SHRINK_ROBOT'
  | 'CONFUSE_PATH'
  | 'MOUSE_INVASION'
  | 'GARBAGE_TRUCK'
  | 'MUD_BUCKETS'
  | 'OIL_SPILL'
  | 'MISCHIEVOUS_PET'
  | 'DUST_TORNADO'
  | 'ROBOT_SQUAD'
  | 'TURBO_BOOST'
  | 'MOP_MODE'
  | 'CLEAN_BOMB'
  | 'SHIELD_BUBBLE';

export interface StreamerGamePreferences {
  targetWins: number;
  wins: number;
  currentLevel: number;
  maxLevels: number;
  infiniteLevels: boolean;
  baseDirtCapacity: number;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  showOverlay: boolean;
  overlayScale: number;
  hideCornerControls: boolean;
  customSabotageTitle: string;
  customHelpTitle: string;
  syncedServerSabotageTitle: string;
  syncedServerHelpTitle: string;
  muted: boolean;
  autoMode: boolean;
}

export interface ActiveEffectBadge {
  key: string;
  label: string;
  kind: 'sabotage' | 'help';
}

export interface EngineSnapshot {
  level: number;
  maxLevels: number;
  infiniteLevels: boolean;
  wins: number;
  targetWins: number;
  dirtLeft: number;
  dirtInitial: number;
  dirtPercent: number;
  autoMode: boolean;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  isCountdownActive: boolean;
  winTimerRemainingSec: number;
  activeEffects: ActiveEffectBadge[];
}

export interface ViewerContext {
  username: string;
  displayName?: string;
  avatarUrl?: string | null;
}

export interface ActionExecutionOutcome {
  executed: boolean;
  blockedByShield: boolean;
  /** Variación exacta aplicada a `SUCIDAD RESTANTE` (`+amount` sabotaje, `-amount` ayuda, `0` bloqueado). */
  scoreDelta: number;
  /** Magnitud positiva leída desde `params.amount`. */
  amount: number;
  /** `true` si esta acción interrumpió el temporizador central de Win mientras estaba corriendo. */
  interruptedWinCountdown?: boolean;
  centerAlert?: {
    title: string;
    subtitle?: string;
    variant: 'sabotage' | 'help' | 'shield' | 'interrupt';
  };
}

export interface VictoryCallbackPayload {
  completedLevel: number;
  nextLevel: number;
  wins: number;
  targetWins: number;
  reachedTargetWins: boolean;
}

/** Caja delimitadora 2D en el plano XZ para colisiones con góndolas, estantes, cajas y mobiliario */
export interface AisleObstacle {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  kind: 'gondola' | 'wall-shelf' | 'checkout' | 'furniture';
}
