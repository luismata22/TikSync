import type { Game } from '@prisma/client';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  mergeActionParams,
  RobloxAckPayloadSchema,
  type RobloxConfigResponse,
  type RobloxPollResponse,
  type RobloxStreamerConfigItem,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { eventQueueService } from '../services/eventQueue.js';
import { sessionStateService } from '../services/sessionState.js';
import { AppError, asyncHandler } from '../utils/errors.js';

export const robloxRouter = Router();

interface RobloxLocals {
  robloxGame: Game;
}

const PollQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  players: z.string().optional().default(''),
});

const ConfigQuerySchema = z.object({
  players: z.string().optional().default(''),
});

/**
 * Parsea la lista de nombres de usuario de Roblox enviados como `?players=user1,user2,...`
 */
function parsePlayersQuery(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const part of raw.split(',')) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }

  return result;
}

/**
 * Middleware de autenticación para peticiones provenientes de servidores de Roblox.
 * Valida el header `x-game-api-key` contra `Game.apiKey`.
 */
const authenticateRobloxGame = asyncHandler(
  async (req: Request, res: Response, next: NextFunction) => {
    const rawKey = req.header('x-game-api-key');
    const apiKey = rawKey?.trim();

    if (!apiKey) {
      throw new AppError(
        401,
        'Falta el header de autenticación x-game-api-key.',
        'MISSING_GAME_API_KEY',
      );
    }

    const game = await prisma.game.findUnique({ where: { apiKey } });
    if (!game) {
      throw new AppError(401, 'API key de juego inválida.', 'INVALID_GAME_API_KEY');
    }

    if (!game.isActive) {
      throw new AppError(403, 'El juego está deshabilitado en TikSync.', 'GAME_DISABLED');
    }

    (res.locals as RobloxLocals).robloxGame = game;
    next();
  },
);

robloxRouter.use(authenticateRobloxGame);

/**
 * GET /api/roblox/poll?players=user1,user2,...&limit=30
 * Polling por Lote optimizado para el límite de HttpService (500 req/min):
 * Recibe en una sola petición todos los jugadores conectados en el servidor de Roblox
 * y devuelve únicamente los eventos pendientes dirigidos a esos jugadores, marcándolos como SENT.
 */
robloxRouter.get(
  '/poll',
  asyncHandler(async (req, res) => {
    const game = (res.locals as RobloxLocals).robloxGame;
    const { limit, players: rawPlayers } = PollQuerySchema.parse(req.query);
    const players = parsePlayersQuery(rawPlayers);

    const { events, remainingInQueue, affectedUserIds } = eventQueueService.dequeueBatchForPlayers(
      game.id,
      players,
      limit,
    );

    if (events.length > 0) {
      const ids = events.map((ev) => ev.eventId);
      await prisma.eventLog.updateMany({
        where: { id: { in: ids } },
        data: { status: 'SENT' },
      });

      for (const userId of affectedUserIds) {
        sessionStateService.notifyQueueChanged(userId, game.id);
      }
    }

    const response: RobloxPollResponse = {
      gameId: game.id,
      serverTime: new Date().toISOString(),
      players,
      events,
      remainingInQueue,
    };

    res.json(response);
  }),
);

/**
 * GET /api/roblox/config?players=user1,user2,...
 * Sincronización de configuración por lote:
 * Devuelve los títulos personalizados (`sabotageColumnTitle`, `helpColumnTitle`) y las reglas
 * de regalos/acciones activas de cada streamer conectado en el servidor de Roblox.
 */
robloxRouter.get(
  '/config',
  asyncHandler(async (req, res) => {
    const game = (res.locals as RobloxLocals).robloxGame;
    const { players: rawPlayers } = ConfigQuerySchema.parse(req.query);
    const players = parsePlayersQuery(rawPlayers);

    const requestedByLower = new Map<string, string>();
    for (const player of players) {
      requestedByLower.set(player.toLowerCase(), player);
    }

    const activeUsersWithRoblox = await prisma.user.findMany({
      where: {
        isActive: true,
        robloxUsername: { not: null },
      },
      select: {
        id: true,
        robloxUsername: true,
        tiktokUsername: true,
        gameConfigs: {
          where: { gameId: game.id },
          take: 1,
        },
        mappings: {
          where: {
            gameId: game.id,
            isEnabled: true,
          },
          include: {
            gameAction: true,
          },
          orderBy: [{ priority: 'desc' }, { giftCoinValue: 'asc' }],
        },
      },
    });

    const streamers: Record<string, RobloxStreamerConfigItem> = {};

    for (const user of activeUsersWithRoblox) {
      const rbxName = user.robloxUsername?.trim();
      if (!rbxName) continue;

      const lower = rbxName.toLowerCase();
      // Si el servidor envió `players`, filtrar solo por los jugadores conectados
      if (requestedByLower.size > 0 && !requestedByLower.has(lower)) {
        continue;
      }

      const keyName = requestedByLower.get(lower) ?? rbxName;
      const customConfig = user.gameConfigs[0];

      streamers[keyName] = {
        userId: user.id,
        robloxUsername: rbxName,
        tiktokUsername: user.tiktokUsername,
        sabotageColumnTitle: customConfig?.sabotageColumnTitle ?? 'SABOTAJES',
        helpColumnTitle: customConfig?.helpColumnTitle ?? 'AYUDAS',
        mappings: user.mappings.map((mapping) => ({
          id: mapping.id,
          eventType: mapping.eventType,
          tiktokGiftId: mapping.tiktokGiftId,
          tiktokGiftName: mapping.tiktokGiftName,
          giftCoinValue: mapping.giftCoinValue,
          giftImageUrl: mapping.giftImageUrl,
          threshold: mapping.threshold,
          chatKeyword: mapping.chatKeyword,
          actionKey: mapping.gameAction.actionKey,
          actionDisplayName: mapping.gameAction.displayName,
          category: mapping.gameAction.category,
          params: mergeActionParams(
            mapping.gameAction.defaultParamsJson,
            mapping.paramsOverrideJson,
          ),
        })),
      };
    }

    const response: RobloxConfigResponse = {
      gameId: game.id,
      gameName: game.name,
      serverTime: new Date().toISOString(),
      streamers,
    };

    res.json(response);
  }),
);

/**
 * POST /api/roblox/ack
 * Permite al servidor de Roblox confirmar si un evento se ejecutó correctamente o falló.
 */
robloxRouter.post(
  '/ack',
  asyncHandler(async (req, res) => {
    const game = (res.locals as RobloxLocals).robloxGame;
    const payload = RobloxAckPayloadSchema.parse(req.body);

    const existingLog = await prisma.eventLog.findFirst({
      where: {
        id: payload.eventId,
        gameId: game.id,
      },
    });

    if (!existingLog) {
      throw new AppError(
        404,
        'No se encontró el evento indicado para este juego.',
        'EVENT_LOG_NOT_FOUND',
      );
    }

    await prisma.eventLog.update({
      where: { id: payload.eventId },
      data: {
        status: payload.status,
      },
    });

    res.json({
      ok: true,
      eventId: payload.eventId,
      status: payload.status,
    });
  }),
);
