import { Router } from 'express';
import {
  CreateGameActionSchema,
  CreateGameSchema,
  GameExportSchema,
  UpdateGameActionSchema,
  UpdateGameSchema,
  type GameExportPayload,
} from '@tiksync/shared';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { getAuthUser } from '../middleware/auth.js';
import { eventQueueService } from '../services/eventQueue.js';
import { sessionStateService } from '../services/sessionState.js';
import { generateGameApiKey } from '../utils/apiKey.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

export const adminGamesRouter = Router();

adminGamesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const games = await prisma.game.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: {
            actions: true,
            mappings: true,
            eventLogs: true,
          },
        },
      },
    });

    res.json({
      games: games.map((game) => ({
        ...game,
        queueSize: eventQueueService.getSize(game.id),
      })),
    });
  }),
);

adminGamesRouter.get(
  '/:gameId',
  asyncHandler(async (req, res) => {
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');

    const game = await prisma.game.findUnique({
      where: { id: gameId },
      include: {
        actions: { orderBy: [{ category: 'asc' }, { displayName: 'asc' }] },
        _count: {
          select: {
            actions: true,
            mappings: true,
            eventLogs: true,
          },
        },
      },
    });

    if (!game) {
      throw new AppError(404, 'Juego no encontrado.', 'GAME_NOT_FOUND');
    }

    res.json({
      game: {
        ...game,
        queueSize: eventQueueService.getSize(game.id),
      },
    });
  }),
);

adminGamesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = CreateGameSchema.parse(req.body);

    const game = await prisma.game.create({
      data: {
        name: input.name,
        slug: input.slug,
        description: input.description ?? null,
        thumbnailUrl: input.thumbnailUrl ?? null,
        imageUrl: input.imageUrl ?? null,
        isBeta: input.isBeta,
        robloxUniverseId: input.robloxUniverseId ?? null,
        robloxPlaceId: input.robloxPlaceId ?? null,
        robloxUrl: input.robloxUrl ?? null,
        apiKey: generateGameApiKey(),
        isActive: input.isActive,
        deliveryMode: input.deliveryMode,
      },
    });

    res.status(201).json({ game });
  }),
);

adminGamesRouter.patch(
  '/:gameId',
  asyncHandler(async (req, res) => {
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');
    const input = UpdateGameSchema.parse(req.body);

    const existing = await prisma.game.findUnique({ where: { id: gameId } });
    if (!existing) {
      throw new AppError(404, 'Juego no encontrado.', 'GAME_NOT_FOUND');
    }

    const game = await prisma.game.update({
      where: { id: gameId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.thumbnailUrl !== undefined ? { thumbnailUrl: input.thumbnailUrl } : {}),
        ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
        ...(input.isBeta !== undefined ? { isBeta: input.isBeta } : {}),
        ...(input.robloxUniverseId !== undefined
          ? { robloxUniverseId: input.robloxUniverseId }
          : {}),
        ...(input.robloxPlaceId !== undefined ? { robloxPlaceId: input.robloxPlaceId } : {}),
        ...(input.robloxUrl !== undefined ? { robloxUrl: input.robloxUrl } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.deliveryMode !== undefined ? { deliveryMode: input.deliveryMode } : {}),
      },
    });

    res.json({ game });
  }),
);

adminGamesRouter.delete(
  '/:gameId',
  asyncHandler(async (req, res) => {
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');

    const existing = await prisma.game.findUnique({ where: { id: gameId } });
    if (!existing) {
      throw new AppError(404, 'Juego no encontrado.', 'GAME_NOT_FOUND');
    }

    await prisma.game.delete({ where: { id: gameId } });
    eventQueueService.clear(gameId);
    sessionStateService.clearGameFromAllSessions(gameId);

    res.status(204).send();
  }),
);

adminGamesRouter.post(
  '/:gameId/regenerate-key',
  asyncHandler(async (req, res) => {
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');

    const existing = await prisma.game.findUnique({ where: { id: gameId } });
    if (!existing) {
      throw new AppError(404, 'Juego no encontrado.', 'GAME_NOT_FOUND');
    }

    const game = await prisma.game.update({
      where: { id: gameId },
      data: { apiKey: generateGameApiKey() },
    });

    res.json({ game });
  }),
);

adminGamesRouter.get(
  '/:gameId/roblox-snippet',
  asyncHandler(async (req, res) => {
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');

    const game = await prisma.game.findUnique({ where: { id: gameId } });
    if (!game) {
      throw new AppError(404, 'Juego no encontrado.', 'GAME_NOT_FOUND');
    }

    const baseUrl = `http://localhost:${env.PORT}`;
    const snippet = [
      '-- Config.luau — Configuración generada por TikSync (Multi-Streamer)',
      `-- Juego: ${game.name} (${game.slug})`,
      'return {',
      `\tBASE_URL = "${baseUrl}",`,
      `\tGAME_ID = "${game.id}",`,
      `\tAPI_KEY = "${game.apiKey}",`,
      `\tDELIVERY_MODE = "${game.deliveryMode}",`,
      '\tPOLL_INTERVAL_SECONDS = 1.5,',
      '\tCONFIG_SYNC_INTERVAL_SECONDS = 10,',
      '\tPOLL_BATCH_LIMIT = 30,',
      '\tDEFAULT_STAGES = 15,',
      '}',
    ].join('\n');

    res.json({
      gameId: game.id,
      fileName: 'Config.luau',
      snippet,
    });
  }),
);

adminGamesRouter.get(
  '/:gameId/export',
  asyncHandler(async (req, res) => {
    const adminUser = getAuthUser(res);
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');

    const game = await prisma.game.findUnique({
      where: { id: gameId },
      include: {
        actions: { orderBy: { actionKey: 'asc' } },
        mappings: {
          where: { userId: adminUser.id },
          include: { gameAction: true },
          orderBy: { priority: 'desc' },
        },
      },
    });

    if (!game) {
      throw new AppError(404, 'Juego no encontrado.', 'GAME_NOT_FOUND');
    }

    const exportPayload: GameExportPayload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      game: {
        name: game.name,
        slug: game.slug,
        description: game.description,
        thumbnailUrl: game.thumbnailUrl,
        imageUrl: game.imageUrl,
        isBeta: game.isBeta,
        robloxUniverseId: game.robloxUniverseId,
        robloxPlaceId: game.robloxPlaceId,
        robloxUrl: game.robloxUrl,
        isActive: game.isActive,
        deliveryMode: game.deliveryMode,
      },
      actions: game.actions.map((action) => ({
        actionKey: action.actionKey,
        displayName: action.displayName,
        description: action.description,
        category: action.category,
        defaultParamsJson: action.defaultParamsJson,
      })),
      mappings: game.mappings.map((mapping) => ({
        actionKey: mapping.gameAction.actionKey,
        eventType: mapping.eventType,
        tiktokGiftId: mapping.tiktokGiftId,
        tiktokGiftName: mapping.tiktokGiftName,
        giftCoinValue: mapping.giftCoinValue,
        giftImageUrl: mapping.giftImageUrl,
        threshold: mapping.threshold,
        chatKeyword: mapping.chatKeyword,
        paramsOverrideJson: mapping.paramsOverrideJson,
        cooldownMs: mapping.cooldownMs,
        priority: mapping.priority,
        isEnabled: mapping.isEnabled,
        streakMode: mapping.streakMode,
      })),
    };

    res.json(exportPayload);
  }),
);

adminGamesRouter.post(
  '/import',
  asyncHandler(async (req, res) => {
    const adminUser = getAuthUser(res);
    const payload = GameExportSchema.parse(req.body);

    const created = await prisma.$transaction(async (tx) => {
      const game = await tx.game.create({
        data: {
          name: payload.game.name,
          slug: payload.game.slug,
          description: payload.game.description ?? null,
          thumbnailUrl: payload.game.thumbnailUrl ?? null,
          imageUrl: payload.game.imageUrl ?? null,
          isBeta: payload.game.isBeta ?? false,
          robloxUniverseId: payload.game.robloxUniverseId ?? null,
          robloxPlaceId: payload.game.robloxPlaceId ?? null,
          robloxUrl: payload.game.robloxUrl ?? null,
          apiKey: generateGameApiKey(),
          isActive: payload.game.isActive,
          deliveryMode: payload.game.deliveryMode,
        },
      });

      const actionIdByKey = new Map<string, string>();
      for (const action of payload.actions) {
        const createdAction = await tx.gameAction.create({
          data: {
            gameId: game.id,
            actionKey: action.actionKey,
            displayName: action.displayName,
            description: action.description ?? null,
            category: action.category,
            defaultParamsJson: action.defaultParamsJson,
          },
        });
        actionIdByKey.set(createdAction.actionKey, createdAction.id);
      }

      for (const mapping of payload.mappings) {
        const gameActionId = actionIdByKey.get(mapping.actionKey);
        if (!gameActionId) {
          throw new AppError(
            400,
            `El mapeo hace referencia a la acción "${mapping.actionKey}", que no existe en actions.`,
            'IMPORT_ACTION_NOT_FOUND',
          );
        }

        await tx.eventMapping.create({
          data: {
            userId: adminUser.id,
            gameId: game.id,
            gameActionId,
            eventType: mapping.eventType,
            tiktokGiftId: mapping.tiktokGiftId ?? null,
            tiktokGiftName: mapping.tiktokGiftName ?? null,
            giftCoinValue: mapping.giftCoinValue ?? null,
            giftImageUrl: mapping.giftImageUrl ?? null,
            threshold: mapping.threshold ?? null,
            chatKeyword: mapping.chatKeyword ?? null,
            paramsOverrideJson: mapping.paramsOverrideJson ?? null,
            cooldownMs: mapping.cooldownMs,
            priority: mapping.priority,
            isEnabled: mapping.isEnabled,
            streakMode: mapping.streakMode,
          },
        });
      }

      return tx.game.findUniqueOrThrow({
        where: { id: game.id },
        include: {
          actions: { orderBy: { actionKey: 'asc' } },
        },
      });
    });

    res.status(201).json({ game: created });
  }),
);

// CRUD de Acciones por Juego (GameAction)
adminGamesRouter.post(
  '/:gameId/actions',
  asyncHandler(async (req, res) => {
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');
    const input = CreateGameActionSchema.parse(req.body);

    const game = await prisma.game.findUnique({ where: { id: gameId }, select: { id: true } });
    if (!game) {
      throw new AppError(404, 'Juego no encontrado.', 'GAME_NOT_FOUND');
    }

    const action = await prisma.gameAction.create({
      data: {
        gameId,
        actionKey: input.actionKey,
        displayName: input.displayName,
        description: input.description ?? null,
        category: input.category,
        defaultParamsJson: input.defaultParamsJson,
      },
    });

    res.status(201).json({ action });
  }),
);

adminGamesRouter.patch(
  '/:gameId/actions/:actionId',
  asyncHandler(async (req, res) => {
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');
    const actionId = requireRouteParam(req.params['actionId'], 'actionId');
    const input = UpdateGameActionSchema.parse(req.body);

    const existing = await prisma.gameAction.findFirst({
      where: { id: actionId, gameId },
    });
    if (!existing) {
      throw new AppError(404, 'Acción no encontrada en este juego.', 'ACTION_NOT_FOUND');
    }

    const action = await prisma.gameAction.update({
      where: { id: actionId },
      data: {
        ...(input.actionKey !== undefined ? { actionKey: input.actionKey } : {}),
        ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.defaultParamsJson !== undefined
          ? { defaultParamsJson: input.defaultParamsJson }
          : {}),
      },
    });

    res.json({ action });
  }),
);

adminGamesRouter.delete(
  '/:gameId/actions/:actionId',
  asyncHandler(async (req, res) => {
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');
    const actionId = requireRouteParam(req.params['actionId'], 'actionId');

    const existing = await prisma.gameAction.findFirst({
      where: { id: actionId, gameId },
    });
    if (!existing) {
      throw new AppError(404, 'Acción no encontrada en este juego.', 'ACTION_NOT_FOUND');
    }

    await prisma.gameAction.delete({ where: { id: actionId } });
    res.status(204).send();
  }),
);
