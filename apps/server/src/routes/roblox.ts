import type { Game } from '@prisma/client';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  mergeActionParams,
  resolveDefaultRobloxAssetId,
  RobloxAckPayloadSchema,
  type ActionParams,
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
 * Determina el tipo normalizado de acción ('SABOTAGE' | 'HELP') a partir de la categoría y clave.
 */
function resolveActionType(category: string, actionKey: string): 'SABOTAGE' | 'HELP' {
  const catLower = category.toLowerCase();
  if (catLower.includes('sabot')) {
    return 'SABOTAGE';
  }
  const sabotageKeys = new Set([
    // Catálogo oficial de 8 Sabotajes (Obby Caótico TikTok)
    'SUKUNA_SLASH',
    'FRIEZA_DEATH_BEAM',
    'MAJIN_EXPLOSION',
    'MADARA_METEOR',
    'DEIDARA_BOMBS',
    'DOUMA_ICE_FLOOR',
    'AKAZA_GRAVITY',
    'DEMON_CURSE_SIZE',
    // Claves legacy retrocompatibles
    'SPAWN_TNT',
    'METEOR_SHOWER',
    'LOW_GRAVITY',
    'HIGH_GRAVITY',
    'GIANT_OR_TINY',
    'SLIPPERY_FLOOR',
    'PUSH_BACK',
    'PUSH_PLAYER',
    'SPAWN_BOULDER',
  ]);
  return sabotageKeys.has(actionKey) ? 'SABOTAGE' : 'HELP';
}

/**
 * Construye una etiqueta corta y llamativa con el efecto/valor de la acción para el overlay de Roblox.
 */
function buildActionShortDetail(
  actionKey: string,
  displayName: string,
  params: ActionParams,
): string {
  const readNum = (key: string): number | null => {
    const raw = params[key];
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  };
  const readStr = (key: string): string => {
    const raw = params[key];
    return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  };

  switch (actionKey) {
    // --- 8 SABOTAJES OFICIALES ---
    case 'SUKUNA_SLASH': {
      const rollback = readNum('rollbackStages') ?? 0;
      return rollback >= 1 ? `Sukuna Corte (-${Math.floor(rollback)})` : 'Corte Sukuna';
    }
    case 'FRIEZA_DEATH_BEAM': {
      const rollback = readNum('rollbackStages') ?? 0;
      return rollback >= 1 ? `Rayo Frieza (-${Math.floor(rollback)})` : 'Rayo Frieza';
    }
    case 'MAJIN_EXPLOSION':
      return 'Onda Majin Buu';
    case 'MADARA_METEOR':
    case 'METEOR_SHOWER': {
      const count = readNum('meteorCount') ?? 7;
      return `Meteoros x${Math.max(1, Math.floor(count))}`;
    }
    case 'DEIDARA_BOMBS':
    case 'SPAWN_TNT': {
      const amount = readNum('amount') ?? 3;
      return `Bombas x${Math.max(1, Math.floor(amount))}`;
    }
    case 'DOUMA_ICE_FLOOR':
    case 'SLIPPERY_FLOOR': {
      const dur = readNum('duration') ?? 10;
      return `Hielo ${Math.floor(dur)}s`;
    }
    case 'AKAZA_GRAVITY':
    case 'LOW_GRAVITY':
    case 'HIGH_GRAVITY': {
      const mode = readStr('mode');
      const dur = readNum('duration') ?? 10;
      const label = actionKey === 'HIGH_GRAVITY' || mode === 'high' ? 'Grav. Pesada' : 'Grav. Lunar';
      return `${label} ${Math.floor(dur)}s`;
    }
    case 'DEMON_CURSE_SIZE':
    case 'GIANT_OR_TINY': {
      const mode = readStr('mode');
      if (mode === 'giant') return 'Gigante';
      if (mode === 'tiny') return 'Miniatura';
      return 'Gigante / Mini';
    }
    case 'PUSH_BACK':
    case 'PUSH_PLAYER': {
      const char = readStr('character');
      const rollback = readNum('rollbackStages') ?? 0;
      const name = char === 'goku' ? 'Kamehameha' : char === 'naruto' ? 'Rasengan' : 'Empujón Anime';
      return rollback >= 1 ? `${name} (-${Math.floor(rollback)})` : name;
    }

    // --- 8 AYUDAS OFICIALES ---
    case 'GOKU_KAMEHAMEHA_BRIDGE':
    case 'SPAWN_BRIDGE': {
      const dur = readNum('duration') ?? 14;
      return `Puente Goku ${Math.floor(dur)}s`;
    }
    case 'SUPER_SAIYAN_BOOST':
    case 'SUPER_SPEED': {
      const dur = readNum('duration') ?? 12;
      return `Super Saiyajin ${Math.floor(dur)}s`;
    }
    case 'RENGOKU_FLAME_DASH': {
      const dur = readNum('duration') ?? 10;
      return `Llama Rengoku ${Math.floor(dur)}s`;
    }
    case 'GOJO_INFINITY_SHIELD':
    case 'GIVE_SHIELD': {
      const charges = readNum('charges') ?? 2;
      return `Infinito Gojo x${Math.max(1, Math.floor(charges))}`;
    }
    case 'SHINOBU_HEAL_CHECKPOINT':
    case 'HEAL_AND_CHECKPOINT':
      return 'Curar + Save';
    case 'NARUTO_CLONE_RESCUE':
    case 'SPAWN_PET_HELPER':
      return 'Rescate Naruto';
    case 'GYOMEI_STONE_GUARD': {
      const dur = readNum('duration') ?? 14;
      return `Roca Gyomei ${Math.floor(dur)}s`;
    }
    case 'NIMBUS_SKIP_CHECKPOINT':
    case 'SKIP_STAGE': {
      const stages = Math.max(1, Math.floor(readNum('stages') ?? 1));
      return `+${stages} Checkpoint`;
    }
    default:
      return displayName.length > 22 ? `${displayName.slice(0, 21)}…` : displayName;
  }
}

/**
 * GET /api/roblox/config?players=user1,user2,...
 * Sincronización de configuración por lote:
 * Devuelve los títulos personalizados (`sabotageColumnTitle`, `helpColumnTitle`) y las reglas
 * de regalos/acciones activas de cada streamer conectado en el servidor de Roblox,
 * asignando automáticamente el `robloxAssetId` gráfico por debajo desde `GiftCatalog` o
 * el diccionario interno sin exigir IDs al streamer.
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

    const [activeUsersWithRoblox, catalogWithAssets] = await Promise.all([
      prisma.user.findMany({
        where: {
          isActive: true,
          robloxUsername: { not: null },
        },
        select: {
          id: true,
          robloxUsername: true,
          tiktokUsername: true,
          countryCode: true,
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
      }),
      prisma.giftCatalog.findMany({
        where: {
          robloxAssetId: { not: null },
        },
        select: {
          giftId: true,
          name: true,
          countryCode: true,
          robloxAssetId: true,
        },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    // Índices rápidos del catálogo en BD para respetar ediciones del Admin en robloxAssetId
    const assetByCountryAndGiftId = new Map<string, string>();
    const assetByGiftId = new Map<number, string>();
    const assetByLowerName = new Map<string, string>();

    for (const item of catalogWithAssets) {
      if (!item.robloxAssetId) continue;
      const countryKey = `${item.countryCode.toUpperCase()}:${item.giftId}`;
      if (!assetByCountryAndGiftId.has(countryKey)) {
        assetByCountryAndGiftId.set(countryKey, item.robloxAssetId);
      }
      if (!assetByGiftId.has(item.giftId)) {
        assetByGiftId.set(item.giftId, item.robloxAssetId);
      }
      const lowerName = item.name.trim().toLowerCase();
      if (lowerName && !assetByLowerName.has(lowerName)) {
        assetByLowerName.set(lowerName, item.robloxAssetId);
      }
    }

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
      const userCountry = (user.countryCode ?? 'VE').trim().toUpperCase();

      streamers[keyName] = {
        userId: user.id,
        robloxUsername: rbxName,
        tiktokUsername: user.tiktokUsername,
        sabotageColumnTitle: customConfig?.sabotageColumnTitle ?? 'SABOTAJES',
        helpColumnTitle: customConfig?.helpColumnTitle ?? 'AYUDAS',
        mappings: user.mappings.map((mapping) => {
          const mergedParams = mergeActionParams(
            mapping.gameAction.defaultParamsJson,
            mapping.paramsOverrideJson,
          );
          const actionType = resolveActionType(
            mapping.gameAction.category,
            mapping.gameAction.actionKey,
          );
          const actionShortDetail = buildActionShortDetail(
            mapping.gameAction.actionKey,
            mapping.gameAction.displayName,
            mergedParams,
          );

          // Resolución automática de robloxAssetId (sin requerir intervención del streamer):
          // 1) Catálogo del país / global editado por Admin en GiftCatalog
          // 2) robloxAssetId guardado en EventMapping
          // 3) Diccionario interno de regalos TikTok -> rbxassetid://...
          let resolvedRobloxAssetId: string | null = null;
          if (mapping.eventType === 'GIFT') {
            const byCountry =
              mapping.tiktokGiftId !== null
                ? assetByCountryAndGiftId.get(`${userCountry}:${mapping.tiktokGiftId}`)
                : undefined;
            const byId =
              mapping.tiktokGiftId !== null ? assetByGiftId.get(mapping.tiktokGiftId) : undefined;
            const byName = mapping.tiktokGiftName
              ? assetByLowerName.get(mapping.tiktokGiftName.trim().toLowerCase())
              : undefined;

            resolvedRobloxAssetId =
              byCountry ??
              byId ??
              byName ??
              mapping.robloxAssetId ??
              resolveDefaultRobloxAssetId(mapping.tiktokGiftId, mapping.tiktokGiftName);
          }

          return {
            id: mapping.id,
            eventType: mapping.eventType,
            tiktokGiftId: mapping.tiktokGiftId,
            tiktokGiftName: mapping.tiktokGiftName,
            giftName: mapping.tiktokGiftName,
            giftCoinValue: mapping.giftCoinValue,
            giftImageUrl: mapping.giftImageUrl,
            robloxAssetId: resolvedRobloxAssetId,
            threshold: mapping.threshold,
            chatKeyword: mapping.chatKeyword,
            actionKey: mapping.gameAction.actionKey,
            actionDisplayName: mapping.gameAction.displayName,
            actionType,
            actionShortDetail,
            category: mapping.gameAction.category,
            params: mergedParams,
          };
        }),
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
