export type TeamId = 1 | 2;

export type TowerBattleActionKey =
  | 'TEAM1_ADD_20'
  | 'TEAM1_ADD_100'
  | 'TEAM1_ADD_500'
  | 'TEAM1_MEGA_2000'
  | 'TEAM1_ATTACK_RIVAL_300'
  | 'TEAM2_ADD_20'
  | 'TEAM2_ADD_100'
  | 'TEAM2_ADD_500'
  | 'TEAM2_MEGA_2000'
  | 'TEAM2_ATTACK_RIVAL_300';

export interface TowerBattlePreferences {
  team1Label: string;
  team1Color: string;
  team2Label: string;
  team2Color: string;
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

export interface ViewerAttribution {
  username: string;
  displayName?: string;
  avatarUrl?: string | null;
}

export interface TowerEngineSnapshot {
  team1Score: number;
  team2Score: number;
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
  team1Wins: number;
  team2Wins: number;
  targetWins: number;
  reachedTargetWins: boolean;
  completedRound: number;
  nextRound: number;
}
