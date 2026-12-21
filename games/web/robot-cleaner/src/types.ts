export type RobotCleanerActionKey =
  | 'MUD_SPLASH'
  | 'SOCK_JAM'
  | 'TRASH_RAIN'
  | 'SHRINK_ROBOT'
  | 'REVERSE_CONTROLS'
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
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  showOverlay: boolean;
  hideCornerControls: boolean;
  customSabotageTitle: string;
  customHelpTitle: string;
  syncedServerSabotageTitle: string;
  syncedServerHelpTitle: string;
  muted: boolean;
  autoMode: boolean;
}

export interface ActiveEffectChip {
  key: string;
  label: string;
  kind: 'sabotage' | 'help';
  remainingSeconds?: number;
  charges?: number;
}

export interface EngineSnapshot {
  level: number;
  maxLevels: number;
  infiniteLevels: boolean;
  wins: number;
  targetWins: number;
  dirtLeft: number;
  initialDirt: number;
  dirtPercent: number;
  autoMode: boolean;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  isCountdownActive: boolean;
  winTimerRemainingSec: number;
  activeEffects: ActiveEffectChip[];
}

export interface MiniRobotHelper {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  brushAngle: number;
  radius: number;
  color: string;
  ownerName: string;
  avatarImg: HTMLImageElement | null;
  remainingSec: number;
  targetX: number;
  targetY: number;
  retargetTimer: number;
}

export interface VisualParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'sparkle' | 'foam' | 'mud' | 'fire' | 'shockwave' | 'confetti';
  rotation?: number;
  vRot?: number;
}

export interface FallingProjectile {
  kind: 'mud' | 'sock' | 'trash';
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  duration: number;
  size: number;
  dirtValue: number;
  rotation: number;
  variant: number;
  effectDurationSec?: number;
}

export interface FloatingCanvasText {
  text: string;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}
