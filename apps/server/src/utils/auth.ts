import crypto from 'node:crypto';
import type { User } from '@prisma/client';
import jwt, { type SignOptions } from 'jsonwebtoken';
import {
  DEFAULT_ALLOWED_MENUS,
  SubscriptionStatusSchema,
  sanitizeAllowedMenus,
  type MenuKey,
  type PublicUser,
  type SubscriptionStatus,
  type UserRole,
} from '@tiksync/shared';
import { env } from '../config/env.js';

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
}

/**
 * Genera un código numérico aleatorio de 6 dígitos para verificación de correo.
 */
export function generateVerificationCode(): string {
  return String(crypto.randomInt(100_000, 1_000_000));
}

/**
 * Parsea de forma segura el arreglo JSON `allowedMenus` almacenado en el usuario.
 */
export function parseUserAllowedMenus(raw: string | null | undefined): MenuKey[] {
  if (!raw) {
    return [...DEFAULT_ALLOWED_MENUS];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return sanitizeAllowedMenus(parsed);
  } catch {
    return [...DEFAULT_ALLOWED_MENUS];
  }
}

function parseSubscriptionStatus(raw: string | null | undefined): SubscriptionStatus {
  const parsed = SubscriptionStatusSchema.safeParse(raw);
  return parsed.success ? parsed.data : 'FREE';
}

/**
 * Duración de sesión extendida cuando el usuario marca "Recordar mi sesión" (30 días).
 */
export const REMEMBER_ME_EXPIRES_IN_SECONDS = 30 * 24 * 60 * 60;

/**
 * Firma un token JWT con la identidad y rol del usuario.
 * Permite especificar una expiración exacta en segundos (p. ej. `sessionExpirationMinutes * 60`
 * o `30 días` si `rememberMe` está activado).
 */
export function signJwtToken(
  user: Pick<User, 'id' | 'email' | 'role'>,
  options?: { expiresInSeconds?: number },
): string {
  const payload: JwtPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
  };

  const signOptions: SignOptions = {
    expiresIn:
      options?.expiresInSeconds !== undefined
        ? options.expiresInSeconds
        : (env.JWT_EXPIRES_IN as SignOptions['expiresIn']),
  };

  return jwt.sign(payload, env.JWT_SECRET, signOptions);
}

/**
 * Verifica y decodifica un token JWT. Retorna null si es inválido o expiró.
 */
export function verifyJwtToken(token: string): JwtPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (typeof decoded !== 'object' || decoded === null) {
      return null;
    }
    const sub = typeof decoded['sub'] === 'string' ? decoded['sub'] : null;
    const email = typeof decoded['email'] === 'string' ? decoded['email'] : null;
    const role =
      decoded['role'] === 'ADMIN' || decoded['role'] === 'STREAMER' ? decoded['role'] : null;

    if (!sub || !email || !role) {
      return null;
    }

    return { sub, email, role };
  } catch {
    return null;
  }
}

/**
 * Convierte un registro Prisma User en un objeto seguro sin `passwordHash` ni códigos secretos.
 */
export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    emailVerified: user.emailVerified,
    acceptedTermsAt: user.acceptedTermsAt ? user.acceptedTermsAt.toISOString() : null,
    oauthProvider: user.oauthProvider,
    subscriptionStatus: parseSubscriptionStatus(user.subscriptionStatus),
    allowedMenus: parseUserAllowedMenus(user.allowedMenus),
    tiktokUsername: user.tiktokUsername,
    robloxUsername: user.robloxUsername,
    countryCode: user.countryCode,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}
