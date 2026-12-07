import { Router } from 'express';
import {
  CreateEventMappingSchema,
  UpdateEventMappingSchema,
  UpdateStreamerGameConfigSchema,
  calculateDiscountedPrice,
  resolveDefaultRobloxAssetId,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { getAuthUser, requireAuth } from '../middleware/auth.js';
import { requireGameAccess } from '../middlewares/gameAccess.middleware.js';
import { eventQueueService } from '../services/eventQueue.js';
import { subscriptionService } from '../services/subscriptionService.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

export const gamesRouter = Router();

// Todas las rutas de juegos del Streamer requieren autenticación
gamesRouter.use(requireAuth);

/**
 * GET /api/games
 * Devuelve únicamente los juegos habilitados globalmente por el Administrador (sin exponer apiKey).
 */
gamesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const user = getAuthUser(res);

    const games = await prisma.game.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        thumbnailUrl: true,
        imageUrl: true,
        isBeta: true,
        robloxUniverseId: true,
        robloxPlaceId: true,
        isActive: true,
        deliveryMode: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            actions: true,
          },
        },
        subscriptionPlans: {
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            price: true,
            discountPercent: true,
          },
          orderBy: { price: 'asc' },
        },
      },
    });

    const [userMappingCounts, unlockedGameIds] = await Promise.all([
      prisma.eventMapping.groupBy({
        by: ['gameId'],
        where: { userId: user.id },
        _count: { _all: true },
      }),
      user.role === 'ADMIN'
        ? Promise.resolve(new Set<string>(games.map((g) => g.id)))
        : subscriptionService.getUserUnlockedGameIds(user.id),
    ]);
    const mappingCountByGame = new Map<string, number>(
      userMappingCounts.map((row) => [row.gameId, row._count._all]),
    );

    res.json({
      games: games.map(({ subscriptionPlans, ...game }) => ({
        ...game,
        queueSize: eventQueueService.getSizeForUser(user.id, game.id),
        hasAccess: user.role === 'ADMIN' || unlockedGameIds.has(game.id),
        includedInPlans: subscriptionPlans.map((plan) => ({
          id: plan.id,
          name: plan.name,
          price: plan.price,
          discountPercent: plan.discountPercent,
          finalPrice: calculateDiscountedPrice(plan.price, plan.discountPercent),
        })),
        _count: {
          actions: game._count.actions,
          mappings: mappingCountByGame.get(game.id) ?? 0,
        },
      })),
    });
  }),
);

/**
 * GET /api/games/:gameId
 * Devuelve el juego habilitado, su catálogo de acciones, la configuración de títulos del streamer
 * y únicamente las reglas EventMapping pertenecientes al usuario autenticado.
 */
gamesRouter.get(
  '/:gameId',
  requireGameAccess,
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');

    const game = await prisma.game.findFirst({
      where: { id: gameId, isActive: true },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        thumbnailUrl: true,
        imageUrl: true,
        isBeta: true,
        robloxUniverseId: true,
        robloxPlaceId: true,
        isActive: true,
        deliveryMode: true,
        createdAt: true,
        updatedAt: true,
        actions: { orderBy: [{ category: 'asc' }, { displayName: 'asc' }] },
      },
    });

    if (!game) {
      throw new AppError(404, 'Juego no encontrado o deshabilitado.', 'GAME_NOT_FOUND');
    }

    const [config, mappings] = await Promise.all([
      prisma.streamerGameConfig.upsert({
        where: {
          userId_gameId: {
            userId: user.id,
            gameId: game.id,
          },
        },
        update: {},
        create: {
          userId: user.id,
          gameId: game.id,
          sabotageColumnTitle: 'SABOTAJES',
          helpColumnTitle: 'AYUDAS',
        },
      }),
      prisma.eventMapping.findMany({
        where: {
          userId: user.id,
          gameId: game.id,
        },
        include: { gameAction: true },
        orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);

    res.json({
      game: {
        ...game,
        queueSize: eventQueueService.getSizeForUser(user.id, game.id),
        config,
        mappings,
      },
    });
  }),
);

/**
 * PATCH /api/games/:gameId/config
 * Actualiza los títulos personalizados de columnas (sabotageColumnTitle / helpColumnTitle)
 * del streamer autenticado para este juego.
 */
gamesRouter.patch(
  '/:gameId/config',
  requireGameAccess,
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');
    const input = UpdateStreamerGameConfigSchema.parse(req.body);

    const game = await prisma.game.findFirst({
      where: { id: gameId, isActive: true },
      select: { id: true },
    });
    if (!game) {
      throw new AppError(404, 'Juego no encontrado o deshabilitado.', 'GAME_NOT_FOUND');
    }

    const config = await prisma.streamerGameConfig.upsert({
      where: {
        userId_gameId: {
          userId: user.id,
          gameId,
        },
      },
      update: {
        sabotageColumnTitle: input.sabotageColumnTitle,
        helpColumnTitle: input.helpColumnTitle,
      },
      create: {
        userId: user.id,
        gameId,
        sabotageColumnTitle: input.sabotageColumnTitle,
        helpColumnTitle: input.helpColumnTitle,
      },
    });

    res.json({ config });
  }),
);

// ============================================================================
// CRUD de Reglas / Mapeos por Streamer y Juego (EventMapping)
// ============================================================================

gamesRouter.get(
  '/:gameId/mappings',
  requireGameAccess,
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');

    const game = await prisma.game.findFirst({
      where: { id: gameId, isActive: true },
      select: { id: true },
    });
    if (!game) {
      throw new AppError(404, 'Juego no encontrado o deshabilitado.', 'GAME_NOT_FOUND');
    }

    const mappings = await prisma.eventMapping.findMany({
      where: { userId: user.id, gameId },
      include: { gameAction: true },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
    });

    res.json({ mappings });
  }),
);

gamesRouter.post(
  '/:gameId/mappings',
  requireGameAccess,
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');
    const input = CreateEventMappingSchema.parse(req.body);

    const game = await prisma.game.findFirst({
      where: { id: gameId, isActive: true },
      select: { id: true },
    });
    if (!game) {
      throw new AppError(404, 'Juego no encontrado o deshabilitado.', 'GAME_NOT_FOUND');
    }

    const action = await prisma.gameAction.findFirst({
      where: { id: input.gameActionId, gameId },
    });
    if (!action) {
      throw new AppError(
        400,
        'La acción seleccionada no existe o no pertenece a este juego.',
        'ACTION_GAME_MISMATCH',
      );
    }

    let autoRobloxAssetId: string | null = null;
    if (input.eventType === 'GIFT') {
      const catalogMatch = input.tiktokGiftId
        ? await prisma.giftCatalog.findFirst({
            where: {
              giftId: input.tiktokGiftId,
              robloxAssetId: { not: null },
            },
            orderBy: { updatedAt: 'desc' },
            select: { robloxAssetId: true },
          })
        : null;
      autoRobloxAssetId =
        catalogMatch?.robloxAssetId ??
        resolveDefaultRobloxAssetId(input.tiktokGiftId, input.tiktokGiftName);
    }

    const mapping = await prisma.eventMapping.create({
      data: {
        userId: user.id,
        gameId,
        gameActionId: input.gameActionId,
        eventType: input.eventType,
        tiktokGiftId: input.tiktokGiftId ?? null,
        tiktokGiftName: input.tiktokGiftName ?? null,
        giftCoinValue: input.giftCoinValue ?? null,
        giftImageUrl: input.giftImageUrl ?? null,
        robloxAssetId: autoRobloxAssetId,
        threshold: input.threshold ?? null,
        chatKeyword: input.chatKeyword ?? null,
        paramsOverrideJson: input.paramsOverrideJson ?? null,
        cooldownMs: input.cooldownMs,
        priority: input.priority,
        isEnabled: input.isEnabled,
        streakMode: input.streakMode,
      },
      include: { gameAction: true },
    });

    res.status(201).json({ mapping });
  }),
);

gamesRouter.patch(
  '/:gameId/mappings/:mappingId',
  requireGameAccess,
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');
    const mappingId = requireRouteParam(req.params['mappingId'], 'mappingId');
    const input = UpdateEventMappingSchema.parse(req.body);

    const existing = await prisma.eventMapping.findFirst({
      where: { id: mappingId, gameId, userId: user.id },
    });
    if (!existing) {
      throw new AppError(404, 'Regla de evento no encontrada en tu cuenta.', 'MAPPING_NOT_FOUND');
    }

    if (input.gameActionId !== undefined) {
      const action = await prisma.gameAction.findFirst({
        where: { id: input.gameActionId, gameId },
      });
      if (!action) {
        throw new AppError(
          400,
          'La acción seleccionada no existe o no pertenece a este juego.',
          'ACTION_GAME_MISMATCH',
        );
      }
    }

    const nextEventType = input.eventType ?? existing.eventType;
    const nextGiftId =
      input.tiktokGiftId !== undefined ? input.tiktokGiftId : existing.tiktokGiftId;
    const nextGiftName =
      input.tiktokGiftName !== undefined ? input.tiktokGiftName : existing.tiktokGiftName;
    let resolvedRobloxAssetId: string | null | undefined = undefined;
    if (
      input.eventType !== undefined ||
      input.tiktokGiftId !== undefined ||
      input.tiktokGiftName !== undefined
    ) {
      if (nextEventType === 'GIFT') {
        const catalogMatch = nextGiftId
          ? await prisma.giftCatalog.findFirst({
              where: {
                giftId: nextGiftId,
                robloxAssetId: { not: null },
              },
              orderBy: { updatedAt: 'desc' },
              select: { robloxAssetId: true },
            })
          : null;
        resolvedRobloxAssetId =
          catalogMatch?.robloxAssetId ?? resolveDefaultRobloxAssetId(nextGiftId, nextGiftName);
      } else {
        resolvedRobloxAssetId = null;
      }
    }

    const mapping = await prisma.eventMapping.update({
      where: { id: mappingId },
      data: {
        ...(input.gameActionId !== undefined ? { gameActionId: input.gameActionId } : {}),
        ...(input.eventType !== undefined ? { eventType: input.eventType } : {}),
        ...(input.tiktokGiftId !== undefined ? { tiktokGiftId: input.tiktokGiftId } : {}),
        ...(input.tiktokGiftName !== undefined ? { tiktokGiftName: input.tiktokGiftName } : {}),
        ...(input.giftCoinValue !== undefined ? { giftCoinValue: input.giftCoinValue } : {}),
        ...(input.giftImageUrl !== undefined ? { giftImageUrl: input.giftImageUrl } : {}),
        ...(resolvedRobloxAssetId !== undefined ? { robloxAssetId: resolvedRobloxAssetId } : {}),
        ...(input.threshold !== undefined ? { threshold: input.threshold } : {}),
        ...(input.chatKeyword !== undefined ? { chatKeyword: input.chatKeyword } : {}),
        ...(input.paramsOverrideJson !== undefined
          ? { paramsOverrideJson: input.paramsOverrideJson }
          : {}),
        ...(input.cooldownMs !== undefined ? { cooldownMs: input.cooldownMs } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
        ...(input.streakMode !== undefined ? { streakMode: input.streakMode } : {}),
      },
      include: { gameAction: true },
    });

    res.json({ mapping });
  }),
);

gamesRouter.delete(
  '/:gameId/mappings/:mappingId',
  requireGameAccess,
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');
    const mappingId = requireRouteParam(req.params['mappingId'], 'mappingId');

    const existing = await prisma.eventMapping.findFirst({
      where: { id: mappingId, gameId, userId: user.id },
    });
    if (!existing) {
      throw new AppError(404, 'Regla de evento no encontrada en tu cuenta.', 'MAPPING_NOT_FOUND');
    }

    await prisma.eventMapping.delete({ where: { id: mappingId } });
    res.status(204).send();
  }),
);
