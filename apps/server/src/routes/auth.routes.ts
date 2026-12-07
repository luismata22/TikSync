import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import {
  DEFAULT_ALLOWED_MENUS,
  DeleteAccountSchema,
  ForgotPasswordSchema,
  LoginSchema,
  RegisterSchema,
  ResendVerificationSchema,
  ResetPasswordSchema,
  UpdateProfileSchema,
  UsernameSchema,
  VerifyEmailSchema,
  VerifyResetCodeSchema,
  type RobloxUserLookup,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { getAuthUser, requireAuth } from '../middleware/auth.js';
import { realtimeHub } from '../realtime/socket.js';
import { emailService } from '../services/emailService.js';
import { sendTemplatedEmail } from '../services/email/mailer.js';
import { eventQueueService } from '../services/eventQueue.js';
import { normalizeCountryCode } from '../services/giftCatalogService.js';
import { platformService } from '../services/platformService.js';
import { sessionStateService } from '../services/sessionState.js';
import { subscriptionService } from '../services/subscriptionService.js';
import { tiktokManager } from '../services/tiktokManager.js';
import {
  REMEMBER_ME_EXPIRES_IN_SECONDS,
  generateVerificationCode,
  signJwtToken,
  toPublicUser,
} from '../utils/auth.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';
import { oauthRouter } from './oauth.routes.js';

export const authRouter = Router();

const VERIFICATION_EXPIRY_MS = 15 * 60 * 1000; // 15 minutos
const PASSWORD_RESET_EXPIRY_MS = 15 * 60 * 1000; // 15 minutos
const MAX_PASSWORD_RESET_ATTEMPTS = 5;

function hashResetCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim()).digest('hex');
}

/**
 * Comprueba de forma insensible a mayúsculas/minúsculas si un alias (`username`) ya está en uso.
 */
async function isUsernameTaken(username: string, excludeUserId?: string): Promise<boolean> {
  const normalizedTarget = username.trim().toLowerCase();
  const candidates = await prisma.user.findMany({
    select: { id: true, username: true },
  });
  return candidates.some(
    (u) => u.username.toLowerCase() === normalizedTarget && u.id !== excludeUserId,
  );
}

// Montar rutas OAuth 2.0 (Google / Discord) bajo /api/auth/oauth
authRouter.use('/oauth', oauthRouter);

/**
 * GET /api/auth/config
 * Endpoint público ligero que expone qué proveedores OAuth están habilitados por el Administrador.
 */
authRouter.get(
  '/config',
  asyncHandler(async (_req, res) => {
    const config = await platformService.getAuthPublicConfig();
    res.json(config);
  }),
);

/**
 * GET /api/auth/check-username?username=mi_alias
 * Verifica en tiempo real si un alias/nombre de usuario único está disponible.
 */
authRouter.get(
  '/check-username',
  asyncHandler(async (req, res) => {
    const raw = typeof req.query['username'] === 'string' ? req.query['username'] : '';
    const parsed = UsernameSchema.safeParse(raw);
    if (!parsed.success) {
      res.json({
        available: false,
        reason: parsed.error.issues[0]?.message ?? 'Alias inválido.',
      });
      return;
    }

    const taken = await isUsernameTaken(parsed.data);
    res.json({
      available: !taken,
      reason: taken ? 'Este alias ya está en uso por otra cuenta.' : null,
    });
  }),
);

/**
 * POST /api/auth/register
 * Registro público de nuevos streamers:
 * - Valida alias único (`username`) y aceptación obligatoria de Términos y Condiciones (`acceptedTermsAt`).
 * - Genera código de verificación de 6 dígitos y lo envía vía SMTP (o lo imprime en consola en desarrollo).
 */
authRouter.post(
  '/register',
  asyncHandler(async (req, res) => {
    const input = RegisterSchema.parse(req.body);

    const existingEmail = await prisma.user.findUnique({ where: { email: input.email } });
    if (existingEmail) {
      throw new AppError(
        409,
        'Ya existe una cuenta registrada con ese correo electrónico.',
        'EMAIL_ALREADY_EXISTS',
      );
    }

    if (await isUsernameTaken(input.username)) {
      throw new AppError(
        409,
        `El alias "@${input.username}" ya está en uso. Elige otro nombre de usuario único.`,
        'USERNAME_ALREADY_EXISTS',
      );
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const verificationCode = generateVerificationCode();
    const verificationExpiresAt = new Date(Date.now() + VERIFICATION_EXPIRY_MS);

    const user = await prisma.user.create({
      data: {
        username: input.username,
        name: input.name?.trim() || input.username,
        email: input.email,
        passwordHash,
        role: 'STREAMER',
        isActive: true,
        emailVerified: false,
        emailVerificationCode: verificationCode,
        emailVerificationExpiresAt: verificationExpiresAt,
        acceptedTermsAt: new Date(),
        subscriptionStatus: 'FREE',
        allowedMenus: JSON.stringify(DEFAULT_ALLOWED_MENUS),
        tiktokUsername: null,
        robloxUsername: null,
        countryCode: normalizeCountryCode(input.countryCode),
      },
    });

    const delivery = await emailService.sendVerificationEmail({
      to: user.email,
      userName: user.name,
      username: user.username,
      code: verificationCode,
    });

    res.status(201).json({
      requiresEmailVerification: true,
      email: user.email,
      message:
        delivery.deliveredVia === 'smtp'
          ? `Hemos enviado un código de 6 dígitos a ${user.email}. Ingrésalo para activar tu cuenta.`
          : `Cuenta creada. Revisa tu correo (o la consola del servidor en modo desarrollo) para ingresar el código de 6 dígitos.`,
    });
  }),
);

/**
 * POST /api/auth/verify-email
 * Valida el código de 6 dígitos, marca `emailVerified = true` y entrega el JWT de acceso.
 */
authRouter.post(
  '/verify-email',
  asyncHandler(async (req, res) => {
    const input = VerifyEmailSchema.parse(req.body);

    const user = await prisma.user.findUnique({ where: { email: input.email } });
    if (!user) {
      throw new AppError(404, 'No existe ninguna cuenta asociada a ese correo.', 'USER_NOT_FOUND');
    }

    if (!user.isActive) {
      throw new AppError(
        403,
        'Tu cuenta está inhabilitada. Contacta a un administrador.',
        'ACCOUNT_DISABLED',
      );
    }

    if (user.emailVerified) {
      const sessionMinutes = await platformService.getSessionExpirationMinutes();
      const token = signJwtToken(user, { expiresInSeconds: sessionMinutes * 60 });
      res.json({ token, user: toPublicUser(user) });
      return;
    }

    if (!user.emailVerificationCode || user.emailVerificationCode !== input.code) {
      throw new AppError(
        400,
        'El código de verificación es incorrecto. Verifica los 6 dígitos e inténtalo nuevamente.',
        'INVALID_VERIFICATION_CODE',
      );
    }

    if (
      user.emailVerificationExpiresAt &&
      user.emailVerificationExpiresAt.getTime() < Date.now()
    ) {
      throw new AppError(
        400,
        'El código de verificación ha expirado. Solicita un nuevo código.',
        'VERIFICATION_CODE_EXPIRED',
      );
    }

    const verifiedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        emailVerificationCode: null,
        emailVerificationExpiresAt: null,
      },
    });

    void emailService
      .sendWelcomeEmail({
        to: verifiedUser.email,
        userName: verifiedUser.name,
      })
      .catch((err: unknown) => {
        console.error('[Auth] Error enviando correo de bienvenida tras verificación:', err);
      });

    const sessionMinutes = await platformService.getSessionExpirationMinutes();
    const token = signJwtToken(verifiedUser, { expiresInSeconds: sessionMinutes * 60 });
    res.json({
      token,
      user: toPublicUser(verifiedUser),
    });
  }),
);

/**
 * POST /api/auth/resend-verification
 * Genera y reenvía un nuevo código de verificación de 6 dígitos.
 */
authRouter.post(
  '/resend-verification',
  asyncHandler(async (req, res) => {
    const input = ResendVerificationSchema.parse(req.body);

    const user = await prisma.user.findUnique({ where: { email: input.email } });
    if (!user) {
      throw new AppError(404, 'No se encontró una cuenta con ese correo.', 'USER_NOT_FOUND');
    }

    if (user.emailVerified) {
      res.json({
        ok: true,
        alreadyVerified: true,
        message: 'Tu correo ya está verificado. Puedes iniciar sesión.',
      });
      return;
    }

    const verificationCode = generateVerificationCode();
    const verificationExpiresAt = new Date(Date.now() + VERIFICATION_EXPIRY_MS);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerificationCode: verificationCode,
        emailVerificationExpiresAt: verificationExpiresAt,
      },
    });

    const delivery = await emailService.sendVerificationEmail({
      to: user.email,
      userName: user.name,
      username: user.username,
      code: verificationCode,
    });

    res.json({
      ok: true,
      alreadyVerified: false,
      message:
        delivery.deliveredVia === 'smtp'
          ? `Hemos reenviado un nuevo código de 6 dígitos a ${user.email}.`
          : 'Nuevo código de 6 dígitos generado. Revísalo en tu correo o en la consola del servidor.',
    });
  }),
);

/**
 * POST /api/auth/login
 * Inicia sesión validando credenciales, `isActive === true` y `emailVerified === true`.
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

    if (!user.emailVerified) {
      throw new AppError(
        403,
        'Debes confirmar tu correo electrónico con el código de 6 dígitos antes de iniciar sesión.',
        'EMAIL_NOT_VERIFIED',
        { email: user.email },
      );
    }

    const expiresInSeconds = input.rememberMe
      ? REMEMBER_ME_EXPIRES_IN_SECONDS
      : (await platformService.getSessionExpirationMinutes()) * 60;

    const token = signJwtToken(user, { expiresInSeconds });
    res.json({
      token,
      user: toPublicUser(user),
      expiresInSeconds,
    });
  }),
);

/**
 * POST /api/auth/forgot-password
 * Inicia la recuperación de contraseña generando un código de 6 dígitos (15 min de validez)
 * enviado mediante la plantilla `PASSWORD_RESET`. Por seguridad siempre responde éxito genérico.
 */
authRouter.post(
  '/forgot-password',
  asyncHandler(async (req, res) => {
    const input = ForgotPasswordSchema.parse(req.body);
    const genericMessage =
      'Si el correo electrónico está registrado y activo en TikSync, recibirás un código de recuperación de 6 dígitos en los próximos minutos.';

    const user = await prisma.user.findUnique({ where: { email: input.email } });
    if (!user || !user.isActive) {
      res.json({ ok: true, message: genericMessage });
      return;
    }

    const resetCode = generateVerificationCode();
    const resetCodeHash = hashResetCode(resetCode);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_EXPIRY_MS);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        resetPasswordCode: resetCodeHash,
        resetPasswordExpiresAt: expiresAt,
        resetPasswordAttempts: 0,
        resetPasswordVerified: false,
      },
    });

    await emailService.sendPasswordResetEmail({
      to: user.email,
      userName: user.name,
      username: user.username,
      code: resetCode,
      expiresMinutes: 15,
    });

    res.json({ ok: true, message: genericMessage });
  }),
);

/**
 * POST /api/auth/verify-reset-code
 * Valida intentos máximos (5), vigencia (15 min) y coincidencia del código de recuperación.
 */
authRouter.post(
  '/verify-reset-code',
  asyncHandler(async (req, res) => {
    const input = VerifyResetCodeSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: input.email } });

    if (
      !user ||
      !user.isActive ||
      !user.resetPasswordCode ||
      !user.resetPasswordExpiresAt
    ) {
      throw new AppError(
        400,
        'El código de recuperación es inválido o ya no está vigente. Solicita uno nuevo.',
        'INVALID_RESET_CODE',
      );
    }

    if (user.resetPasswordExpiresAt.getTime() < Date.now()) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          resetPasswordCode: null,
          resetPasswordExpiresAt: null,
          resetPasswordAttempts: 0,
          resetPasswordVerified: false,
        },
      });
      throw new AppError(
        400,
        'El código de recuperación ha expirado (15 minutos). Solicita un código nuevo.',
        'RESET_CODE_EXPIRED',
      );
    }

    if (user.resetPasswordAttempts >= MAX_PASSWORD_RESET_ATTEMPTS) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          resetPasswordCode: null,
          resetPasswordExpiresAt: null,
          resetPasswordVerified: false,
        },
      });
      throw new AppError(
        400,
        'Has superado el máximo de 5 intentos fallidos. El código fue invalidado; solicita uno nuevo.',
        'RESET_CODE_MAX_ATTEMPTS',
      );
    }

    const incomingHash = hashResetCode(input.code);
    if (incomingHash !== user.resetPasswordCode) {
      const nextAttempts = user.resetPasswordAttempts + 1;
      const exceeded = nextAttempts >= MAX_PASSWORD_RESET_ATTEMPTS;

      await prisma.user.update({
        where: { id: user.id },
        data: exceeded
          ? {
              resetPasswordCode: null,
              resetPasswordExpiresAt: null,
              resetPasswordAttempts: nextAttempts,
              resetPasswordVerified: false,
            }
          : {
              resetPasswordAttempts: nextAttempts,
            },
      });

      if (exceeded) {
        throw new AppError(
          400,
          'Superaste los 5 intentos fallidos. El código ha sido invalidado por seguridad; solicita uno nuevo.',
          'RESET_CODE_MAX_ATTEMPTS',
        );
      }

      const remaining = MAX_PASSWORD_RESET_ATTEMPTS - nextAttempts;
      throw new AppError(
        400,
        `El código ingresado es incorrecto. Te quedan ${remaining} intento${remaining === 1 ? '' : 's'}.`,
        'INVALID_RESET_CODE',
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        resetPasswordVerified: true,
      },
    });

    res.json({
      ok: true,
      verified: true,
      message: 'Código verificado correctamente. Ahora puedes establecer tu nueva contraseña.',
    });
  }),
);

/**
 * POST /api/auth/reset-password
 * Verifica que el código esté validado y vigente, actualiza `passwordHash` con bcryptjs
 * y limpia todos los campos de recuperación.
 */
authRouter.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    const input = ResetPasswordSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: input.email } });

    if (
      !user ||
      !user.isActive ||
      !user.resetPasswordCode ||
      !user.resetPasswordExpiresAt
    ) {
      throw new AppError(
        400,
        'La sesión de recuperación no es válida o ya fue utilizada. Solicita un nuevo código.',
        'INVALID_RESET_SESSION',
      );
    }

    if (user.resetPasswordExpiresAt.getTime() < Date.now()) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          resetPasswordCode: null,
          resetPasswordExpiresAt: null,
          resetPasswordAttempts: 0,
          resetPasswordVerified: false,
        },
      });
      throw new AppError(
        400,
        'El código de recuperación ha expirado. Solicita uno nuevo.',
        'RESET_CODE_EXPIRED',
      );
    }

    if (!user.resetPasswordVerified) {
      throw new AppError(
        400,
        'Debes confirmar primero tu código de 6 dígitos antes de cambiar tu contraseña.',
        'RESET_CODE_NOT_VERIFIED',
      );
    }

    if (user.resetPasswordAttempts >= MAX_PASSWORD_RESET_ATTEMPTS) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          resetPasswordCode: null,
          resetPasswordExpiresAt: null,
          resetPasswordVerified: false,
        },
      });
      throw new AppError(
        400,
        'Superaste el límite de intentos fallidos. Solicita un nuevo código.',
        'RESET_CODE_MAX_ATTEMPTS',
      );
    }

    const incomingHash = hashResetCode(input.code);
    if (incomingHash !== user.resetPasswordCode) {
      const nextAttempts = user.resetPasswordAttempts + 1;
      const exceeded = nextAttempts >= MAX_PASSWORD_RESET_ATTEMPTS;
      await prisma.user.update({
        where: { id: user.id },
        data: exceeded
          ? {
              resetPasswordCode: null,
              resetPasswordExpiresAt: null,
              resetPasswordAttempts: nextAttempts,
              resetPasswordVerified: false,
            }
          : {
              resetPasswordAttempts: nextAttempts,
            },
      });
      throw new AppError(
        400,
        'El código de recuperación no coincide. Solicita uno nuevo e inténtalo otra vez.',
        'INVALID_RESET_CODE',
      );
    }

    const newPasswordHash = await bcrypt.hash(input.newPassword, 10);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newPasswordHash,
        resetPasswordCode: null,
        resetPasswordExpiresAt: null,
        resetPasswordAttempts: 0,
        resetPasswordVerified: false,
      },
    });

    res.json({
      ok: true,
      message: 'Tu contraseña ha sido restablecida exitosamente. Ya puedes iniciar sesión.',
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
    await subscriptionService.syncExpiredSubscriptions(user.id);
    const freshUser = await prisma.user.findUnique({ where: { id: user.id } });
    res.json({ user: toPublicUser(freshUser ?? user) });
  }),
);

/**
 * DELETE /api/auth/me
 * Elimina permanentemente la cuenta del usuario autenticado con validaciones de seguridad,
 * borrado ordenado en cascada dentro de una transacción y desconexión de sesiones activas.
 */
authRouter.delete(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = getAuthUser(res);
    const input = DeleteAccountSchema.parse(req.body ?? {});

    // 1. Impedir eliminar la única cuenta de Administrador activa
    if (currentUser.role === 'ADMIN') {
      const activeAdminsCount = await prisma.user.count({
        where: {
          role: 'ADMIN',
          isActive: true,
        },
      });
      if (activeAdminsCount <= 1) {
        throw new AppError(
          409,
          'No puedes eliminar la única cuenta de Administrador activa.',
          'LAST_ACTIVE_ADMIN_FORBIDDEN',
        );
      }
    }

    // 2. Verificar identidad según método de registro (contraseña local vs OAuth Google/Discord)
    const usesLocalPassword =
      !currentUser.oauthProvider && currentUser.passwordHash.trim().length > 0;

    if (usesLocalPassword) {
      if (!input.password) {
        throw new AppError(
          400,
          'Debes ingresar tu contraseña actual para confirmar la eliminación de tu cuenta.',
          'PASSWORD_REQUIRED',
        );
      }

      const isPasswordValid = await bcrypt.compare(input.password, currentUser.passwordHash);
      if (!isPasswordValid) {
        throw new AppError(
          400,
          'La contraseña ingresada es incorrecta. Verifica e inténtalo de nuevo.',
          'INVALID_PASSWORD',
        );
      }
    } else {
      if ((input.confirmationText ?? '').trim() !== 'ELIMINAR') {
        throw new AppError(
          400,
          'Debes escribir exactamente "ELIMINAR" para confirmar la eliminación de tu cuenta.',
          'CONFIRMATION_TEXT_INVALID',
        );
      }
    }

    const userId = currentUser.id;
    const userEmail = currentUser.email;
    const userName = currentUser.name;

    // 3. Borrado ordenado en cascada y anonimización dentro de transacción atómica
    await prisma.$transaction(async (tx) => {
      if (currentUser.role === 'ADMIN') {
        const remainingActiveAdmins = await tx.user.count({
          where: {
            role: 'ADMIN',
            isActive: true,
            id: { not: userId },
          },
        });
        if (remainingActiveAdmins === 0) {
          throw new AppError(
            409,
            'No puedes eliminar la única cuenta de Administrador activa.',
            'LAST_ACTIVE_ADMIN_FORBIDDEN',
          );
        }
      }

      await tx.userSubscription.deleteMany({ where: { userId } });
      await tx.eventMapping.deleteMany({ where: { userId } });
      await tx.streamerGameConfig.deleteMany({ where: { userId } });
      await tx.gameFeedback.deleteMany({ where: { userId } });
      await tx.eventLog.updateMany({
        where: { userId },
        data: {
          userId: null,
          targetRobloxUsername: null,
        },
      });
      await tx.user.delete({ where: { id: userId } });
    });

    // 4. Desconectar sesiones activas de TikTok Live, colas en memoria y WebSockets
    await tiktokManager.disconnectUser(userId, 'Cuenta eliminada por el usuario.');
    eventQueueService.clearForUser(userId);
    realtimeHub.disconnectUserSockets(userId);
    sessionStateService.removeUser(userId);

    // 5. Enviar correo de confirmación de eliminación de cuenta de forma no bloqueante
    const deletedAt = new Date().toLocaleString('es-ES', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    void sendTemplatedEmail('ACCOUNT_DELETED', userEmail, {
      userName,
      email: userEmail,
      deletedAt,
    }).catch((err: unknown) => {
      console.error(
        '[Auth] Error enviando correo de confirmación de eliminación de cuenta:',
        err,
      );
    });

    res.status(200).json({
      ok: true,
      message: 'Tu cuenta ha sido eliminada permanentemente.',
    });
  }),
);

/**
 * PATCH /api/auth/profile
 * Permite al usuario actualizar su alias único, nombre, @usuario_tiktok, robloxUsername y país.
 */
authRouter.patch(
  '/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = getAuthUser(res);
    const input = UpdateProfileSchema.parse(req.body);

    if (
      input.username !== undefined &&
      input.username.toLowerCase() !== currentUser.username.toLowerCase()
    ) {
      if (await isUsernameTaken(input.username, currentUser.id)) {
        throw new AppError(
          409,
          `El alias "@${input.username}" ya está siendo usado por otra cuenta.`,
          'USERNAME_ALREADY_EXISTS',
        );
      }
    }

    const updated = await prisma.user.update({
      where: { id: currentUser.id },
      data: {
        ...(input.username !== undefined ? { username: input.username } : {}),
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
