import type {
  InteractionState,
  LiveSessionState,
  TikTokConnectionStatus,
} from '@tiksync/shared';
import { realtimeHub } from '../realtime/socket.js';
import { eventQueueService } from './eventQueue.js';

type InternalUserSession = Omit<LiveSessionState, 'queueSize' | 'userId'>;

function createDefaultSession(): InternalUserSession {
  return {
    activeGameId: null,
    tiktokUsername: null,
    robloxUsername: null,
    connectionStatus: 'DISCONNECTED',
    interactionState: 'STOPPED',
    viewerCount: 0,
    totalLikes: 0,
    lastError: null,
  };
}

/**
 * Servicio centralizado de estados de sesión en vivo aislados por `userId`.
 * Sincroniza los cambios automáticamente solo con la sala Socket.IO del streamer dueño.
 */
export class SessionStateService {
  private readonly sessions = new Map<string, InternalUserSession>();

  private getOrCreate(userId: string): InternalUserSession {
    let state = this.sessions.get(userId);
    if (!state) {
      state = createDefaultSession();
      this.sessions.set(userId, state);
    }
    return state;
  }

  public getState(userId: string): LiveSessionState {
    const state = this.getOrCreate(userId);
    const queueSize = eventQueueService.getSizeForUser(userId, state.activeGameId);

    return {
      userId,
      ...state,
      queueSize,
    };
  }

  public setActiveGameId(userId: string, gameId: string | null): LiveSessionState {
    const state = this.getOrCreate(userId);
    state.activeGameId = gameId;
    return this.broadcast(userId);
  }

  public setInteractionState(userId: string, interactionState: InteractionState): LiveSessionState {
    const state = this.getOrCreate(userId);
    state.interactionState = interactionState;
    return this.broadcast(userId);
  }

  public updateTikTokState(
    userId: string,
    patch: Partial<{
      tiktokUsername: string | null;
      robloxUsername: string | null;
      connectionStatus: TikTokConnectionStatus;
      viewerCount: number;
      totalLikes: number;
      lastError: string | null;
    }>,
  ): LiveSessionState {
    const current = this.getOrCreate(userId);
    this.sessions.set(userId, {
      ...current,
      ...patch,
    });
    return this.broadcast(userId);
  }

  public notifyQueueChanged(userId: string, gameId: string): void {
    const size = eventQueueService.getSizeForUser(userId, gameId);
    realtimeHub.emitQueueUpdated(userId, gameId, size);
    const state = this.getOrCreate(userId);
    if (state.activeGameId === gameId || state.activeGameId === null) {
      this.broadcast(userId);
    }
  }

  public clearGameFromAllSessions(gameId: string): void {
    for (const [userId, state] of this.sessions.entries()) {
      if (state.activeGameId === gameId) {
        state.activeGameId = null;
        this.broadcast(userId);
      }
    }
  }

  public removeUser(userId: string): void {
    this.sessions.delete(userId);
  }

  private broadcast(userId: string): LiveSessionState {
    const snapshot = this.getState(userId);
    realtimeHub.emitSessionState(userId, snapshot);
    return snapshot;
  }
}

export const sessionStateService = new SessionStateService();
