import { z } from 'zod';
import {
  MenuKeySchema,
  SocialPlatformKeySchema,
  type MenuKey,
  type SocialPlatformKey,
} from './enums.js';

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

export const UpdatePlatformSettingsSchema = z.object({
  termsAndConditions: z
    .string()
    .trim()
    .min(10, 'Los Términos y Condiciones deben tener al menos 10 caracteres')
    .max(50_000, 'El texto de Términos y Condiciones es demasiado extenso'),
  socialLinks: z.array(SocialLinkItemSchema).min(1).max(10),
});
export type UpdatePlatformSettingsInput = z.infer<typeof UpdatePlatformSettingsSchema>;

export const OAuthProvidersStatusSchema = z.object({
  google: z.boolean(),
  discord: z.boolean(),
});
export type OAuthProvidersStatus = z.infer<typeof OAuthProvidersStatusSchema>;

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
