import type {
  InteractionState,
  LiveSessionState,
  TikTokConnectionStatus,
} from '@tiksync/shared';
import { realtimeHub } from '../realtime/socket.js';
import { eventQueueService } from './eventQueue.js';

type InternalUserSession = Omit<
  LiveSessionState,
  'queueSize' | 'userId' | 'webGameConnected' | 'webGameConnectedCount'
> & {
  sessionEventsCount: number;
  connectedSince: string | null;
};

export interface LiveSessionRuntimeSnapshot {
  userId: string;
  activeGameId: string | null;
  tiktokUsername: string;
  robloxUsername: string | null;
  viewerCount: number;
  totalLikes: number;
  sessionEventsCount: number;
  connectedSince: string | null;
}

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
    sessionEventsCount: 0,
    connectedSince: null,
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
    const webGameConnectedCount = state.activeGameId
      ? realtimeHub.getConnectedWebGameCount(userId, state.activeGameId)
      : 0;

    return {
      userId,
      activeGameId: state.activeGameId,
      tiktokUsername: state.tiktokUsername,
      robloxUsername: state.robloxUsername,
      connectionStatus: state.connectionStatus,
      interactionState: state.interactionState,
      viewerCount: state.viewerCount,
      totalLikes: state.totalLikes,
      lastError: state.lastError,
      queueSize,
      webGameConnected: webGameConnectedCount > 0,
      webGameConnectedCount,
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
    const nextStatus = patch.connectionStatus ?? current.connectionStatus;
    let sessionEventsCount = current.sessionEventsCount;
    let connectedSince = current.connectedSince;

    if (patch.connectionStatus === 'CONNECTED' && current.connectionStatus !== 'CONNECTED') {
      sessionEventsCount = 0;
      connectedSince = new Date().toISOString();
    } else if (patch.connectionStatus === 'DISCONNECTED' || patch.connectionStatus === 'ERROR') {
      sessionEventsCount = 0;
      connectedSince = null;
    }

    this.sessions.set(userId, {
      ...current,
      ...patch,
      connectionStatus: nextStatus,
      sessionEventsCount,
      connectedSince,
    });
    return this.broadcast(userId);
  }

  public incrementSessionEvents(userId: string): void {
    const current = this.sessions.get(userId);
    if (!current) return;
    current.sessionEventsCount += 1;
  }

  public getLiveSessionsSnapshot(): LiveSessionRuntimeSnapshot[] {
    const list: LiveSessionRuntimeSnapshot[] = [];
    for (const [userId, state] of this.sessions.entries()) {
      if (state.connectionStatus === 'CONNECTED' && state.tiktokUsername) {
        list.push({
          userId,
          activeGameId: state.activeGameId,
          tiktokUsername: state.tiktokUsername,
          robloxUsername: state.robloxUsername ?? null,
          viewerCount: state.viewerCount,
          totalLikes: state.totalLikes,
          sessionEventsCount: state.sessionEventsCount,
          connectedSince: state.connectedSince,
        });
      }
    }
    return list;
  }

  public notifyQueueChanged(userId: string, gameId: string): void {
    const size = eventQueueService.getSizeForUser(userId, gameId);
    realtimeHub.emitQueueUpdated(userId, gameId, size);
    const state = this.getOrCreate(userId);
    if (state.activeGameId === gameId || state.activeGameId === null) {
      this.broadcast(userId);
    }
  }

  public notifyWebGameConnectionChanged(userId: string, gameId: string): void {
    const state = this.getOrCreate(userId);
    if (!state.activeGameId || state.activeGameId === gameId) {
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
