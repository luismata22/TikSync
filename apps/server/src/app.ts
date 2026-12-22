import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type Express } from 'express';
import { createCorsOptions } from './config/cors.js';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { adminRouter } from './routes/admin.routes.js';
import { announcementsRouter } from './routes/announcements.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { feedbackRouter } from './routes/feedback.routes.js';
import { gamesRouter } from './routes/games.js';
import { giftsRouter } from './routes/gifts.js';
import { liveRouter } from './routes/live.js';
import { logsRouter } from './routes/logs.js';
import { platformRouter } from './routes/platform.routes.js';
import { publicRouter } from './routes/public.routes.js';
import { robloxRouter } from './routes/roblox.js';
import { simulateRouter } from './routes/simulate.js';
import { subscriptionsRouter } from './routes/subscriptions.routes.js';
import { tiktokRouter } from './routes/tiktok.routes.js';
import { webhooksRouter } from './routes/webhooks.routes.js';
import { asyncHandler, errorHandler } from './utils/errors.js';

/**
 * Construye y configura la instancia de Express para el backend SaaS de TikSync.
 */
export function createApp(): Express {
  const app = express();
  const corsOptions = createCorsOptions(env.corsOrigins);

  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));
  app.use(
    express.json({
      limit: '3mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    }),
  );

  // Endpoint público de salud y verificación de conexión a base de datos
  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: 'ok',
        service: 'tiksync-server',
        timestamp: new Date().toISOString(),
      });
    }),
  );

  // Configuración pública de la plataforma (Términos y Condiciones + Redes Sociales)
  app.use('/api/platform', platformRouter);

  // Endpoints públicos de solo lectura para la Landing Page y fichas públicas de juegos
  app.use('/api/public', publicRouter);

  // Autenticación, OAuth 2.0 y perfil de streamer
  app.use('/api/auth', authRouter);

  // Rutas exclusivas de Administrador (requireAuth + requireAdmin)
  app.use('/api/admin', adminRouter);

  // Rutas de Streamer (requireAuth)
  app.use('/api/games', gamesRouter);
  app.use('/api/gifts', giftsRouter);
  app.use('/api/tiktok', tiktokRouter);
  app.use('/api/logs', logsRouter);
  app.use('/api/live', liveRouter);
  app.use('/api/simulate', simulateRouter);
  app.use('/api/subscriptions', subscriptionsRouter);
  app.use('/api/feedback', feedbackRouter);
  app.use('/api/announcements', announcementsRouter);

  // Webhooks automáticos de pasarelas de pago (Binance Pay / PayPal)
  app.use('/api/webhooks', webhooksRouter);

  // Puente Multi-Streamer para servidores de Roblox (autenticado por x-game-api-key)
  app.use('/api/roblox', robloxRouter);

  // Servidor estático integrado para Juegos Web compilados en games/web/<slug>/dist
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const webGamesRootDir = path.resolve(currentDir, '../../../games/web');
  if (fs.existsSync(webGamesRootDir)) {
    for (const entry of fs.readdirSync(webGamesRootDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('_')) continue;
      const distDir = path.join(webGamesRootDir, entry.name, 'dist');
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        const mountPath = `/play/${entry.name}`;
        app.use(mountPath, express.static(distDir));
        app.get(`${mountPath}/*`, (_req, res) => {
          res.sendFile(indexHtml);
        });
      }
    }
  }

  // Manejo de rutas API inexistentes
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'Ruta de API no encontrada.',
      code: 'ROUTE_NOT_FOUND',
    });
  });

  // Middleware global de errores
  app.use(errorHandler);

  return app;
}
