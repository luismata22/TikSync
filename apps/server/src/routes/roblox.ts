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
import { subscriptionService } from '../services/subscriptionService.js';
import { AppError, asyncHandler } from '../utils/errors.js';

export const robloxRouter = Router();

const UNAUTHORIZED_SUBSCRIPTION_MESSAGE =
  'Sin suscripción activa para este juego. Activa un plan en apptiksync.com';

interface RobloxLocals {
  robloxGame: Game;
}

const PollQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  players: z.string().optional().default(''),
  gameId: z.string().optional().default(''),
});

const ConfigQuerySchema = z.object({
  players: z.string().optional().default(''),
  robloxUsername: z.string().optional().default(''),
  gameId: z.string().optional().default(''),
});

/**
 * Normaliza un nombre de usuario de Roblox eliminando espacios y pasando a minúsculas
 * para comparaciones estrictas insensibles a mayúsculas/minúsculas y espacios accidentales.
 */
function normalizeRobloxUsername(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toLowerCase();
}

/**
 * Parsea la lista de nombres de usuario de Roblox enviados como `?players=user1,user2,...`
 */
function parsePlayersQuery(raw: string, extraUsername = ''): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const parts = raw.split(',');
  if (extraUsername.trim().length > 0) {
    parts.push(extraUsername);
  }

  for (const part of parts) {
    const clean = part.trim();
    if (!clean) continue;
    const key = normalizeRobloxUsername(clean);
    if (!key) continue;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }

  return result;
}

function assertMatchingGameId(requestedGameId: string, authenticatedGame: Game): void {
  const cleanGameId = requestedGameId.trim();
  if (cleanGameId.length > 0 && cleanGameId !== authenticatedGame.id) {
    throw new AppError(
      403,
      'El GAME_ID proporcionado no coincide con el juego autenticado por x-game-api-key.',
      'GAME_ID_MISMATCH',
    );
  }
}

function buildUnauthorizedStreamerConfig(robloxUsername: string): RobloxStreamerConfigItem {
  return {
    userId: null,
    robloxUsername,
    tiktokUsername: null,
    hasActiveSubscription: false,
    isAuthorized: false,
    message: UNAUTHORIZED_SUBSCRIPTION_MESSAGE,
    sabotageColumnTitle: 'SABOTAJES',
    helpColumnTitle: 'AYUDAS',
    mappings: [],
    rules: [],
  };
}

/**
 * Filtra una lista de jugadores conectados en Roblox devolviendo únicamente aquellos
 * que pertenecen a un `User` activo con rol `ADMIN` o con una `UserSubscription`
 * vigente (`ACTIVE` y `expiresAt > now` o sin vencimiento) que incluya `gameId`.
 */
async function filterAuthorizedRobloxPlayers(gameId: string, players: string[]): Promise<string[]> {
  if (players.length === 0) {
    return [];
  }

  const requestedNormalized = new Set(players.map(normalizeRobloxUsername));
  const activeUsers = await prisma.user.findMany({
    where: {
      isActive: true,
      robloxUsername: { not: null },
    },
    select: {
      id: true,
      role: true,
      robloxUsername: true,
    },
  });

  const candidatesByNorm = new Map<string, Array<{ id: string; role: 'ADMIN' | 'STREAMER' }>>();
  for (const user of activeUsers) {
    if (!user.robloxUsername) continue;
    const norm = normalizeRobloxUsername(user.robloxUsername);
    if (!requestedNormalized.has(norm)) continue;
    const list = candidatesByNorm.get(norm) ?? [];
    list.push({ id: user.id, role: user.role });
    candidatesByNorm.set(norm, list);
  }

  const authorizedNorms = new Set<string>();
  for (const [norm, candidates] of candidatesByNorm.entries()) {
    candidates.sort((a, b) => (a.role === 'ADMIN' ? -1 : b.role === 'ADMIN' ? 1 : 0));
    for (const candidate of candidates) {
      const hasAccess = await subscriptionService.userHasGameAccess(candidate, gameId);
      if (hasAccess) {
        authorizedNorms.add(norm);
        break;
      }
    }
  }

  return players.filter((player) => authorizedNorms.has(normalizeRobloxUsername(player)));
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
    const { limit, players: rawPlayers, gameId: rawGameId } = PollQuerySchema.parse(req.query);
    assertMatchingGameId(rawGameId, game);
    const players = parsePlayersQuery(rawPlayers);

    // Control estricto de suscripción: solo despachar eventos a jugadores con acceso activo a este juego
    const authorizedPlayers =
      players.length > 0 ? await filterAuthorizedRobloxPlayers(game.id, players) : [];

    if (players.length > 0 && authorizedPlayers.length === 0) {
      const emptyResponse: RobloxPollResponse = {
        gameId: game.id,
        serverTime: new Date().toISOString(),
        players,
        events: [],
        remainingInQueue: eventQueueService.getSize(game.id),
      };
      res.json(emptyResponse);
      return;
    }

    const { events, remainingInQueue, affectedUserIds } = eventQueueService.dequeueBatchForPlayers(
      game.id,
      players.length > 0 ? authorizedPlayers : players,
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
      players: players.length > 0 ? authorizedPlayers : players,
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
 * GET /api/roblox/config?players=user1,user2,...&gameId=...
 * Sincronización de configuración por lote con validación estricta de suscripción activa:
 * - Valida si existe un `User` activo con ese `robloxUsername` (insensible a mayúsculas/espacios)
 *   que posea rol `ADMIN` o una `UserSubscription` en estado `ACTIVE` (y vigente `expiresAt > now`
 *   o sin vencimiento) que incluya `game.id`.
 * - Si NO está autorizado, devuelve `hasActiveSubscription: false`, `isAuthorized: false`,
 *   `mappings: []`, `rules: []` y mensaje claro invitando a activar un plan en apptiksync.com.
 * - Si está autorizado, devuelve títulos personalizados y reglas con `robloxAssetId` resuelto.
 */
robloxRouter.get(
  '/config',
  asyncHandler(async (req, res) => {
    const game = (res.locals as RobloxLocals).robloxGame;
    const {
      players: rawPlayers,
      robloxUsername: rawSingleUsername,
      gameId: rawGameId,
    } = ConfigQuerySchema.parse(req.query);
    assertMatchingGameId(rawGameId, game);
    const players = parsePlayersQuery(rawPlayers, rawSingleUsername);

    const [activeUsersWithRoblox, catalogWithAssets] = await Promise.all([
      prisma.user.findMany({
        where: {
          isActive: true,
          robloxUsername: { not: null },
        },
        select: {
          id: true,
          role: true,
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

    type ActiveRobloxUser = (typeof activeUsersWithRoblox)[number];

    const buildAuthorizedStreamerConfig = (user: ActiveRobloxUser): RobloxStreamerConfigItem => {
      const rbxName = user.robloxUsername?.trim() ?? '';
      const customConfig = user.gameConfigs[0];
      const userCountry = (user.countryCode ?? 'VE').trim().toUpperCase();

      const resolvedMappings = user.mappings.map((mapping) => {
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
      });

      return {
        userId: user.id,
        robloxUsername: rbxName,
        tiktokUsername: user.tiktokUsername,
        hasActiveSubscription: true,
        isAuthorized: true,
        message: null,
        sabotageColumnTitle: customConfig?.sabotageColumnTitle ?? 'SABOTAJES',
        helpColumnTitle: customConfig?.helpColumnTitle ?? 'AYUDAS',
        mappings: resolvedMappings,
        rules: resolvedMappings,
      };
    };

    const usersByNormalizedRoblox = new Map<string, ActiveRobloxUser[]>();
    for (const user of activeUsersWithRoblox) {
      const rbxName = user.robloxUsername?.trim();
      if (!rbxName) continue;
      const norm = normalizeRobloxUsername(rbxName);
      if (!norm) continue;
      const list = usersByNormalizedRoblox.get(norm) ?? [];
      list.push(user);
      usersByNormalizedRoblox.set(norm, list);
    }

    const resolveAuthorizedCandidate = async (
      candidates: ActiveRobloxUser[] | undefined,
    ): Promise<ActiveRobloxUser | null> => {
      if (!candidates || candidates.length === 0) {
        return null;
      }
      const ordered = [...candidates].sort((a, b) =>
        a.role === 'ADMIN' ? -1 : b.role === 'ADMIN' ? 1 : 0,
      );
      for (const candidate of ordered) {
        const hasAccess = await subscriptionService.userHasGameAccess(
          { id: candidate.id, role: candidate.role },
          game.id,
        );
        if (hasAccess) {
          return candidate;
        }
      }
      return null;
    };

    const streamers: Record<string, RobloxStreamerConfigItem> = {};

    if (players.length > 0) {
      // Responder explícitamente por cada jugador consultado (autorizado o sin suscripción)
      for (const player of players) {
        const norm = normalizeRobloxUsername(player);
        const authorizedUser = await resolveAuthorizedCandidate(usersByNormalizedRoblox.get(norm));

        if (authorizedUser) {
          streamers[player] = buildAuthorizedStreamerConfig(authorizedUser);
        } else {
          streamers[player] = buildUnauthorizedStreamerConfig(player);
        }
      }
    } else {
      // Consulta sin filtro `players`: devolver únicamente usuarios autorizados y marcar no autorizados sin reglas
      for (const [norm, candidates] of usersByNormalizedRoblox.entries()) {
        const authorizedUser = await resolveAuthorizedCandidate(candidates);
        if (authorizedUser) {
          const rbxName = authorizedUser.robloxUsername?.trim() ?? norm;
          streamers[rbxName] = buildAuthorizedStreamerConfig(authorizedUser);
        } else if (candidates[0]?.robloxUsername) {
          const rbxName = candidates[0].robloxUsername.trim();
          streamers[rbxName] = buildUnauthorizedStreamerConfig(rbxName);
        }
      }
    }

    const singlePlayerKey = players.length === 1 ? players[0] : undefined;
    const singleStreamer = singlePlayerKey ? streamers[singlePlayerKey] : undefined;

    const response: RobloxConfigResponse = {
      gameId: game.id,
      gameName: game.name,
      serverTime: new Date().toISOString(),
      streamers,
      ...(singleStreamer
        ? {
            hasActiveSubscription: singleStreamer.hasActiveSubscription,
            isAuthorized: singleStreamer.isAuthorized,
            rules: singleStreamer.rules,
            message: singleStreamer.message,
          }
        : {}),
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
