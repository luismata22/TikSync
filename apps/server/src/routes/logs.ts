import { Router } from 'express';
import { EventLogQuerySchema } from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { getAuthUser, requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';

export const logsRouter = Router();

logsRouter.use(requireAuth);

/**
 * GET /api/logs
 * Devuelve el historial de eventos del streamer autenticado (o todos si el ADMIN pasa ?all=true).
 */
logsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const query = EventLogQuerySchema.parse(req.query);
    const showAllAsAdmin = user.role === 'ADMIN' && req.query['all'] === 'true';

    const where = {
      ...(showAllAsAdmin ? {} : { userId: user.id }),
      ...(query.gameId ? { gameId: query.gameId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.eventType ? { eventType: query.eventType } : {}),
    };

    const [logs, total] = await Promise.all([
      prisma.eventLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: query.limit,
        skip: query.offset,
      }),
      prisma.eventLog.count({ where }),
    ]);

    res.json({
      logs,
      pagination: {
        total,
        limit: query.limit,
        offset: query.offset,
      },
    });
  }),
);
