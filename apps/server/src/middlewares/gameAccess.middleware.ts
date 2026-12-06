import type { NextFunction, Request, Response } from 'express';
import { getAuthUser } from '../middleware/auth.js';
import { subscriptionService } from '../services/subscriptionService.js';
import { AppError, asyncHandler } from '../utils/errors.js';

function extractGameIdFromRequest(req: Request): string | null {
  const fromParams = req.params['gameId'];
  if (typeof fromParams === 'string' && fromParams.trim().length > 0) {
    return fromParams.trim();
  }

  if (req.body && typeof req.body === 'object') {
    const bodyGameId = (req.body as Record<string, unknown>)['gameId'];
    if (typeof bodyGameId === 'string' && bodyGameId.trim().length > 0) {
      return bodyGameId.trim();
    }
    // Permite gameId === null explícito en endpoints como PATCH /api/live/active-game para deseleccionar
    if (bodyGameId === null) {
      return null;
    }
  }

  const fromQuery = req.query['gameId'];
  if (typeof fromQuery === 'string' && fromQuery.trim().length > 0) {
    return fromQuery.trim();
  }

  return null;
}

/**
 * Middleware reutilizable `requireGameAccess`:
 * Verifica que el usuario autenticado posea una `UserSubscription` en estado `ACTIVE`
 * (y no vencida) cuyo plan incluya el `gameId` solicitado.
 *
 * - Permite siempre el paso si `user.role === 'ADMIN'`.
 * - Si el endpoint permite `gameId: null` (ej. limpiar juego activo), no bloquea cuando es `null`.
 */
export const requireGameAccess = asyncHandler(
  async (req: Request, res: Response, next: NextFunction) => {
    const user = getAuthUser(res);

    if (user.role === 'ADMIN') {
      next();
      return;
    }

    // Expiración automática en tiempo real (Lazy Expiration) antes de autorizar el acceso
    await subscriptionService.syncExpiredSubscriptions(user.id);

    const gameId = extractGameIdFromRequest(req);
    if (!gameId) {
      next();
      return;
    }

    const hasAccess = await subscriptionService.userHasGameAccess(user, gameId);
    if (!hasAccess) {
      throw new AppError(
        403,
        'No tienes una suscripción activa que incluya este juego (o tu suscripción/prueba expiró). Elige un plan en la sección Suscripción para desbloquearlo.',
        'SUBSCRIPTION_GAME_ACCESS_REQUIRED',
      );
    }

    next();
  },
);
