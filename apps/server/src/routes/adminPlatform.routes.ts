import { Router } from 'express';
import {
  TestEmailTemplateSchema,
  TestPlatformEmailSchema,
  UpdateEmailTemplateSchema,
  UpdatePlatformSettingsSchema,
} from '@tiksync/shared';
import { getAuthUser } from '../middleware/auth.js';
import { emailTemplateService } from '../services/email/emailTemplateService.js';
import { emailService } from '../services/emailService.js';
import { platformService } from '../services/platformService.js';
import { asyncHandler, requireRouteParam } from '../utils/errors.js';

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
 * Actualiza SMTP, anticipación de aviso de prueba, OAuth, Pasarelas de Pago, Términos y Redes Sociales.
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

// ============================================================================
// Plantillas de Correo Editables y Activables (/api/admin/platform/email-templates)
// ============================================================================

/**
 * GET /api/admin/platform/email-templates
 * Lista las 10 plantillas automáticas de correo del sistema.
 */
adminPlatformRouter.get(
  '/email-templates',
  asyncHandler(async (_req, res) => {
    const templates = await emailTemplateService.listTemplates();
    res.json({ templates });
  }),
);

/**
 * PATCH /api/admin/platform/email-templates/:key
 * Actualiza estado (`isActive`), asunto (`subject`) y/o cuerpo HTML (`bodyHtml`).
 */
adminPlatformRouter.patch(
  '/email-templates/:key',
  asyncHandler(async (req, res) => {
    const key = requireRouteParam(req.params['key'], 'key');
    const input = UpdateEmailTemplateSchema.parse(req.body);
    const template = await emailTemplateService.updateTemplate(key, input);
    res.json({ template });
  }),
);

/**
 * POST /api/admin/platform/email-templates/:key/restore
 * Restaura el asunto y cuerpo HTML desde `defaultSubject` y `defaultBodyHtml`.
 */
adminPlatformRouter.post(
  '/email-templates/:key/restore',
  asyncHandler(async (req, res) => {
    const key = requireRouteParam(req.params['key'], 'key');
    const template = await emailTemplateService.restoreTemplate(key);
    res.json({
      template,
      message: `Plantilla "${template.name}" restaurada a su diseño original.`,
    });
  }),
);

/**
 * POST /api/admin/platform/email-templates/:key/test
 * Envía un correo de prueba real con datos ficticios al correo del administrador autenticado.
 */
adminPlatformRouter.post(
  '/email-templates/:key/test',
  asyncHandler(async (req, res) => {
    const adminUser = getAuthUser(res);
    const key = requireRouteParam(req.params['key'], 'key');
    const input = TestEmailTemplateSchema.parse(req.body ?? {});
    const targetEmail = input.to || adminUser.email;

    const result = await emailService.sendTemplateTestEmail({
      rawKey: key,
      to: targetEmail,
      subjectOverride: input.subject,
      bodyHtmlOverride: input.bodyHtml,
    });

    res.json({
      ok: true,
      to: result.to,
      key: result.key,
      source: result.source,
      message: `Correo de prueba enviado a ${result.to} con datos de ejemplo.`,
    });
  }),
);
