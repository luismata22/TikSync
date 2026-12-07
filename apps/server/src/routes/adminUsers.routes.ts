import bcrypt from 'bcryptjs';
import { Router } from 'express';
import {
  AdminCreateUserSchema,
  AdminUpdateUserSchema,
  DEFAULT_ALLOWED_MENUS,
  sanitizeAllowedMenus,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { getAuthUser } from '../middleware/auth.js';
import { realtimeHub } from '../realtime/socket.js';
import { eventQueueService } from '../services/eventQueue.js';
import { normalizeCountryCode } from '../services/giftCatalogService.js';
import { sessionStateService } from '../services/sessionState.js';
import { subscriptionService } from '../services/subscriptionService.js';
import { tiktokManager } from '../services/tiktokManager.js';
import { toPublicUser } from '../utils/auth.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

export const adminUsersRouter = Router();

async function isUsernameTaken(username: string, excludeUserId?: string): Promise<boolean> {
  const lower = username.trim().toLowerCase();
  const rows = await prisma.user.findMany({ select: { id: true, username: true } });
  return rows.some((r) => r.username.toLowerCase() === lower && r.id !== excludeUserId);
}

adminUsersRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    await subscriptionService.syncExpiredSubscriptions();
    const now = new Date();

    const users = await prisma.user.findMany({
      orderBy: [{ role: 'asc' }, { createdAt: 'desc' }],
      include: {
        _count: {
          select: {
            mappings: true,
            eventLogs: true,
          },
        },
        subscriptions: {
          where: {
            status: 'ACTIVE',
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
          include: {
            plan: {
              select: {
                id: true,
                name: true,
              },
            },
          },
          orderBy: { expiresAt: 'desc' },
          take: 1,
        },
      },
    });

    res.json({
      users: users.map((u) => {
        const activeSub = u.subscriptions[0] ?? null;
        return {
          ...toPublicUser(u),
          _count: u._count,
          liveStatus: sessionStateService.getState(u.id).connectionStatus,
          activeSubscription: activeSub
            ? {
                id: activeSub.id,
                planId: activeSub.plan.id,
                planName: activeSub.plan.name,
                expiresAt: activeSub.expiresAt ? activeSub.expiresAt.toISOString() : null,
                bonusDaysGranted: activeSub.bonusDaysGranted,
                isTrial: activeSub.isTrial,
              }
            : null,
        };
      }),
    });
  }),
);

adminUsersRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = AdminCreateUserSchema.parse(req.body);

    const existingEmail = await prisma.user.findUnique({ where: { email: input.email } });
    if (existingEmail) {
      throw new AppError(
        409,
        'Ya existe un usuario registrado con ese correo electrónico.',
        'EMAIL_ALREADY_EXISTS',
      );
    }

    if (await isUsernameTaken(input.username)) {
      throw new AppError(
        409,
        `El alias "@${input.username}" ya está registrado por otra cuenta.`,
        'USERNAME_ALREADY_EXISTS',
      );
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const allowedMenus = sanitizeAllowedMenus(input.allowedMenus ?? DEFAULT_ALLOWED_MENUS);

    const created = await prisma.user.create({
      data: {
        username: input.username,
        name: input.name,
        email: input.email,
        passwordHash,
        role: input.role,
        isActive: input.isActive,
        emailVerified: input.emailVerified,
        acceptedTermsAt: new Date(),
        subscriptionStatus: input.subscriptionStatus,
        allowedMenus: JSON.stringify(allowedMenus),
        tiktokUsername: input.tiktokUsername ?? null,
        robloxUsername: input.robloxUsername ?? null,
        countryCode: input.countryCode ? normalizeCountryCode(input.countryCode) : 'VE',
      },
    });

    res.status(201).json({ user: toPublicUser(created) });
  }),
);

adminUsersRouter.patch(
  '/:userId',
  asyncHandler(async (req, res) => {
    const adminUser = getAuthUser(res);
    const userId = requireRouteParam(req.params['userId'], 'userId');
    const input = AdminUpdateUserSchema.parse(req.body);

    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target) {
      throw new AppError(404, 'Usuario no encontrado.', 'USER_NOT_FOUND');
    }

    if (target.id === adminUser.id) {
      if (input.isActive === false) {
        throw new AppError(
          400,
          'No puedes inhabilitar tu propia cuenta de administrador.',
          'SELF_DISABLE_FORBIDDEN',
        );
      }
      if (input.role === 'STREAMER') {
        throw new AppError(
          400,
          'No puedes degradar tu propio rol de administrador.',
          'SELF_DEMOTE_FORBIDDEN',
        );
      }
    }

    if (
      input.username !== undefined &&
      input.username.toLowerCase() !== target.username.toLowerCase()
    ) {
      if (await isUsernameTaken(input.username, target.id)) {
        throw new AppError(
          409,
          `El alias "@${input.username}" ya está en uso.`,
          'USERNAME_ALREADY_EXISTS',
        );
      }
    }

    const passwordHash =
      input.password !== undefined ? await bcrypt.hash(input.password, 10) : undefined;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.username !== undefined ? { username: input.username } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(passwordHash !== undefined ? { passwordHash } : {}),
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.emailVerified !== undefined ? { emailVerified: input.emailVerified } : {}),
        ...(input.subscriptionStatus !== undefined
          ? { subscriptionStatus: input.subscriptionStatus }
          : {}),
        ...(input.allowedMenus !== undefined
          ? { allowedMenus: JSON.stringify(sanitizeAllowedMenus(input.allowedMenus)) }
          : {}),
        ...(input.tiktokUsername !== undefined ? { tiktokUsername: input.tiktokUsername } : {}),
        ...(input.robloxUsername !== undefined ? { robloxUsername: input.robloxUsername } : {}),
        ...(input.countryCode !== undefined
          ? { countryCode: input.countryCode ? normalizeCountryCode(input.countryCode) : null }
          : {}),
      },
    });

    if (input.isActive === false) {
      await tiktokManager.disconnectUser(
        updated.id,
        'Cuenta inhabilitada por un administrador.',
      );
      realtimeHub.disconnectUserSockets(updated.id);
    } else {
      tiktokManager.updateStreamerProfileCache(
        updated.id,
        updated.robloxUsername,
        updated.countryCode,
      );
    }

    res.json({ user: toPublicUser(updated) });
  }),
);

adminUsersRouter.delete(
  '/:userId',
  asyncHandler(async (req, res) => {
    const adminUser = getAuthUser(res);
    const userId = requireRouteParam(req.params['userId'], 'userId');

    if (userId === adminUser.id) {
      throw new AppError(400, 'No puedes eliminar tu propia cuenta.', 'SELF_DELETE_FORBIDDEN');
    }

    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
      throw new AppError(404, 'Usuario no encontrado.', 'USER_NOT_FOUND');
    }

    await tiktokManager.disconnectUser(userId, 'Cuenta eliminada por un administrador.');
    realtimeHub.disconnectUserSockets(userId);
    eventQueueService.clearForUser(userId);
    await prisma.user.delete({ where: { id: userId } });

    res.status(204).send();
  }),
);
