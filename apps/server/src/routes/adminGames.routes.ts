import { randomUUID } from 'node:crypto';
import { Router, type Request } from 'express';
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

const MAX_COVER_IMAGE_BYTES = Math.floor(1.5 * 1024 * 1024); // 1.5 MB
const COVER_IMAGE_DATA_URL_REGEX =
  /^data:(image\/(?:webp|jpeg|jpg|png|gif|avif));base64,([A-Za-z0-9+/=\s]+)$/i;

/**
 * Selección explícita de campos de Game para mantener las respuestas de API ligeras
 * (excluye `coverImageData` y `coverImageMime`).
 */
const ADMIN_GAME_SELECT = {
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
  apiKey: true,
  isActive: true,
  deliveryMode: true,
  createdAt: true,
  updatedAt: true,
} as const;

function parseCoverImageData(dataUrl: string): { normalizedDataUrl: string; mime: string } {
  const trimmed = dataUrl.trim();
  const match = COVER_IMAGE_DATA_URL_REGEX.exec(trimmed);
  if (!match || !match[1] || !match[2]) {
    throw new AppError(
      400,
      'La imagen de portada debe ser un Data URL válido (WebP, JPEG, PNG, GIF o AVIF).',
      'INVALID_COVER_IMAGE',
    );
  }

  const rawMime = match[1].toLowerCase();
  const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const cleanBase64 = match[2].replace(/\s+/g, '');

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64)) {
    throw new AppError(
      400,
      'El contenido Base64 de la imagen de portada es inválido.',
      'INVALID_COVER_IMAGE',
    );
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) {
    throw new AppError(400, 'La imagen de portada está vacía.', 'INVALID_COVER_IMAGE');
  }
  if (buffer.length > MAX_COVER_IMAGE_BYTES) {
    throw new AppError(
      400,
      'La imagen de portada supera el límite máximo permitido de 1.5 MB.',
      'COVER_IMAGE_TOO_LARGE',
    );
  }

  return {
    mime,
    normalizedDataUrl: `data:${mime};base64,${cleanBase64}`,
  };
}

function resolvePublicApiUrl(req: Request): string {
  if (env.PUBLIC_API_URL.trim().length > 0) {
    return env.PUBLIC_API_URL.trim().replace(/\/+$/, '');
  }
  if (env.OAUTH_CALLBACK_BASE_URL.trim().length > 0) {
    return env.OAUTH_CALLBACK_BASE_URL.trim().replace(/\/+$/, '');
  }
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || req.get('host');
  if (host) {
    const proto = forwardedProto || req.protocol || 'http';
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return env.publicApiUrl;
}

function buildGameCoverUrl(req: Request, gameId: string): string {
  return `${resolvePublicApiUrl(req)}/api/games/${gameId}/cover?v=${Date.now()}`;
}

adminGamesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const games = await prisma.game.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        ...ADMIN_GAME_SELECT,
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
      select: {
        ...ADMIN_GAME_SELECT,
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
    const gameId = randomUUID();

    const parsedCover =
      typeof input.coverImageData === 'string' && input.coverImageData.length > 0
        ? parseCoverImageData(input.coverImageData)
        : null;

    const resolvedImageUrl = parsedCover
      ? buildGameCoverUrl(req, gameId)
      : (input.imageUrl ?? null);

    const platform = input.platform ?? (input.playUrl ? 'WEB' : 'ROBLOX');
    const isWeb = platform === 'WEB';

    const game = await prisma.game.create({
      data: {
        id: gameId,
        name: input.name,
        slug: input.slug,
        description: input.description ?? null,
        thumbnailUrl: input.thumbnailUrl ?? null,
        imageUrl: resolvedImageUrl,
        coverImageData: parsedCover?.normalizedDataUrl ?? null,
        coverImageMime: parsedCover?.mime ?? null,
        isBeta: input.isBeta,
        platform,
        robloxUniverseId: isWeb ? null : (input.robloxUniverseId ?? null),
        robloxPlaceId: isWeb ? null : (input.robloxPlaceId ?? null),
        robloxUrl: isWeb ? null : (input.robloxUrl ?? null),
        playUrl: isWeb ? (input.playUrl ?? null) : null,
        apiKey: generateGameApiKey(),
        isActive: input.isActive,
        deliveryMode: isWeb ? 'POLLING' : input.deliveryMode,
      },
      select: ADMIN_GAME_SELECT,
    });

    res.status(201).json({ game });
  }),
);

const updateGameHandler = asyncHandler(async (req, res) => {
  const gameId = requireRouteParam(req.params['gameId'], 'gameId');
  const input = UpdateGameSchema.parse(req.body);

  const existing = await prisma.game.findUnique({
    where: { id: gameId },
    select: { id: true, imageUrl: true, platform: true },
  });
  if (!existing) {
    throw new AppError(404, 'Juego no encontrado.', 'GAME_NOT_FOUND');
  }

  let coverUpdateData: {
    imageUrl?: string | null;
    coverImageData?: string | null;
    coverImageMime?: string | null;
  } = {};

  if (typeof input.coverImageData === 'string' && input.coverImageData.length > 0) {
    const parsedCover = parseCoverImageData(input.coverImageData);
    coverUpdateData = {
      coverImageData: parsedCover.normalizedDataUrl,
      coverImageMime: parsedCover.mime,
      imageUrl: buildGameCoverUrl(req, gameId),
    };
  } else if (input.coverImageData === null) {
    coverUpdateData = {
      coverImageData: null,
      coverImageMime: null,
      imageUrl: input.imageUrl !== undefined ? input.imageUrl : null,
    };
  } else if (input.imageUrl !== undefined) {
    const isReplacingStoredCover =
      input.imageUrl !== existing.imageUrl &&
      (!input.imageUrl || !input.imageUrl.includes(`/api/games/${gameId}/cover`));
    coverUpdateData = {
      imageUrl: input.imageUrl,
      ...(isReplacingStoredCover ? { coverImageData: null, coverImageMime: null } : {}),
    };
  }

  const nextPlatform = input.platform ?? existing.platform;
  const platformChanged = input.platform !== undefined && input.platform !== existing.platform;
  const isWeb = nextPlatform === 'WEB';

  const game = await prisma.game.update({
    where: { id: gameId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.thumbnailUrl !== undefined ? { thumbnailUrl: input.thumbnailUrl } : {}),
      ...coverUpdateData,
      ...(input.isBeta !== undefined ? { isBeta: input.isBeta } : {}),
      ...(input.platform !== undefined ? { platform: input.platform } : {}),
      ...(isWeb
        ? {
            ...(input.playUrl !== undefined ? { playUrl: input.playUrl } : {}),
            ...(platformChanged || input.platform === 'WEB'
              ? {
                  robloxUniverseId: null,
                  robloxPlaceId: null,
                  robloxUrl: null,
                  deliveryMode: 'POLLING' as const,
                }
              : {}),
          }
        : {
            ...(input.robloxUniverseId !== undefined
              ? { robloxUniverseId: input.robloxUniverseId }
              : {}),
            ...(input.robloxPlaceId !== undefined ? { robloxPlaceId: input.robloxPlaceId } : {}),
            ...(input.robloxUrl !== undefined ? { robloxUrl: input.robloxUrl } : {}),
            ...(input.deliveryMode !== undefined ? { deliveryMode: input.deliveryMode } : {}),
            ...(platformChanged || input.platform === 'ROBLOX' ? { playUrl: null } : {}),
          }),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    select: ADMIN_GAME_SELECT,
  });

  res.json({ game });
});

adminGamesRouter.put('/:gameId', updateGameHandler);
adminGamesRouter.patch('/:gameId', updateGameHandler);

adminGamesRouter.delete(
  '/:gameId',
  asyncHandler(async (req, res) => {
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');

    const existing = await prisma.game.findUnique({
      where: { id: gameId },
      select: { id: true },
    });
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

    const existing = await prisma.game.findUnique({
      where: { id: gameId },
      select: { id: true },
    });
    if (!existing) {
      throw new AppError(404, 'Juego no encontrado.', 'GAME_NOT_FOUND');
    }

    const game = await prisma.game.update({
      where: { id: gameId },
      data: { apiKey: generateGameApiKey() },
      select: ADMIN_GAME_SELECT,
    });

    res.json({ game });
  }),
);

adminGamesRouter.get(
  '/:gameId/roblox-snippet',
  asyncHandler(async (req, res) => {
    const gameId = requireRouteParam(req.params['gameId'], 'gameId');

    const game = await prisma.game.findUnique({
      where: { id: gameId },
      select: {
        id: true,
        name: true,
        slug: true,
        apiKey: true,
        deliveryMode: true,
      },
    });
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
      select: {
        ...ADMIN_GAME_SELECT,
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
        platform: game.platform,
        robloxUniverseId: game.robloxUniverseId,
        robloxPlaceId: game.robloxPlaceId,
        robloxUrl: game.robloxUrl,
        playUrl: game.playUrl,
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
          platform: payload.game.platform ?? (payload.game.playUrl ? 'WEB' : 'ROBLOX'),
          robloxUniverseId:
            (payload.game.platform ?? (payload.game.playUrl ? 'WEB' : 'ROBLOX')) === 'WEB'
              ? null
              : (payload.game.robloxUniverseId ?? null),
          robloxPlaceId:
            (payload.game.platform ?? (payload.game.playUrl ? 'WEB' : 'ROBLOX')) === 'WEB'
              ? null
              : (payload.game.robloxPlaceId ?? null),
          robloxUrl:
            (payload.game.platform ?? (payload.game.playUrl ? 'WEB' : 'ROBLOX')) === 'WEB'
              ? null
              : (payload.game.robloxUrl ?? null),
          playUrl:
            (payload.game.platform ?? (payload.game.playUrl ? 'WEB' : 'ROBLOX')) === 'WEB'
              ? (payload.game.playUrl ?? null)
              : null,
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
        select: {
          ...ADMIN_GAME_SELECT,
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
