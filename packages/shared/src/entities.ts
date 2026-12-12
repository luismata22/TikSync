import { z } from 'zod';
import { isValidCountryCode } from './countries.js';
import {
  DEFAULT_ALLOWED_MENUS,
  DeliveryModeSchema,
  EventLogStatusSchema,
  EventTypeSchema,
  GamePlatformSchema,
  MenuKeySchema,
  StreakModeSchema,
  SubscriptionStatusSchema,
  UserRoleSchema,
} from './enums.js';
import { ActionParamsSchema } from './json.js';

/**
 * Valida que una cadena sea un JSON válido que represente un objeto de parámetros.
 */
const JsonObjectStringSchema = z.string().refine(
  (value) => {
    try {
      const parsed: unknown = JSON.parse(value);
      return ActionParamsSchema.safeParse(parsed).success;
    } catch {
      return false;
    }
  },
  { message: 'Debe ser una cadena JSON válida de tipo objeto clave-valor' },
);

const SlugSchema = z
  .string()
  .min(2, 'El slug debe tener al menos 2 caracteres')
  .max(64, 'El slug no puede superar 64 caracteres')
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'El slug solo puede contener minúsculas, números y guiones medios',
  );

const ActionKeySchema = z
  .string()
  .min(2, 'La clave de acción debe tener al menos 2 caracteres')
  .max(64, 'La clave de acción no puede superar 64 caracteres')
  .regex(
    /^[A-Z0-9_]+$/,
    'La clave de acción debe estar en MAYÚSCULAS con guiones bajos (ej: SPAWN_TNT)',
  );

const OptionalHandleSchema = z
  .string()
  .trim()
  .max(64)
  .transform((val) => {
    const clean = val.replace(/^@+/, '').trim();
    return clean.length > 0 ? clean : null;
  })
  .nullable()
  .optional();

export const CountryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((val) => isValidCountryCode(val), {
    message: 'El código de país debe ser un código ISO 3166-1 alpha-2 válido (ej: VE, MX, CO, ES)',
  });

const OptionalCountryCodeSchema = z
  .string()
  .trim()
  .transform((val) => (val.length > 0 ? val.toUpperCase() : null))
  .refine((val) => val === null || isValidCountryCode(val), {
    message: 'El código de país debe ser un código ISO 3166-1 alpha-2 válido (ej: VE, MX, CO, ES)',
  })
  .nullable()
  .optional();

export const UsernameSchema = z
  .string()
  .trim()
  .min(3, 'El alias / nombre de usuario debe tener al menos 3 caracteres')
  .max(30, 'El alias / nombre de usuario no puede superar 30 caracteres')
  .regex(
    /^[a-zA-Z0-9_.-]+$/,
    'El alias solo puede contener letras, números, puntos, guiones y guiones bajos',
  );

// ============================================================================
// 0. User (Usuarios SaaS: ADMIN | STREAMER)
// ============================================================================

export const PublicUserSchema = z.object({
  id: z.string().uuid(),
  username: z.string().min(3).max(30),
  name: z.string().min(1).max(100),
  email: z.string().email(),
  role: UserRoleSchema,
  isActive: z.boolean(),
  emailVerified: z.boolean(),
  acceptedTermsAt: z.string().datetime().nullable(),
  oauthProvider: z.string().nullable(),
  subscriptionStatus: SubscriptionStatusSchema,
  allowedMenus: z.array(MenuKeySchema),
  tiktokUsername: z.string().nullable(),
  robloxUsername: z.string().nullable(),
  countryCode: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type PublicUser = z.infer<typeof PublicUserSchema>;

export const RegisterSchema = z.object({
  username: UsernameSchema,
  name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres').max(100).optional(),
  email: z.string().trim().toLowerCase().email('Correo electrónico inválido').max(160),
  password: z
    .string()
    .min(6, 'La contraseña debe tener al menos 6 caracteres')
    .max(128, 'La contraseña es demasiado larga'),
  countryCode: OptionalCountryCodeSchema,
  acceptTerms: z.literal(true, {
    errorMap: () => ({ message: 'Debes aceptar los Términos y Condiciones de TikSync' }),
  }),
});
export type RegisterInput = z.infer<typeof RegisterSchema>;

export const VerifyEmailSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo electrónico inválido'),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'El código de verificación debe tener 6 dígitos numéricos'),
});
export type VerifyEmailInput = z.infer<typeof VerifyEmailSchema>;

export const ResendVerificationSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo electrónico inválido'),
});
export type ResendVerificationInput = z.infer<typeof ResendVerificationSchema>;

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo electrónico inválido').max(160),
});
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordSchema>;

export const VerifyResetCodeSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo electrónico inválido').max(160),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'El código de recuperación debe tener 6 dígitos numéricos'),
});
export type VerifyResetCodeInput = z.infer<typeof VerifyResetCodeSchema>;

export const ResetPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo electrónico inválido').max(160),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'El código de recuperación debe tener 6 dígitos numéricos'),
  newPassword: z
    .string()
    .min(6, 'La nueva contraseña debe tener al menos 6 caracteres')
    .max(128, 'La nueva contraseña es demasiado larga'),
});
export type ResetPasswordInput = z.infer<typeof ResetPasswordSchema>;

export const RegisterResponseSchema = z.object({
  requiresEmailVerification: z.boolean(),
  email: z.string().email(),
  message: z.string(),
  token: z.string().min(1).optional(),
  user: PublicUserSchema.optional(),
});
export type RegisterResponse = z.infer<typeof RegisterResponseSchema>;

export const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo electrónico inválido'),
  password: z.string().min(1, 'Debes ingresar tu contraseña'),
  rememberMe: z.boolean().optional().default(false),
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const UpdateProfileSchema = z.object({
  username: UsernameSchema.optional(),
  name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres').max(100).optional(),
  tiktokUsername: OptionalHandleSchema,
  robloxUsername: OptionalHandleSchema,
  countryCode: OptionalCountryCodeSchema,
});
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;

export const DeleteAccountSchema = z.object({
  password: z.string().min(1).max(128).optional(),
  confirmationText: z.string().trim().max(32).optional(),
});
export type DeleteAccountInput = z.infer<typeof DeleteAccountSchema>;

export const AdminCreateUserSchema = z.object({
  username: UsernameSchema,
  name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres').max(100),
  email: z.string().trim().toLowerCase().email('Correo electrónico inválido').max(160),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres').max(128),
  role: UserRoleSchema.default('STREAMER'),
  isActive: z.boolean().default(true),
  emailVerified: z.boolean().default(true),
  subscriptionStatus: SubscriptionStatusSchema.default('FREE'),
  allowedMenus: z.array(MenuKeySchema).default([...DEFAULT_ALLOWED_MENUS]),
  tiktokUsername: OptionalHandleSchema,
  robloxUsername: OptionalHandleSchema,
  countryCode: OptionalCountryCodeSchema,
});
export type AdminCreateUserInput = z.infer<typeof AdminCreateUserSchema>;

export const AdminUpdateUserSchema = z.object({
  username: UsernameSchema.optional(),
  name: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().toLowerCase().email('Correo electrónico inválido').max(160).optional(),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres').max(128).optional(),
  role: UserRoleSchema.optional(),
  isActive: z.boolean().optional(),
  emailVerified: z.boolean().optional(),
  subscriptionStatus: SubscriptionStatusSchema.optional(),
  allowedMenus: z.array(MenuKeySchema).optional(),
  tiktokUsername: OptionalHandleSchema,
  robloxUsername: OptionalHandleSchema,
  countryCode: OptionalCountryCodeSchema,
});
export type AdminUpdateUserInput = z.infer<typeof AdminUpdateUserSchema>;

export const AuthResponseSchema = z.object({
  token: z.string().min(1),
  user: PublicUserSchema,
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

export const RobloxUserLookupSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().url().nullable(),
});
export type RobloxUserLookup = z.infer<typeof RobloxUserLookupSchema>;

// ============================================================================
// 1. Game (Juego interactivo registrado en la plataforma: WEB | ROBLOX)
// ============================================================================

export const GameSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(100),
  slug: SlugSchema,
  description: z.string().max(500).nullable(),
  thumbnailUrl: z.string().url().nullable(),
  imageUrl: z.string().nullable(),
  isBeta: z.boolean(),
  platform: GamePlatformSchema.default('ROBLOX'),
  robloxUniverseId: z.string().max(64).nullable(),
  robloxPlaceId: z.string().max(64).nullable(),
  robloxUrl: z.string().nullable(),
  playUrl: z.string().nullable().optional().default(null),
  apiKey: z.string().min(16),
  isActive: z.boolean(),
  deliveryMode: DeliveryModeSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Game = z.infer<typeof GameSchema>;

/** Vista de juego para streamers (oculta el apiKey secreto del servidor de Roblox). */
export const PublicGameSchema = GameSchema.omit({ apiKey: true });
export type PublicGame = z.infer<typeof PublicGameSchema>;

const MAX_COVER_IMAGE_BYTES = Math.floor(1.5 * 1024 * 1024); // 1.5 MB
const COVER_IMAGE_DATA_URL_REGEX =
  /^data:(image\/(?:webp|jpeg|jpg|png|gif|avif));base64,([A-Za-z0-9+/=\s]+)$/i;

function estimateBase64ByteLength(base64: string): number {
  const clean = base64.replace(/\s+/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

export const CoverImageDataSchema = z
  .string()
  .trim()
  .superRefine((val, ctx) => {
    const match = COVER_IMAGE_DATA_URL_REGEX.exec(val);
    if (!match || !match[2]) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'La imagen de portada debe ser un Data URL válido en formato WebP, JPEG, PNG, GIF o AVIF.',
      });
      return;
    }

    const bytes = estimateBase64ByteLength(match[2]);
    if (bytes <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'La imagen de portada está vacía o dañada.',
      });
      return;
    }
    if (bytes > MAX_COVER_IMAGE_BYTES) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'La imagen de portada supera el límite máximo permitido de 1.5 MB.',
      });
    }
  })
  .nullable()
  .optional();

export const CreateGameSchema = z.object({
  name: z.string().trim().min(1, 'El nombre del juego es obligatorio').max(100),
  slug: SlugSchema,
  description: z.string().trim().max(500).nullable().optional(),
  thumbnailUrl: z.string().trim().url('URL de miniatura inválida').nullable().optional(),
  imageUrl: z.string().trim().url('URL de portada inválida').nullable().optional(),
  coverImageData: CoverImageDataSchema,
  isBeta: z.boolean().default(false),
  platform: GamePlatformSchema.default('ROBLOX'),
  robloxUniverseId: z.string().trim().max(64).nullable().optional(),
  robloxPlaceId: z.string().trim().max(64).nullable().optional(),
  robloxUrl: z
    .string()
    .trim()
    .url('URL del juego en Roblox inválida')
    .refine((val) => /^https?:\/\//i.test(val), {
      message: 'La URL del juego en Roblox debe comenzar con http:// o https://',
    })
    .nullable()
    .optional(),
  playUrl: z
    .string()
    .trim()
    .max(500, 'La URL del juego web es demasiado larga')
    .refine(
      (val) => {
        if (val.startsWith('/')) {
          return val.length > 1 && !val.startsWith('//');
        }
        try {
          const parsed = new URL(val);
          return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch {
          return false;
        }
      },
      {
        message:
          'La URL del juego web debe ser una URL http(s):// válida o una ruta relativa como /play/nombre-juego',
      },
    )
    .nullable()
    .optional(),
  isActive: z.boolean().default(true),
  deliveryMode: DeliveryModeSchema.default('POLLING'),
});
export type CreateGameInput = z.infer<typeof CreateGameSchema>;

export const UpdateGameSchema = CreateGameSchema.partial();
export type UpdateGameInput = z.infer<typeof UpdateGameSchema>;

// ============================================================================
// 2. GameAction (Catálogo de acciones disponibles dentro de un juego)
// ============================================================================

export const GameActionSchema = z.object({
  id: z.string().uuid(),
  gameId: z.string().uuid(),
  actionKey: ActionKeySchema,
  displayName: z.string().min(1).max(100),
  description: z.string().max(500).nullable(),
  category: z.string().min(1).max(50),
  defaultParamsJson: JsonObjectStringSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type GameAction = z.infer<typeof GameActionSchema>;

export const CreateGameActionSchema = z.object({
  actionKey: ActionKeySchema,
  displayName: z.string().trim().min(1, 'El nombre visible es obligatorio').max(100),
  description: z.string().trim().max(500).nullable().optional(),
  category: z.string().trim().min(1).max(50).default('General'),
  defaultParamsJson: JsonObjectStringSchema.default('{}'),
});
export type CreateGameActionInput = z.infer<typeof CreateGameActionSchema>;

export const UpdateGameActionSchema = CreateGameActionSchema.partial();
export type UpdateGameActionInput = z.infer<typeof UpdateGameActionSchema>;

// ============================================================================
// 3. StreamerGameConfig (Títulos y personalización por Streamer + Juego)
// ============================================================================

export const StreamerGameConfigSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  gameId: z.string().uuid(),
  sabotageColumnTitle: z.string().min(1).max(40),
  helpColumnTitle: z.string().min(1).max(40),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type StreamerGameConfig = z.infer<typeof StreamerGameConfigSchema>;

export const UpdateStreamerGameConfigSchema = z.object({
  sabotageColumnTitle: z
    .string()
    .trim()
    .min(1, 'El título de sabotajes es obligatorio')
    .max(40, 'Máximo 40 caracteres'),
  helpColumnTitle: z
    .string()
    .trim()
    .min(1, 'El título de ayudas es obligatorio')
    .max(40, 'Máximo 40 caracteres'),
});
export type UpdateStreamerGameConfigInput = z.infer<typeof UpdateStreamerGameConfigSchema>;

// ============================================================================
// 4. EventMapping (Regla TikTok Live -> Acción de Roblox por Streamer)
// ============================================================================

const EventMappingBaseSchema = z.object({
  gameActionId: z.string().uuid('Debe seleccionar una acción válida del juego'),
  eventType: EventTypeSchema,
  tiktokGiftId: z.number().int().positive().nullable().optional(),
  tiktokGiftName: z.string().trim().max(100).nullable().optional(),
  giftCoinValue: z.number().int().nonnegative().nullable().optional(),
  giftImageUrl: z.string().trim().url('URL de imagen de regalo inválida').nullable().optional(),
  threshold: z.number().int().positive().nullable().optional(),
  chatKeyword: z.string().trim().min(1).max(64).nullable().optional(),
  paramsOverrideJson: JsonObjectStringSchema.nullable().optional(),
  cooldownMs: z.number().int().nonnegative().max(3_600_000).default(0),
  priority: z.number().int().min(0).max(100).default(0),
  isEnabled: z.boolean().default(true),
  streakMode: StreakModeSchema.default('ON_REPEAT_END'),
});

export const EventMappingSchema = EventMappingBaseSchema.extend({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  gameId: z.string().uuid(),
  tiktokGiftId: z.number().int().positive().nullable(),
  tiktokGiftName: z.string().nullable(),
  giftCoinValue: z.number().int().nonnegative().nullable(),
  giftImageUrl: z.string().nullable(),
  threshold: z.number().int().positive().nullable(),
  chatKeyword: z.string().nullable(),
  paramsOverrideJson: JsonObjectStringSchema.nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type EventMapping = z.infer<typeof EventMappingSchema>;

export const CreateEventMappingSchema = EventMappingBaseSchema.superRefine((data, ctx) => {
  if (data.eventType === 'GIFT' && !data.tiktokGiftId && !data.tiktokGiftName) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Para eventos de tipo GIFT debes indicar tiktokGiftId o tiktokGiftName',
      path: ['tiktokGiftId'],
    });
  }
  if (data.eventType === 'LIKE_THRESHOLD' && (!data.threshold || data.threshold <= 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Para LIKE_THRESHOLD debes especificar un umbral positivo de likes',
      path: ['threshold'],
    });
  }
  if (data.eventType === 'CHAT_COMMAND' && (!data.chatKeyword || data.chatKeyword.trim() === '')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Para CHAT_COMMAND debes especificar una palabra clave o comando (ej: !saltar)',
      path: ['chatKeyword'],
    });
  }
});
export type CreateEventMappingInput = z.infer<typeof CreateEventMappingSchema>;

export const UpdateEventMappingSchema = EventMappingBaseSchema.partial();
export type UpdateEventMappingInput = z.infer<typeof UpdateEventMappingSchema>;

// ============================================================================
// 5. EventLog (Historial y auditoría de eventos)
// ============================================================================

export const EventLogSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid().nullable(),
  gameId: z.string().uuid(),
  targetRobloxUsername: z.string().nullable(),
  tiktokUser: z.string(),
  eventType: EventTypeSchema,
  actionKey: z.string(),
  payloadJson: z.string(),
  status: EventLogStatusSchema,
  createdAt: z.string().datetime(),
});
export type EventLog = z.infer<typeof EventLogSchema>;

export const EventLogQuerySchema = z.object({
  gameId: z.string().uuid().optional(),
  status: EventLogStatusSchema.optional(),
  eventType: EventTypeSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type EventLogQuery = z.infer<typeof EventLogQuerySchema>;

export const RobloxAssetIdSchema = z
  .string()
  .trim()
  .max(200, 'El Asset ID de Roblox es demasiado largo')
  .transform((val) => {
    if (!val) return null;
    if (/^\d+$/.test(val)) {
      return `rbxassetid://${val}`;
    }
    return val;
  })
  .refine(
    (val) =>
      val === null ||
      val.startsWith('rbxassetid://') ||
      val.startsWith('rbxthumb://') ||
      val.startsWith('rbxasset://'),
    {
      message:
        'Debe ser un asset válido de Roblox (ej: rbxassetid://123456789 o rbxthumb://...)',
    },
  )
  .nullable()
  .optional();

// ============================================================================
// 6. GiftCatalog (Caché regional de regalos por país)
// ============================================================================

export const GiftCatalogItemSchema = z.object({
  id: z.string().uuid(),
  giftId: z.number().int().positive(),
  name: z.string().min(1).max(100),
  diamondCount: z.number().int().nonnegative(),
  imageUrl: z.string().nullable(),
  robloxAssetId: z.string().nullable().optional(),
  countryCode: CountryCodeSchema,
  isCustom: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type GiftCatalogItem = z.infer<typeof GiftCatalogItemSchema>;

export const CreateGiftCatalogItemSchema = z.object({
  giftId: z.number().int().positive('El ID del regalo debe ser un entero positivo'),
  name: z.string().trim().min(1, 'El nombre del regalo es obligatorio').max(100),
  diamondCount: z.number().int().nonnegative().default(1),
  imageUrl: z.string().trim().url('URL de imagen inválida').nullable().optional(),
  robloxAssetId: RobloxAssetIdSchema,
  countryCode: CountryCodeSchema.default('VE'),
  isCustom: z.boolean().default(true),
});
export type CreateGiftCatalogItemInput = z.infer<typeof CreateGiftCatalogItemSchema>;

export const AdminUpdateGiftCatalogItemSchema = z.object({
  name: z.string().trim().min(1, 'El nombre del regalo es obligatorio').max(100).optional(),
  diamondCount: z.number().int().nonnegative().optional(),
  imageUrl: z.string().trim().url('URL de imagen inválida').nullable().optional(),
  robloxAssetId: RobloxAssetIdSchema,
});
export type AdminUpdateGiftCatalogItemInput = z.infer<typeof AdminUpdateGiftCatalogItemSchema>;

// Alias de compatibilidad para el catálogo de respaldo
export type DefaultGiftSeedItem = {
  giftId: number;
  name: string;
  diamondCount: number;
  imageUrl: string;
  robloxAssetId: string;
  isCustom: boolean;
};

// ============================================================================
// 7. Exportación / Importación JSON de configuración de un juego
// ============================================================================

export const GameExportSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string().datetime(),
  game: CreateGameSchema,
  actions: z.array(CreateGameActionSchema),
  mappings: z.array(
    EventMappingBaseSchema.omit({ gameActionId: true }).extend({
      actionKey: ActionKeySchema,
    }),
  ),
});
export type GameExportPayload = z.infer<typeof GameExportSchema>;
