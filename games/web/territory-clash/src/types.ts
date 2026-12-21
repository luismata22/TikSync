export type TeamSide = 'left' | 'right';

export type TerritoryThemeId = 'gender' | 'football' | 'flags' | 'anime';

export type FootballKitStyle = 'club' | 'national';

export type CountryFlagCode =
  | 'VE'
  | 'CO'
  | 'MX'
  | 'AR'
  | 'ES'
  | 'BR'
  | 'PE'
  | 'CL'
  | 'EC'
  | 'US'
  | 'DO'
  | 'PT';

export interface CountryFlagOption {
  code: CountryFlagCode;
  name: string;
  emoji: string;
  primaryColor: string;
}

export const COUNTRY_FLAGS: ReadonlyArray<CountryFlagOption> = [
  { code: 'VE', name: 'Venezuela', emoji: '🇻🇪', primaryColor: '#eab308' },
  { code: 'CO', name: 'Colombia', emoji: '🇨🇴', primaryColor: '#f59e0b' },
  { code: 'MX', name: 'México', emoji: '🇲🇽', primaryColor: '#16a34a' },
  { code: 'AR', name: 'Argentina', emoji: '🇦🇷', primaryColor: '#38bdf8' },
  { code: 'ES', name: 'España', emoji: '🇪🇸', primaryColor: '#dc2626' },
  { code: 'BR', name: 'Brasil', emoji: '🇧🇷', primaryColor: '#22c55e' },
  { code: 'PE', name: 'Perú', emoji: '🇵🇪', primaryColor: '#ef4444' },
  { code: 'CL', name: 'Chile', emoji: '🇨🇱', primaryColor: '#2563eb' },
  { code: 'EC', name: 'Ecuador', emoji: '🇪🇨', primaryColor: '#facc15' },
  { code: 'US', name: 'Estados Unidos', emoji: '🇺🇸', primaryColor: '#1d4ed8' },
  { code: 'DO', name: 'Rep. Dominicana', emoji: '🇩🇴', primaryColor: '#dc2626' },
  { code: 'PT', name: 'Portugal', emoji: '🇵🇹', primaryColor: '#15803d' },
];

export type TerritoryActionKey =
  | 'LEFT_PUSH_20'
  | 'LEFT_PUSH_100'
  | 'LEFT_MULTIPLIER_X4'
  | 'LEFT_MEGA_INVASION_1000'
  | 'LEFT_SHRINK_RIVAL_300'
  | 'RIGHT_PUSH_20'
  | 'RIGHT_PUSH_100'
  | 'RIGHT_MULTIPLIER_X4'
  | 'RIGHT_MEGA_INVASION_1000'
  | 'RIGHT_SHRINK_RIVAL_300';

export const ALL_TERRITORY_ACTIONS: ReadonlyArray<TerritoryActionKey> = [
  'LEFT_PUSH_20',
  'LEFT_PUSH_100',
  'LEFT_MULTIPLIER_X4',
  'LEFT_MEGA_INVASION_1000',
  'LEFT_SHRINK_RIVAL_300',
  'RIGHT_PUSH_20',
  'RIGHT_PUSH_100',
  'RIGHT_MULTIPLIER_X4',
  'RIGHT_MEGA_INVASION_1000',
  'RIGHT_SHRINK_RIVAL_300',
];

export interface ViewerAttribution {
  username: string;
  displayName: string;
  avatarUrl?: string | null;
}

export interface TerritoryPreferences {
  theme: TerritoryThemeId;
  footballKit: FootballKitStyle;
  leftFlag: CountryFlagCode;
  rightFlag: CountryFlagCode;
  leftName: string;
  leftKeyword: string;
  leftColor: string;
  rightName: string;
  rightKeyword: string;
  rightColor: string;
  chatPoints: number;
  pushGoalPoints: number;
  targetWins: number;
  leftWins: number;
  rightWins: number;
  roundNumber: number;
  showOverlay: boolean;
  muted: boolean;
  hideCornerControls: boolean;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
}

export interface WinInterruptedPayload {
  interruptedSide: TeamSide;
  interruptedTeamName: string;
  interruptorName: string;
}

export interface TerritorySnapshot {
  leftScore: number;
  rightScore: number;
  leftWins: number;
  rightWins: number;
  roundNumber: number;
  targetWins: number;
  pushGoalPoints: number;
  /** 0..1 fracción de territorio del Equipo Izquierdo */
  leftRatio: number;
  /** 0..1 fracción de territorio del Equipo Derecho */
  rightRatio: number;
  leftPercent: number;
  rightPercent: number;
  leftMultiplier: number;
  leftMultiplierRemaining: number;
  rightMultiplier: number;
  rightMultiplierRemaining: number;
  dominatingTeam: TeamSide | null;
  leader: TeamSide | null;
  isCelebrating: boolean;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  isCountdownActive: boolean;
  winTimerRemainingSec: number;
  pendingWinnerSide: TeamSide | null;
  pendingWinnerName: string | null;
}

export interface RoundVictoryPayload {
  winner: TeamSide;
  winnerName: string;
  leftWins: number;
  rightWins: number;
  completedRound: number;
  nextRound: number;
  targetWins: number;
  reachedTargetWins: boolean;
}
