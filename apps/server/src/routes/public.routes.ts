import { Router, type Request } from 'express';
import { calculateDiscountedPrice, type LandingSectionConfig, type LandingSectionDto } from '@tiksync/shared';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

export const publicRouter = Router();

const STATS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos

interface CachedPublicStats {
  totalUsers: number;
  totalEvents: number;
  activeGames: number;
  syncedGifts: number;
  cachedAt: string;
  expiresAt: number;
}

let statsCache: CachedPublicStats | null = null;

function resolvePublicApiOrigin(req: Request): string {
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
    return `${proto}://${host}`;
  }
  return '';
}

function resolvePublicGameImageUrl(
  req: Request,
  game: {
    id: string;
    imageUrl: string | null;
    thumbnailUrl: string | null;
    coverImageData: string | null;
  },
): string | null {
  if (game.imageUrl && game.imageUrl.trim().length > 0) {
    return game.imageUrl.trim();
  }
  if (game.coverImageData) {
    const origin = resolvePublicApiOrigin(req);
    return origin ? `${origin}/api/games/${game.id}/cover` : `/api/games/${game.id}/cover`;
  }
  if (game.thumbnailUrl && game.thumbnailUrl.trim().length > 0) {
    return game.thumbnailUrl.trim();
  }
  return null;
}

function serializeLandingSection(row: {
  id: string;
  key: string;
  type: LandingSectionDto['type'];
  order: number;
  isVisible: boolean;
  config: unknown;
  createdAt: Date;
  updatedAt: Date;
}): LandingSectionDto {
  const safeConfig =
    row.config && typeof row.config === 'object' && !Array.isArray(row.config)
      ? (row.config as LandingSectionConfig)
      : {};
  return {
    id: row.id,
    key: row.key,
    type: row.type,
    order: row.order,
    isVisible: row.isVisible,
    config: safeConfig,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * GET /api/public/landing
 * Devuelve las secciones visibles de la Landing Page ordenadas por `order` ascendente.
 */
publicRouter.get(
  '/landing',
  asyncHandler(async (_req, res) => {
    const rows = await prisma.landingSection.findMany({
      where: { isVisible: true },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    });

    res.json({
      sections: rows.map(serializeLandingSection),
    });
  }),
);

/**
 * GET /api/public/stats
 * Devuelve métricas reales cacheadas en memoria por 5 minutos para la Landing Page.
 */
publicRouter.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const now = Date.now();
    if (statsCache && statsCache.expiresAt > now) {
      res.json({
        totalUsers: statsCache.totalUsers,
        totalEvents: statsCache.totalEvents,
        activeGames: statsCache.activeGames,
        syncedGifts: statsCache.syncedGifts,
        cachedAt: statsCache.cachedAt,
      });
      return;
    }

    const [totalUsers, totalEvents, activeGames, syncedGifts] = await Promise.all([
      prisma.user.count(),
      prisma.eventLog.count(),
      prisma.game.count({ where: { isActive: true } }),
      prisma.giftCatalog.count(),
    ]);

    const cachedAt = new Date(now).toISOString();
    statsCache = {
      totalUsers,
      totalEvents,
      activeGames,
      syncedGifts,
      cachedAt,
      expiresAt: now + STATS_CACHE_TTL_MS,
    };

    res.json({
      totalUsers,
      totalEvents,
      activeGames,
      syncedGifts,
      cachedAt,
    });
  }),
);

/**
 * GET /api/public/games
 * Devuelve únicamente campos públicos de los juegos activos para la Landing y SEO.
 */
publicRouter.get(
  '/games',
  asyncHandler(async (req, res) => {
    const games = await prisma.game.findMany({
      where: { isActive: true },
      orderBy: [{ createdAt: 'desc' }, { name: 'asc' }],
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        platform: true,
        imageUrl: true,
        thumbnailUrl: true,
        coverImageData: true,
        isBeta: true,
      },
    });

    res.json({
      games: games.map((g) => ({
        id: g.id,
        slug: g.slug,
        name: g.name,
        description: g.description,
        platform: g.platform,
        imageUrl: resolvePublicGameImageUrl(req, g),
        isBeta: g.isBeta,
      })),
    });
  }),
);

/**
 * GET /api/public/games/:slug
 * Devuelve el detalle público de un juego activo y su catálogo de acciones principales.
 */
publicRouter.get(
  '/games/:slug',
  asyncHandler(async (req, res) => {
    const slug = requireRouteParam(req.params['slug'], 'slug').toLowerCase();

    const game = await prisma.game.findFirst({
      where: {
        slug,
        isActive: true,
      },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        platform: true,
        imageUrl: true,
        thumbnailUrl: true,
        coverImageData: true,
        isBeta: true,
        actions: {
          orderBy: [{ category: 'asc' }, { displayName: 'asc' }],
          select: {
            id: true,
            actionKey: true,
            displayName: true,
            description: true,
            category: true,
          },
        },
      },
    });

    if (!game) {
      throw new AppError(404, 'Juego no encontrado.', 'PUBLIC_GAME_NOT_FOUND');
    }

    res.json({
      game: {
        id: game.id,
        slug: game.slug,
        name: game.name,
        description: game.description,
        platform: game.platform,
        imageUrl: resolvePublicGameImageUrl(req, game),
        isBeta: game.isBeta,
        actions: game.actions,
      },
    });
  }),
);

/**
 * GET /api/public/plans
 * Devuelve los planes de suscripción activos (solo lectura) para la Landing Page.
 */
publicRouter.get(
  '/plans',
  asyncHandler(async (_req, res) => {
    const plans = await prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: [{ price: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        name: true,
        description: true,
        price: true,
        discountPercent: true,
        durationDays: true,
        freeDays: true,
        freeDaysCondition: true,
        trialDays: true,
        trialCondition: true,
        planGames: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            slug: true,
            platform: true,
            isBeta: true,
          },
        },
      },
    });

    res.json({
      plans: plans.map((plan) => ({
        id: plan.id,
        name: plan.name,
        description: plan.description,
        price: plan.price,
        discountPercent: plan.discountPercent,
        discountedPrice: calculateDiscountedPrice(plan.price, plan.discountPercent),
        durationDays: plan.durationDays,
        freeDays: plan.freeDays,
        freeDaysCondition: plan.freeDaysCondition,
        trialDays: plan.trialDays,
        trialCondition: plan.trialCondition,
        planGames: plan.planGames,
      })),
    });
  }),
);

/**
 * GET /api/public/announcements
 * Devuelve las novedades publicadas (solo lectura) para la Landing Page.
 */
publicRouter.get(
  '/announcements',
  asyncHandler(async (req, res) => {
    const rawLimit = typeof req.query['limit'] === 'string' ? Number(req.query['limit']) : 3;
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(20, Math.floor(rawLimit)))
      : 3;

    const announcements = await prisma.platformAnnouncement.findMany({
      where: { isPublished: true },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        title: true,
        content: true,
        category: true,
        version: true,
        createdAt: true,
        game: {
          select: {
            id: true,
            name: true,
            slug: true,
            isBeta: true,
          },
        },
      },
    });

    res.json({
      announcements: announcements.map((item) => ({
        id: item.id,
        title: item.title,
        content: item.content,
        category: item.category,
        version: item.version,
        createdAt: item.createdAt.toISOString(),
        game: item.game,
      })),
    });
  }),
);
