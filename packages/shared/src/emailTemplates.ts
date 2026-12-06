import { z } from 'zod';

/**
 * Claves oficiales de las 10 plantillas de correo automáticas de TikSync.
 */
export const EMAIL_TEMPLATE_KEYS = [
  'WELCOME',
  'VERIFICATION',
  'PASSWORD_RESET',
  'ADMIN_PAYMENT_REVIEW',
  'PAYMENT_REJECTED',
  'MANUAL_PLAN_ASSIGNED',
  'INVOICE',
  'TRIAL_STARTED',
  'TRIAL_EXPIRING',
  'ACCOUNT_DELETED',
] as const;

export const EmailTemplateKeySchema = z.enum(EMAIL_TEMPLATE_KEYS);
export type EmailTemplateKey = z.infer<typeof EmailTemplateKeySchema>;

export const EmailTemplateDtoSchema = z.object({
  id: z.string().uuid(),
  key: EmailTemplateKeySchema,
  name: z.string(),
  description: z.string(),
  isActive: z.boolean(),
  subject: z.string(),
  bodyHtml: z.string(),
  defaultSubject: z.string(),
  defaultBodyHtml: z.string(),
  availableVariables: z.array(z.string()),
  updatedAt: z.string().datetime(),
});
export type EmailTemplateDto = z.infer<typeof EmailTemplateDtoSchema>;

export const UpdateEmailTemplateSchema = z
  .object({
    isActive: z.boolean().optional(),
    subject: z
      .string()
      .trim()
      .min(3, 'El asunto del correo debe tener al menos 3 caracteres')
      .max(250, 'El asunto del correo no puede superar 250 caracteres')
      .optional(),
    bodyHtml: z
      .string()
      .trim()
      .min(10, 'El cuerpo HTML de la plantilla debe tener al menos 10 caracteres')
      .max(100_000, 'El cuerpo HTML de la plantilla es demasiado extenso')
      .optional(),
  })
  .refine(
    (data) =>
      data.isActive !== undefined || data.subject !== undefined || data.bodyHtml !== undefined,
    { message: 'Debes enviar al menos un campo para actualizar la plantilla' },
  );
export type UpdateEmailTemplateInput = z.infer<typeof UpdateEmailTemplateSchema>;

export const TestEmailTemplateSchema = z.object({
  to: z
    .string()
    .trim()
    .email('Ingresa un correo electrónico válido para la prueba')
    .max(160)
    .optional(),
  subject: z.string().trim().min(1).max(250).optional(),
  bodyHtml: z.string().trim().min(1).max(100_000).optional(),
});
export type TestEmailTemplateInput = z.infer<typeof TestEmailTemplateSchema>;

/**
 * Datos ficticios de ejemplo para vista previa en el panel de Administración
 * y pruebas de envío real de cada plantilla.
 */
export const EMAIL_TEMPLATE_SAMPLE_VARIABLES: Record<EmailTemplateKey, Record<string, string>> = {
  WELCOME: {
    userName: 'Alex Streamer',
    email: 'alex@streamer.gg',
    loginUrl: 'http://localhost:5173/login',
  },
  VERIFICATION: {
    userName: 'Alex Streamer',
    username: 'alex_live',
    code: '482916',
    expiresMinutes: '15',
  },
  PASSWORD_RESET: {
    userName: 'Alex Streamer',
    username: 'alex_live',
    code: '739204',
    expiresMinutes: '15',
  },
  ADMIN_PAYMENT_REVIEW: {
    userName: 'Alex Streamer',
    username: 'alex_live',
    userEmail: 'alex@streamer.gg',
    planName: 'Plan Pro Caos',
    amount: '$15.99 USD',
    paymentMethod: 'Binance Pay',
    reference: 'BNP-994827163',
    prorationInfo: 'Upgrade desde Plan Básico (Saldo a favor: -$4.00 USD por 12 días restantes)',
  },
  PAYMENT_REJECTED: {
    userName: 'Alex Streamer',
    username: 'alex_live',
    planName: 'Plan Pro Caos',
    amount: '$15.99 USD',
    reference: 'BNP-994827163',
    reason: 'El número de referencia no coincide con ningún pago recibido. Por favor verifica tu comprobante.',
  },
  MANUAL_PLAN_ASSIGNED: {
    userName: 'Alex Streamer',
    username: 'alex_live',
    planName: 'Plan Pro Caos',
    durationDays: '30',
    bonusDays: '5',
    startsAt: '06 de diciembre de 2026',
    expiresAt: '10 de enero de 2027',
    gamesList: 'Obby Caótico TikTok, Torre Interactiva',
    note: 'Activación promocional por equipo TikSync',
  },
  INVOICE: {
    receiptNumber: 'TS-20261206-A1B2C3D4',
    userName: 'Alex Streamer',
    username: 'alex_live',
    userEmail: 'alex@streamer.gg',
    planName: 'Plan Pro Caos',
    basePrice: '$19.99 USD',
    discountInfo: 'Descuento del plan (-20%): -$4.00 USD',
    prorationInfo: 'Saldo a favor (12 días de Plan Básico): -$3.50 USD',
    amount: '$12.49 USD',
    durationDays: '30',
    bonusDays: '5',
    paymentMethod: 'PayPal',
    reference: 'PP-ORDER-8374921',
    startsAt: '06 de diciembre de 2026',
    expiresAt: '10 de enero de 2027',
    gamesList: 'Obby Caótico TikTok, Torre Interactiva',
  },
  TRIAL_STARTED: {
    userName: 'Alex Streamer',
    planName: 'Plan Pro Caos',
    trialDays: '7',
    amount: '$0.00 (Período de Prueba Gratuita)',
    startsAt: '06 de diciembre de 2026',
    expiresAt: '13 de diciembre de 2026',
    gamesList: 'Obby Caótico TikTok, Torre Interactiva',
  },
  TRIAL_EXPIRING: {
    userName: 'Alex Streamer',
    username: 'alex_live',
    planName: 'Plan Pro Caos',
    daysLeft: '2',
    expiresAt: '08 de diciembre de 2026',
  },
  ACCOUNT_DELETED: {
    userName: 'Alex Streamer',
    email: 'alex@streamer.gg',
    deletedAt: '06 de diciembre de 2026, 18:00',
  },
};
