import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { DEFAULT_ALLOWED_MENUS, type OAuthProvidersStatus } from '@tiksync/shared';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { AppError } from '../utils/errors.js';
import { emailService } from './emailService.js';
import { platformService } from './platformService.js';

export type OAuthProvider = 'google' | 'discord';

interface OAuthStateEntry {
  provider: OAuthProvider;
  createdAt: number;
}

interface OAuthUserProfile {
  provider: OAuthProvider;
  providerId: string;
  email: string;
  displayName: string;
  preferredUsername: string;
}

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutos

/**
 * Servicio OAuth 2.0 dinámico para Google y Discord.
 * Lee Client ID y Client Secret desde `PlatformSetting` en cada petición
 * (con respaldo automático en `.env`), sin requerir reiniciar el servidor.
 */
class OAuthService {
  private readonly states = new Map<string, OAuthStateEntry>();

  public async getProvidersStatus(): Promise<OAuthProvidersStatus> {
    const cfg = await platformService.getRuntimeOAuthConfig();
    return {
      google: cfg.google.isEnabled && cfg.google.isConfigured,
      discord: cfg.discord.isEnabled && cfg.discord.isConfigured,
    };
  }

  public async isProviderEnabled(provider: OAuthProvider): Promise<boolean> {
    const cfg = await platformService.getRuntimeOAuthConfig();
    return provider === 'google' ? cfg.google.isEnabled : cfg.discord.isEnabled;
  }

  public async isProviderConfigured(provider: OAuthProvider): Promise<boolean> {
    const cfg = await platformService.getRuntimeOAuthConfig();
    return provider === 'google' ? cfg.google.isConfigured : cfg.discord.isConfigured;
  }

  public async createAuthorizationUrl(provider: OAuthProvider): Promise<string> {
    const cfg = await platformService.getRuntimeOAuthConfig();
    const providerCfg = provider === 'google' ? cfg.google : cfg.discord;
    const providerLabel = provider === 'google' ? 'Google' : 'Discord';

    if (!providerCfg.isEnabled) {
      throw new AppError(
        403,
        `El inicio de sesión con ${providerLabel} está deshabilitado por el administrador.`,
        'OAUTH_DISABLED',
      );
    }

    if (!providerCfg.isConfigured) {
      throw new AppError(
        503,
        `El inicio de sesión con ${providerLabel} aún no está configurado en Configuración de Plataforma.`,
        'OAUTH_NOT_CONFIGURED',
      );
    }

    this.pruneExpiredStates();
    const state = crypto.randomBytes(24).toString('hex');
    this.states.set(state, { provider, createdAt: Date.now() });

    const redirectUri = this.getRedirectUri(provider);

    if (provider === 'google') {
      const params = new URLSearchParams({
        client_id: providerCfg.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        access_type: 'offline',
        prompt: 'select_account',
        state,
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    }

    const params = new URLSearchParams({
      client_id: providerCfg.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'identify email',
      state,
    });
    return `https://discord.com/api/oauth2/authorize?${params.toString()}`;
  }

  public consumeState(state: string, provider: OAuthProvider): boolean {
    this.pruneExpiredStates();
    const entry = this.states.get(state);
    if (!entry || entry.provider !== provider) {
      return false;
    }
    this.states.delete(state);
    return Date.now() - entry.createdAt <= STATE_TTL_MS;
  }

  public async exchangeCodeForProfile(
    provider: OAuthProvider,
    code: string,
  ): Promise<OAuthUserProfile> {
    const cfg = await platformService.getRuntimeOAuthConfig();
    const providerCfg = provider === 'google' ? cfg.google : cfg.discord;

    if (!providerCfg.isEnabled) {
      throw new AppError(
        403,
        `El inicio de sesión con ${provider === 'google' ? 'Google' : 'Discord'} está deshabilitado por el administrador.`,
        'OAUTH_DISABLED',
      );
    }

    if (!providerCfg.isConfigured) {
      throw new AppError(
        503,
        'Proveedor OAuth no configurado en el servidor.',
        'OAUTH_NOT_CONFIGURED',
      );
    }

    if (provider === 'google') {
      return this.fetchGoogleProfile(code, providerCfg.clientId, providerCfg.clientSecret);
    }
    return this.fetchDiscordProfile(code, providerCfg.clientId, providerCfg.clientSecret);
  }

  public async findOrCreateOAuthUser(profile: OAuthUserProfile) {
    // 1. Buscar por (oauthProvider, oauthId)
    const byOAuth = await prisma.user.findFirst({
      where: {
        oauthProvider: profile.provider,
        oauthId: profile.providerId,
      },
    });
    if (byOAuth) {
      if (!byOAuth.isActive) {
        throw new AppError(
          403,
          'Tu cuenta está inhabilitada. Contacta a un administrador de TikSync.',
          'ACCOUNT_DISABLED',
        );
      }
      return byOAuth;
    }

    // 2. Buscar por correo existente y vincular OAuth
    const normalizedEmail = profile.email.trim().toLowerCase();
    const byEmail = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (byEmail) {
      if (!byEmail.isActive) {
        throw new AppError(
          403,
          'Tu cuenta está inhabilitada. Contacta a un administrador de TikSync.',
          'ACCOUNT_DISABLED',
        );
      }
      return prisma.user.update({
        where: { id: byEmail.id },
        data: {
          emailVerified: true,
          oauthProvider: byEmail.oauthProvider ?? profile.provider,
          oauthId: byEmail.oauthId ?? profile.providerId,
          acceptedTermsAt: byEmail.acceptedTermsAt ?? new Date(),
        },
      });
    }

    // 3. Crear nuevo usuario STREAMER con alias único garantizado
    const uniqueUsername = await this.generateUniqueUsername(profile.preferredUsername);
    const randomPasswordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);

    const createdUser = await prisma.user.create({
      data: {
        username: uniqueUsername,
        name: profile.displayName || uniqueUsername,
        email: normalizedEmail,
        passwordHash: randomPasswordHash,
        role: 'STREAMER',
        isActive: true,
        emailVerified: true,
        acceptedTermsAt: new Date(),
        oauthProvider: profile.provider,
        oauthId: profile.providerId,
        subscriptionStatus: 'FREE',
        allowedMenus: JSON.stringify(DEFAULT_ALLOWED_MENUS),
        countryCode: 'VE',
      },
    });

    void emailService
      .sendWelcomeEmail({
        to: createdUser.email,
        userName: createdUser.name,
      })
      .catch((err: unknown) => {
        console.error('[OAuth] Error enviando correo de bienvenida al nuevo usuario:', err);
      });

    return createdUser;
  }

  private getRedirectUri(provider: OAuthProvider): string {
    return `${env.oauthCallbackBaseUrl}/api/auth/oauth/${provider}/callback`;
  }

  private async fetchGoogleProfile(
    code: string,
    clientId: string,
    clientSecret: string,
  ): Promise<OAuthUserProfile> {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: this.getRedirectUri('google'),
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      throw new AppError(502, 'No se pudo obtener el token de acceso desde Google.', 'OAUTH_TOKEN_ERROR');
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new AppError(502, 'Google no devolvió un token de acceso válido.', 'OAUTH_TOKEN_ERROR');
    }

    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!userRes.ok) {
      throw new AppError(502, 'No se pudo leer el perfil de usuario de Google.', 'OAUTH_PROFILE_ERROR');
    }

    const userJson = (await userRes.json()) as {
      sub?: string;
      email?: string;
      name?: string;
      given_name?: string;
    };

    if (!userJson.sub || !userJson.email) {
      throw new AppError(400, 'Google no proporcionó un correo electrónico válido.', 'OAUTH_EMAIL_MISSING');
    }

    const baseName = userJson.email.split('@')[0] || userJson.given_name || 'streamer';
    return {
      provider: 'google',
      providerId: userJson.sub,
      email: userJson.email.toLowerCase(),
      displayName: userJson.name || baseName,
      preferredUsername: baseName,
    };
  }

  private async fetchDiscordProfile(
    code: string,
    clientId: string,
    clientSecret: string,
  ): Promise<OAuthUserProfile> {
    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: this.getRedirectUri('discord'),
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      throw new AppError(502, 'No se pudo obtener el token de acceso desde Discord.', 'OAUTH_TOKEN_ERROR');
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new AppError(502, 'Discord no devolvió un token de acceso válido.', 'OAUTH_TOKEN_ERROR');
    }

    const userRes = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!userRes.ok) {
      throw new AppError(502, 'No se pudo leer el perfil de usuario de Discord.', 'OAUTH_PROFILE_ERROR');
    }

    const userJson = (await userRes.json()) as {
      id?: string;
      email?: string;
      username?: string;
      global_name?: string;
    };

    if (!userJson.id || !userJson.email) {
      throw new AppError(400, 'Discord no proporcionó un correo electrónico verificado.', 'OAUTH_EMAIL_MISSING');
    }

    const preferred = userJson.username || userJson.email.split('@')[0] || 'streamer';
    return {
      provider: 'discord',
      providerId: userJson.id,
      email: userJson.email.toLowerCase(),
      displayName: userJson.global_name || preferred,
      preferredUsername: preferred,
    };
  }

  private async generateUniqueUsername(rawBase: string): Promise<string> {
    const sanitized = rawBase
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '_')
      .replace(/^[^a-z0-9]+/, '')
      .slice(0, 22);
    const base = sanitized.length >= 3 ? sanitized : `user_${sanitized || 'tiksync'}`;

    const existing = await prisma.user.findUnique({ where: { username: base } });
    if (!existing) {
      return base;
    }

    for (let i = 0; i < 10; i++) {
      const suffix = crypto.randomInt(100, 9999);
      const candidate = `${base.slice(0, 24)}_${suffix}`;
      const taken = await prisma.user.findUnique({ where: { username: candidate } });
      if (!taken) {
        return candidate;
      }
    }

    return `u_${crypto.randomBytes(6).toString('hex')}`;
  }

  private pruneExpiredStates(): void {
    const now = Date.now();
    for (const [key, entry] of this.states.entries()) {
      if (now - entry.createdAt > STATE_TTL_MS) {
        this.states.delete(key);
      }
    }
  }
}

export const oauthService = new OAuthService();
