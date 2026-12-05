import type { User } from '@prisma/client';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { PublicUser, UserRole } from '@tiksync/shared';
import { env } from '../config/env.js';

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
}

/**
 * Firma un token JWT con la identidad y rol del usuario.
 */
export function signJwtToken(user: Pick<User, 'id' | 'email' | 'role'>): string {
  const payload: JwtPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
  };

  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };

  return jwt.sign(payload, env.JWT_SECRET, options);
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
    const role = decoded['role'] === 'ADMIN' || decoded['role'] === 'STREAMER' ? decoded['role'] : null;

    if (!sub || !email || !role) {
      return null;
    }

    return { sub, email, role };
  } catch {
    return null;
  }
}

/**
 * Convierte un registro Prisma User en un objeto seguro sin `passwordHash`.
 */
export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    tiktokUsername: user.tiktokUsername,
    robloxUsername: user.robloxUsername,
    countryCode: user.countryCode,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}
