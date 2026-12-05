import type { User } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../db/prisma.js';
import { verifyJwtToken } from '../utils/auth.js';
import { AppError, asyncHandler } from '../utils/errors.js';

interface AuthLocals {
  authUser: User;
}

/**
 * Extrae el token Bearer del header Authorization.
 */
export function extractBearerToken(req: Request): string | null {
  const header = req.header('authorization');
  if (!header) {
    return null;
  }
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    return null;
  }
  return token.trim();
}

/**
 * Middleware `requireAuth`:
 * Verifica el JWT, consulta el usuario en base de datos y comprueba `isActive === true`.
 */
export const requireAuth = asyncHandler(
  async (req: Request, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      throw new AppError(401, 'Debes iniciar sesión para acceder a este recurso.', 'UNAUTHORIZED');
    }

    const payload = verifyJwtToken(token);
    if (!payload) {
      throw new AppError(401, 'Tu sesión ha expirado o el token es inválido.', 'INVALID_TOKEN');
    }

    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) {
      throw new AppError(401, 'Usuario no encontrado.', 'USER_NOT_FOUND');
    }

    if (!user.isActive) {
      throw new AppError(
        403,
        'Tu cuenta ha sido inhabilitada por un administrador.',
        'ACCOUNT_DISABLED',
      );
    }

    (res.locals as AuthLocals).authUser = user;
    next();
  },
);

/**
 * Middleware `requireAdmin`:
 * Debe usarse después de `requireAuth`. Restringe el acceso únicamente a usuarios con rol `ADMIN`.
 */
export function requireAdmin(_req: Request, res: Response, next: NextFunction): void {
  const user = (res.locals as Partial<AuthLocals>).authUser;
  if (!user) {
    next(new AppError(401, 'No autenticado.', 'UNAUTHORIZED'));
    return;
  }

  if (user.role !== 'ADMIN') {
    next(
      new AppError(
        403,
        'Se requieren permisos de Administrador para realizar esta acción.',
        'ADMIN_REQUIRED',
      ),
    );
    return;
  }

  next();
}

/**
 * Obtiene el usuario autenticado adjunto por `requireAuth`.
 */
export function getAuthUser(res: Response): User {
  const user = (res.locals as Partial<AuthLocals>).authUser;
  if (!user) {
    throw new AppError(401, 'No autenticado.', 'UNAUTHORIZED');
  }
  return user;
}
