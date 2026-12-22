import type {
  AdminAssignSubscriptionInput,
  AdminCreateUserInput,
  AdminDashboardStats,
  AdminFeedbackCounts,
  AdminUpdateGiftCatalogItemInput,
  AdminUpdateUserInput,
  AnnouncementCategory,
  AuthPublicConfig,
  AuthResponse,
  CapturePayPalOrderInput,
  CreateAnnouncementInput,
  CreateEventMappingInput,
  CreateGameActionInput,
  CreateGameFeedbackInput,
  CreateGameInput,
  CreateGiftCatalogItemInput,
  CreateLandingSectionInput,
  CreatePaymentMethodInput,
  CreateSubscriptionPlanInput,
  CreateSubscriptionRequestInput,
  DeleteAccountInput,
  EmailTemplateDto,
  EmailTemplateKey,
  EventLog,
  EventMapping,
  ForgotPasswordInput,
  Game,
  GameAction,
  GameExportPayload,
  GameFeedbackDto,
  GameFeedbackStatus,
  GameFeedbackType,
  GamePlanBadge,
  GiftCatalogItem,
  InteractionState,
  LandingSectionDto,
  LiveSessionState,
  LoginInput,
  MySubscriptionSummary,
  OAuthProvidersStatus,
  PaymentMethodDto,
  PlatformAdminConfig,
  PlatformAnnouncementDto,
  PlatformPublicConfig,
  PublicAnnouncementSummaryDto,
  PublicAnnouncementsResponse,
  PublicGame,
  PublicGameDetailDto,
  PublicGameSummaryDto,
  PublicPlanSummaryDto,
  PublicStatsDto,
  PublicUser,
  RegisterInput,
  RegisterResponse,
  ReorderLandingSectionsInput,
  ResendVerificationInput,
  ResetPasswordInput,
  RobloxAssetUploadStatus,
  RobloxQueuedEvent,
  RobloxUserLookup,
  SimulateEventInput,
  StreamerGameConfig,
  StreamerPlanOffer,
  SubscriptionPlanDto,
  SyncGiftsInput,
  SyncGiftsResponse,
  TestEmailTemplateInput,
  TestPlatformEmailInput,
  TikTokConnectionStatus,
  UpdateAdminGameFeedbackInput,
  UpdateAnnouncementInput,
  UpdateEmailTemplateInput,
  UpdateEventMappingInput,
  UpdateGameActionInput,
  UpdateGameInput,
  UpdateLandingSectionInput,
  UpdatePaymentMethodInput,
  UpdatePlatformSettingsInput,
  UpdateProfileInput,
  UpdateStreamerGameConfigInput,
  UpdateSubscriptionPlanInput,
  UserSubscriptionDto,
  UserSubscriptionStatus,
  VerifyEmailInput,
  VerifyResetCodeInput,
} from '@tiksync/shared';

function normalizeBackendUrl(rawUrl?: string): string {
  return (rawUrl ?? '').trim().replace(/\/+$/, '').replace(/\/api$/i, '');
}

const configuredApiUrl = normalizeBackendUrl(
  import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL,
);

/**
 * URL base del backend (REST + OAuth).
 * - En producción lee `import.meta.env.VITE_API_URL` (con respaldo a `VITE_API_BASE_URL`).
 * - En desarrollo, si no se define variable de entorno, cae a `""` para usar el proxy de Vite
 *   (`/api` -> `http://localhost:3001`).
 */
export const API_BASE_URL = configuredApiUrl || '';

export const AUTH_TOKEN_STORAGE_KEY = 'tiksync_auth_token';

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignorar errores de almacenamiento en entornos restringidos
  }
}

/**
 * Construye la URL autenticada para abrir un juego web en una nueva pestaña
 * pasando el `gameId` y el `token` de sesión del streamer para auto-autenticarse
 * y sincronizarse por Socket.IO sin pedir login nuevamente.
 */
export function buildWebGameLaunchUrl(
  rawPlayUrl: string,
  gameId: string,
  token: string | null,
  streamerUsername?: string | null,
): string {
  let base = rawPlayUrl.trim();
  if (base.startsWith('/')) {
    // Asegurar barra final en rutas estáticas `/play/<slug>/` para resolver assets relativos sin redirect 301
    if (!base.includes('?') && !base.includes('#') && !base.endsWith('/')) {
      base = `${base}/`;
    }
    const originPrefix = API_BASE_URL || window.location.origin;
    base = `${originPrefix}${base}`;
  }

  const resolvedUrl = new URL(base, window.location.origin);
  resolvedUrl.searchParams.set('gameId', gameId);
  if (streamerUsername && streamerUsername.trim().length > 0) {
    resolvedUrl.searchParams.set('user', streamerUsername.trim().replace(/^@+/, ''));
  }
  if (API_BASE_URL) {
    resolvedUrl.searchParams.set('apiUrl', API_BASE_URL);
  }

  const activeToken = token || getStoredToken();
  if (activeToken) {
    const hashParams = new URLSearchParams(
      resolvedUrl.hash.startsWith('#') ? resolvedUrl.hash.slice(1) : resolvedUrl.hash,
    );
    hashParams.set('token', activeToken);
    resolvedUrl.hash = hashParams.toString();
  }

  return resolvedUrl.toString();
}

let unauthorizedHandler: ((reason: 'expired' | 'disabled') => void) | null = null;
export function setUnauthorizedHandler(
  handler: ((reason: 'expired' | 'disabled') => void) | null,
): void {
  unauthorizedHandler = handler;
}

export interface StreamerGameSummary extends PublicGame {
  isWebGame?: boolean;
  queueSize: number;
  hasAccess: boolean;
  includedInPlans: GamePlanBadge[];
  _count: {
    actions: number;
    mappings: number;
  };
}

export interface AdminGameSummary extends Game {
  queueSize: number;
  _count: {
    actions: number;
    mappings: number;
    eventLogs: number;
  };
}

export interface AdminGameDetail extends Game {
  queueSize: number;
  actions: GameAction[];
  _count: {
    actions: number;
    mappings: number;
    eventLogs: number;
  };
}

export interface AdminUserRow extends PublicUser {
  liveStatus: TikTokConnectionStatus;
  activeSubscription?: {
    id: string;
    planId: string;
    planName: string;
    expiresAt: string | null;
    bonusDaysGranted: number;
    isTrial: boolean;
  } | null;
  _count: {
    mappings: number;
    eventLogs: number;
  };
}

export interface AdminSubscriptionPlanRow extends SubscriptionPlanDto {
  _count: {
    subscriptions: number;
  };
}

export interface SubscriptionCheckoutResponse {
  subscription: UserSubscriptionDto;
  checkout: {
    providerType: string;
    autoActivate: boolean;
    externalTransactionId: string | null;
    externalSubscriptionId: string | null;
    checkoutUrl: string | null;
    qrCodeUrl?: string | null;
    universalUrl?: string | null;
    instructions: string;
    gatewayMetadataJson: string | null;
  };
}

export interface EventMappingWithAction extends EventMapping {
  gameAction: GameAction;
}

export interface StreamerGameDetail extends PublicGame {
  queueSize: number;
  actions: GameAction[];
  config: StreamerGameConfig;
  mappings: EventMappingWithAction[];
}

export interface RobloxSnippetResponse {
  gameId: string;
  fileName: string;
  snippet: string;
}

export interface SyncGiftsFullResponse extends SyncGiftsResponse {
  gifts: GiftCatalogItem[];
}

export interface SimulateEventResponse {
  ok: boolean;
  matchedMappings: number;
  dispatched: Array<{
    eventId: string;
    status: string;
    deliveryMode: string;
    queueSize: number;
    targetRobloxUsername: string | null;
    errorMessage?: string;
  }>;
  ignoredReason?: string;
}

interface ApiErrorBody {
  error?: string;
  code?: string;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, message: string, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  init?: RequestInit,
  options?: { skipAuth?: boolean },
): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const token = options?.skipAuth ? null : getStoredToken();

  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const rawText = await response.text();
  let parsed: unknown = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const errBody = parsed as ApiErrorBody | null;
    const code = errBody?.code ?? 'HTTP_ERROR';
    const message = errBody?.error ?? `Error HTTP ${response.status}`;

    if (
      !options?.skipAuth &&
      (response.status === 401 || code === 'ACCOUNT_DISABLED') &&
      unauthorizedHandler
    ) {
      unauthorizedHandler(code === 'ACCOUNT_DISABLED' ? 'disabled' : 'expired');
    }

    throw new ApiError(response.status, message, code);
  }

  return parsed as T;
}

export const api = {
  // --- Plataforma Pública ---
  async getPublicPlatformConfig(): Promise<PlatformPublicConfig> {
    return request<PlatformPublicConfig>('/api/platform/public', undefined, { skipAuth: true });
  },

  // --- Autenticación, OAuth, Verificación de Correo y Perfil ---
  async getAuthConfig(): Promise<AuthPublicConfig> {
    return request<AuthPublicConfig>('/api/auth/config', undefined, { skipAuth: true });
  },

  async getOAuthProviders(): Promise<OAuthProvidersStatus> {
    const res = await request<{ providers: OAuthProvidersStatus }>(
      '/api/auth/oauth/providers',
      undefined,
      { skipAuth: true },
    );
    return res.providers;
  },

  getOAuthStartUrl(provider: 'google' | 'discord'): string {
    return `${API_BASE_URL}/api/auth/oauth/${provider}`;
  },

  async checkUsernameAvailability(
    username: string,
  ): Promise<{ available: boolean; reason: string | null }> {
    return request<{ available: boolean; reason: string | null }>(
      `/api/auth/check-username?username=${encodeURIComponent(username.trim())}`,
      undefined,
      { skipAuth: true },
    );
  },

  async register(input: RegisterInput): Promise<RegisterResponse> {
    return request<RegisterResponse>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      { skipAuth: true },
    );
  },

  async verifyEmail(input: VerifyEmailInput): Promise<AuthResponse> {
    return request<AuthResponse>(
      '/api/auth/verify-email',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      { skipAuth: true },
    );
  },

  async resendVerification(
    input: ResendVerificationInput,
  ): Promise<{ ok: boolean; alreadyVerified: boolean; message: string }> {
    return request<{ ok: boolean; alreadyVerified: boolean; message: string }>(
      '/api/auth/resend-verification',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      { skipAuth: true },
    );
  },

  async login(input: LoginInput): Promise<AuthResponse> {
    return request<AuthResponse>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      { skipAuth: true },
    );
  },

  async forgotPassword(input: ForgotPasswordInput): Promise<{ ok: boolean; message: string }> {
    return request<{ ok: boolean; message: string }>(
      '/api/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      { skipAuth: true },
    );
  },

  async verifyResetCode(
    input: VerifyResetCodeInput,
  ): Promise<{ ok: boolean; verified: boolean; message: string }> {
    return request<{ ok: boolean; verified: boolean; message: string }>(
      '/api/auth/verify-reset-code',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      { skipAuth: true },
    );
  },

  async resetPassword(input: ResetPasswordInput): Promise<{ ok: boolean; message: string }> {
    return request<{ ok: boolean; message: string }>(
      '/api/auth/reset-password',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      { skipAuth: true },
    );
  },

  async getMe(): Promise<PublicUser> {
    const res = await request<{ user: PublicUser }>('/api/auth/me');
    return res.user;
  },

  async deleteMyAccount(input: DeleteAccountInput): Promise<{ ok: boolean; message: string }> {
    return request<{ ok: boolean; message: string }>('/api/auth/me', {
      method: 'DELETE',
      body: JSON.stringify(input),
    });
  },

  async updateProfile(input: UpdateProfileInput): Promise<PublicUser> {
    const res = await request<{ user: PublicUser }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return res.user;
  },

  async lookupRobloxUser(username: string): Promise<RobloxUserLookup> {
    const res = await request<{ robloxUser: RobloxUserLookup }>(
      `/api/auth/roblox-lookup/${encodeURIComponent(username.trim())}`,
    );
    return res.robloxUser;
  },

  // --- Panel Administrativo (/api/admin) ---
  async adminGetUsers(): Promise<AdminUserRow[]> {
    const res = await request<{ users: AdminUserRow[] }>('/api/admin/users');
    return res.users;
  },

  async adminCreateUser(input: AdminCreateUserInput): Promise<PublicUser> {
    const res = await request<{ user: PublicUser }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.user;
  },

  async adminUpdateUser(userId: string, input: AdminUpdateUserInput): Promise<PublicUser> {
    const res = await request<{ user: PublicUser }>(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return res.user;
  },

  async adminDeleteUser(userId: string): Promise<void> {
    await request<void>(`/api/admin/users/${userId}`, { method: 'DELETE' });
  },

  async adminGetGames(): Promise<AdminGameSummary[]> {
    const res = await request<{ games: AdminGameSummary[] }>('/api/admin/games');
    return res.games;
  },

  async adminGetGame(gameId: string): Promise<AdminGameDetail> {
    const res = await request<{ game: AdminGameDetail }>(`/api/admin/games/${gameId}`);
    return res.game;
  },

  async adminCreateGame(input: CreateGameInput): Promise<Game> {
    const res = await request<{ game: Game }>('/api/admin/games', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.game;
  },

  async adminUpdateGame(gameId: string, input: UpdateGameInput): Promise<Game> {
    const res = await request<{ game: Game }>(`/api/admin/games/${gameId}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    return res.game;
  },

  async adminDeleteGame(gameId: string): Promise<void> {
    await request<void>(`/api/admin/games/${gameId}`, { method: 'DELETE' });
  },

  async adminRegenerateGameKey(gameId: string): Promise<Game> {
    const res = await request<{ game: Game }>(`/api/admin/games/${gameId}/regenerate-key`, {
      method: 'POST',
    });
    return res.game;
  },

  async adminGetRobloxSnippet(gameId: string): Promise<RobloxSnippetResponse> {
    return request<RobloxSnippetResponse>(`/api/admin/games/${gameId}/roblox-snippet`);
  },

  async adminExportGame(gameId: string): Promise<GameExportPayload> {
    return request<GameExportPayload>(`/api/admin/games/${gameId}/export`);
  },

  async adminImportGame(payload: unknown): Promise<AdminGameDetail> {
    const res = await request<{ game: AdminGameDetail }>('/api/admin/games/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.game;
  },

  async adminCreateAction(gameId: string, input: CreateGameActionInput): Promise<GameAction> {
    const res = await request<{ action: GameAction }>(`/api/admin/games/${gameId}/actions`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.action;
  },

  async adminUpdateAction(
    gameId: string,
    actionId: string,
    input: UpdateGameActionInput,
  ): Promise<GameAction> {
    const res = await request<{ action: GameAction }>(
      `/api/admin/games/${gameId}/actions/${actionId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
    return res.action;
  },

  async adminDeleteAction(gameId: string, actionId: string): Promise<void> {
    await request<void>(`/api/admin/games/${gameId}/actions/${actionId}`, { method: 'DELETE' });
  },

  async adminGetPlatformConfig(): Promise<PlatformAdminConfig> {
    return request<PlatformAdminConfig>('/api/admin/platform');
  },

  async adminUpdatePlatformConfig(
    input: UpdatePlatformSettingsInput,
  ): Promise<PlatformAdminConfig> {
    return request<PlatformAdminConfig>('/api/admin/platform', {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },

  async adminSendTestEmail(
    input?: TestPlatformEmailInput,
  ): Promise<{ ok: boolean; to: string; source: 'database' | 'env'; message: string }> {
    return request<{ ok: boolean; to: string; source: 'database' | 'env'; message: string }>(
      '/api/admin/platform/test-email',
      {
        method: 'POST',
        body: JSON.stringify(input ?? {}),
      },
    );
  },

  async adminGetEmailTemplates(): Promise<EmailTemplateDto[]> {
    const res = await request<{ templates: EmailTemplateDto[] }>(
      '/api/admin/platform/email-templates',
    );
    return res.templates;
  },

  async adminUpdateEmailTemplate(
    key: EmailTemplateKey,
    input: UpdateEmailTemplateInput,
  ): Promise<EmailTemplateDto> {
    const res = await request<{ template: EmailTemplateDto }>(
      `/api/admin/platform/email-templates/${encodeURIComponent(key)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
    return res.template;
  },

  async adminRestoreEmailTemplate(
    key: EmailTemplateKey,
  ): Promise<{ template: EmailTemplateDto; message: string }> {
    return request<{ template: EmailTemplateDto; message: string }>(
      `/api/admin/platform/email-templates/${encodeURIComponent(key)}/restore`,
      {
        method: 'POST',
      },
    );
  },

  async adminSendTestEmailTemplate(
    key: EmailTemplateKey,
    input?: TestEmailTemplateInput,
  ): Promise<{
    ok: boolean;
    to: string;
    key: EmailTemplateKey;
    source: 'database' | 'env';
    message: string;
  }> {
    return request<{
      ok: boolean;
      to: string;
      key: EmailTemplateKey;
      source: 'database' | 'env';
      message: string;
    }>(`/api/admin/platform/email-templates/${encodeURIComponent(key)}/test`, {
      method: 'POST',
      body: JSON.stringify(input ?? {}),
    });
  },

  // --- Panel Administrativo: Planes, Formas de Pago y Suscripciones ---
  async adminGetPlans(): Promise<AdminSubscriptionPlanRow[]> {
    const res = await request<{ plans: AdminSubscriptionPlanRow[] }>('/api/admin/plans');
    return res.plans;
  },

  async adminCreatePlan(input: CreateSubscriptionPlanInput): Promise<SubscriptionPlanDto> {
    const res = await request<{ plan: SubscriptionPlanDto }>('/api/admin/plans', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.plan;
  },

  async adminUpdatePlan(
    planId: string,
    input: UpdateSubscriptionPlanInput,
  ): Promise<SubscriptionPlanDto> {
    const res = await request<{ plan: SubscriptionPlanDto }>(`/api/admin/plans/${planId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return res.plan;
  },

  async adminDeletePlan(planId: string): Promise<void> {
    await request<void>(`/api/admin/plans/${planId}`, { method: 'DELETE' });
  },

  async adminGetDashboardStats(): Promise<AdminDashboardStats> {
    return request<AdminDashboardStats>('/api/admin/dashboard-stats');
  },

  async adminGetPaymentMethods(): Promise<PaymentMethodDto[]> {
    const res = await request<{ paymentMethods: PaymentMethodDto[] }>('/api/admin/payment-methods');
    return res.paymentMethods;
  },

  async adminCreatePaymentMethod(input: CreatePaymentMethodInput): Promise<PaymentMethodDto> {
    const res = await request<{ paymentMethod: PaymentMethodDto }>('/api/admin/payment-methods', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.paymentMethod;
  },

  async adminUpdatePaymentMethod(
    methodId: string,
    input: UpdatePaymentMethodInput,
  ): Promise<PaymentMethodDto> {
    const res = await request<{ paymentMethod: PaymentMethodDto }>(
      `/api/admin/payment-methods/${methodId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
    return res.paymentMethod;
  },

  async adminDeletePaymentMethod(methodId: string): Promise<void> {
    await request<void>(`/api/admin/payment-methods/${methodId}`, { method: 'DELETE' });
  },

  async adminGetSubscriptions(
    status?: UserSubscriptionStatus,
  ): Promise<{ pendingCount: number; subscriptions: UserSubscriptionDto[] }> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return request<{ pendingCount: number; subscriptions: UserSubscriptionDto[] }>(
      `/api/admin/subscriptions${qs}`,
    );
  },

  async adminApproveSubscription(subscriptionId: string): Promise<{
    subscription: UserSubscriptionDto;
    alreadyActive?: boolean;
    emailDelivery?: { deliveredVia: 'smtp' | 'console' | 'disabled' | 'skipped' };
  }> {
    return request<{
      subscription: UserSubscriptionDto;
      alreadyActive?: boolean;
      emailDelivery?: { deliveredVia: 'smtp' | 'console' | 'disabled' | 'skipped' };
    }>(`/api/admin/subscriptions/${subscriptionId}/approve`, { method: 'POST' });
  },

  async adminRejectSubscription(
    subscriptionId: string,
    reason: string,
  ): Promise<{
    subscription: UserSubscriptionDto;
    emailDelivery: { deliveredVia: 'smtp' | 'console' | 'disabled' | 'skipped' };
  }> {
    return request<{
      subscription: UserSubscriptionDto;
      emailDelivery: { deliveredVia: 'smtp' | 'console' | 'disabled' | 'skipped' };
    }>(`/api/admin/subscriptions/${subscriptionId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  async adminCancelSubscription(subscriptionId: string): Promise<UserSubscriptionDto> {
    const res = await request<{ subscription: UserSubscriptionDto }>(
      `/api/admin/subscriptions/${subscriptionId}/cancel`,
      { method: 'POST' },
    );
    return res.subscription;
  },

  async adminAssignSubscription(input: AdminAssignSubscriptionInput): Promise<{
    subscription: UserSubscriptionDto;
    emailDelivery?: { deliveredVia: 'smtp' | 'console' | 'disabled' | 'skipped' };
  }> {
    return request<{
      subscription: UserSubscriptionDto;
      emailDelivery?: { deliveredVia: 'smtp' | 'console' | 'disabled' | 'skipped' };
    }>('/api/admin/subscriptions/assign', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  // --- Suscripciones del Streamer (/api/subscriptions) ---
  async getSubscriptionPlans(): Promise<StreamerPlanOffer[]> {
    const res = await request<{ plans: StreamerPlanOffer[] }>('/api/subscriptions/plans');
    return res.plans;
  },

  async getPaymentMethods(): Promise<PaymentMethodDto[]> {
    const res = await request<{ paymentMethods: PaymentMethodDto[] }>(
      '/api/subscriptions/payment-methods',
    );
    return res.paymentMethods;
  },

  async getMySubscriptions(): Promise<MySubscriptionSummary> {
    return request<MySubscriptionSummary>('/api/subscriptions/me');
  },

  async startFreeTrial(planId: string): Promise<UserSubscriptionDto> {
    const res = await request<{ subscription: UserSubscriptionDto }>('/api/subscriptions/trial', {
      method: 'POST',
      body: JSON.stringify({ planId }),
    });
    return res.subscription;
  },

  async requestSubscription(
    input: CreateSubscriptionRequestInput,
  ): Promise<SubscriptionCheckoutResponse> {
    return request<SubscriptionCheckoutResponse>('/api/subscriptions/request', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async capturePayPalOrder(
    input: CapturePayPalOrderInput,
  ): Promise<{ subscription: UserSubscriptionDto; alreadyActive: boolean }> {
    return request<{ subscription: UserSubscriptionDto; alreadyActive: boolean }>(
      '/api/subscriptions/paypal/capture',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },

  async verifyBinanceOrder(subscriptionId: string): Promise<{
    subscription: UserSubscriptionDto;
    alreadyActive: boolean;
    paid: boolean;
    gatewayStatus: string;
  }> {
    return request<{
      subscription: UserSubscriptionDto;
      alreadyActive: boolean;
      paid: boolean;
      gatewayStatus: string;
    }>('/api/subscriptions/binance/verify', {
      method: 'POST',
      body: JSON.stringify({ subscriptionId }),
    });
  },

  async cancelPendingGatewayCheckout(subscriptionId: string): Promise<{ cancelled: boolean }> {
    return request<{ cancelled: boolean }>(
      `/api/subscriptions/${subscriptionId}/cancel-pending`,
      { method: 'POST' },
    );
  },

  // --- Juegos, Configuración y Reglas del Streamer ---
  async getGames(): Promise<StreamerGameSummary[]> {
    const res = await request<{ games: StreamerGameSummary[] }>('/api/games');
    return res.games;
  },

  async getGame(gameId: string): Promise<StreamerGameDetail> {
    const res = await request<{ game: StreamerGameDetail }>(`/api/games/${gameId}`);
    return res.game;
  },

  async updateGameConfig(
    gameId: string,
    input: UpdateStreamerGameConfigInput,
  ): Promise<StreamerGameConfig> {
    const res = await request<{ config: StreamerGameConfig }>(`/api/games/${gameId}/config`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return res.config;
  },

  async createMapping(
    gameId: string,
    input: CreateEventMappingInput,
  ): Promise<EventMappingWithAction> {
    const res = await request<{ mapping: EventMappingWithAction }>(
      `/api/games/${gameId}/mappings`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
    return res.mapping;
  },

  async updateMapping(
    gameId: string,
    mappingId: string,
    input: UpdateEventMappingInput,
  ): Promise<EventMappingWithAction> {
    const res = await request<{ mapping: EventMappingWithAction }>(
      `/api/games/${gameId}/mappings/${mappingId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
    return res.mapping;
  },

  async deleteMapping(gameId: string, mappingId: string): Promise<void> {
    await request<void>(`/api/games/${gameId}/mappings/${mappingId}`, { method: 'DELETE' });
  },

  // --- Catálogo Regional de Regalos y Sincronización TikTok ---
  async getGifts(params?: {
    countryCode?: string;
    q?: string;
  }): Promise<{ countryCode: string; total?: number; gifts: GiftCatalogItem[] }> {
    const search = new URLSearchParams();
    if (params?.countryCode) search.set('countryCode', params.countryCode);
    if (params?.q?.trim()) search.set('q', params.q.trim());
    const qs = search.toString() ? `?${search.toString()}` : '';
    return request<{ countryCode: string; total?: number; gifts: GiftCatalogItem[] }>(
      `/api/gifts${qs}`,
    );
  },

  async syncTikTokGifts(input?: Partial<SyncGiftsInput>): Promise<SyncGiftsFullResponse> {
    return request<SyncGiftsFullResponse>('/api/gifts/sync', {
      method: 'POST',
      body: JSON.stringify({ force: true, ...(input ?? {}) }),
    });
  },

  async getRobloxGiftUploadStatus(): Promise<RobloxAssetUploadStatus> {
    return request<RobloxAssetUploadStatus>('/api/gifts/roblox-upload-status');
  },

  async createGift(input: CreateGiftCatalogItemInput): Promise<GiftCatalogItem> {
    const res = await request<{ gift: GiftCatalogItem }>('/api/gifts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.gift;
  },

  async deleteGift(id: string): Promise<void> {
    await request<void>(`/api/gifts/${id}`, { method: 'DELETE' });
  },

  // --- Admin: Catálogo Global de Regalos (robloxAssetId) ---
  async adminListGifts(params?: {
    countryCode?: string;
    q?: string;
  }): Promise<{ countryCode: string; total?: number; gifts: GiftCatalogItem[] }> {
    const search = new URLSearchParams();
    if (params?.countryCode) search.set('countryCode', params.countryCode);
    if (params?.q?.trim()) search.set('q', params.q.trim());
    const qs = search.toString() ? `?${search.toString()}` : '';
    return request<{ countryCode: string; total?: number; gifts: GiftCatalogItem[] }>(
      `/api/admin/gifts${qs}`,
    );
  },

  async adminSyncGifts(input?: Partial<SyncGiftsInput>): Promise<SyncGiftsFullResponse> {
    return request<SyncGiftsFullResponse>('/api/admin/gifts/sync', {
      method: 'POST',
      body: JSON.stringify({ force: true, ...(input ?? {}) }),
    });
  },

  async adminUpdateGift(
    id: string,
    input: AdminUpdateGiftCatalogItemInput & { applyAllRegions?: boolean },
  ): Promise<GiftCatalogItem> {
    const res = await request<{ gift: GiftCatalogItem }>(`/api/admin/gifts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return res.gift;
  },

  // --- Logs ---
  async getLogs(gameId?: string, limit = 30): Promise<EventLog[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (gameId) params.set('gameId', gameId);
    const res = await request<{ logs: EventLog[] }>(`/api/logs?${params.toString()}`);
    return res.logs;
  },

  // --- Sesión en Vivo, Cola y Simulador ---
  async getLiveState(): Promise<LiveSessionState> {
    const res = await request<{ state: LiveSessionState }>('/api/live/state');
    return res.state;
  },

  async setActiveGame(gameId: string | null): Promise<LiveSessionState> {
    const res = await request<{ state: LiveSessionState }>('/api/live/active-game', {
      method: 'PATCH',
      body: JSON.stringify({ gameId }),
    });
    return res.state;
  },

  async setInteractionState(state: InteractionState): Promise<LiveSessionState> {
    const res = await request<{ state: LiveSessionState }>('/api/live/interaction-state', {
      method: 'PATCH',
      body: JSON.stringify({ state }),
    });
    return res.state;
  },

  async connectTikTok(username: string, gameId: string): Promise<LiveSessionState> {
    const res = await request<{ state: LiveSessionState }>('/api/live/connect', {
      method: 'POST',
      body: JSON.stringify({ username, gameId }),
    });
    return res.state;
  },

  async disconnectTikTok(): Promise<LiveSessionState> {
    const res = await request<{ state: LiveSessionState }>('/api/live/disconnect', {
      method: 'POST',
    });
    return res.state;
  },

  async clearQueue(gameId?: string): Promise<{ clearedCount: number; state: LiveSessionState }> {
    return request<{ clearedCount: number; state: LiveSessionState }>('/api/live/queue/clear', {
      method: 'POST',
      body: JSON.stringify(gameId ? { gameId } : { clearAll: true }),
    });
  },

  async getQueue(
    gameId: string,
  ): Promise<{ gameId: string; queueSize: number; events: RobloxQueuedEvent[] }> {
    return request<{ gameId: string; queueSize: number; events: RobloxQueuedEvent[] }>(
      `/api/live/queue/${gameId}`,
    );
  },

  async simulateEvent(input: SimulateEventInput): Promise<SimulateEventResponse> {
    return request<SimulateEventResponse>('/api/simulate', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  // --- Feedback por Juego (Streamer / Usuario) ---
  async createGameFeedback(input: CreateGameFeedbackInput): Promise<GameFeedbackDto> {
    const res = await request<{ feedback: GameFeedbackDto }>('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.feedback;
  },

  async getMyGameFeedback(gameId?: string): Promise<GameFeedbackDto[]> {
    const qs = gameId ? `?gameId=${encodeURIComponent(gameId)}` : '';
    const res = await request<{ feedbacks: GameFeedbackDto[] }>(`/api/feedback/me${qs}`);
    return res.feedbacks;
  },

  // --- Feedback por Juego (Panel Administrativo) ---
  async adminGetOpenFeedbackCount(): Promise<number> {
    const res = await request<{ openCount: number }>('/api/admin/feedback/open-count');
    return res.openCount;
  },

  async adminGetFeedback(filters?: {
    gameId?: string;
    type?: GameFeedbackType | '';
    status?: GameFeedbackStatus | '';
    q?: string;
  }): Promise<{
    feedbacks: GameFeedbackDto[];
    openCount: number;
    countsByStatus: AdminFeedbackCounts;
  }> {
    const params = new URLSearchParams();
    if (filters?.gameId) params.set('gameId', filters.gameId);
    if (filters?.type) params.set('type', filters.type);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.q?.trim()) params.set('q', filters.q.trim());
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<{
      feedbacks: GameFeedbackDto[];
      openCount: number;
      countsByStatus: AdminFeedbackCounts;
    }>(`/api/admin/feedback${qs}`);
  },

  async adminUpdateFeedback(
    feedbackId: string,
    input: UpdateAdminGameFeedbackInput,
  ): Promise<{
    feedback: GameFeedbackDto;
    openCount: number;
    countsByStatus: AdminFeedbackCounts;
  }> {
    return request<{
      feedback: GameFeedbackDto;
      openCount: number;
      countsByStatus: AdminFeedbackCounts;
    }>(`/api/admin/feedback/${feedbackId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  async adminDeleteFeedback(feedbackId: string): Promise<{
    deleted: boolean;
    openCount: number;
    countsByStatus: AdminFeedbackCounts;
  }> {
    return request<{
      deleted: boolean;
      openCount: number;
      countsByStatus: AdminFeedbackCounts;
    }>(`/api/admin/feedback/${feedbackId}`, {
      method: 'DELETE',
    });
  },

  // --- Novedades / Changelog (Todos los Usuarios) ---
  async getAnnouncements(filters?: {
    category?: AnnouncementCategory | '';
    gameId?: string;
  }): Promise<PublicAnnouncementsResponse> {
    const params = new URLSearchParams();
    if (filters?.category) params.set('category', filters.category);
    if (filters?.gameId) params.set('gameId', filters.gameId);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<PublicAnnouncementsResponse>(`/api/announcements${qs}`);
  },

  // --- Novedades / Changelog (Panel Administrativo) ---
  async adminGetAnnouncements(filters?: {
    category?: AnnouncementCategory | '';
    gameId?: string;
    isPublished?: 'true' | 'false' | '';
  }): Promise<PlatformAnnouncementDto[]> {
    const params = new URLSearchParams();
    if (filters?.category) params.set('category', filters.category);
    if (filters?.gameId) params.set('gameId', filters.gameId);
    if (filters?.isPublished) params.set('isPublished', filters.isPublished);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await request<{ announcements: PlatformAnnouncementDto[] }>(
      `/api/admin/announcements${qs}`,
    );
    return res.announcements;
  },

  async adminCreateAnnouncement(input: CreateAnnouncementInput): Promise<PlatformAnnouncementDto> {
    const res = await request<{ announcement: PlatformAnnouncementDto }>(
      '/api/admin/announcements',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
    return res.announcement;
  },

  async adminUpdateAnnouncement(
    announcementId: string,
    input: UpdateAnnouncementInput,
  ): Promise<PlatformAnnouncementDto> {
    const res = await request<{ announcement: PlatformAnnouncementDto }>(
      `/api/admin/announcements/${announcementId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
    return res.announcement;
  },

  async adminDeleteAnnouncement(announcementId: string): Promise<void> {
    await request<void>(`/api/admin/announcements/${announcementId}`, { method: 'DELETE' });
  },

  // --- Endpoints Públicos (Landing Page y Fichas Públicas de Juegos, sin auth) ---
  async getPublicLanding(): Promise<LandingSectionDto[]> {
    const res = await request<{ sections: LandingSectionDto[] }>('/api/public/landing', undefined, {
      skipAuth: true,
    });
    return res.sections;
  },

  async getPublicStats(): Promise<PublicStatsDto> {
    return request<PublicStatsDto>('/api/public/stats', undefined, { skipAuth: true });
  },

  async getPublicGames(): Promise<PublicGameSummaryDto[]> {
    const res = await request<{ games: PublicGameSummaryDto[] }>('/api/public/games', undefined, {
      skipAuth: true,
    });
    return res.games;
  },

  async getPublicGameBySlug(slug: string): Promise<PublicGameDetailDto> {
    const res = await request<{ game: PublicGameDetailDto }>(
      `/api/public/games/${encodeURIComponent(slug)}`,
      undefined,
      { skipAuth: true },
    );
    return res.game;
  },

  async getPublicPlans(): Promise<PublicPlanSummaryDto[]> {
    const res = await request<{ plans: PublicPlanSummaryDto[] }>('/api/public/plans', undefined, {
      skipAuth: true,
    });
    return res.plans;
  },

  async getPublicAnnouncements(limit = 3): Promise<PublicAnnouncementSummaryDto[]> {
    const res = await request<{ announcements: PublicAnnouncementSummaryDto[] }>(
      `/api/public/announcements?limit=${encodeURIComponent(String(limit))}`,
      undefined,
      { skipAuth: true },
    );
    return res.announcements;
  },

  // --- Editor de Landing Page (Panel Administrativo) ---
  async adminGetLandingSections(): Promise<LandingSectionDto[]> {
    const res = await request<{ sections: LandingSectionDto[] }>('/api/admin/landing');
    return res.sections;
  },

  async adminCreateLandingSection(
    input: CreateLandingSectionInput,
  ): Promise<LandingSectionDto> {
    const res = await request<{ section: LandingSectionDto }>('/api/admin/landing', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.section;
  },

  async adminUpdateLandingSection(
    sectionId: string,
    input: UpdateLandingSectionInput,
  ): Promise<LandingSectionDto> {
    const res = await request<{ section: LandingSectionDto }>(`/api/admin/landing/${sectionId}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    return res.section;
  },

  async adminDeleteLandingSection(sectionId: string): Promise<LandingSectionDto[]> {
    const res = await request<{ deleted: boolean; sections: LandingSectionDto[] }>(
      `/api/admin/landing/${sectionId}`,
      { method: 'DELETE' },
    );
    return res.sections;
  },

  async adminReorderLandingSections(
    input: ReorderLandingSectionsInput,
  ): Promise<LandingSectionDto[]> {
    const res = await request<{ sections: LandingSectionDto[] }>('/api/admin/landing/reorder', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return res.sections;
  },
};
