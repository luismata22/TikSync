import { Router } from 'express';
import { z } from 'zod';
import { InteractionStateUpdateSchema, TikTokConnectSchema } from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { getAuthUser, requireAuth } from '../middleware/auth.js';
import { requireGameAccess } from '../middlewares/gameAccess.middleware.js';
import { eventQueueService } from '../services/eventQueue.js';
import { sessionStateService } from '../services/sessionState.js';
import { tiktokManager } from '../services/tiktokManager.js';
import { getDefaultColumnTitlesForGame } from '../services/webGameBridge.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

export const liveRouter = Router();

liveRouter.use(requireAuth);

const SetActiveGameSchema = z.object({
  gameId: z.string().uuid('gameId debe ser un UUID válido').nullable(),
});

const ClearQueueSchema = z.object({
  gameId: z.string().uuid('gameId debe ser un UUID válido').optional(),
  clearAll: z.boolean().optional(),
});

liveRouter.get(
  '/state',
  asyncHandler(async (_req, res) => {
    const user = getAuthUser(res);
    const state = sessionStateService.getState(user.id);

    let columnTitles: { sabotageColumnTitle: string; helpColumnTitle: string } | null = null;
    if (state.activeGameId) {
      const [activeGame, customConfig] = await Promise.all([
        prisma.game.findUnique({
          where: { id: state.activeGameId },
          select: { slug: true },
        }),
        prisma.streamerGameConfig.findUnique({
          where: {
            userId_gameId: {
              userId: user.id,
              gameId: state.activeGameId,
            },
          },
          select: {
            sabotageColumnTitle: true,
            helpColumnTitle: true,
          },
        }),
      ]);
      const defaults = getDefaultColumnTitlesForGame(activeGame?.slug ?? '');
      columnTitles = {
        sabotageColumnTitle:
          customConfig?.sabotageColumnTitle?.trim() || defaults.sabotageColumnTitle,
        helpColumnTitle: customConfig?.helpColumnTitle?.trim() || defaults.helpColumnTitle,
      };
    }

    res.json({
      state: {
        ...state,
        robloxUsername: user.robloxUsername,
        ...(columnTitles
          ? {
              sabotageColumnTitle: columnTitles.sabotageColumnTitle,
              helpColumnTitle: columnTitles.helpColumnTitle,
              columnConfig: columnTitles,
            }
          : {}),
      },
    });
  }),
);

liveRouter.patch(
  '/active-game',
  requireGameAccess,
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const { gameId } = SetActiveGameSchema.parse(req.body);

    if (gameId !== null) {
      const game = await prisma.game.findFirst({
        where: { id: gameId, isActive: true },
        select: { id: true },
      });
      if (!game) {
        throw new AppError(
          404,
          'El juego seleccionado no existe o está deshabilitado.',
          'GAME_NOT_FOUND',
        );
      }
    }

    const state = sessionStateService.setActiveGameId(user.id, gameId);
    res.json({ state });
  }),
);

liveRouter.patch(
  '/interaction-state',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const { state: nextInteractionState } = InteractionStateUpdateSchema.parse(req.body);
    const state = await tiktokManager.handleInteractionStateChange(user.id, nextInteractionState);
    res.json({ state });
  }),
);

/**
 * Conecta dinámicamente al live de un @usuario de TikTok para el streamer autenticado.
 */
liveRouter.post(
  '/connect',
  requireGameAccess,
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const { username, gameId } = TikTokConnectSchema.parse(req.body);
    const state = await tiktokManager.connect(user, username, gameId);
    res.json({ state });
  }),
);

/**
 * Desconecta de la transmisión actual de TikTok Live del streamer autenticado.
 */
liveRouter.post(
  '/disconnect',
  asyncHandler(async (_req, res) => {
    const user = getAuthUser(res);
    const state = await tiktokManager.disconnectUser(user.id);
    res.json({ state });
  }),
);

liveRouter.get(
  '/queue/:gameId',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');

    const events = eventQueueService.peekForUser(user.id, gameId);
    res.json({
      gameId,
      queueSize: events.length,
      events,
    });
  }),
);

/**
 * Botón de pánico / Limpiar cola de eventos pendientes del streamer autenticado.
 * Marca los eventos descartados como IGNORED en EventLog sin afectar a otros streamers.
 */
liveRouter.post(
  '/queue/clear',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const body = ClearQueueSchema.parse(req.body ?? {});
    const targetGameId = body.gameId ?? sessionStateService.getState(user.id).activeGameId;

    const discardedEvents =
      body.clearAll || !targetGameId
        ? eventQueueService.clearForUser(user.id)
        : eventQueueService.clearForUser(user.id, targetGameId);

    const discardedIds = discardedEvents.map((ev) => ev.eventId);
    if (discardedIds.length > 0) {
      await prisma.eventLog.updateMany({
        where: { id: { in: discardedIds } },
        data: { status: 'IGNORED' },
      });
    }

    const affectedGameIds = new Set<string>(discardedEvents.map((ev) => ev.gameId));
    if (targetGameId) {
      affectedGameIds.add(targetGameId);
    }
    for (const id of affectedGameIds) {
      sessionStateService.notifyQueueChanged(user.id, id);
    }

    res.json({
      clearedCount: discardedEvents.length,
      state: sessionStateService.getState(user.id),
    });
  }),
);
