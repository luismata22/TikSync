import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';
import { normalizeOrigin } from './cors.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Carga apps/server/.env (y como respaldo el .env de la raíz del monorepo si existe)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  FRONTEND_URL: z.string().optional().default(''),
  PUBLIC_API_URL: z.string().optional().default(''),
  OAUTH_CALLBACK_BASE_URL: z.string().optional().default(''),
  DATABASE_URL: z.string().min(1).default('file:./dev.db'),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET debe tener al menos 16 caracteres')
    .default('tiksync-dev-jwt-secret-cambia-esto-en-produccion'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  SIGN_API_KEY: z.string().optional().default(''),
  TIKTOK_SIGN_API_KEY: z.string().optional().default(''),
  TIKTOK_SESSION_ID: z.string().optional().default(''),
  ROBLOX_OPEN_CLOUD_API_KEY: z.string().optional().default(''),

  // OAuth 2.0 (Google & Discord)
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  DISCORD_CLIENT_ID: z.string().optional().default(''),
  DISCORD_CLIENT_SECRET: z.string().optional().default(''),

  // SMTP (Nodemailer para confirmación de correo)
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional().default(587),
  SMTP_SECURE: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v.toLowerCase() === 'true' || v === '1'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().optional().default('TikSync <no-reply@tiksync.local>'),

  // Pasarelas de Pago (Binance Pay y PayPal — preparadas para webhooks automáticos)
  BINANCE_PAY_API_KEY: z.string().optional().default(''),
  BINANCE_PAY_SECRET_KEY: z.string().optional().default(''),
  PAYPAL_CLIENT_ID: z.string().optional().default(''),
  PAYPAL_CLIENT_SECRET: z.string().optional().default(''),
  PAYPAL_WEBHOOK_ID: z.string().optional().default(''),
});

const parsedEnv = EnvSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Error en variables de entorno de @tiksync/server:', parsedEnv.error.flatten());
  throw new Error('Configuración de variables de entorno inválida.');
}

const PRODUCTION_FRONTEND_ORIGINS = [
  'https://apptiksync.com',
  'https://www.apptiksync.com',
] as const;

function splitOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => normalizeOrigin(origin))
    .filter((origin) => origin.length > 0);
}

function expandOriginVariants(origin: string): string[] {
  const variants = [origin];

  try {
    const parsed = new URL(origin);
    const { protocol, hostname, port } = parsed;
    const isValidHttp = protocol === 'http:' || protocol === 'https:';
    const isIpv4 = /^\d+(\.\d+){3}$/.test(hostname);

    if (isValidHttp && hostname !== 'localhost' && !isIpv4 && hostname.includes('.')) {
      const portSuffix = port ? `:${port}` : '';
      if (hostname.startsWith('www.')) {
        variants.push(`${protocol}//${hostname.slice(4)}${portSuffix}`);
      } else if (hostname.split('.').length === 2) {
        variants.push(`${protocol}//www.${hostname}${portSuffix}`);
      }
    }
  } catch {
    // No expandir valores que no sean URLs estándar
  }

  return variants;
}

const configuredCorsOrigins = splitOrigins(parsedEnv.data.CORS_ORIGIN);
const configuredFrontendOrigins = splitOrigins(parsedEnv.data.FRONTEND_URL);

const DEV_LOCAL_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  'http://localhost:3001',
  'http://127.0.0.1:3001',
] as const;

const corsOrigins = Array.from(
  new Set([
    ...configuredFrontendOrigins.flatMap(expandOriginVariants),
    ...PRODUCTION_FRONTEND_ORIGINS,
    ...configuredCorsOrigins.flatMap(expandOriginVariants),
    ...(parsedEnv.data.NODE_ENV !== 'production' ? DEV_LOCAL_ORIGINS : []),
  ]),
);

const primaryFrontendUrl =
  configuredFrontendOrigins[0] || configuredCorsOrigins[0] || 'http://localhost:5173';

export const env = {
  ...parsedEnv.data,
  corsOrigins,
  frontendUrl: primaryFrontendUrl.replace(/\/+$/, ''),
  oauthCallbackBaseUrl: (
    parsedEnv.data.OAUTH_CALLBACK_BASE_URL || `http://localhost:${parsedEnv.data.PORT}`
  ).replace(/\/+$/, ''),
  publicApiUrl: (
    parsedEnv.data.PUBLIC_API_URL ||
    parsedEnv.data.OAUTH_CALLBACK_BASE_URL ||
    `http://localhost:${parsedEnv.data.PORT}`
  ).replace(/\/+$/, ''),
  isGoogleOAuthConfigured:
    parsedEnv.data.GOOGLE_CLIENT_ID.trim().length > 0 &&
    parsedEnv.data.GOOGLE_CLIENT_SECRET.trim().length > 0,
  isDiscordOAuthConfigured:
    parsedEnv.data.DISCORD_CLIENT_ID.trim().length > 0 &&
    parsedEnv.data.DISCORD_CLIENT_SECRET.trim().length > 0,
  isSmtpConfigured:
    parsedEnv.data.SMTP_HOST.trim().length > 0 &&
    parsedEnv.data.SMTP_USER.trim().length > 0 &&
    parsedEnv.data.SMTP_PASS.trim().length > 0,
  isBinancePayConfigured:
    parsedEnv.data.BINANCE_PAY_API_KEY.trim().length > 0 &&
    parsedEnv.data.BINANCE_PAY_SECRET_KEY.trim().length > 0,
  isPayPalConfigured:
    parsedEnv.data.PAYPAL_CLIENT_ID.trim().length > 0 &&
    parsedEnv.data.PAYPAL_CLIENT_SECRET.trim().length > 0,
};
