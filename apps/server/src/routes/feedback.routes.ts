import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import {
  CreateGameFeedbackSchema,
  GameFeedbackStatusSchema,
  GameFeedbackTypeSchema,
  UpdateAdminGameFeedbackSchema,
  type AdminFeedbackCounts,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { getAuthUser, requireAuth } from '../middleware/auth.js';
import { subscriptionService } from '../services/subscriptionService.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

const GAME_SELECT = {
  id: true,
  name: true,
  slug: true,
  isBeta: true,
} as const;

const USER_SELECT = {
  id: true,
  username: true,
  name: true,
  email: true,
  role: true,
} as const;

async function getFeedbackStatusCounts(): Promise<{
  openCount: number;
  countsByStatus: AdminFeedbackCounts;
}> {
  const grouped = await prisma.gameFeedback.groupBy({
    by: ['status'],
    _count: { _all: true },
  });

  const countsByStatus: AdminFeedbackCounts = {
    OPEN: 0,
    IN_REVIEW: 0,
    RESOLVED: 0,
    DISMISSED: 0,
  };

  for (const row of grouped) {
    countsByStatus[row.status] = row._count._all;
  }

  return {
    openCount: countsByStatus.OPEN,
    countsByStatus,
  };
}

// ============================================================================
// Rutas de Feedback para Streamers / Usuarios Autenticados (/api/feedback)
// ============================================================================

export const feedbackRouter = Router();
feedbackRouter.use(requireAuth);

/**
 * POST /api/feedback
 * Envía un reporte de error (BUG) o sugerencia de mejora (IMPROVEMENT) para un juego.
 */
feedbackRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const authUser = getAuthUser(res);
    const input = CreateGameFeedbackSchema.parse(req.body);

    const game = await prisma.game.findUnique({
      where: { id: input.gameId },
      select: { id: true, isActive: true },
    });

    if (!game || (!game.isActive && authUser.role !== 'ADMIN')) {
      throw new AppError(404, 'El juego seleccionado no existe o no está disponible.', 'GAME_NOT_FOUND');
    }

    // Solo usuarios con suscripción ACTIVE vigente que incluya este juego (o ADMIN) pueden enviar reportes
    if (authUser.role !== 'ADMIN') {
      const hasAccess = await subscriptionService.userHasGameAccess(authUser, game.id);
      if (!hasAccess) {
        throw new AppError(
          403,
          'Necesitas una suscripción activa que incluya este juego para enviar reportes o sugerencias.',
          'SUBSCRIPTION_GAME_ACCESS_REQUIRED',
        );
      }
    }

    const feedback = await prisma.gameFeedback.create({
      data: {
        userId: authUser.id,
        gameId: game.id,
        type: input.type,
        title: input.title,
        description: input.description,
        status: 'OPEN',
      },
      include: {
        game: { select: GAME_SELECT },
      },
    });

    res.status(201).json({ feedback });
  }),
);

/**
 * GET /api/feedback/me
 * Devuelve el historial de reportes enviados por el usuario autenticado (opcionalmente filtrado por `gameId`).
 */
feedbackRouter.get(
  '/me',
  asyncHandler(async (req, res) => {
    const authUser = getAuthUser(res);
    const gameIdParam = typeof req.query['gameId'] === 'string' ? req.query['gameId'].trim() : '';

    const feedbacks = await prisma.gameFeedback.findMany({
      where: {
        userId: authUser.id,
        ...(gameIdParam ? { gameId: gameIdParam } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        game: { select: GAME_SELECT },
      },
    });

    res.json({ feedbacks });
  }),
);

// ============================================================================
// Rutas Administrativas de Feedback (/api/admin/feedback)
// ============================================================================

export const adminFeedbackRouter = Router();

/**
 * GET /api/admin/feedback/open-count
 * Devuelve únicamente el contador de reportes en estado OPEN para el badge del menú lateral.
 */
adminFeedbackRouter.get(
  '/open-count',
  asyncHandler(async (_req, res) => {
    const openCount = await prisma.gameFeedback.count({
      where: { status: 'OPEN' },
    });

    res.json({ openCount });
  }),
);

/**
 * GET /api/admin/feedback
 * Lista todos los reportes con filtros por juego, tipo, estado y búsqueda libre.
 */
adminFeedbackRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const gameIdParam = typeof req.query['gameId'] === 'string' ? req.query['gameId'].trim() : '';
    const typeParam = typeof req.query['type'] === 'string' ? req.query['type'].trim() : '';
    const statusParam = typeof req.query['status'] === 'string' ? req.query['status'].trim() : '';
    const qParam = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';

    const where: Prisma.GameFeedbackWhereInput = {};

    if (gameIdParam) {
      where.gameId = gameIdParam;
    }

    if (typeParam) {
      const parsedType = GameFeedbackTypeSchema.safeParse(typeParam);
      if (!parsedType.success) {
        throw new AppError(400, 'Filtro de tipo de reporte inválido.', 'INVALID_TYPE_FILTER');
      }
      where.type = parsedType.data;
    }

    if (statusParam) {
      const parsedStatus = GameFeedbackStatusSchema.safeParse(statusParam);
      if (!parsedStatus.success) {
        throw new AppError(400, 'Filtro de estado de reporte inválido.', 'INVALID_STATUS_FILTER');
      }
      where.status = parsedStatus.data;
    }

    if (qParam) {
      where.OR = [
        { title: { contains: qParam } },
        { description: { contains: qParam } },
        { user: { username: { contains: qParam } } },
        { user: { name: { contains: qParam } } },
      ];
    }

    const [feedbacks, counts] = await Promise.all([
      prisma.gameFeedback.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          game: { select: GAME_SELECT },
          user: { select: USER_SELECT },
        },
      }),
      getFeedbackStatusCounts(),
    ]);

    res.json({
      feedbacks,
      openCount: counts.openCount,
      countsByStatus: counts.countsByStatus,
    });
  }),
);

/**
 * PATCH /api/admin/feedback/:id
 * Actualiza el estado del reporte y/o las notas/respuesta del administrador.
 */
adminFeedbackRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = requireRouteParam(req.params['id'], 'id');
    const input = UpdateAdminGameFeedbackSchema.parse(req.body);

    const existing = await prisma.gameFeedback.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Reporte no encontrado.', 'FEEDBACK_NOT_FOUND');
    }

    const normalizedNotes =
      input.adminNotes === undefined
        ? undefined
        : input.adminNotes && input.adminNotes.trim().length > 0
          ? input.adminNotes.trim()
          : null;

    const feedback = await prisma.gameFeedback.update({
      where: { id },
      data: {
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(normalizedNotes !== undefined ? { adminNotes: normalizedNotes } : {}),
      },
      include: {
        game: { select: GAME_SELECT },
        user: { select: USER_SELECT },
      },
    });

    const counts = await getFeedbackStatusCounts();

    res.json({
      feedback,
      openCount: counts.openCount,
      countsByStatus: counts.countsByStatus,
    });
  }),
);

/**
 * DELETE /api/admin/feedback/:id
 * Elimina un reporte definitivamente.
 */
adminFeedbackRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = requireRouteParam(req.params['id'], 'id');

    const existing = await prisma.gameFeedback.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Reporte no encontrado.', 'FEEDBACK_NOT_FOUND');
    }

    await prisma.gameFeedback.delete({ where: { id } });
    const counts = await getFeedbackStatusCounts();

    res.json({
      deleted: true,
      openCount: counts.openCount,
      countsByStatus: counts.countsByStatus,
    });
  }),
);
