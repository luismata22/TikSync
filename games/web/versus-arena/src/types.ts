export type TeamId = 1 | 2;

export type ArenaThemeId = 'football' | 'gender' | 'flags' | 'anime';

export type FootballKitStyle = 'club' | 'national';

export type AnimeStyle = 'saiyan' | 'ninja';

export type CountryFlagCode = 'VE' | 'CO' | 'AR' | 'BR' | 'MX' | 'ES';

export type VersusArenaActionKey =
  | 'TEAM1_PUSH_20'
  | 'TEAM1_PUSH_100'
  | 'TEAM1_MEGA_PUSH_500'
  | 'TEAM1_ULTIMATE_2000'
  | 'TEAM1_SABOTAGE_OPPONENT_300'
  | 'TEAM2_PUSH_20'
  | 'TEAM2_PUSH_100'
  | 'TEAM2_MEGA_PUSH_500'
  | 'TEAM2_ULTIMATE_2000'
  | 'TEAM2_SABOTAGE_OPPONENT_300';

export interface ViewerAttribution {
  username: string;
  displayName: string;
  avatarUrl?: string | null;
}

export interface StreamerPreferences {
  team1Label: string;
  team2Label: string;
  team1Color: string;
  team2Color: string;
  theme: ArenaThemeId;
  footballKit: FootballKitStyle;
  animeStyle: AnimeStyle;
  team1Flag: CountryFlagCode;
  team2Flag: CountryFlagCode;
  chatPoints: number;
  roundGoalPoints: number;
  targetWins: number;
  team1Wins: number;
  team2Wins: number;
  roundNumber: number;
  showOverlay: boolean;
  muted: boolean;
  hideCornerControls: boolean;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
}

export interface WinInterruptedPayload {
  interruptedTeam: TeamId;
  interruptedLabel: string;
  interruptorName: string;
}

export interface ArenaEngineSnapshot {
  team1Score: number;
  team2Score: number;
  netAdvantage: number;
  /** -1 = Meta extrema Equipo 1 (Izquierda), 0 = Centro, +1 = Meta extrema Equipo 2 (Derecha) */
  ballNormalized: number;
  team1Wins: number;
  team2Wins: number;
  targetWins: number;
  roundGoalPoints: number;
  roundNumber: number;
  leader: TeamId | 0;
  isCelebrating: boolean;
  winTimerEnabled: boolean;
  winTimerDurationSec: number;
  isCountdownActive: boolean;
  winTimerRemainingSec: number;
  pendingWinner: TeamId | null;
  pendingWinnerLabel: string | null;
}

export interface RoundVictoryPayload {
  winner: TeamId;
  winnerLabel: string;
  completedRound: number;
  nextRound: number;
  team1Wins: number;
  team2Wins: number;
  targetWins: number;
  reachedTargetWins: boolean;
}

export interface CountryFlagMeta {
  code: CountryFlagCode;
  name: string;
  shortName: string;
  emoji: string;
  accentColor: string;
}

export const COUNTRY_FLAGS: ReadonlyArray<CountryFlagMeta> = [
  { code: 'VE', name: 'Venezuela', shortName: 'VENEZUELA', emoji: '🇻🇪', accentColor: '#ef4444' },
  { code: 'CO', name: 'Colombia', shortName: 'COLOMBIA', emoji: '🇨🇴', accentColor: '#facc15' },
  { code: 'AR', name: 'Argentina', shortName: 'ARGENTINA', emoji: '🇦🇷', accentColor: '#38bdf8' },
  { code: 'BR', name: 'Brasil', shortName: 'BRASIL', emoji: '🇧🇷', accentColor: '#22c55e' },
  { code: 'MX', name: 'México', shortName: 'MÉXICO', emoji: '🇲🇽', accentColor: '#10b981' },
  { code: 'ES', name: 'España', shortName: 'ESPAÑA', emoji: '🇪🇸', accentColor: '#f97316' },
];
