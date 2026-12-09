import type { CorsOptions } from 'cors';

/**
 * Normaliza un origen HTTP/HTTPS eliminando barras finales para comparaciones CORS exactas.
 */
export function normalizeOrigin(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === '*') {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Mantener el valor normalizado sin barra final si no es una URL estándar.
  }

  return trimmed;
}

/**
 * Construye una configuración CORS compartida entre Express y Socket.IO.
 * - Valida el header `Origin` contra la lista de orígenes permitidos.
 * - Permite peticiones sin `Origin` (Roblox HttpService, webhooks, healthchecks, server-to-server).
 * - Responde correctamente a peticiones preflight `OPTIONS` con estado 204.
 * - Mantiene `credentials: true`.
 */
export function createCorsOptions(allowedOrigins: string[]): CorsOptions {
  const normalizedOrigins = allowedOrigins
    .map((origin) => normalizeOrigin(origin))
    .filter((origin) => origin.length > 0);

  const allowWildcard = normalizedOrigins.includes('*');
  const allowedSet = new Set(normalizedOrigins.filter((origin) => origin !== '*'));

  return {
    origin(requestOrigin, callback) {
      // Permitir peticiones sin Origin (servidores Roblox, curl, webhooks, checks internos)
      if (!requestOrigin) {
        callback(null, true);
        return;
      }

      const normalizedRequestOrigin = normalizeOrigin(requestOrigin);

      if (allowWildcard || allowedSet.has(normalizedRequestOrigin)) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'Origin',
      'Cache-Control',
      'x-game-api-key',
    ],
    optionsSuccessStatus: 204,
  };
}
