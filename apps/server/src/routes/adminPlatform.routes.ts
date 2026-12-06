import { Router } from 'express';
import { TestPlatformEmailSchema, UpdatePlatformSettingsSchema } from '@tiksync/shared';
import { getAuthUser } from '../middleware/auth.js';
import { emailService } from '../services/emailService.js';
import { platformService } from '../services/platformService.js';
import { asyncHandler } from '../utils/errors.js';

export const adminPlatformRouter = Router();

/**
 * GET /api/admin/platform
 * Devuelve la configuración completa de la plataforma para el editor Admin (sin secretos reales).
 */
adminPlatformRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const config = await platformService.getAdminConfig();
    res.json(config);
  }),
);

/**
 * PUT /api/admin/platform
 * Actualiza SMTP, OAuth, Pasarelas de Pago, Términos y Condiciones y Redes Sociales.
 */
adminPlatformRouter.put(
  '/',
  asyncHandler(async (req, res) => {
    const input = UpdatePlatformSettingsSchema.parse(req.body);
    const updated = await platformService.updateSettings(input);
    res.json(updated);
  }),
);

/**
 * POST /api/admin/platform/test-email
 * Envía un correo de prueba utilizando la configuración SMTP guardada en `PlatformSetting`.
 */
adminPlatformRouter.post(
  '/test-email',
  asyncHandler(async (req, res) => {
    const adminUser = getAuthUser(res);
    const input = TestPlatformEmailSchema.parse(req.body ?? {});
    const smtpConfig = await platformService.getRuntimeSmtpConfig();
    const targetEmail = input.to || smtpConfig.adminNotificationEmail || adminUser.email;

    const result = await emailService.sendTestEmail(targetEmail);
    res.json({
      ok: true,
      to: result.to,
      source: result.source,
      message: `Correo de prueba enviado correctamente a ${result.to}.`,
    });
  }),
);
