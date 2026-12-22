import { z } from 'zod';

/**
 * Roles de usuario dentro de la plataforma SaaS TikSync:
 * - ADMIN: Gestiona usuarios, roles, juegos globales, acciones y claves API.
 * - STREAMER: Vincula su TikTok <-> Roblox, configura sus reglas y controla su sesión en vivo.
 */
export const UserRoleSchema = z.enum(['ADMIN', 'STREAMER']);
export type UserRole = z.infer<typeof UserRoleSchema>;

/**
 * Plataforma de ejecución del juego registrado en TikSync:
 * - WEB: Juego web interactivo (HTML5/Canvas/Browser) conectado en tiempo real por Socket.IO.
 * - ROBLOX: Experiencia de Roblox conectada mediante HTTP Batch Polling o Roblox Open Cloud.
 */
export const GamePlatformSchema = z.enum(['WEB', 'ROBLOX']);
export type GamePlatform = z.infer<typeof GamePlatformSchema>;

/**
 * Modo de entrega de eventos hacia Roblox:
 * - POLLING: El juego consulta periódicamente GET /api/roblox/poll.
 * - OPEN_CLOUD: El backend publica directamente a MessagingService vía Open Cloud API.
 */
export const DeliveryModeSchema = z.enum(['POLLING', 'OPEN_CLOUD']);
export type DeliveryMode = z.infer<typeof DeliveryModeSchema>;

/**
 * Tipos de eventos soportados desde TikTok Live.
 */
export const EventTypeSchema = z.enum([
  'GIFT',
  'LIKE_THRESHOLD',
  'SHARE',
  'FOLLOW',
  'CHAT_COMMAND',
  'JOIN',
]);
export type EventType = z.infer<typeof EventTypeSchema>;

/**
 * Estrategia de disparo para regalos en racha (streaks, giftType === 1):
 * - ON_REPEAT_END: Dispara una sola vez cuando finaliza la racha (repeatEnd === true).
 * - PER_UNIT: Dispara por cada unidad/delta recibida durante la racha.
 */
export const StreakModeSchema = z.enum(['ON_REPEAT_END', 'PER_UNIT']);
export type StreakMode = z.infer<typeof StreakModeSchema>;

/**
 * Estados del ciclo de vida de un evento registrado en EventLog.
 */
export const EventLogStatusSchema = z.enum([
  'QUEUED',
  'SENT',
  'EXECUTED',
  'FAILED',
  'IGNORED',
]);
export type EventLogStatus = z.infer<typeof EventLogStatusSchema>;

/**
 * Estado global de control de interacciones en vivo por streamer:
 * - RUNNING: Los eventos se procesan y se despachan a Roblox.
 * - PAUSED: Los eventos se muestran en el feed web, pero NO se envían a Roblox.
 * - STOPPED: Despacho detenido / inactivo.
 */
export const InteractionStateSchema = z.enum(['RUNNING', 'PAUSED', 'STOPPED']);
export type InteractionState = z.infer<typeof InteractionStateSchema>;

/**
 * Estado de la conexión con TikTok Live.
 */
export const TikTokConnectionStatusSchema = z.enum([
  'DISCONNECTED',
  'CONNECTING',
  'CONNECTED',
  'RECONNECTING',
  'ERROR',
]);
export type TikTokConnectionStatus = z.infer<typeof TikTokConnectionStatusSchema>;

/**
 * Claves de secciones del menú de Streamer controladas mediante permisos granulares por usuario.
 */
export const MenuKeySchema = z.enum([
  'dashboard',
  'games',
  'configurator',
  'profile',
  'subscriptions',
]);
export type MenuKey = z.infer<typeof MenuKeySchema>;

export const DEFAULT_ALLOWED_MENUS: readonly MenuKey[] = [
  'dashboard',
  'games',
  'configurator',
  'profile',
  'subscriptions',
];

/**
 * Estado de suscripción del usuario (preparado para planes futuros).
 */
export const SubscriptionStatusSchema = z.enum(['FREE', 'PRO', 'VIP']);
export type SubscriptionStatus = z.infer<typeof SubscriptionStatusSchema>;

/**
 * Plataformas de redes sociales oficiales soportadas en el Sidebar de TikSync.
 */
export const SocialPlatformKeySchema = z.enum([
  'tiktok',
  'discord',
  'youtube',
  'instagram',
  'x',
]);
export type SocialPlatformKey = z.infer<typeof SocialPlatformKeySchema>;

/**
 * Condición para otorgar días gratuitos promocionales en un plan de suscripción.
 */
export const FreeDaysConditionSchema = z.enum([
  'NONE',
  'FIRST_PURCHASE',
  'DATE_RANGE',
  'ALWAYS',
]);
export type FreeDaysCondition = z.infer<typeof FreeDaysConditionSchema>;

/**
 * Condición para habilitar días de prueba gratuitos ($0) en un plan de suscripción.
 */
export const TrialConditionSchema = z.enum([
  'NONE',
  'FIRST_TIME_USER',
  'DATE_RANGE',
  'ALWAYS',
]);
export type TrialCondition = z.infer<typeof TrialConditionSchema>;

/**
 * Condición de aplicación para el porcentaje de descuento de un plan de suscripción.
 */
export const DiscountConditionSchema = z.enum([
  'ALWAYS',
  'FIRST_TIME_USER',
  'DATE_RANGE',
]);
export type DiscountCondition = z.infer<typeof DiscountConditionSchema>;

/**
 * Acción disponible en una tarjeta de plan para el streamer según su suscripción actual.
 */
export const PlanUpgradeActionSchema = z.enum([
  'NEW',
  'TRIAL_CONVERT',
  'UPGRADE',
  'CURRENT',
  'LOWER_OR_EQUAL_BLOCKED',
]);
export type PlanUpgradeAction = z.infer<typeof PlanUpgradeActionSchema>;

/**
 * Tipo de proveedor / pasarela para cada forma de pago.
 */
export const PaymentProviderTypeSchema = z.enum([
  'MANUAL',
  'BINANCE_PAY',
  'PAYPAL',
]);
export type PaymentProviderType = z.infer<typeof PaymentProviderTypeSchema>;

/**
 * Estados del ciclo de vida de una suscripción de usuario.
 */
export const UserSubscriptionStatusSchema = z.enum([
  'PENDING',
  'ACTIVE',
  'EXPIRED',
  'REJECTED',
]);
export type UserSubscriptionStatus = z.infer<typeof UserSubscriptionStatusSchema>;

/**
 * Entorno de operación de la pasarela PayPal.
 */
export const PayPalModeSchema = z.enum(['SANDBOX', 'LIVE']);
export type PayPalMode = z.infer<typeof PayPalModeSchema>;

/**
 * Tipo de creador en Roblox Open Cloud Assets API (Usuario o Grupo).
 */
export const RobloxCreatorTypeSchema = z.enum(['USER', 'GROUP']);
export type RobloxCreatorType = z.infer<typeof RobloxCreatorTypeSchema>;

/**
 * Tipo de reporte de feedback enviado por un usuario para un juego.
 */
export const GameFeedbackTypeSchema = z.enum(['BUG', 'IMPROVEMENT']);
export type GameFeedbackType = z.infer<typeof GameFeedbackTypeSchema>;

/**
 * Estado del ciclo de vida de un reporte de error o sugerencia de mejora.
 */
export const GameFeedbackStatusSchema = z.enum([
  'OPEN',
  'IN_REVIEW',
  'RESOLVED',
  'DISMISSED',
]);
export type GameFeedbackStatus = z.infer<typeof GameFeedbackStatusSchema>;

/**
 * Categoría visual de una novedad o actualización en el tablón de anuncios.
 */
export const AnnouncementCategorySchema = z.enum([
  'NEW_GAME',
  'GAME_UPDATE',
  'PLATFORM',
  'EVENT',
]);
export type AnnouncementCategory = z.infer<typeof AnnouncementCategorySchema>;

/**
 * Tipos de secciones configurables en la Landing Page dinámica de TikSync.
 */
export const LandingSectionTypeSchema = z.enum([
  'HERO',
  'COMPATIBILITY',
  'STATS',
  'HOW_IT_WORKS',
  'GAMES_CATALOG',
  'CAROUSEL',
  'FEATURES',
  'PRICING',
  'ANNOUNCEMENTS',
  'FAQ',
  'CTA',
  'CUSTOM',
]);
export type LandingSectionType = z.infer<typeof LandingSectionTypeSchema>;
