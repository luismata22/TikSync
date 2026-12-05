import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';

/**
 * Instancia única de PrismaClient reutilizable en todo el servidor.
 */
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env['NODE_ENV'] === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env['NODE_ENV'] !== 'production') {
  globalForPrisma.prisma = prisma;
}

/**
 * Inicializa la conexión a la base de datos.
 * Cuando se utiliza SQLite (`DATABASE_URL` comienza con `file:`), habilita el modo WAL
 * (`PRAGMA journal_mode = WAL;`) y `busy_timeout` para evitar bloqueos `SQLITE_BUSY`
 * cuando múltiples streamers registran eventos simultáneamente.
 * En PostgreSQL se omite automáticamente sin afectar compatibilidad.
 */
export async function initDatabase(): Promise<void> {
  await prisma.$connect();

  const isSqlite = env.DATABASE_URL.trim().toLowerCase().startsWith('file:');
  if (isSqlite) {
    await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
    await prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');
    await prisma.$queryRawUnsafe('PRAGMA foreign_keys = ON;');
  }
}
