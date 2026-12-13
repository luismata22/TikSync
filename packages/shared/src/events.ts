import { z } from 'zod';
import { isValidCountryCode } from './countries.js';
import {
  EventLogStatusSchema,
  EventTypeSchema,
  InteractionStateSchema,
  TikTokConnectionStatusSchema,
} from './enums.js';
import { ActionParamsSchema } from './json.js';

// ============================================================================
// Puente Backend <-> Roblox (HTTP Batch Polling, Config Sync & Open Cloud)
// ============================================================================

/**
 * Estructura de un evento encolado listo para ser consumido por Roblox.
 * Incluye `targetRobloxUsername` para enrutar la acción al streamer dueño de la regla.
 */
export const RobloxQueuedEventSchema = z.object({
  eventId: z.string().uuid(),
  gameId: z.string().uuid(),
  userId: z.string().uuid().optional(),
  targetRobloxUsername: z.string().nullable().default(null),
  actionKey: z.string().min(1),
  params: ActionParamsSchema,
  priority: z.number().int().min(0).max(100),
  source: z.object({
    eventType: EventTypeSchema,
    tiktokUser: z.string(),
    tiktokDisplayName: z.string().optional(),
    tiktokAvatarUrl: z.string().nullable().optional(),
    giftId: z.number().int().positive().optional(),
    giftName: z.string().optional(),
    giftImageUrl: z.string().nullable().optional(),
    repeatCount: z.number().int().positive().optional(),
    coinValue: z.number().int().nonnegative().optional(),
    comment: z.string().optional(),
    likeCount: z.number().int().nonnegative().optional(),
    isSimulated: z.boolean().default(false),
  }),
  createdAt: z.string().datetime(),
});
export type RobloxQueuedEvent = z.infer<typeof RobloxQueuedEventSchema>;

/**
 * Respuesta del endpoint optimizado GET /api/roblox/poll?players=user1,user2,...
 */
export const RobloxPollResponseSchema = z.object({
  gameId: z.string().uuid(),
  serverTime: z.string().datetime(),
  players: z.array(z.string()),
  events: z.array(RobloxQueuedEventSchema),
  remainingInQueue: z.number().int().nonnegative(),
});
export type RobloxPollResponse = z.infer<typeof RobloxPollResponseSchema>;

/**
 * Configuración activa de un streamer sincronizada hacia el servidor de Roblox.
 */
export const RobloxStreamerMappingItemSchema = z.object({
  id: z.string().uuid(),
  eventType: EventTypeSchema,
  tiktokGiftId: z.number().int().positive().nullable(),
  tiktokGiftName: z.string().nullable(),
  giftName: z.string().nullable().optional(),
  giftCoinValue: z.number().int().nonnegative().nullable(),
  giftImageUrl: z.string().nullable(),
  robloxAssetId: z.string().nullable().optional(),
  threshold: z.number().int().positive().nullable(),
  chatKeyword: z.string().nullable(),
  actionKey: z.string(),
  actionDisplayName: z.string(),
  actionType: z.enum(['SABOTAGE', 'HELP']).optional(),
  actionShortDetail: z.string().optional(),
  category: z.string(),
  params: ActionParamsSchema,
});
export type RobloxStreamerMappingItem = z.infer<typeof RobloxStreamerMappingItemSchema>;

export const RobloxStreamerConfigItemSchema = z.object({
  userId: z.string().uuid().nullable(),
  robloxUsername: z.string(),
  tiktokUsername: z.string().nullable(),
  hasActiveSubscription: z.boolean(),
  isAuthorized: z.boolean(),
  message: z.string().nullable(),
  sabotageColumnTitle: z.string(),
  helpColumnTitle: z.string(),
  mappings: z.array(RobloxStreamerMappingItemSchema),
  rules: z.array(RobloxStreamerMappingItemSchema),
});
export type RobloxStreamerConfigItem = z.infer<typeof RobloxStreamerConfigItemSchema>;

/**
 * Respuesta del endpoint GET /api/roblox/config?players=user1,user2,...
 */
export const RobloxConfigResponseSchema = z.object({
  gameId: z.string().uuid(),
  gameName: z.string(),
  serverTime: z.string().datetime(),
  streamers: z.record(z.string(), RobloxStreamerConfigItemSchema),
  hasActiveSubscription: z.boolean().optional(),
  isAuthorized: z.boolean().optional(),
  rules: z.array(RobloxStreamerMappingItemSchema).optional(),
  message: z.string().nullable().optional(),
});
export type RobloxConfigResponse = z.infer<typeof RobloxConfigResponseSchema>;

/**
 * Reporte opcional de Roblox confirmando ejecución o fallo de un evento.
 */
export const RobloxAckPayloadSchema = z.object({
  eventId: z.string().uuid(),
  status: z.enum(['EXECUTED', 'FAILED']),
  errorMessage: z.string().max(500).optional(),
});
export type RobloxAckPayload = z.infer<typeof RobloxAckPayloadSchema>;

// ============================================================================
// Control de Sesión en Vivo, Sincronización de Regalos y Simulador Manual
// ============================================================================

export const TikTokConnectSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, 'Debes ingresar un usuario de TikTok')
    .max(64)
    .transform((u) => u.replace(/^@+/, '')),
  gameId: z.string().uuid('Debes seleccionar un juego activo'),
});
export type TikTokConnectInput = z.infer<typeof TikTokConnectSchema>;

export const SyncGiftsInputSchema = z.object({
  username: z
    .string()
    .trim()
    .max(64)
    .transform((u) => u.replace(/^@+/, ''))
    .optional(),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .refine((val) => isValidCountryCode(val), {
      message: 'Código de país ISO inválido',
    })
    .optional(),
  force: z.boolean().default(true),
});
export type SyncGiftsInput = z.infer<typeof SyncGiftsInputSchema>;

export const RobloxAssetUploadStatusSchema = z.object({
  isUploading: z.boolean(),
  total: z.number().int().nonnegative(),
  processed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  lastError: z.string().nullable(),
});
export type RobloxAssetUploadStatus = z.infer<typeof RobloxAssetUploadStatusSchema>;

export const SyncGiftsResponseSchema = z.object({
  countryCode: z.string(),
  syncedCount: z.number().int().nonnegative(),
  source: z.enum(['tiktok_live', 'cache', 'fallback']),
  message: z.string(),
  updatedAt: z.string().datetime(),
  robloxUploadStarted: z.boolean().optional(),
  robloxUploadStatus: RobloxAssetUploadStatusSchema.optional(),
});
export type SyncGiftsResponse = z.infer<typeof SyncGiftsResponseSchema>;

export const InteractionStateUpdateSchema = z.object({
  state: InteractionStateSchema,
});
export type InteractionStateUpdateInput = z.infer<typeof InteractionStateUpdateSchema>;

export const SimulateEventSchema = z.object({
  gameId: z.string().uuid('Debes seleccionar un juego'),
  eventType: EventTypeSchema,
  tiktokUser: z.string().trim().min(1).max(64).default('espectador_prueba'),
  tiktokGiftId: z.number().int().positive().optional(),
  tiktokGiftName: z.string().trim().max(100).optional(),
  repeatCount: z.number().int().positive().default(1),
  likeCount: z.number().int().positive().optional(),
  comment: z.string().trim().max(200).optional(),
  /** Permite sobrescribir el usuario de Roblox destino en pruebas; por defecto usa el del perfil */
  targetRobloxUsername: z.string().trim().max(64).optional(),
  /** Permite disparar directamente una acción sin pasar por reglas EventMapping */
  directActionKey: z.string().trim().max(64).optional(),
  paramsOverride: ActionParamsSchema.optional(),
});
export type SimulateEventInput = z.infer<typeof SimulateEventSchema>;

/**
 * Estado de la sesión en vivo de un streamer sincronizado por Socket.IO y REST.
 */
export const LiveSessionStateSchema = z.object({
  userId: z.string().uuid().optional(),
  activeGameId: z.string().uuid().nullable(),
  tiktokUsername: z.string().nullable(),
  robloxUsername: z.string().nullable().optional(),
  connectionStatus: TikTokConnectionStatusSchema,
  interactionState: InteractionStateSchema,
  viewerCount: z.number().int().nonnegative(),
  totalLikes: z.number().int().nonnegative(),
  queueSize: z.number().int().nonnegative(),
  webGameConnected: z.boolean().optional().default(false),
  webGameConnectedCount: z.number().int().nonnegative().optional().default(0),
  lastError: z.string().nullable(),
});
export type LiveSessionState = z.infer<typeof LiveSessionStateSchema>;

/**
 * Elemento del feed en tiempo real enviado al panel web del streamer por Socket.IO.
 */
export const LiveFeedEventSchema = z.object({
  id: z.string().uuid(),
  gameId: z.string().uuid(),
  targetRobloxUsername: z.string().nullable().optional(),
  tiktokUser: z.string(),
  eventType: EventTypeSchema,
  actionKey: z.string().nullable(),
  actionDisplayName: z.string().nullable(),
  summary: z.string(),
  status: EventLogStatusSchema,
  giftName: z.string().nullable().optional(),
  giftImageUrl: z.string().nullable().optional(),
  repeatCount: z.number().int().positive().nullable().optional(),
  isSimulated: z.boolean().default(false),
  createdAt: z.string().datetime(),
});
export type LiveFeedEvent = z.infer<typeof LiveFeedEventSchema>;

// ============================================================================
// Puente Tiempo Real Socket.IO para Juegos Web (Backend <-> sdks/web-js)
// ============================================================================

export const WebGameUnauthorizedCodeSchema = z.enum([
  'MISSING_CREDENTIALS',
  'INVALID_TOKEN',
  'INVALID_API_KEY',
  'GAME_NOT_FOUND',
  'GAME_DISABLED',
  'USER_NOT_FOUND',
  'ACCOUNT_DISABLED',
  'SUBSCRIPTION_REQUIRED',
]);
export type WebGameUnauthorizedCode = z.infer<typeof WebGameUnauthorizedCodeSchema>;

export const WebGameUnauthorizedPayloadSchema = z.object({
  code: WebGameUnauthorizedCodeSchema,
  message: z.string(),
  gameId: z.string().nullable(),
  timestamp: z.string().datetime(),
});
export type WebGameUnauthorizedPayload = z.infer<typeof WebGameUnauthorizedPayloadSchema>;

export const WebGameConnectedPayloadSchema = z.object({
  gameId: z.string().uuid(),
  gameName: z.string(),
  gameSlug: z.string(),
  userId: z.string().uuid(),
  username: z.string(),
  displayName: z.string(),
  tiktokUsername: z.string().nullable(),
  serverTime: z.string().datetime(),
});
export type WebGameConnectedPayload = z.infer<typeof WebGameConnectedPayloadSchema>;

export const WebGameRuleItemSchema = z.object({
  id: z.string().uuid(),
  eventType: EventTypeSchema,
  tiktokGiftId: z.number().int().positive().nullable(),
  tiktokGiftName: z.string().nullable(),
  giftCoinValue: z.number().int().nonnegative().nullable(),
  giftImageUrl: z.string().nullable(),
  threshold: z.number().int().positive().nullable(),
  chatKeyword: z.string().nullable(),
  actionKey: z.string(),
  actionDisplayName: z.string(),
  actionType: z.enum(['SABOTAGE', 'HELP']),
  actionShortDetail: z.string(),
  category: z.string(),
  params: ActionParamsSchema,
});
export type WebGameRuleItem = z.infer<typeof WebGameRuleItemSchema>;

export const WebGameConfigPayloadSchema = z.object({
  gameId: z.string().uuid(),
  gameName: z.string(),
  gameSlug: z.string(),
  userId: z.string().uuid(),
  username: z.string(),
  tiktokUsername: z.string().nullable(),
  hasActiveSubscription: z.boolean(),
  isAuthorized: z.boolean(),
  sabotageColumnTitle: z.string(),
  helpColumnTitle: z.string(),
  rules: z.array(WebGameRuleItemSchema),
  serverTime: z.string().datetime(),
});
export type WebGameConfigPayload = z.infer<typeof WebGameConfigPayloadSchema>;

export const WebGameEventPayloadSchema = z.object({
  eventId: z.string().uuid(),
  gameId: z.string().uuid(),
  userId: z.string().uuid(),
  actionKey: z.string().min(1),
  actionDisplayName: z.string(),
  actionType: z.enum(['SABOTAGE', 'HELP']),
  params: ActionParamsSchema,
  priority: z.number().int().min(0).max(100),
  summary: z.string(),
  source: z.object({
    eventType: EventTypeSchema,
    tiktokUser: z.string(),
    tiktokDisplayName: z.string().optional(),
    avatarUrl: z.string().nullable().optional(),
    giftId: z.number().int().positive().optional(),
    giftName: z.string().optional(),
    giftImageUrl: z.string().nullable().optional(),
    repeatCount: z.number().int().positive().optional(),
    coinValue: z.number().int().nonnegative().optional(),
    comment: z.string().optional(),
    likeCount: z.number().int().nonnegative().optional(),
    isSimulated: z.boolean().default(false),
  }),
  createdAt: z.string().datetime(),
});
export type WebGameEventPayload = z.infer<typeof WebGameEventPayloadSchema>;

export const WebGameAckPayloadSchema = z.object({
  eventId: z.string().uuid(),
  status: z.enum(['EXECUTED', 'FAILED']),
  errorMessage: z.string().max(500).optional(),
});
export type WebGameAckPayload = z.infer<typeof WebGameAckPayloadSchema>;

/**
 * Mensaje de chat en tiempo real proveniente de TikTok Live (o simulación)
 * reenviado directamente a la sala del juego web activo (`game:chat` / `tiktok:chat`).
 */
export const WebGameChatPayloadSchema = z.object({
  id: z.string().uuid(),
  gameId: z.string().uuid(),
  userId: z.string().uuid(),
  tiktokUser: z.string().min(1),
  tiktokDisplayName: z.string().optional(),
  avatarUrl: z.string().nullable().optional(),
  comment: z.string().min(1),
  isSimulated: z.boolean().default(false),
  createdAt: z.string().datetime(),
});
export type WebGameChatPayload = z.infer<typeof WebGameChatPayloadSchema>;

// ============================================================================
// Contratos tipados de Socket.IO (Backend <-> Panel Web y Juegos Web)
// ============================================================================

export interface ServerToClientEvents {
  'session:state': (state: LiveSessionState) => void;
  'feed:event': (event: LiveFeedEvent) => void;
  'queue:updated': (payload: { gameId: string; queueSize: number }) => void;
  'tiktok:error': (payload: { message: string; timestamp: string }) => void;
  // Eventos dirigidos a Juegos Web (sdks/web-js y juegos interactivos con chat en vivo)
  'game:connected': (payload: WebGameConnectedPayload) => void;
  'game:config': (payload: WebGameConfigPayload) => void;
  'game:event': (payload: WebGameEventPayload) => void;
  'game:chat': (payload: WebGameChatPayload) => void;
  'tiktok:chat': (payload: WebGameChatPayload) => void;
  'subscription:inactive': (payload: WebGameUnauthorizedPayload) => void;
  unauthorized: (payload: WebGameUnauthorizedPayload) => void;
}

export interface ClientToServerEvents {
  'session:requestState': () => void;
  // Eventos emitidos por Juegos Web (sdks/web-js)
  'game:requestConfig': () => void;
  'game:recheckSubscription': () => void;
  'game:ack': (payload: WebGameAckPayload) => void;
}
