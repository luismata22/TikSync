import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import {
  AnnouncementCategorySchema,
  CreateAnnouncementSchema,
  UpdateAnnouncementSchema,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

const GAME_SELECT = {
  id: true,
  name: true,
  slug: true,
  isBeta: true,
} as const;

const RECENT_WINDOW_DAYS = 7;

// ============================================================================
// Rutas de Novedades para Todos los Usuarios Autenticados (/api/announcements)
// ============================================================================

export const announcementsRouter = Router();
announcementsRouter.use(requireAuth);

/**
 * GET /api/announcements
 * Lista todas las novedades publicadas (isPublished: true) ordenadas de la más reciente a la más antigua.
 * Incluye `recentCount` y `hasRecent` para el punto indicador de los últimos 7 días.
 */
announcementsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const categoryParam =
      typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
    const gameIdParam = typeof req.query['gameId'] === 'string' ? req.query['gameId'].trim() : '';

    const where: Prisma.PlatformAnnouncementWhereInput = {
      isPublished: true,
    };

    if (categoryParam) {
      const parsedCategory = AnnouncementCategorySchema.safeParse(categoryParam);
      if (!parsedCategory.success) {
        throw new AppError(400, 'Categoría de novedad inválida.', 'INVALID_CATEGORY_FILTER');
      }
      where.category = parsedCategory.data;
    }

    if (gameIdParam) {
      where.gameId = gameIdParam;
    }

    const sevenDaysAgo = new Date(Date.now() - RECENT_WINDOW_DAYS * 24 * 60 * 60 * 1000);

    const [announcements, recentCount, latestPublished] = await Promise.all([
      prisma.platformAnnouncement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          game: { select: GAME_SELECT },
        },
      }),
      prisma.platformAnnouncement.count({
        where: {
          isPublished: true,
          createdAt: { gte: sevenDaysAgo },
        },
      }),
      prisma.platformAnnouncement.findFirst({
        where: { isPublished: true },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
    ]);

    res.json({
      announcements,
      recentCount,
      hasRecent: recentCount > 0,
      latestCreatedAt: latestPublished ? latestPublished.createdAt.toISOString() : null,
    });
  }),
);

// ============================================================================
// Rutas Administrativas de Novedades (/api/admin/announcements)
// ============================================================================

export const adminAnnouncementsRouter = Router();

/**
 * GET /api/admin/announcements
 * Lista todas las novedades (publicadas y ocultas) para gestión administrativa.
 */
adminAnnouncementsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const categoryParam =
      typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
    const gameIdParam = typeof req.query['gameId'] === 'string' ? req.query['gameId'].trim() : '';
    const publishedParam =
      typeof req.query['isPublished'] === 'string' ? req.query['isPublished'].trim() : '';

    const where: Prisma.PlatformAnnouncementWhereInput = {};

    if (categoryParam) {
      const parsedCategory = AnnouncementCategorySchema.safeParse(categoryParam);
      if (!parsedCategory.success) {
        throw new AppError(400, 'Categoría de novedad inválida.', 'INVALID_CATEGORY_FILTER');
      }
      where.category = parsedCategory.data;
    }

    if (gameIdParam) {
      where.gameId = gameIdParam;
    }

    if (publishedParam === 'true') {
      where.isPublished = true;
    } else if (publishedParam === 'false') {
      where.isPublished = false;
    }

    const announcements = await prisma.platformAnnouncement.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        game: { select: GAME_SELECT },
      },
    });

    res.json({ announcements });
  }),
);

/**
 * POST /api/admin/announcements
 * Crea una nueva novedad o nota de actualización.
 */
adminAnnouncementsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = CreateAnnouncementSchema.parse(req.body);

    if (input.gameId) {
      const game = await prisma.game.findUnique({
        where: { id: input.gameId },
        select: { id: true },
      });
      if (!game) {
        throw new AppError(404, 'El juego asociado no existe.', 'GAME_NOT_FOUND');
      }
    }

    const announcement = await prisma.platformAnnouncement.create({
      data: {
        title: input.title,
        content: input.content,
        category: input.category,
        gameId: input.gameId ?? null,
        version: input.version ?? null,
        isPublished: input.isPublished,
      },
      include: {
        game: { select: GAME_SELECT },
      },
    });

    res.status(201).json({ announcement });
  }),
);

/**
 * PATCH /api/admin/announcements/:id
 * Edita una novedad o alterna su estado de publicación (`isPublished`).
 */
adminAnnouncementsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = requireRouteParam(req.params['id'], 'id');
    const input = UpdateAnnouncementSchema.parse(req.body);

    const existing = await prisma.platformAnnouncement.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Novedad no encontrada.', 'ANNOUNCEMENT_NOT_FOUND');
    }

    if (input.gameId) {
      const game = await prisma.game.findUnique({
        where: { id: input.gameId },
        select: { id: true },
      });
      if (!game) {
        throw new AppError(404, 'El juego asociado no existe.', 'GAME_NOT_FOUND');
      }
    }

    const announcement = await prisma.platformAnnouncement.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.content !== undefined ? { content: input.content } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.gameId !== undefined ? { gameId: input.gameId } : {}),
        ...(input.version !== undefined ? { version: input.version } : {}),
        ...(input.isPublished !== undefined ? { isPublished: input.isPublished } : {}),
      },
      include: {
        game: { select: GAME_SELECT },
      },
    });

    res.json({ announcement });
  }),
);

/**
 * DELETE /api/admin/announcements/:id
 * Elimina una novedad del tablón.
 */
adminAnnouncementsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = requireRouteParam(req.params['id'], 'id');

    const existing = await prisma.platformAnnouncement.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Novedad no encontrada.', 'ANNOUNCEMENT_NOT_FOUND');
    }

    await prisma.platformAnnouncement.delete({ where: { id } });
    res.status(204).send();
  }),
);
