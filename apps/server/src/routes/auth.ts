import bcrypt from 'bcryptjs';
import { Router } from 'express';
import {
  LoginSchema,
  RegisterSchema,
  UpdateProfileSchema,
  type RobloxUserLookup,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { getAuthUser, requireAuth } from '../middleware/auth.js';
import { normalizeCountryCode } from '../services/giftCatalogService.js';
import { tiktokManager } from '../services/tiktokManager.js';
import { signJwtToken, toPublicUser } from '../utils/auth.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

export const authRouter = Router();

/**
 * POST /api/auth/register
 * Registro público de nuevos streamers. Siempre asigna role = STREAMER e isActive = true.
 */
authRouter.post(
  '/register',
  asyncHandler(async (req, res) => {
    const input = RegisterSchema.parse(req.body);

    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw new AppError(
        409,
        'Ya existe una cuenta registrada con ese correo electrónico.',
        'EMAIL_ALREADY_EXISTS',
      );
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const user = await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        role: 'STREAMER',
        isActive: true,
        tiktokUsername: input.tiktokUsername ?? null,
        robloxUsername: input.robloxUsername ?? null,
        countryCode: normalizeCountryCode(input.countryCode),
      },
    });

    const token = signJwtToken(user);
    res.status(201).json({
      token,
      user: toPublicUser(user),
    });
  }),
);

/**
 * POST /api/auth/login
 * Inicia sesión validando credenciales y verificando que `isActive === true`.
 */
authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const input = LoginSchema.parse(req.body);

    const user = await prisma.user.findUnique({ where: { email: input.email } });
    if (!user) {
      throw new AppError(401, 'Correo electrónico o contraseña incorrectos.', 'INVALID_CREDENTIALS');
    }

    const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new AppError(401, 'Correo electrónico o contraseña incorrectos.', 'INVALID_CREDENTIALS');
    }

    if (!user.isActive) {
      throw new AppError(
        403,
        'Tu cuenta está inhabilitada. Contacta a un administrador de TikSync.',
        'ACCOUNT_DISABLED',
      );
    }

    const token = signJwtToken(user);
    res.json({
      token,
      user: toPublicUser(user),
    });
  }),
);

/**
 * GET /api/auth/me
 * Devuelve los datos del usuario autenticado (validando `isActive === true`).
 */
authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const user = getAuthUser(res);
    res.json({ user: toPublicUser(user) });
  }),
);

/**
 * PATCH /api/auth/profile
 * Permite al streamer actualizar su nombre, @usuario_tiktok, robloxUsername y país.
 */
authRouter.patch(
  '/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = getAuthUser(res);
    const input = UpdateProfileSchema.parse(req.body);

    const updated = await prisma.user.update({
      where: { id: currentUser.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.tiktokUsername !== undefined ? { tiktokUsername: input.tiktokUsername } : {}),
        ...(input.robloxUsername !== undefined ? { robloxUsername: input.robloxUsername } : {}),
        ...(input.countryCode !== undefined
          ? { countryCode: input.countryCode ? normalizeCountryCode(input.countryCode) : null }
          : {}),
      },
    });

    tiktokManager.updateStreamerProfileCache(
      updated.id,
      updated.robloxUsername,
      updated.countryCode,
    );

    res.json({ user: toPublicUser(updated) });
  }),
);

/**
 * GET /api/auth/roblox-lookup/:username
 * Verifica un nombre de usuario en la API pública de Roblox y devuelve su avatar headshot.
 */
authRouter.get(
  '/roblox-lookup/:username',
  requireAuth,
  asyncHandler(async (req, res) => {
    const rawUsername = requireRouteParam(req.params['username'], 'username').trim();

    if (rawUsername.length < 3 || rawUsername.length > 32) {
      throw new AppError(
        400,
        'El nombre de usuario de Roblox debe tener entre 3 y 32 caracteres.',
        'INVALID_ROBLOX_USERNAME',
      );
    }

    try {
      const userRes = await fetch('https://users.roblox.com/v1/usernames/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          usernames: [rawUsername],
          excludeBannedUsers: false,
        }),
      });

      if (!userRes.ok) {
        throw new AppError(
          502,
          `Roblox API respondió con estado ${userRes.status}.`,
          'ROBLOX_LOOKUP_FAILED',
        );
      }

      const userJson = (await userRes.json()) as {
        data?: Array<{ id?: number; name?: string; displayName?: string }>;
      };

      const matched = userJson.data?.[0];
      if (!matched || typeof matched.id !== 'number' || typeof matched.name !== 'string') {
        throw new AppError(
          404,
          `No se encontró el usuario "${rawUsername}" en Roblox.`,
          'ROBLOX_USER_NOT_FOUND',
        );
      }

      let avatarUrl: string | null = null;
      try {
        const thumbRes = await fetch(
          `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${matched.id}&size=150x150&format=Png&isCircular=false`,
          { headers: { Accept: 'application/json' } },
        );
        if (thumbRes.ok) {
          const thumbJson = (await thumbRes.json()) as {
            data?: Array<{ imageUrl?: string }>;
          };
          const url = thumbJson.data?.[0]?.imageUrl;
          if (typeof url === 'string' && url.startsWith('http')) {
            avatarUrl = url;
          }
        }
      } catch {
        // El avatar es opcional si falla el servicio de thumbnails
      }

      const lookup: RobloxUserLookup = {
        id: matched.id,
        name: matched.name,
        displayName: matched.displayName ?? matched.name,
        avatarUrl,
      };

      res.json({ robloxUser: lookup });
    } catch (error: unknown) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError(
        502,
        'No se pudo contactar con la API pública de Roblox en este momento.',
        'ROBLOX_LOOKUP_UNAVAILABLE',
      );
    }
  }),
);
