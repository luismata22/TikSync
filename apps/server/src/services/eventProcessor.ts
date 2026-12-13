import crypto from 'node:crypto';
import type { EventMapping, Game, GameAction, User } from '@prisma/client';
import {
  mergeActionParams,
  type ActionParams,
  type EventType,
  type LiveFeedEvent,
  type RobloxQueuedEvent,
  type SimulateEventInput,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { realtimeHub } from '../realtime/socket.js';
import { AppError } from '../utils/errors.js';
import { LikeAccumulator } from './likeAccumulator.js';
import { robloxDispatcher, type DispatchResult } from './robloxDispatcher.js';
import { sessionStateService } from './sessionState.js';
import { StreakTracker } from './streakTracker.js';

type MappingWithAction = EventMapping & { gameAction: GameAction };

export interface IncomingTikTokEvent {
  streamerUserId: string;
  targetRobloxUsername: string | null;
  gameId: string;
  eventType: EventType;
  tiktokUser: string;
  tiktokDisplayName?: string;
  tiktokAvatarUrl?: string | null;
  tiktokGiftId?: number;
  tiktokGiftName?: string;
  giftImageUrl?: string | null;
  repeatCount?: number;
  coinValue?: number;
  likeCount?: number;
  comment?: string;
  isSimulated: boolean;
  bypassCooldown?: boolean;
  paramsOverride?: ActionParams;
}

export interface IncomingTikTokGiftPayload {
  streamerUserId: string;
  targetRobloxUsername: string | null;
  gameId: string;
  senderUserId: string;
  tiktokUser: string;
  tiktokDisplayName?: string;
  tiktokAvatarUrl?: string | null;
  giftId: number;
  giftName: string;
  giftImageUrl?: string | null;
  giftType: number;
  coinValue: number;
  repeatCount: number;
  repeatEnd: boolean;
  groupId: string;
}

export interface IncomingTikTokLikePayload {
  streamerUserId: string;
  targetRobloxUsername: string | null;
  gameId: string;
  tiktokUser: string;
  tiktokDisplayName?: string;
  tiktokAvatarUrl?: string | null;
  likeCount: number;
  totalRoomLikes?: number;
}

export interface ProcessEventOutcome {
  matchedMappings: number;
  dispatched: DispatchResult[];
  ignoredReason?: string;
}

interface UserTrackers {
  lastTriggeredAt: Map<string, number>;
  streakTracker: StreakTracker;
  likeAccumulator: LikeAccumulator;
}

/**
 * Motor multi-streamer de evaluación de reglas (EventMapping -> GameAction -> RobloxDispatcher).
 * Evalúa exclusivamente las reglas del streamer dueño de la sesión y adjunta `targetRobloxUsername`
 * en cada evento encolado hacia Roblox.
 */
export class EventProcessorService {
  private readonly trackersByUser = new Map<string, UserTrackers>();

  private getTrackers(userId: string): UserTrackers {
    let trackers = this.trackersByUser.get(userId);
    if (!trackers) {
      trackers = {
        lastTriggeredAt: new Map<string, number>(),
        streakTracker: new StreakTracker(),
        likeAccumulator: new LikeAccumulator(),
      };
      this.trackersByUser.set(userId, trackers);
    }
    return trackers;
  }

  /**
   * Ejecuta una simulación manual desde el panel del streamer, dirigida automáticamente
   * a su `robloxUsername` configurado (o el override de prueba).
   */
  public async processSimulatedEvent(
    streamer: Pick<User, 'id' | 'robloxUsername'>,
    input: SimulateEventInput,
  ): Promise<ProcessEventOutcome> {
    const game = await prisma.game.findUnique({ where: { id: input.gameId } });
    if (!game) {
      throw new AppError(404, 'El juego especificado no existe.', 'GAME_NOT_FOUND');
    }

    if (!game.isActive) {
      throw new AppError(
        409,
        'El juego está deshabilitado por el administrador.',
        'GAME_INACTIVE',
      );
    }

    const targetRobloxUsername =
      input.targetRobloxUsername?.trim() || streamer.robloxUsername?.trim() || null;

    // Caso 1: Disparo directo a una acción del catálogo sin depender de EventMapping
    if (input.directActionKey) {
      const action = await prisma.gameAction.findUnique({
        where: {
          gameId_actionKey: {
            gameId: game.id,
            actionKey: input.directActionKey,
          },
        },
      });

      if (!action) {
        throw new AppError(
          404,
          `No existe la acción "${input.directActionKey}" en el juego "${game.name}".`,
          'ACTION_NOT_FOUND',
        );
      }

      const mergedParams: ActionParams = {
        ...mergeActionParams(action.defaultParamsJson, null),
        ...(input.paramsOverride ?? {}),
      };

      const queuedEvent = this.buildQueuedEvent({
        userId: streamer.id,
        targetRobloxUsername,
        gameId: game.id,
        actionKey: action.actionKey,
        params: mergedParams,
        priority: 50,
        eventType: input.eventType,
        tiktokUser: input.tiktokUser,
        giftId: input.tiktokGiftId,
        giftName: input.tiktokGiftName,
        repeatCount: input.repeatCount,
        comment: input.comment,
        likeCount: input.likeCount,
        isSimulated: true,
      });

      const targetLabel =
        game.platform === 'ROBLOX' && targetRobloxUsername ? ` → ${targetRobloxUsername}` : '';
      const summary = `[Prueba] @${input.tiktokUser} disparó "${action.displayName}"${targetLabel}`;
      const result = await robloxDispatcher.dispatch(
        streamer.id,
        game,
        queuedEvent,
        action.displayName,
        summary,
        action.category,
      );

      return {
        matchedMappings: 1,
        dispatched: [result],
      };
    }

    // Si es un juego Web y la simulación es un comentario de chat, emitirlo también como `game:chat` / `tiktok:chat`
    if (game.platform === 'WEB' && input.eventType === 'CHAT_COMMAND' && input.comment?.trim()) {
      await realtimeHub.emitWebGameChat(streamer.id, game.id, {
        id: crypto.randomUUID(),
        gameId: game.id,
        userId: streamer.id,
        tiktokUser: input.tiktokUser,
        tiktokDisplayName: input.tiktokUser,
        avatarUrl: null,
        comment: input.comment.trim(),
        isSimulated: true,
        createdAt: new Date().toISOString(),
      });
    }

    // Caso 2: Simulación evaluando las reglas EventMapping del streamer en este juego
    return this.processIncomingEvent({
      streamerUserId: streamer.id,
      targetRobloxUsername,
      gameId: game.id,
      eventType: input.eventType,
      tiktokUser: input.tiktokUser,
      tiktokGiftId: input.tiktokGiftId,
      tiktokGiftName: input.tiktokGiftName,
      repeatCount: input.repeatCount,
      likeCount: input.likeCount,
      comment: input.comment,
      isSimulated: true,
      bypassCooldown: true,
      paramsOverride: input.paramsOverride,
    });
  }

  /**
   * Procesa un regalo real proveniente de TikTok Live con soporte de rachas (giftType === 1)
   * para el streamer propietario de la conexión.
   */
  public async processGiftFromTikTok(
    payload: IncomingTikTokGiftPayload,
  ): Promise<ProcessEventOutcome> {
    const game = await prisma.game.findUnique({ where: { id: payload.gameId } });
    if (!game || !game.isActive) {
      return {
        matchedMappings: 0,
        dispatched: [],
        ignoredReason: 'Juego no encontrado o inactivo.',
      };
    }

    const sessionState = sessionStateService.getState(payload.streamerUserId);
    if (sessionState.interactionState === 'STOPPED') {
      return {
        matchedMappings: 0,
        dispatched: [],
        ignoredReason: 'Las interacciones están detenidas (STOPPED).',
      };
    }

    const enabledGiftMappings = await prisma.eventMapping.findMany({
      where: {
        userId: payload.streamerUserId,
        gameId: game.id,
        eventType: 'GIFT',
        isEnabled: true,
      },
      include: { gameAction: true },
      orderBy: { priority: 'desc' },
    });

    const baseEvent: IncomingTikTokEvent = {
      streamerUserId: payload.streamerUserId,
      targetRobloxUsername: payload.targetRobloxUsername,
      gameId: game.id,
      eventType: 'GIFT',
      tiktokUser: payload.tiktokUser,
      tiktokDisplayName: payload.tiktokDisplayName,
      tiktokAvatarUrl: payload.tiktokAvatarUrl,
      tiktokGiftId: payload.giftId,
      tiktokGiftName: payload.giftName,
      giftImageUrl: payload.giftImageUrl,
      repeatCount: payload.repeatCount,
      coinValue: payload.coinValue,
      isSimulated: false,
    };

    const matchingMappings = enabledGiftMappings.filter((mapping) =>
      this.doesMappingMatch(mapping, baseEvent),
    );

    if (sessionState.interactionState === 'PAUSED') {
      const shouldShowInFeed = payload.giftType !== 1 || payload.repeatEnd;
      if (shouldShowInFeed) {
        await this.recordPausedFeedEvent(game, baseEvent, matchingMappings[0]);
      }
      return {
        matchedMappings: matchingMappings.length,
        dispatched: [],
        ignoredReason: 'Interacciones en pausa (PAUSED).',
      };
    }

    if (matchingMappings.length === 0) {
      return {
        matchedMappings: 0,
        dispatched: [],
        ignoredReason: 'Ninguna regla de regalo habilitada coincide.',
      };
    }

    const trackers = this.getTrackers(payload.streamerUserId);
    const dispatched: DispatchResult[] = [];

    for (const mapping of matchingMappings) {
      const evaluation = trackers.streakTracker.evaluate({
        mappingId: mapping.id,
        userId: payload.senderUserId,
        giftId: payload.giftId,
        groupId: payload.groupId,
        giftType: payload.giftType,
        repeatCount: payload.repeatCount,
        repeatEnd: payload.repeatEnd,
        streakMode: mapping.streakMode,
      });

      if (evaluation.triggerUnits <= 0) {
        continue;
      }

      for (let unit = 0; unit < evaluation.triggerUnits; unit++) {
        const now = Date.now();
        if (mapping.cooldownMs > 0) {
          const lastRun = trackers.lastTriggeredAt.get(mapping.id) ?? 0;
          if (now - lastRun < mapping.cooldownMs) {
            await this.recordIgnoredEvent(
              game,
              { ...baseEvent, repeatCount: evaluation.effectiveRepeatCount },
              mapping,
              'Cooldown activo',
            );
            continue;
          }
        }

        trackers.lastTriggeredAt.set(mapping.id, now);

        const mergedParams = mergeActionParams(
          mapping.gameAction.defaultParamsJson,
          mapping.paramsOverrideJson,
        );

        const queuedEvent = this.buildQueuedEvent({
          userId: payload.streamerUserId,
          targetRobloxUsername: payload.targetRobloxUsername,
          gameId: game.id,
          actionKey: mapping.gameAction.actionKey,
          params: mergedParams,
          priority: mapping.priority,
          eventType: 'GIFT',
          tiktokUser: payload.tiktokUser,
          tiktokDisplayName: payload.tiktokDisplayName,
          tiktokAvatarUrl: payload.tiktokAvatarUrl,
          giftId: payload.giftId,
          giftName: payload.giftName,
          giftImageUrl: payload.giftImageUrl ?? mapping.giftImageUrl,
          repeatCount: evaluation.effectiveRepeatCount,
          coinValue: payload.coinValue,
          isSimulated: false,
        });

        const unitEvent: IncomingTikTokEvent = {
          ...baseEvent,
          repeatCount: evaluation.effectiveRepeatCount,
        };
        const summary = `${this.buildEventDescription(unitEvent)} → ${mapping.gameAction.displayName}`;
        const result = await robloxDispatcher.dispatch(
          payload.streamerUserId,
          game,
          queuedEvent,
          mapping.gameAction.displayName,
          summary,
          mapping.gameAction.category,
        );
        dispatched.push(result);
      }
    }

    return {
      matchedMappings: matchingMappings.length,
      dispatched,
    };
  }

  /**
   * Acumula likes de la sesión del streamer y dispara sus reglas LIKE_THRESHOLD.
   */
  public async processLikesFromTikTok(
    payload: IncomingTikTokLikePayload,
  ): Promise<ProcessEventOutcome> {
    const trackers = this.getTrackers(payload.streamerUserId);
    const updatedTotal = trackers.likeAccumulator.addSessionLikes(
      payload.likeCount,
      payload.totalRoomLikes,
    );
    sessionStateService.updateTikTokState(payload.streamerUserId, { totalLikes: updatedTotal });

    const game = await prisma.game.findUnique({ where: { id: payload.gameId } });
    if (!game || !game.isActive) {
      return {
        matchedMappings: 0,
        dispatched: [],
        ignoredReason: 'Juego no encontrado o inactivo.',
      };
    }

    const sessionState = sessionStateService.getState(payload.streamerUserId);
    if (sessionState.interactionState === 'STOPPED') {
      return {
        matchedMappings: 0,
        dispatched: [],
        ignoredReason: 'Las interacciones están detenidas (STOPPED).',
      };
    }

    const likeMappings = await prisma.eventMapping.findMany({
      where: {
        userId: payload.streamerUserId,
        gameId: game.id,
        eventType: 'LIKE_THRESHOLD',
        isEnabled: true,
      },
      include: { gameAction: true },
      orderBy: { priority: 'desc' },
    });

    if (likeMappings.length === 0) {
      return {
        matchedMappings: 0,
        dispatched: [],
        ignoredReason: 'No hay reglas LIKE_THRESHOLD habilitadas.',
      };
    }

    const dispatched: DispatchResult[] = [];
    let matchedCount = 0;

    for (const mapping of likeMappings) {
      if (!mapping.threshold || mapping.threshold <= 0) {
        continue;
      }

      const triggers = trackers.likeAccumulator.recordForMapping(
        mapping.id,
        payload.likeCount,
        mapping.threshold,
      );

      if (triggers <= 0) {
        continue;
      }

      matchedCount += 1;

      const thresholdEvent: IncomingTikTokEvent = {
        streamerUserId: payload.streamerUserId,
        targetRobloxUsername: payload.targetRobloxUsername,
        gameId: game.id,
        eventType: 'LIKE_THRESHOLD',
        tiktokUser: payload.tiktokUser,
        tiktokDisplayName: payload.tiktokDisplayName,
        tiktokAvatarUrl: payload.tiktokAvatarUrl,
        likeCount: mapping.threshold,
        isSimulated: false,
      };

      if (sessionState.interactionState === 'PAUSED') {
        await this.recordPausedFeedEvent(game, thresholdEvent, mapping);
        continue;
      }

      for (let i = 0; i < triggers; i++) {
        const now = Date.now();
        if (mapping.cooldownMs > 0) {
          const lastRun = trackers.lastTriggeredAt.get(mapping.id) ?? 0;
          if (now - lastRun < mapping.cooldownMs) {
            await this.recordIgnoredEvent(game, thresholdEvent, mapping, 'Cooldown activo');
            continue;
          }
        }

        trackers.lastTriggeredAt.set(mapping.id, now);

        const mergedParams = mergeActionParams(
          mapping.gameAction.defaultParamsJson,
          mapping.paramsOverrideJson,
        );

        const queuedEvent = this.buildQueuedEvent({
          userId: payload.streamerUserId,
          targetRobloxUsername: payload.targetRobloxUsername,
          gameId: game.id,
          actionKey: mapping.gameAction.actionKey,
          params: mergedParams,
          priority: mapping.priority,
          eventType: 'LIKE_THRESHOLD',
          tiktokUser: payload.tiktokUser,
          tiktokDisplayName: payload.tiktokDisplayName,
          tiktokAvatarUrl: payload.tiktokAvatarUrl,
          likeCount: mapping.threshold,
          isSimulated: false,
        });

        const summary = `${this.buildEventDescription(thresholdEvent)} → ${mapping.gameAction.displayName}`;
        const result = await robloxDispatcher.dispatch(
          payload.streamerUserId,
          game,
          queuedEvent,
          mapping.gameAction.displayName,
          summary,
          mapping.gameAction.category,
        );
        dispatched.push(result);
      }
    }

    return {
      matchedMappings: matchedCount,
      dispatched,
      ...(sessionState.interactionState === 'PAUSED'
        ? { ignoredReason: 'Interacciones en pausa (PAUSED).' }
        : {}),
    };
  }

  /**
   * Procesa un evento entrante (CHAT_COMMAND, FOLLOW, SHARE, JOIN o simulación manual)
   * usando exclusivamente las reglas del streamer dueño (`event.streamerUserId`).
   */
  public async processIncomingEvent(event: IncomingTikTokEvent): Promise<ProcessEventOutcome> {
    const game = await prisma.game.findUnique({ where: { id: event.gameId } });
    if (!game || !game.isActive) {
      return {
        matchedMappings: 0,
        dispatched: [],
        ignoredReason: 'Juego no encontrado o inactivo.',
      };
    }

    const sessionState = sessionStateService.getState(event.streamerUserId);

    if (!event.isSimulated && sessionState.interactionState === 'STOPPED') {
      return {
        matchedMappings: 0,
        dispatched: [],
        ignoredReason: 'Las interacciones están detenidas (STOPPED).',
      };
    }

    const enabledMappings = await prisma.eventMapping.findMany({
      where: {
        userId: event.streamerUserId,
        gameId: game.id,
        eventType: event.eventType,
        isEnabled: true,
      },
      include: {
        gameAction: true,
      },
      orderBy: {
        priority: 'desc',
      },
    });

    const matchingMappings = enabledMappings.filter((mapping) =>
      this.doesMappingMatch(mapping, event),
    );

    if (!event.isSimulated && sessionState.interactionState === 'PAUSED') {
      if (event.eventType !== 'CHAT_COMMAND' || matchingMappings.length > 0) {
        await this.recordPausedFeedEvent(game, event, matchingMappings[0]);
      }

      return {
        matchedMappings: matchingMappings.length,
        dispatched: [],
        ignoredReason: 'Interacciones en pausa (PAUSED).',
      };
    }

    if (matchingMappings.length === 0) {
      return {
        matchedMappings: 0,
        dispatched: [],
        ignoredReason: 'Ninguna regla habilitada coincide con el evento.',
      };
    }

    const trackers = this.getTrackers(event.streamerUserId);
    const dispatched: DispatchResult[] = [];
    const now = Date.now();

    for (const mapping of matchingMappings) {
      if (!event.bypassCooldown && mapping.cooldownMs > 0) {
        const lastRun = trackers.lastTriggeredAt.get(mapping.id) ?? 0;
        if (now - lastRun < mapping.cooldownMs) {
          await this.recordIgnoredEvent(game, event, mapping, 'Cooldown activo');
          continue;
        }
      }

      trackers.lastTriggeredAt.set(mapping.id, now);

      const mergedParams: ActionParams = {
        ...mergeActionParams(mapping.gameAction.defaultParamsJson, mapping.paramsOverrideJson),
        ...(event.paramsOverride ?? {}),
      };

      const queuedEvent = this.buildQueuedEvent({
        userId: event.streamerUserId,
        targetRobloxUsername: event.targetRobloxUsername,
        gameId: game.id,
        actionKey: mapping.gameAction.actionKey,
        params: mergedParams,
        priority: mapping.priority,
        eventType: event.eventType,
        tiktokUser: event.tiktokUser,
        tiktokDisplayName: event.tiktokDisplayName,
        tiktokAvatarUrl: event.tiktokAvatarUrl,
        giftId: event.tiktokGiftId ?? mapping.tiktokGiftId ?? undefined,
        giftName: event.tiktokGiftName ?? mapping.tiktokGiftName ?? undefined,
        giftImageUrl: event.giftImageUrl ?? mapping.giftImageUrl,
        repeatCount: event.repeatCount,
        coinValue: event.coinValue ?? mapping.giftCoinValue ?? undefined,
        comment: event.comment,
        likeCount: event.likeCount,
        isSimulated: event.isSimulated,
      });

      const prefix = event.isSimulated ? '[Prueba] ' : '';
      const summary = `${prefix}${this.buildEventDescription(event)} → ${mapping.gameAction.displayName}`;
      const result = await robloxDispatcher.dispatch(
        event.streamerUserId,
        game,
        queuedEvent,
        mapping.gameAction.displayName,
        summary,
        mapping.gameAction.category,
      );
      dispatched.push(result);
    }

    return {
      matchedMappings: matchingMappings.length,
      dispatched,
    };
  }

  /**
   * Reinicia acumuladores en memoria de un streamer al iniciar o cerrar su sesión Live.
   */
  public resetSessionTrackers(userId: string): void {
    const trackers = this.trackersByUser.get(userId);
    if (!trackers) return;
    trackers.lastTriggeredAt.clear();
    trackers.streakTracker.reset();
    trackers.likeAccumulator.reset();
  }

  private doesMappingMatch(mapping: MappingWithAction, event: IncomingTikTokEvent): boolean {
    switch (mapping.eventType) {
      case 'GIFT': {
        if (mapping.tiktokGiftId && event.tiktokGiftId) {
          return mapping.tiktokGiftId === event.tiktokGiftId;
        }
        if (mapping.tiktokGiftName && event.tiktokGiftName) {
          return (
            mapping.tiktokGiftName.trim().toLowerCase() ===
            event.tiktokGiftName.trim().toLowerCase()
          );
        }
        return false;
      }
      case 'LIKE_THRESHOLD': {
        if (!mapping.threshold || mapping.threshold <= 0) {
          return false;
        }
        if (event.likeCount === undefined) {
          return event.isSimulated;
        }
        return event.likeCount >= mapping.threshold;
      }
      case 'CHAT_COMMAND': {
        if (!mapping.chatKeyword || !event.comment) {
          return false;
        }
        const keyword = mapping.chatKeyword.trim().toLowerCase();
        const comment = event.comment.trim().toLowerCase();
        return comment === keyword || comment.startsWith(`${keyword} `);
      }
      case 'SHARE':
      case 'FOLLOW':
      case 'JOIN':
        return true;
      default:
        return false;
    }
  }

  private buildQueuedEvent(params: {
    userId: string;
    targetRobloxUsername: string | null;
    gameId: string;
    actionKey: string;
    params: ActionParams;
    priority: number;
    eventType: EventType;
    tiktokUser: string;
    tiktokDisplayName?: string;
    tiktokAvatarUrl?: string | null;
    giftId?: number;
    giftName?: string;
    giftImageUrl?: string | null;
    repeatCount?: number;
    coinValue?: number;
    comment?: string;
    likeCount?: number;
    isSimulated: boolean;
  }): RobloxQueuedEvent {
    return {
      eventId: crypto.randomUUID(),
      gameId: params.gameId,
      userId: params.userId,
      targetRobloxUsername: params.targetRobloxUsername,
      actionKey: params.actionKey,
      params: params.params,
      priority: params.priority,
      source: {
        eventType: params.eventType,
        tiktokUser: params.tiktokUser,
        ...(params.tiktokDisplayName ? { tiktokDisplayName: params.tiktokDisplayName } : {}),
        ...(params.tiktokAvatarUrl !== undefined
          ? { tiktokAvatarUrl: params.tiktokAvatarUrl }
          : {}),
        ...(params.giftId !== undefined ? { giftId: params.giftId } : {}),
        ...(params.giftName ? { giftName: params.giftName } : {}),
        ...(params.giftImageUrl !== undefined ? { giftImageUrl: params.giftImageUrl } : {}),
        ...(params.repeatCount !== undefined ? { repeatCount: params.repeatCount } : {}),
        ...(params.coinValue !== undefined ? { coinValue: params.coinValue } : {}),
        ...(params.comment ? { comment: params.comment } : {}),
        ...(params.likeCount !== undefined ? { likeCount: params.likeCount } : {}),
        isSimulated: params.isSimulated,
      },
      createdAt: new Date().toISOString(),
    };
  }

  private buildEventDescription(event: IncomingTikTokEvent): string {
    switch (event.eventType) {
      case 'GIFT': {
        const count = event.repeatCount && event.repeatCount > 1 ? ` x${event.repeatCount}` : '';
        const giftLabel = event.tiktokGiftName ?? `Regalo #${event.tiktokGiftId ?? '?'}`;
        return `@${event.tiktokUser} envió ${giftLabel}${count}`;
      }
      case 'LIKE_THRESHOLD':
        return `@${event.tiktokUser} alcanzó meta de ${event.likeCount ?? 'likes'} likes`;
      case 'CHAT_COMMAND':
        return `@${event.tiktokUser} escribió "${event.comment ?? ''}"`;
      case 'FOLLOW':
        return `@${event.tiktokUser} comenzó a seguir el canal`;
      case 'SHARE':
        return `@${event.tiktokUser} compartió el live`;
      case 'JOIN':
        return `@${event.tiktokUser} se unió al live`;
    }
  }

  private async recordPausedFeedEvent(
    game: Game,
    event: IncomingTikTokEvent,
    matchedMapping?: MappingWithAction,
  ): Promise<void> {
    const eventId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const summary = `${this.buildEventDescription(event)} (en pausa — no enviado al juego)`;

    await prisma.eventLog.create({
      data: {
        id: eventId,
        userId: event.streamerUserId,
        gameId: game.id,
        targetRobloxUsername: event.targetRobloxUsername,
        tiktokUser: event.tiktokUser,
        eventType: event.eventType,
        actionKey: matchedMapping?.gameAction.actionKey ?? 'PAUSED_EVENT',
        payloadJson: JSON.stringify(event),
        status: 'IGNORED',
      },
    });

    const feedEvent: LiveFeedEvent = {
      id: eventId,
      gameId: game.id,
      targetRobloxUsername: event.targetRobloxUsername,
      tiktokUser: event.tiktokUser,
      eventType: event.eventType,
      actionKey: matchedMapping?.gameAction.actionKey ?? null,
      actionDisplayName: matchedMapping?.gameAction.displayName ?? null,
      summary,
      status: 'IGNORED',
      giftName: event.tiktokGiftName ?? null,
      giftImageUrl: event.giftImageUrl ?? null,
      repeatCount: event.repeatCount ?? null,
      isSimulated: false,
      createdAt,
    };
    realtimeHub.emitFeedEvent(event.streamerUserId, feedEvent);
  }

  private async recordIgnoredEvent(
    game: Game,
    event: IncomingTikTokEvent,
    mapping: MappingWithAction,
    reason: string,
  ): Promise<void> {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    await prisma.eventLog.create({
      data: {
        id,
        userId: event.streamerUserId,
        gameId: game.id,
        targetRobloxUsername: event.targetRobloxUsername,
        tiktokUser: event.tiktokUser,
        eventType: event.eventType,
        actionKey: mapping.gameAction.actionKey,
        payloadJson: JSON.stringify({ event, reason }),
        status: 'IGNORED',
      },
    });

    realtimeHub.emitFeedEvent(event.streamerUserId, {
      id,
      gameId: game.id,
      targetRobloxUsername: event.targetRobloxUsername,
      tiktokUser: event.tiktokUser,
      eventType: event.eventType,
      actionKey: mapping.gameAction.actionKey,
      actionDisplayName: mapping.gameAction.displayName,
      summary: `${this.buildEventDescription(event)} (ignorado: ${reason})`,
      status: 'IGNORED',
      giftName: event.tiktokGiftName ?? null,
      giftImageUrl: event.giftImageUrl ?? mapping.giftImageUrl ?? null,
      repeatCount: event.repeatCount ?? null,
      isSimulated: event.isSimulated,
      createdAt,
    });
  }
}

export const eventProcessorService = new EventProcessorService();
