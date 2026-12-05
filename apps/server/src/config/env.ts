import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Carga apps/server/.env (y como respaldo el .env de la raíz del monorepo si existe)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1).default('file:./dev.db'),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET debe tener al menos 16 caracteres')
    .default('tiksync-dev-jwt-secret-cambia-esto-en-produccion'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  TIKTOK_SIGN_API_KEY: z.string().optional().default(''),
  ROBLOX_OPEN_CLOUD_API_KEY: z.string().optional().default(''),
});

const parsedEnv = EnvSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Error en variables de entorno de @tiksync/server:', parsedEnv.error.flatten());
  throw new Error('Configuración de variables de entorno inválida.');
}

export const env = {
  ...parsedEnv.data,
  corsOrigins: parsedEnv.data.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0),
};
