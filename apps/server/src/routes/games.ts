import { Router } from 'express';
import {
  CreateEventMappingSchema,
  UpdateEventMappingSchema,
  UpdateStreamerGameConfigSchema,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { getAuthUser, requireAuth } from '../middleware/auth.js';
import { requireGameAccess } from '../middlewares/gameAccess.middleware.js';
import { realtimeHub } from '../realtime/socket.js';
import { evaluatePlanDiscount } from '../services/discountService.js';
import { eventQueueService } from '../services/eventQueue.js';
import { subscriptionService } from '../services/subscriptionService.js';
import {
  getDefaultColumnTitlesForGame,
  webGameBridgeService,
} from '../services/webGameBridge.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

export const gamesRouter = Router();

const DATA_URL_EXTRACT_REGEX = /^data:([^;]+);base64,(.+)$/i;

/**
 * GET /api/games/:id/cover
 * Endpoint público con caché HTTP que sirve la imagen de portada almacenada en la base de datos.
 */
gamesRouter.get(
  '/:id/cover',
  asyncHandler(async (req, res) => {
    const id = requireRouteParam(req.params['id'], 'id');

    const game = await prisma.game.findUnique({
      where: { id },
      select: {
        coverImageData: true,
        coverImageMime: true,
      },
    });

    if (!game?.coverImageData) {
      res.status(404).json({
        error: 'Portada no encontrada para este juego.',
        code: 'GAME_COVER_NOT_FOUND',
      });
      return;
    }

    const raw = game.coverImageData.trim();
    const match = DATA_URL_EXTRACT_REGEX.exec(raw);
    const extractedMime = match?.[1]?.toLowerCase() ?? null;
    const base64Payload = (match?.[2] ?? raw).replace(/\s+/g, '');
    const buffer = Buffer.from(base64Payload, 'base64');

    if (buffer.length === 0) {
      res.status(404).json({
        error: 'Portada no disponible para este juego.',
        code: 'GAME_COVER_NOT_FOUND',
      });
      return;
    }

    const contentType = game.coverImageMime || extractedMime || 'image/webp';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  }),
);

// Todas las rutas restantes de juegos del Streamer requieren autenticación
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
        platform: true,
        robloxUniverseId: true,
        robloxPlaceId: true,
        robloxUrl: true,
        playUrl: true,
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
            discountCondition: true,
            discountStartDate: true,
            discountEndDate: true,
          },
          orderBy: { price: 'asc' },
        },
      },
    });

    const [userMappingCounts, unlockedGameIds, priorSubCount] = await Promise.all([
      prisma.eventMapping.groupBy({
        by: ['gameId'],
        where: { userId: user.id },
        _count: { _all: true },
      }),
      user.role === 'ADMIN'
        ? Promise.resolve(new Set<string>(games.map((g) => g.id)))
        : subscriptionService.getUserUnlockedGameIds(user.id),
      prisma.userSubscription.count({
        where: {
          userId: user.id,
          status: { in: ['ACTIVE', 'EXPIRED'] },
        },
      }),
    ]);
    const hasPriorActiveOrPaidSub = priorSubCount > 0;
    const now = new Date();
    const mappingCountByGame = new Map<string, number>(
      userMappingCounts.map((row) => [row.gameId, row._count._all]),
    );

    const enrichedGames = await Promise.all(
      games.map(async ({ subscriptionPlans, ...game }) => {
        const hasAccess = user.role === 'ADMIN' || unlockedGameIds.has(game.id);
        const includedInPlans = await Promise.all(
          subscriptionPlans.map(async (plan) => {
            const discountEval = await evaluatePlanDiscount(user.id, plan, {
              now,
              hasPriorActiveOrPaidSub,
            });
            return {
              id: plan.id,
              name: plan.name,
              price: plan.price,
              discountPercent: discountEval.effectiveDiscountPercent,
              finalPrice: discountEval.effectivePrice,
            };
          }),
        );
        return {
          ...game,
          robloxUrl: hasAccess && game.platform === 'ROBLOX' ? game.robloxUrl : null,
          playUrl: hasAccess && game.platform === 'WEB' ? game.playUrl : null,
          isWebGame: game.platform === 'WEB',
          queueSize: eventQueueService.getSizeForUser(user.id, game.id),
          hasAccess,
          includedInPlans,
          _count: {
            actions: game._count.actions,
            mappings: mappingCountByGame.get(game.id) ?? 0,
          },
        };
      }),
    );

    res.json({
      games: enrichedGames,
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
        platform: true,
        robloxUniverseId: true,
        robloxPlaceId: true,
        robloxUrl: true,
        playUrl: true,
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

    const defaultTitles = getDefaultColumnTitlesForGame(game.slug);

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
          sabotageColumnTitle: defaultTitles.sabotageColumnTitle,
          helpColumnTitle: defaultTitles.helpColumnTitle,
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
 * GET /api/games/:gameId/config
 * Devuelve la configuración sincronizada de un juego (por `gameId` UUID o `gameSlug`)
 * incluyendo explícitamente `helpColumnTitle`, `sabotageColumnTitle` y reglas activas del streamer.
 */
gamesRouter.get(
  '/:gameId/config',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const gameIdentifier = requireRouteParam(req.params['gameId'], 'gameId');

    const result = await webGameBridgeService.buildConfigPayloadByIdentifier(
      gameIdentifier,
      user.id,
    );

    if (!result.authorized) {
      const status =
        result.unauthorized.code === 'GAME_NOT_FOUND' ||
        result.unauthorized.code === 'USER_NOT_FOUND'
          ? 404
          : 403;
      throw new AppError(status, result.unauthorized.message, result.unauthorized.code);
    }

    res.json({
      ...result.config,
      config: {
        sabotageColumnTitle: result.config.sabotageColumnTitle,
        helpColumnTitle: result.config.helpColumnTitle,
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
          gameId: game.id,
        },
      },
      update: {
        sabotageColumnTitle: input.sabotageColumnTitle,
        helpColumnTitle: input.helpColumnTitle,
      },
      create: {
        userId: user.id,
        gameId: game.id,
        sabotageColumnTitle: input.sabotageColumnTitle,
        helpColumnTitle: input.helpColumnTitle,
      },
    });

    await realtimeHub.emitWebGameConfig(user.id, game.id);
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
    let resolvedGiftName = input.tiktokGiftName ?? null;
    let resolvedGiftCoins = input.giftCoinValue ?? null;
    let resolvedGiftImage = input.giftImageUrl ?? null;

    if (input.eventType === 'GIFT' && input.tiktokGiftId) {
      const catalogMatch = await prisma.giftCatalog.findFirst({
        where: { giftId: input.tiktokGiftId },
        orderBy: [{ robloxAssetId: 'desc' }, { updatedAt: 'desc' }],
        select: {
          name: true,
          diamondCount: true,
          imageUrl: true,
          robloxAssetId: true,
        },
      });
      if (catalogMatch) {
        resolvedGiftName = catalogMatch.name;
        resolvedGiftCoins = catalogMatch.diamondCount;
        resolvedGiftImage = catalogMatch.imageUrl ?? resolvedGiftImage;
        autoRobloxAssetId = catalogMatch.robloxAssetId ?? null;
      }
    }

    const normalizedOverride =
      input.paramsOverrideJson && input.paramsOverrideJson.trim() !== '{}'
        ? input.paramsOverrideJson.trim()
        : null;

    const mapping = await prisma.eventMapping.create({
      data: {
        userId: user.id,
        gameId,
        gameActionId: input.gameActionId,
        eventType: input.eventType,
        tiktokGiftId: input.eventType === 'GIFT' ? (input.tiktokGiftId ?? null) : null,
        tiktokGiftName: input.eventType === 'GIFT' ? resolvedGiftName : null,
        giftCoinValue: input.eventType === 'GIFT' ? resolvedGiftCoins : null,
        giftImageUrl: input.eventType === 'GIFT' ? resolvedGiftImage : null,
        robloxAssetId: input.eventType === 'GIFT' ? autoRobloxAssetId : null,
        threshold: input.eventType === 'LIKE_THRESHOLD' ? (input.threshold ?? null) : null,
        chatKeyword: input.eventType === 'CHAT_COMMAND' ? (input.chatKeyword ?? null) : null,
        paramsOverrideJson: normalizedOverride,
        cooldownMs: input.cooldownMs,
        priority: input.priority,
        isEnabled: input.isEnabled,
        streakMode: input.streakMode,
      },
      include: { gameAction: true },
    });

    void realtimeHub.emitWebGameConfig(user.id, gameId);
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
    let resolvedRobloxAssetId: string | null | undefined = undefined;
    let resolvedGiftName: string | null | undefined = input.tiktokGiftName;
    let resolvedGiftCoins: number | null | undefined = input.giftCoinValue;
    let resolvedGiftImage: string | null | undefined = input.giftImageUrl;

    if (
      input.eventType !== undefined ||
      input.tiktokGiftId !== undefined ||
      input.tiktokGiftName !== undefined
    ) {
      if (nextEventType === 'GIFT') {
        const catalogMatch = nextGiftId
          ? await prisma.giftCatalog.findFirst({
              where: { giftId: nextGiftId },
              orderBy: [{ robloxAssetId: 'desc' }, { updatedAt: 'desc' }],
              select: {
                name: true,
                diamondCount: true,
                imageUrl: true,
                robloxAssetId: true,
              },
            })
          : null;
        if (catalogMatch) {
          resolvedGiftName = catalogMatch.name;
          resolvedGiftCoins = catalogMatch.diamondCount;
          resolvedGiftImage = catalogMatch.imageUrl ?? resolvedGiftImage ?? null;
          resolvedRobloxAssetId = catalogMatch.robloxAssetId ?? null;
        } else {
          resolvedRobloxAssetId = null;
        }
      } else {
        resolvedRobloxAssetId = null;
      }
    }

    const normalizedOverride =
      input.paramsOverrideJson === undefined
        ? undefined
        : input.paramsOverrideJson && input.paramsOverrideJson.trim() !== '{}'
          ? input.paramsOverrideJson.trim()
          : null;

    const mapping = await prisma.eventMapping.update({
      where: { id: mappingId },
      data: {
        ...(input.gameActionId !== undefined ? { gameActionId: input.gameActionId } : {}),
        ...(input.eventType !== undefined ? { eventType: input.eventType } : {}),
        ...(input.tiktokGiftId !== undefined ? { tiktokGiftId: input.tiktokGiftId } : {}),
        ...(resolvedGiftName !== undefined ? { tiktokGiftName: resolvedGiftName } : {}),
        ...(resolvedGiftCoins !== undefined ? { giftCoinValue: resolvedGiftCoins } : {}),
        ...(resolvedGiftImage !== undefined ? { giftImageUrl: resolvedGiftImage } : {}),
        ...(resolvedRobloxAssetId !== undefined ? { robloxAssetId: resolvedRobloxAssetId } : {}),
        ...(input.threshold !== undefined ? { threshold: input.threshold } : {}),
        ...(input.chatKeyword !== undefined ? { chatKeyword: input.chatKeyword } : {}),
        ...(normalizedOverride !== undefined ? { paramsOverrideJson: normalizedOverride } : {}),
        ...(input.cooldownMs !== undefined ? { cooldownMs: input.cooldownMs } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
        ...(input.streakMode !== undefined ? { streakMode: input.streakMode } : {}),
      },
      include: { gameAction: true },
    });

    void realtimeHub.emitWebGameConfig(user.id, gameId);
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
    void realtimeHub.emitWebGameConfig(user.id, gameId);
    res.status(204).send();
  }),
);
