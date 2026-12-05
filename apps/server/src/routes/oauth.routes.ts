import { Router } from 'express';
import { env } from '../config/env.js';
import { oauthService, type OAuthProvider } from '../services/oauthService.js';
import { signJwtToken } from '../utils/auth.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

export const oauthRouter = Router();

function parseProvider(raw: string): OAuthProvider {
  const lower = raw.toLowerCase();
  if (lower === 'google' || lower === 'discord') {
    return lower;
  }
  throw new AppError(400, 'Proveedor OAuth no soportado. Usa "google" o "discord".', 'INVALID_OAUTH_PROVIDER');
}

/**
 * GET /api/auth/oauth/providers
 * Informa al frontend qué proveedores OAuth (Google / Discord) tienen credenciales en .env.
 */
oauthRouter.get(
  '/providers',
  asyncHandler(async (_req, res) => {
    res.json({ providers: oauthService.getProvidersStatus() });
  }),
);

/**
 * GET /api/auth/oauth/:provider
 * Inicia el flujo OAuth 2.0 redirigiendo a Google o Discord.
 * Si el proveedor no está configurado en .env, devuelve un error claro 503 o redirige al login con aviso.
 */
oauthRouter.get(
  '/:provider',
  asyncHandler(async (req, res) => {
    const provider = parseProvider(requireRouteParam(req.params['provider'], 'provider'));
    const mode = typeof req.query['mode'] === 'string' ? req.query['mode'] : 'redirect';

    if (!oauthService.isProviderConfigured(provider)) {
      const providerName = provider === 'google' ? 'Google' : 'Discord';
      const envHint =
        provider === 'google'
          ? 'GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET'
          : 'DISCORD_CLIENT_ID y DISCORD_CLIENT_SECRET';
      const msg = `El acceso con ${providerName} requiere configurar ${envHint} en el archivo .env del servidor.`;

      if (mode === 'json') {
        throw new AppError(503, msg, 'OAUTH_NOT_CONFIGURED');
      }

      const redirectUrl = `${env.frontendUrl}/login?oauth_error=${encodeURIComponent(msg)}`;
      res.redirect(redirectUrl);
      return;
    }

    const authUrl = oauthService.createAuthorizationUrl(provider);
    if (mode === 'json') {
      res.json({ url: authUrl });
      return;
    }

    res.redirect(authUrl);
  }),
);

/**
 * GET /api/auth/oauth/:provider/callback
 * Procesa el retorno de Google o Discord, crea/vincula la cuenta y redirige al frontend con JWT.
 */
oauthRouter.get(
  '/:provider/callback',
  asyncHandler(async (req, res) => {
    const provider = parseProvider(requireRouteParam(req.params['provider'], 'provider'));
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : '';
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : '';
    const errorParam = typeof req.query['error'] === 'string' ? req.query['error'] : '';

    if (errorParam) {
      res.redirect(
        `${env.frontendUrl}/login?oauth_error=${encodeURIComponent('Autorización cancelada o rechazada por el proveedor.')}`,
      );
      return;
    }

    if (!code || !state || !oauthService.consumeState(state, provider)) {
      res.redirect(
        `${env.frontendUrl}/login?oauth_error=${encodeURIComponent('Estado OAuth inválido o expirado. Intenta nuevamente.')}`,
      );
      return;
    }

    try {
      const profile = await oauthService.exchangeCodeForProfile(provider, code);
      const user = await oauthService.findOrCreateOAuthUser(profile);
      const token = signJwtToken(user);

      res.redirect(`${env.frontendUrl}/login?oauth_token=${encodeURIComponent(token)}`);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'No se pudo completar la autenticación OAuth.';
      res.redirect(`${env.frontendUrl}/login?oauth_error=${encodeURIComponent(message)}`);
    }
  }),
);
