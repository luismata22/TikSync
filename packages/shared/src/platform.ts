import { z } from 'zod';
import {
  MenuKeySchema,
  PayPalModeSchema,
  RobloxCreatorTypeSchema,
  SocialPlatformKeySchema,
  type MenuKey,
  type SocialPlatformKey,
} from './enums.js';

const OptionalTrimmedStringSchema = z
  .string()
  .trim()
  .max(500)
  .transform((v) => (v.length > 0 ? v : null))
  .nullable()
  .optional();

const OptionalEmailStringSchema = z
  .string()
  .trim()
  .max(160)
  .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
    message: 'Correo electrónico inválido',
  })
  .transform((v) => (v.length > 0 ? v.toLowerCase() : null))
  .nullable()
  .optional();

const OptionalNumericIdStringSchema = z
  .string()
  .trim()
  .max(64)
  .refine((v) => v === '' || /^\d+$/.test(v), {
    message: 'El ID numérico de creador en Roblox solo debe contener dígitos',
  })
  .transform((v) => (v.length > 0 ? v : null))
  .nullable()
  .optional();

const OptionalPortSchema = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === null || val === undefined || val === '') return null;
    const parsed = typeof val === 'number' ? val : Number.parseInt(val.trim(), 10);
    return Number.isNaN(parsed) ? Number.NaN : parsed;
  })
  .refine((val) => val === null || (Number.isInteger(val) && val >= 1 && val <= 65535), {
    message: 'El puerto SMTP debe ser un entero entre 1 y 65535',
  })
  .optional();

/**
 * Enlace de red social oficial de TikSync gestionado por el Administrador.
 */
export const SocialLinkItemSchema = z.object({
  key: SocialPlatformKeySchema,
  label: z.string().trim().min(1).max(40),
  url: z
    .string()
    .trim()
    .max(300)
    .refine(
      (value) => value === '' || /^https?:\/\/.+/i.test(value),
      'La URL debe comenzar por http:// o https:// (o dejarse vacía)',
    ),
  isActive: z.boolean(),
  showComingSoon: z.boolean().default(false),
});
export type SocialLinkItem = z.infer<typeof SocialLinkItemSchema>;

export const DEFAULT_SOCIAL_LINKS: SocialLinkItem[] = [
  { key: 'tiktok', label: 'TikTok', url: '', isActive: true, showComingSoon: true },
  { key: 'discord', label: 'Discord', url: '', isActive: true, showComingSoon: true },
  { key: 'youtube', label: 'YouTube', url: '', isActive: true, showComingSoon: true },
  { key: 'instagram', label: 'Instagram', url: '', isActive: true, showComingSoon: true },
  { key: 'x', label: 'X', url: '', isActive: true, showComingSoon: true },
];

export const PlatformPublicConfigSchema = z.object({
  termsAndConditions: z.string(),
  termsUpdatedAt: z.string().datetime(),
  socialLinks: z.array(SocialLinkItemSchema),
});
export type PlatformPublicConfig = z.infer<typeof PlatformPublicConfigSchema>;

/**
 * Configuración completa visible en el panel de Administración.
 * Por seguridad nunca incluye los valores reales de contraseñas o Secret Keys:
 * únicamente devuelve banderas booleanas `has*`.
 */
export const PlatformAdminConfigSchema = PlatformPublicConfigSchema.extend({
  smtpHost: z.string().nullable(),
  smtpPort: z.number().int().nullable(),
  smtpSecure: z.boolean(),
  smtpUser: z.string().nullable(),
  hasSmtpPass: z.boolean(),
  smtpFrom: z.string().nullable(),
  adminNotificationEmail: z.string().nullable(),
  trialWarningDaysBefore: z.number().int().min(1).max(30),
  enableGoogleAuth: z.boolean(),
  enableDiscordAuth: z.boolean(),
  sessionExpirationMinutes: z.number().int().min(5).max(43200),
  googleClientId: z.string().nullable(),
  hasGoogleClientSecret: z.boolean(),
  discordClientId: z.string().nullable(),
  hasDiscordClientSecret: z.boolean(),
  paypalClientId: z.string().nullable(),
  hasPaypalClientSecret: z.boolean(),
  paypalMode: PayPalModeSchema,
  binancePayApiKey: z.string().nullable(),
  hasBinancePaySecretKey: z.boolean(),
  hasRobloxOpenCloudKey: z.boolean(),
  robloxCreatorType: RobloxCreatorTypeSchema,
  robloxCreatorId: z.string().nullable(),
  hasTiktokSignApiKey: z.boolean(),
  hasTiktokSessionId: z.boolean(),
});
export type PlatformAdminConfig = z.infer<typeof PlatformAdminConfigSchema>;

export const UpdatePlatformSettingsSchema = z.object({
  termsAndConditions: z
    .string()
    .trim()
    .min(10, 'Los Términos y Condiciones deben tener al menos 10 caracteres')
    .max(50_000, 'El texto de Términos y Condiciones es demasiado extenso')
    .optional(),
  socialLinks: z.array(SocialLinkItemSchema).min(1).max(10).optional(),

  // SMTP y Notificaciones
  smtpHost: OptionalTrimmedStringSchema,
  smtpPort: OptionalPortSchema,
  smtpSecure: z.boolean().optional(),
  smtpUser: OptionalTrimmedStringSchema,
  smtpPass: z.string().max(500).nullable().optional(),
  smtpFrom: OptionalTrimmedStringSchema,
  adminNotificationEmail: OptionalEmailStringSchema,
  trialWarningDaysBefore: z
    .coerce.number()
    .int('Los días de anticipación deben ser un número entero')
    .min(1, 'Los días de anticipación deben ser al menos 1')
    .max(30, 'Los días de anticipación no pueden superar 30')
    .optional(),

  // Autenticación, OAuth 2.0 y Sesiones
  enableGoogleAuth: z.boolean().optional(),
  enableDiscordAuth: z.boolean().optional(),
  sessionExpirationMinutes: z
    .coerce.number()
    .int('El tiempo de expiración debe ser un número entero en minutos')
    .min(5, 'El tiempo mínimo de sesión es de 5 minutos')
    .max(43200, 'El tiempo máximo de sesión estándar es de 30 días (43200 minutos)')
    .optional(),
  googleClientId: OptionalTrimmedStringSchema,
  googleClientSecret: z.string().max(500).nullable().optional(),
  discordClientId: OptionalTrimmedStringSchema,
  discordClientSecret: z.string().max(500).nullable().optional(),

  // Pasarelas de Pago (PayPal y Binance Pay)
  paypalClientId: OptionalTrimmedStringSchema,
  paypalClientSecret: z.string().max(500).nullable().optional(),
  paypalMode: PayPalModeSchema.optional(),
  binancePayApiKey: OptionalTrimmedStringSchema,
  binancePaySecretKey: z.string().max(500).nullable().optional(),

  // Roblox Open Cloud (Subida Automática de Imágenes de Regalos)
  robloxOpenCloudKey: z.string().max(2000).nullable().optional(),
  robloxCreatorType: RobloxCreatorTypeSchema.optional(),
  robloxCreatorId: OptionalNumericIdStringSchema,

  // Conexión TikTok Live (Euler Stream & Sesión +18)
  tiktokSignApiKey: z.string().max(1000).nullable().optional(),
  clearTiktokSignApiKey: z.boolean().optional(),
  tiktokSessionId: z.string().max(1000).nullable().optional(),
  clearTiktokSessionId: z.boolean().optional(),
});
export type UpdatePlatformSettingsInput = z.infer<typeof UpdatePlatformSettingsSchema>;

export const TestPlatformEmailSchema = z.object({
  to: z
    .string()
    .trim()
    .email('Ingresa un correo electrónico válido para la prueba')
    .max(160)
    .optional(),
});
export type TestPlatformEmailInput = z.infer<typeof TestPlatformEmailSchema>;

export const OAuthProvidersStatusSchema = z.object({
  google: z.boolean(),
  discord: z.boolean(),
});
export type OAuthProvidersStatus = z.infer<typeof OAuthProvidersStatusSchema>;

export const AuthPublicConfigSchema = z.object({
  enableGoogleAuth: z.boolean(),
  enableDiscordAuth: z.boolean(),
  googleConfigured: z.boolean().optional(),
  discordConfigured: z.boolean().optional(),
});
export type AuthPublicConfig = z.infer<typeof AuthPublicConfigSchema>;

export interface MenuPermissionDefinition {
  key: MenuKey;
  label: string;
  description: string;
}

export const MENU_PERMISSION_DEFINITIONS: readonly MenuPermissionDefinition[] = [
  {
    key: 'dashboard',
    label: 'Control en Vivo',
    description: 'Conexión TikTok Live, cola de eventos, feed y simulador.',
  },
  {
    key: 'games',
    label: 'Juegos Disponibles',
    description: 'Catálogo de juegos interactivos activos y selección rápida.',
  },
  {
    key: 'configurator',
    label: 'Regalos y Reglas',
    description: 'Configurador visual de regalos, bandos y acciones por juego.',
  },
  {
    key: 'profile',
    label: 'Mi Perfil',
    description: 'Vinculación TikTok ↔ Roblox, país y sincronización de regalos.',
  },
  {
    key: 'subscriptions',
    label: 'Suscripción y Plan',
    description: 'Estado del plan actual, límites y beneficios de la cuenta.',
  },
];

export const SOCIAL_PLATFORM_ORDER: readonly SocialPlatformKey[] = [
  'tiktok',
  'discord',
  'youtube',
  'instagram',
  'x',
];

export function sanitizeAllowedMenus(raw: unknown): MenuKey[] {
  if (!Array.isArray(raw)) {
    return ['dashboard', 'games', 'configurator', 'profile', 'subscriptions'];
  }
  const seen = new Set<MenuKey>();
  for (const item of raw) {
    const parsed = MenuKeySchema.safeParse(item);
    if (parsed.success) {
      seen.add(parsed.data);
    }
  }
  return Array.from(seen);
}
