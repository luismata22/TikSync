import type { PlatformSetting } from '@prisma/client';
import {
  DEFAULT_SOCIAL_LINKS,
  SOCIAL_PLATFORM_ORDER,
  SocialLinkItemSchema,
  type AuthPublicConfig,
  type PayPalMode,
  type PlatformAdminConfig,
  type PlatformPublicConfig,
  type RobloxCreatorType,
  type SocialLinkItem,
  type UpdatePlatformSettingsInput,
} from '@tiksync/shared';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';

const DEFAULT_SETTING_ID = 'default';

const FALLBACK_TERMS = `# Términos y Condiciones de Uso de TikSync

Bienvenido a TikSync. Al utilizar la plataforma aceptas cumplir nuestras políticas de uso responsable y las normas de comunidad de TikTok Live y Roblox.`;

export interface RuntimeSmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  adminNotificationEmail: string;
  isConfigured: boolean;
  source: 'database' | 'env' | 'none';
}

export interface RuntimeOAuthConfig {
  google: {
    clientId: string;
    clientSecret: string;
    isEnabled: boolean;
    isConfigured: boolean;
  };
  discord: {
    clientId: string;
    clientSecret: string;
    isEnabled: boolean;
    isConfigured: boolean;
  };
}

export interface RuntimePaymentGatewayConfig {
  paypal: {
    clientId: string;
    clientSecret: string;
    mode: PayPalMode;
    isConfigured: boolean;
  };
  binancePay: {
    apiKey: string;
    secretKey: string;
    isConfigured: boolean;
  };
}

export interface RuntimeRobloxOpenCloudConfig {
  apiKey: string;
  creatorType: RobloxCreatorType;
  creatorId: string;
  isConfigured: boolean;
}

export interface RuntimeTikTokConfig {
  signApiKey: string;
  sessionId: string;
  signApiKeySource: 'database' | 'env' | 'none';
  sessionIdSource: 'database' | 'env' | 'none';
}

function parseSocialLinks(rawJson: string | null | undefined): SocialLinkItem[] {
  if (!rawJson) {
    return DEFAULT_SOCIAL_LINKS.map((item) => ({ ...item }));
  }

  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) {
      return DEFAULT_SOCIAL_LINKS.map((item) => ({ ...item }));
    }

    const byKey = new Map<string, SocialLinkItem>();
    for (const entry of parsed) {
      const validated = SocialLinkItemSchema.safeParse(entry);
      if (validated.success) {
        byKey.set(validated.data.key, validated.data);
      }
    }

    // Asegurar que siempre estén las 5 plataformas oficiales en orden consistente
    return SOCIAL_PLATFORM_ORDER.map((platformKey) => {
      const found = byKey.get(platformKey);
      if (found) return found;
      const fallback = DEFAULT_SOCIAL_LINKS.find((d) => d.key === platformKey);
      return fallback
        ? { ...fallback }
        : { key: platformKey, label: platformKey.toUpperCase(), url: '', isActive: false, showComingSoon: false };
    });
  } catch {
    return DEFAULT_SOCIAL_LINKS.map((item) => ({ ...item }));
  }
}

/**
 * Preserva el secreto existente en base de datos si el formulario llega vacío
 * o con una máscara visual (`••••••` / `******`), a menos que se solicite
 * explícitamente limpiarlo (`clear = true`).
 */
function resolveSecretUpdate(
  incoming: string | null | undefined,
  existing: string | null,
  clear = false,
): string | null {
  if (incoming !== undefined && incoming !== null) {
    const trimmed = incoming.trim();
    if (trimmed.length > 0 && !/^[•*]+$/.test(trimmed)) {
      return trimmed;
    }
  }
  if (clear) {
    return null;
  }
  return existing;
}

function normalizePayPalMode(raw: string | null | undefined): PayPalMode {
  return raw?.toUpperCase() === 'LIVE' ? 'LIVE' : 'SANDBOX';
}

function normalizeRobloxCreatorType(raw: string | null | undefined): RobloxCreatorType {
  return raw?.toUpperCase() === 'GROUP' ? 'GROUP' : 'USER';
}

function serializeAdminConfig(record: PlatformSetting): PlatformAdminConfig {
  return {
    termsAndConditions: record.termsAndConditions,
    termsUpdatedAt: record.termsUpdatedAt.toISOString(),
    socialLinks: parseSocialLinks(record.socialLinksJson),
    smtpHost: record.smtpHost ?? null,
    smtpPort: record.smtpPort ?? null,
    smtpSecure: record.smtpSecure,
    smtpUser: record.smtpUser ?? null,
    hasSmtpPass: Boolean(record.smtpPass && record.smtpPass.trim().length > 0),
    smtpFrom: record.smtpFrom ?? null,
    adminNotificationEmail: record.adminNotificationEmail ?? null,
    trialWarningDaysBefore: record.trialWarningDaysBefore ?? 2,
    enableGoogleAuth: record.enableGoogleAuth ?? true,
    enableDiscordAuth: record.enableDiscordAuth ?? true,
    sessionExpirationMinutes: record.sessionExpirationMinutes ?? 120,
    googleClientId: record.googleClientId ?? null,
    hasGoogleClientSecret: Boolean(
      record.googleClientSecret && record.googleClientSecret.trim().length > 0,
    ),
    discordClientId: record.discordClientId ?? null,
    hasDiscordClientSecret: Boolean(
      record.discordClientSecret && record.discordClientSecret.trim().length > 0,
    ),
    paypalClientId: record.paypalClientId ?? null,
    hasPaypalClientSecret: Boolean(
      record.paypalClientSecret && record.paypalClientSecret.trim().length > 0,
    ),
    paypalMode: normalizePayPalMode(record.paypalMode),
    binancePayApiKey: record.binancePayApiKey ?? null,
    hasBinancePaySecretKey: Boolean(
      record.binancePaySecretKey && record.binancePaySecretKey.trim().length > 0,
    ),
    hasRobloxOpenCloudKey: Boolean(
      record.robloxOpenCloudKey && record.robloxOpenCloudKey.trim().length > 0,
    ),
    robloxCreatorType: normalizeRobloxCreatorType(record.robloxCreatorType),
    robloxCreatorId: record.robloxCreatorId ?? null,
    hasTiktokSignApiKey: Boolean(
      record.tiktokSignApiKey && record.tiktokSignApiKey.trim().length > 0,
    ),
    hasTiktokSessionId: Boolean(
      record.tiktokSessionId && record.tiktokSessionId.trim().length > 0,
    ),
  };
}

/**
 * Servicio de configuración global de la plataforma (`PlatformSetting`):
 * Gestiona Términos y Condiciones vigentes, redes sociales, credenciales SMTP,
 * OAuth 2.0 (Google/Discord) y pasarelas de pago (PayPal/Binance Pay).
 */
class PlatformService {
  private async ensureSettingRecord(): Promise<PlatformSetting> {
    return prisma.platformSetting.upsert({
      where: { id: DEFAULT_SETTING_ID },
      update: {},
      create: {
        id: DEFAULT_SETTING_ID,
        termsAndConditions: FALLBACK_TERMS,
        termsUpdatedAt: new Date(),
        socialLinksJson: JSON.stringify(DEFAULT_SOCIAL_LINKS),
      },
    });
  }

  /**
   * Devuelve la configuración pública (únicamente Términos vigentes y redes sociales activas).
   */
  public async getPublicConfig(): Promise<PlatformPublicConfig> {
    const record = await this.ensureSettingRecord();
    const allSocials = parseSocialLinks(record.socialLinksJson);

    const visibleSocials = allSocials.filter(
      (link) => link.isActive && (link.url.trim().length > 0 || link.showComingSoon),
    );

    return {
      termsAndConditions: record.termsAndConditions,
      termsUpdatedAt: record.termsUpdatedAt.toISOString(),
      socialLinks: visibleSocials,
    };
  }

  /**
   * Devuelve la configuración completa para el panel Admin SIN exponer secretos reales.
   */
  public async getAdminConfig(): Promise<PlatformAdminConfig> {
    const record = await this.ensureSettingRecord();
    return serializeAdminConfig(record);
  }

  /**
   * Actualiza los ajustes de la plataforma desde el Panel Admin, preservando cualquier
   * contraseña o Secret Key existente cuando el campo llega vacío o enmascarado.
   */
  public async updateSettings(input: UpdatePlatformSettingsInput): Promise<PlatformAdminConfig> {
    const current = await this.ensureSettingRecord();
    const termsChanged =
      input.termsAndConditions !== undefined &&
      current.termsAndConditions.trim() !== input.termsAndConditions.trim();

    const normalizedSocials =
      input.socialLinks !== undefined
        ? parseSocialLinks(JSON.stringify(input.socialLinks))
        : undefined;

    const updated = await prisma.platformSetting.update({
      where: { id: DEFAULT_SETTING_ID },
      data: {
        ...(input.termsAndConditions !== undefined
          ? { termsAndConditions: input.termsAndConditions }
          : {}),
        ...(termsChanged ? { termsUpdatedAt: new Date() } : {}),
        ...(normalizedSocials !== undefined
          ? { socialLinksJson: JSON.stringify(normalizedSocials) }
          : {}),

        // SMTP y Notificaciones
        ...(input.smtpHost !== undefined ? { smtpHost: input.smtpHost } : {}),
        ...(input.smtpPort !== undefined ? { smtpPort: input.smtpPort } : {}),
        ...(input.smtpSecure !== undefined ? { smtpSecure: input.smtpSecure } : {}),
        ...(input.smtpUser !== undefined ? { smtpUser: input.smtpUser } : {}),
        smtpPass: resolveSecretUpdate(input.smtpPass, current.smtpPass),
        ...(input.smtpFrom !== undefined ? { smtpFrom: input.smtpFrom } : {}),
        ...(input.adminNotificationEmail !== undefined
          ? { adminNotificationEmail: input.adminNotificationEmail }
          : {}),
        ...(input.trialWarningDaysBefore !== undefined
          ? { trialWarningDaysBefore: input.trialWarningDaysBefore }
          : {}),

        // Autenticación, OAuth 2.0 y Sesiones
        ...(input.enableGoogleAuth !== undefined
          ? { enableGoogleAuth: input.enableGoogleAuth }
          : {}),
        ...(input.enableDiscordAuth !== undefined
          ? { enableDiscordAuth: input.enableDiscordAuth }
          : {}),
        ...(input.sessionExpirationMinutes !== undefined
          ? { sessionExpirationMinutes: input.sessionExpirationMinutes }
          : {}),
        ...(input.googleClientId !== undefined ? { googleClientId: input.googleClientId } : {}),
        googleClientSecret: resolveSecretUpdate(
          input.googleClientSecret,
          current.googleClientSecret,
        ),
        ...(input.discordClientId !== undefined ? { discordClientId: input.discordClientId } : {}),
        discordClientSecret: resolveSecretUpdate(
          input.discordClientSecret,
          current.discordClientSecret,
        ),

        // Pasarelas de Pago (PayPal y Binance Pay)
        ...(input.paypalClientId !== undefined ? { paypalClientId: input.paypalClientId } : {}),
        paypalClientSecret: resolveSecretUpdate(
          input.paypalClientSecret,
          current.paypalClientSecret,
        ),
        ...(input.paypalMode !== undefined ? { paypalMode: input.paypalMode } : {}),
        ...(input.binancePayApiKey !== undefined
          ? { binancePayApiKey: input.binancePayApiKey }
          : {}),
        binancePaySecretKey: resolveSecretUpdate(
          input.binancePaySecretKey,
          current.binancePaySecretKey,
        ),

        // Roblox Open Cloud (Imágenes Automáticas)
        robloxOpenCloudKey: resolveSecretUpdate(
          input.robloxOpenCloudKey,
          current.robloxOpenCloudKey,
        ),
        ...(input.robloxCreatorType !== undefined
          ? { robloxCreatorType: input.robloxCreatorType }
          : {}),
        ...(input.robloxCreatorId !== undefined
          ? { robloxCreatorId: input.robloxCreatorId }
          : {}),

        // Conexión TikTok Live (Euler Stream & Sesión +18)
        tiktokSignApiKey: resolveSecretUpdate(
          input.tiktokSignApiKey,
          current.tiktokSignApiKey,
          Boolean(input.clearTiktokSignApiKey),
        ),
        tiktokSessionId: resolveSecretUpdate(
          input.tiktokSessionId,
          current.tiktokSessionId,
          Boolean(input.clearTiktokSessionId),
        ),
      },
    });

    return serializeAdminConfig(updated);
  }

  /**
   * Resuelve la configuración SMTP en tiempo real (prioridad: Base de Datos -> respaldo `.env`).
   */
  public async getRuntimeSmtpConfig(): Promise<RuntimeSmtpConfig> {
    const record = await this.ensureSettingRecord();

    const dbHasHost = Boolean(record.smtpHost?.trim());
    const host = (record.smtpHost?.trim() || env.SMTP_HOST || '').trim();
    const port = record.smtpPort ?? env.SMTP_PORT ?? 587;
    const secure = dbHasHost
      ? record.smtpSecure || port === 465
      : env.SMTP_SECURE || port === 465;
    const user = (record.smtpUser?.trim() || env.SMTP_USER || '').trim();
    const pass = (record.smtpPass?.trim() || env.SMTP_PASS || '').trim();
    const from = (record.smtpFrom?.trim() || env.SMTP_FROM || 'TikSync <no-reply@tiksync.local>').trim();
    const adminNotificationEmail = (record.adminNotificationEmail?.trim() || '').trim();

    const isResendApi = host.toLowerCase() === 'api.resend.com';
    const isConfigured = host.length > 0 && pass.length > 0 && (isResendApi || user.length > 0);
    const source: RuntimeSmtpConfig['source'] = !isConfigured
      ? 'none'
      : dbHasHost
        ? 'database'
        : 'env';

    return {
      host,
      port,
      secure,
      user,
      pass,
      from,
      adminNotificationEmail,
      isConfigured,
      source,
    };
  }

  /**
   * Devuelve los días de anticipación configurados para el aviso de vencimiento de prueba gratuita.
   */
  public async getTrialWarningDaysBefore(): Promise<number> {
    const record = await this.ensureSettingRecord();
    const days = record.trialWarningDaysBefore;
    if (!Number.isInteger(days) || days < 1) {
      return 2;
    }
    return days;
  }

  /**
   * Resuelve credenciales OAuth 2.0 dinámicamente (prioridad: Base de Datos -> respaldo `.env`).
   */
  public async getRuntimeOAuthConfig(): Promise<RuntimeOAuthConfig> {
    const record = await this.ensureSettingRecord();

    const googleClientId = (record.googleClientId?.trim() || env.GOOGLE_CLIENT_ID || '').trim();
    const googleClientSecret = (
      record.googleClientSecret?.trim() ||
      env.GOOGLE_CLIENT_SECRET ||
      ''
    ).trim();

    const discordClientId = (record.discordClientId?.trim() || env.DISCORD_CLIENT_ID || '').trim();
    const discordClientSecret = (
      record.discordClientSecret?.trim() ||
      env.DISCORD_CLIENT_SECRET ||
      ''
    ).trim();

    return {
      google: {
        clientId: googleClientId,
        clientSecret: googleClientSecret,
        isEnabled: record.enableGoogleAuth ?? true,
        isConfigured: googleClientId.length > 0 && googleClientSecret.length > 0,
      },
      discord: {
        clientId: discordClientId,
        clientSecret: discordClientSecret,
        isEnabled: record.enableDiscordAuth ?? true,
        isConfigured: discordClientId.length > 0 && discordClientSecret.length > 0,
      },
    };
  }

  /**
   * Devuelve la configuración pública de autenticación (interruptores OAuth Google/Discord).
   */
  public async getAuthPublicConfig(): Promise<AuthPublicConfig> {
    const cfg = await this.getRuntimeOAuthConfig();
    return {
      enableGoogleAuth: cfg.google.isEnabled,
      enableDiscordAuth: cfg.discord.isEnabled,
      googleConfigured: cfg.google.isConfigured,
      discordConfigured: cfg.discord.isConfigured,
    };
  }

  /**
   * Devuelve el tiempo de expiración estándar de sesión configurado en minutos (defecto: 120 min).
   */
  public async getSessionExpirationMinutes(): Promise<number> {
    const record = await this.ensureSettingRecord();
    const minutes = record.sessionExpirationMinutes;
    if (!Number.isInteger(minutes) || minutes < 5) {
      return 120;
    }
    return Math.min(43200, minutes);
  }

  /**
   * Resuelve credenciales de pasarelas de pago dinámicamente (prioridad: Base de Datos -> respaldo `.env`).
   */
  public async getRuntimePaymentGatewayConfig(): Promise<RuntimePaymentGatewayConfig> {
    const record = await this.ensureSettingRecord();

    const paypalClientId = (record.paypalClientId?.trim() || env.PAYPAL_CLIENT_ID || '').trim();
    const paypalClientSecret = (
      record.paypalClientSecret?.trim() ||
      env.PAYPAL_CLIENT_SECRET ||
      ''
    ).trim();
    const paypalMode = normalizePayPalMode(record.paypalMode);

    const binancePayApiKey = (
      record.binancePayApiKey?.trim() ||
      env.BINANCE_PAY_API_KEY ||
      ''
    ).trim();
    const binancePaySecretKey = (
      record.binancePaySecretKey?.trim() ||
      env.BINANCE_PAY_SECRET_KEY ||
      ''
    ).trim();

    return {
      paypal: {
        clientId: paypalClientId,
        clientSecret: paypalClientSecret,
        mode: paypalMode,
        isConfigured: paypalClientId.length > 0 && paypalClientSecret.length > 0,
      },
      binancePay: {
        apiKey: binancePayApiKey,
        secretKey: binancePaySecretKey,
        isConfigured: binancePayApiKey.length > 0 && binancePaySecretKey.length > 0,
      },
    };
  }

  /**
   * Resuelve credenciales de Roblox Open Cloud Assets API dinámicamente
   * (prioridad: Base de Datos -> respaldo `.env` para la clave API).
   */
  public async getRuntimeRobloxOpenCloudConfig(): Promise<RuntimeRobloxOpenCloudConfig> {
    const record = await this.ensureSettingRecord();

    const apiKey = (
      record.robloxOpenCloudKey?.trim() ||
      env.ROBLOX_OPEN_CLOUD_API_KEY ||
      ''
    ).trim();
    const creatorType = normalizeRobloxCreatorType(record.robloxCreatorType);
    const creatorId = (record.robloxCreatorId?.trim() || '').trim();

    return {
      apiKey,
      creatorType,
      creatorId,
      isConfigured: apiKey.length > 0 && creatorId.length > 0,
    };
  }

  /**
   * Resuelve credenciales de conexión TikTok Live dinámicamente
   * (prioridad: Base de Datos -> respaldo `.env`: `SIGN_API_KEY`/`TIKTOK_SIGN_API_KEY` y `TIKTOK_SESSION_ID`).
   */
  public async getRuntimeTikTokConfig(): Promise<RuntimeTikTokConfig> {
    const record = await this.ensureSettingRecord();

    const dbSignApiKey = record.tiktokSignApiKey?.trim() ?? '';
    const envSignApiKey = (env.SIGN_API_KEY || env.TIKTOK_SIGN_API_KEY || '').trim();
    const signApiKey = dbSignApiKey || envSignApiKey;

    const dbSessionId = record.tiktokSessionId?.trim() ?? '';
    const envSessionId = (env.TIKTOK_SESSION_ID || '').trim();
    const rawSessionId = dbSessionId || envSessionId;
    const sessionId = rawSessionId.replace(/^sessionid=/i, '').trim();

    return {
      signApiKey,
      sessionId,
      signApiKeySource: dbSignApiKey ? 'database' : envSignApiKey ? 'env' : 'none',
      sessionIdSource: dbSessionId ? 'database' : envSessionId ? 'env' : 'none',
    };
  }
}

export const platformService = new PlatformService();
