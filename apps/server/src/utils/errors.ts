import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';

/**
 * Error controlado de aplicación con código HTTP y código interno legible.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, message: string, code = 'APP_ERROR', details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/**
 * Extrae y valida un parámetro de ruta obligatorio como string no vacío.
 */
export function requireRouteParam(value: string | string[] | undefined, label: string): string {
  const normalized = Array.isArray(value) ? value[0] : value;
  if (!normalized || normalized.trim() === '') {
    throw new AppError(400, `El parámetro "${label}" es obligatorio.`, 'INVALID_PARAM');
  }
  return normalized;
}

/**
 * Envuelve controladores asíncronos de Express para propagar rechazos al middleware de errores.
 */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    void handler(req, res, next).catch(next);
  };
}

/**
 * Middleware centralizado de manejo de errores HTTP.
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Datos de entrada inválidos',
      code: 'VALIDATION_ERROR',
      details: err.flatten(),
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({
        error: 'Ya existe un registro con los mismos datos únicos.',
        code: 'UNIQUE_CONSTRAINT_VIOLATION',
        details: err.meta,
      });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({
        error: 'El recurso solicitado no existe.',
        code: 'NOT_FOUND',
      });
      return;
    }
    if (err.code === 'P2003') {
      res.status(400).json({
        error: 'Referencia inválida a un recurso relacionado.',
        code: 'FOREIGN_KEY_VIOLATION',
      });
      return;
    }
  }

  if (err instanceof SyntaxError && 'status' in err) {
    res.status(400).json({
      error: 'El cuerpo JSON de la petición está mal formado.',
      code: 'INVALID_JSON',
    });
    return;
  }

  console.error('[Error no controlado en API]:', err);
  res.status(500).json({
    error: 'Error interno del servidor.',
    code: 'INTERNAL_SERVER_ERROR',
  });
}
