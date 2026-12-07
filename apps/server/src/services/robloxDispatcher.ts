import type { Game } from '@prisma/client';
import type { EventLogStatus, LiveFeedEvent, RobloxQueuedEvent } from '@tiksync/shared';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { realtimeHub } from '../realtime/socket.js';
import { eventQueueService } from './eventQueue.js';
import { sessionStateService } from './sessionState.js';

const OPEN_CLOUD_TOPIC = 'TikTokEvents';

export interface DispatchResult {
  eventId: string;
  status: EventLogStatus;
  deliveryMode: Game['deliveryMode'];
  queueSize: number;
  targetRobloxUsername: string | null;
  errorMessage?: string;
}

/**
 * Abstracción de despacho de eventos hacia Roblox con aislamiento por streamer (`userId`).
 * Soporta dos modos configurables por juego:
 * 1. POLLING: Encola el evento (con `targetRobloxUsername`) para GET /api/roblox/poll?players=...
 * 2. OPEN_CLOUD: Publica directamente a Roblox Open Cloud MessagingService.
 */
export class RobloxDispatcher {
  public async dispatch(
    userId: string,
    game: Game,
    queuedEvent: RobloxQueuedEvent,
    actionDisplayName: string,
    summary: string,
  ): Promise<DispatchResult> {
    // 1. Crear registro de auditoría en EventLog con el mismo UUID del evento
    await prisma.eventLog.create({
      data: {
        id: queuedEvent.eventId,
        userId,
        gameId: game.id,
        targetRobloxUsername: queuedEvent.targetRobloxUsername,
        tiktokUser: queuedEvent.source.tiktokUser,
        eventType: queuedEvent.source.eventType,
        actionKey: queuedEvent.actionKey,
        payloadJson: JSON.stringify(queuedEvent),
        status: 'QUEUED',
      },
    });
    sessionStateService.incrementSessionEvents(userId);

    if (game.deliveryMode === 'OPEN_CLOUD') {
      return this.dispatchViaOpenCloud(userId, game, queuedEvent, actionDisplayName, summary);
    }

    // Modo POLLING (estrategia principal por lotes)
    eventQueueService.enqueue(queuedEvent);
    const userQueueSize = eventQueueService.getSizeForUser(userId, game.id);
    sessionStateService.notifyQueueChanged(userId, game.id);

    this.emitFeed(userId, game.id, queuedEvent, actionDisplayName, summary, 'QUEUED');

    return {
      eventId: queuedEvent.eventId,
      status: 'QUEUED',
      deliveryMode: 'POLLING',
      queueSize: userQueueSize,
      targetRobloxUsername: queuedEvent.targetRobloxUsername,
    };
  }

  private async dispatchViaOpenCloud(
    userId: string,
    game: Game,
    queuedEvent: RobloxQueuedEvent,
    actionDisplayName: string,
    summary: string,
  ): Promise<DispatchResult> {
    const apiKey = env.ROBLOX_OPEN_CLOUD_API_KEY;
    const universeId = game.robloxUniverseId;

    if (!universeId || !apiKey) {
      const errorMessage = !universeId
        ? 'El juego usa OPEN_CLOUD pero no tiene configurado robloxUniverseId.'
        : 'Falta la variable de entorno ROBLOX_OPEN_CLOUD_API_KEY para enviar vía Open Cloud.';

      await prisma.eventLog.update({
        where: { id: queuedEvent.eventId },
        data: { status: 'FAILED' },
      });

      this.emitFeed(
        userId,
        game.id,
        queuedEvent,
        actionDisplayName,
        `${summary} (${errorMessage})`,
        'FAILED',
      );

      return {
        eventId: queuedEvent.eventId,
        status: 'FAILED',
        deliveryMode: 'OPEN_CLOUD',
        queueSize: eventQueueService.getSizeForUser(userId, game.id),
        targetRobloxUsername: queuedEvent.targetRobloxUsername,
        errorMessage,
      };
    }

    const endpoint = `https://apis.roblox.com/messaging-service/v1/universes/${encodeURIComponent(
      universeId,
    )}/topics/${OPEN_CLOUD_TOPIC}`;

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify({
          message: JSON.stringify(queuedEvent),
        }),
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        const errorMessage = `Roblox Open Cloud respondió ${response.status}: ${errorBody.slice(0, 200)}`;
        await prisma.eventLog.update({
          where: { id: queuedEvent.eventId },
          data: { status: 'FAILED' },
        });
        this.emitFeed(userId, game.id, queuedEvent, actionDisplayName, summary, 'FAILED');

        return {
          eventId: queuedEvent.eventId,
          status: 'FAILED',
          deliveryMode: 'OPEN_CLOUD',
          queueSize: eventQueueService.getSizeForUser(userId, game.id),
          targetRobloxUsername: queuedEvent.targetRobloxUsername,
          errorMessage,
        };
      }

      await prisma.eventLog.update({
        where: { id: queuedEvent.eventId },
        data: { status: 'SENT' },
      });
      this.emitFeed(userId, game.id, queuedEvent, actionDisplayName, summary, 'SENT');

      return {
        eventId: queuedEvent.eventId,
        status: 'SENT',
        deliveryMode: 'OPEN_CLOUD',
        queueSize: eventQueueService.getSizeForUser(userId, game.id),
        targetRobloxUsername: queuedEvent.targetRobloxUsername,
      };
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Error de red al conectar con Roblox Open Cloud';
      await prisma.eventLog.update({
        where: { id: queuedEvent.eventId },
        data: { status: 'FAILED' },
      });
      this.emitFeed(userId, game.id, queuedEvent, actionDisplayName, summary, 'FAILED');

      return {
        eventId: queuedEvent.eventId,
        status: 'FAILED',
        deliveryMode: 'OPEN_CLOUD',
        queueSize: eventQueueService.getSizeForUser(userId, game.id),
        targetRobloxUsername: queuedEvent.targetRobloxUsername,
        errorMessage: message,
      };
    }
  }

  private emitFeed(
    userId: string,
    gameId: string,
    queuedEvent: RobloxQueuedEvent,
    actionDisplayName: string,
    summary: string,
    status: EventLogStatus,
  ): void {
    const feedEvent: LiveFeedEvent = {
      id: queuedEvent.eventId,
      gameId,
      targetRobloxUsername: queuedEvent.targetRobloxUsername,
      tiktokUser: queuedEvent.source.tiktokUser,
      eventType: queuedEvent.source.eventType,
      actionKey: queuedEvent.actionKey,
      actionDisplayName,
      summary,
      status,
      giftName: queuedEvent.source.giftName ?? null,
      giftImageUrl: queuedEvent.source.giftImageUrl ?? null,
      repeatCount: queuedEvent.source.repeatCount ?? null,
      isSimulated: queuedEvent.source.isSimulated,
      createdAt: queuedEvent.createdAt,
    };

    realtimeHub.emitFeedEvent(userId, feedEvent);
  }
}

export const robloxDispatcher = new RobloxDispatcher();
