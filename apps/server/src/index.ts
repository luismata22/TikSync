import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { initDatabase, prisma } from './db/prisma.js';
import { realtimeHub } from './realtime/socket.js';
import { emailTemplateService } from './services/email/emailTemplateService.js';
import { startTrialExpiryJob, stopTrialExpiryJob } from './services/email/trialExpiryJob.js';
import { sessionStateService } from './services/sessionState.js';
import { tiktokManager } from './services/tiktokManager.js';

async function bootstrap(): Promise<void> {
  // Inicializar base de datos (activa PRAGMA journal_mode = WAL en SQLite)
  await initDatabase();

  // Asegurar las 7 plantillas de correo automáticas sin sobrescribir personalizaciones del Admin
  await emailTemplateService.ensureDefaultTemplates();

  const app = createApp();
  const httpServer = http.createServer(app);

  realtimeHub.init(
    httpServer,
    env.corsOrigins,
    (userId) => sessionStateService.getState(userId),
    (userId, gameId) => {
      const current = sessionStateService.getState(userId);
      if (!current.activeGameId) {
        sessionStateService.setActiveGameId(userId, gameId);
      } else {
        sessionStateService.notifyWebGameConnectionChanged(userId, gameId);
      }
    },
    (userId, gameId) => {
      sessionStateService.notifyWebGameConnectionChanged(userId, gameId);
    },
  );

  httpServer.listen(env.PORT, () => {
    console.log(`[TikSync Server] Escuchando en http://localhost:${env.PORT}`);
    console.log(`[TikSync Server] Socket.IO autenticado por JWT (CORS: ${env.corsOrigins.join(', ')})`);
    if (env.DATABASE_URL.trim().toLowerCase().startsWith('file:')) {
      console.log('[TikSync Server] SQLite WAL habilitado (PRAGMA journal_mode = WAL)');
    }
    startTrialExpiryJob();
  });

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`\n[TikSync Server] Señal ${signal} recibida. Cerrando servidor...`);
    stopTrialExpiryJob();
    await tiktokManager.disconnectAll();
    realtimeHub.close();
    httpServer.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

void bootstrap().catch(async (error: unknown) => {
  console.error('[TikSync Server] Error fatal durante el arranque:', error);
  await prisma.$disconnect();
  process.exit(1);
});
