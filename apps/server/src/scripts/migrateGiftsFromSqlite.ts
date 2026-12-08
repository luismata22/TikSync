/**
 * Script temporal de migración de catálogo de regalos desde SQLite local (`./prisma/dev.db`)
 * hacia PostgreSQL (`process.env.DATABASE_URL`) mediante `@prisma/client`.
 *
 * Nota de esquema:
 * En `apps/server/prisma/schema.prisma`, el modelo de regalos de TikTok es `GiftCatalog`
 * (con clave única compuesta `[giftId, countryCode]`). El script detecta automáticamente
 * la tabla `GiftCatalog` (o `TikTokGift` si existiera) en el archivo SQLite local y realiza
 * `upsert` en PostgreSQL conservando intactos `robloxAssetId`, `imageUrl`, `diamondCount` y `name`.
 *
 * Uso (desde `apps/server`):
 *   npx tsx src/scripts/migrateGiftsFromSqlite.ts
 *   npx tsx src/scripts/migrateGiftsFromSqlite.ts --dry-run
 *   npx tsx src/scripts/migrateGiftsFromSqlite.ts --sqlite ./prisma/dev.db --batch-size 50
 */

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ROOT = path.resolve(__dirname, '../..');

// Carga .env desde cwd y, si aún falta DATABASE_URL, desde apps/server/.env
dotenv.config();
if (!process.env['DATABASE_URL']) {
  dotenv.config({ path: path.join(SERVER_ROOT, '.env') });
}

interface RawSqliteGiftRow {
  giftId?: unknown;
  tiktokGiftId?: unknown;
  name?: unknown;
  diamondCount?: unknown;
  imageUrl?: unknown;
  robloxAssetId?: unknown;
  countryCode?: unknown;
  isCustom?: unknown;
}

interface NormalizedGiftRecord {
  giftId: number;
  name: string;
  diamondCount: number;
  imageUrl: string | null;
  robloxAssetId: string | null;
  countryCode: string;
  isCustom: boolean;
}

interface CliOptions {
  dryRun: boolean;
  batchSize: number;
  sqlitePathArg?: string;
}

function parseCliArgs(argv: string[]): CliOptions {
  let dryRun = false;
  let batchSize = 50;
  let sqlitePathArg: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--sqlite' && argv[i + 1]) {
      sqlitePathArg = argv[i + 1];
      i += 1;
    } else if (arg === '--batch-size' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1] ?? '', 10);
      if (Number.isFinite(parsed) && parsed > 0 && parsed <= 500) {
        batchSize = parsed;
      }
      i += 1;
    }
  }

  return { dryRun, batchSize, sqlitePathArg };
}

function resolveSqlitePath(cliPath?: string): string {
  const candidates = [
    cliPath ? path.resolve(process.cwd(), cliPath) : null,
    process.env['SQLITE_DB_PATH'] ? path.resolve(process.cwd(), process.env['SQLITE_DB_PATH']) : null,
    path.resolve(process.cwd(), 'prisma/dev.db'),
    path.join(SERVER_ROOT, 'prisma/dev.db'),
  ].filter((candidate): candidate is string => Boolean(candidate));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `No se encontró el archivo SQLite local. Rutas probadas:\n  - ${candidates.join('\n  - ')}`,
  );
}

function toOptionalTrimmedString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') return value === '1' || value.toLowerCase() === 'true';
  return false;
}

function readGiftsFromSqlite(sqlitePath: string): {
  sourceTable: string;
  records: NormalizedGiftRecord[];
  skipped: number;
} {
  const sqliteDb = new DatabaseSync(sqlitePath, { readOnly: true });

  try {
    const tables = sqliteDb
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name?: unknown }>;

    const tableNames = new Set(
      tables
        .map((row) => (typeof row.name === 'string' ? row.name : null))
        .filter((name): name is string => Boolean(name)),
    );

    const sourceTable = tableNames.has('GiftCatalog')
      ? 'GiftCatalog'
      : tableNames.has('TikTokGift')
        ? 'TikTokGift'
        : null;

    if (!sourceTable) {
      throw new Error(
        `No se encontró la tabla "GiftCatalog" ni "TikTokGift" en ${sqlitePath}. Tablas disponibles: ${Array.from(tableNames).join(', ')}`,
      );
    }

    const rawRows = sqliteDb
      .prepare(`SELECT * FROM "${sourceTable}"`)
      .all() as RawSqliteGiftRow[];

    const records: NormalizedGiftRecord[] = [];
    let skipped = 0;

    for (const row of rawRows) {
      const rawGiftId = row.giftId ?? row.tiktokGiftId;
      const giftId = typeof rawGiftId === 'number' ? rawGiftId : Number.parseInt(String(rawGiftId ?? ''), 10);
      const name = toOptionalTrimmedString(row.name);

      if (!Number.isInteger(giftId) || !name) {
        skipped += 1;
        continue;
      }

      const rawDiamonds = row.diamondCount;
      const diamondCount =
        typeof rawDiamonds === 'number' && Number.isFinite(rawDiamonds)
          ? Math.max(0, Math.trunc(rawDiamonds))
          : 1;

      const countryCode = (toOptionalTrimmedString(row.countryCode) ?? 'VE').toUpperCase();
      const imageUrl = toOptionalTrimmedString(row.imageUrl);
      const robloxAssetId = toOptionalTrimmedString(row.robloxAssetId);
      const isCustom = toBoolean(row.isCustom);

      records.push({
        giftId,
        name,
        diamondCount,
        imageUrl,
        robloxAssetId,
        countryCode,
        isCustom,
      });
    }

    return { sourceTable, records, skipped };
  } finally {
    sqliteDb.close();
  }
}

function buildUpsertArgs(record: NormalizedGiftRecord) {
  return {
    where: {
      giftId_countryCode: {
        giftId: record.giftId,
        countryCode: record.countryCode,
      },
    },
    create: {
      giftId: record.giftId,
      name: record.name,
      diamondCount: record.diamondCount,
      imageUrl: record.imageUrl,
      robloxAssetId: record.robloxAssetId,
      countryCode: record.countryCode,
      isCustom: record.isCustom,
    },
    update: {
      name: record.name,
      diamondCount: record.diamondCount,
      isCustom: record.isCustom,
      ...(record.imageUrl !== null ? { imageUrl: record.imageUrl } : {}),
      ...(record.robloxAssetId !== null ? { robloxAssetId: record.robloxAssetId } : {}),
    },
  };
}

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));
  const sqlitePath = resolveSqlitePath(options.sqlitePathArg);

  console.log('====================================================================');
  console.log(' Migración de Regalos TikTok: SQLite local -> PostgreSQL (Prisma)');
  console.log('====================================================================');
  console.log(`Origen SQLite : ${sqlitePath}`);
  console.log(`Modo          : ${options.dryRun ? 'DRY-RUN (solo lectura, sin escribir en PG)' : 'ESCRITURA EN POSTGRESQL'}`);
  console.log(`Tamaño de lote: ${options.batchSize}`);

  const { sourceTable, records, skipped } = readGiftsFromSqlite(sqlitePath);
  const withRobloxAsset = records.filter((item) => item.robloxAssetId !== null).length;
  const withImageUrl = records.filter((item) => item.imageUrl !== null).length;
  const countries = Array.from(new Set(records.map((item) => item.countryCode))).sort();

  console.log(`Tabla origen  : ${sourceTable}`);
  console.log(`Registros     : ${records.length} válidos (${skipped} omitidos)`);
  console.log(`Con imageUrl  : ${withImageUrl}`);
  console.log(`Con Roblox ID : ${withRobloxAsset}`);
  console.log(`Países        : ${countries.join(', ')}`);

  if (records.length === 0) {
    console.log('No hay registros para migrar. Finalizando.');
    return;
  }

  if (options.dryRun) {
    console.log('\nMuestra de los primeros 3 registros leídos:');
    for (const sample of records.slice(0, 3)) {
      console.log(' ', JSON.stringify(sample));
    }
    console.log('\nDRY-RUN completado sin modificar PostgreSQL.');
    return;
  }

  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) {
    throw new Error('La variable de entorno DATABASE_URL no está definida.');
  }
  if (!databaseUrl.startsWith('postgresql://') && !databaseUrl.startsWith('postgres://')) {
    throw new Error(
      `DATABASE_URL debe apuntar a PostgreSQL (postgresql:// o postgres://). Valor actual inicia con: "${databaseUrl.slice(0, 20)}..."`,
    );
  }

  const prisma = new PrismaClient();
  let migrated = 0;
  let failed = 0;
  const failedItems: Array<{ giftId: number; countryCode: string; name: string; error: string }> = [];

  try {
    await prisma.$connect();
    const beforeCount = await prisma.giftCatalog.count();
    console.log(`\nRegistros en PostgreSQL antes de migrar: ${beforeCount}`);

    for (let offset = 0; offset < records.length; offset += options.batchSize) {
      const batch = records.slice(offset, offset + options.batchSize);

      try {
        await prisma.$transaction(
          batch.map((record) => prisma.giftCatalog.upsert(buildUpsertArgs(record))),
        );
        migrated += batch.length;
      } catch (batchError) {
        console.warn(
          `[Aviso] Lote ${offset + 1}-${offset + batch.length} falló (${batchError instanceof Error ? batchError.message : String(batchError)}). Reintentando registro por registro...`,
        );

        for (const record of batch) {
          try {
            await prisma.giftCatalog.upsert(buildUpsertArgs(record));
            migrated += 1;
          } catch (rowError) {
            failed += 1;
            failedItems.push({
              giftId: record.giftId,
              countryCode: record.countryCode,
              name: record.name,
              error: rowError instanceof Error ? rowError.message : String(rowError),
            });
          }
        }
      }

      const processed = Math.min(offset + batch.length, records.length);
      if (processed % (options.batchSize * 4) === 0 || processed === records.length) {
        console.log(`Progreso: ${processed}/${records.length} (${Math.round((processed / records.length) * 100)}%)`);
      }
    }

    const [afterCount, afterWithRobloxAsset] = await Promise.all([
      prisma.giftCatalog.count(),
      prisma.giftCatalog.count({
        where: {
          robloxAssetId: {
            not: null,
          },
        },
      }),
    ]);

    console.log('\n====================================================================');
    console.log(' Resumen de Migración');
    console.log('====================================================================');
    console.log(`Procesados OK (upsert)      : ${migrated}`);
    console.log(`Errores                     : ${failed}`);
    console.log(`Total en PostgreSQL ahora   : ${afterCount}`);
    console.log(`Con robloxAssetId en PG     : ${afterWithRobloxAsset}`);

    if (failedItems.length > 0) {
      console.error('\nDetalle de registros con error:');
      for (const item of failedItems.slice(0, 20)) {
        console.error(` - [${item.countryCode}] #${item.giftId} (${item.name}): ${item.error}`);
      }
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('\n[ERROR FATAL] Falló la migración de regalos:', error);
  process.exit(1);
});
