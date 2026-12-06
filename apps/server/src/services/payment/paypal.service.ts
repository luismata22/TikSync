import type { PayPalMode } from '@tiksync/shared';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import { platformService } from '../platformService.js';

export interface PayPalCreateOrderResult {
  orderId: string;
  approveUrl: string;
  mode: PayPalMode;
  rawResponse: Record<string, unknown>;
}

export interface PayPalCaptureOrderResult {
  orderId: string;
  captureId: string | null;
  status: string;
  completed: boolean;
  customId: string | null;
  rawResponse: Record<string, unknown>;
}

export interface PayPalWebhookVerifyResult {
  valid: boolean;
  reason?: string;
  eventType: string;
  orderId: string | null;
  externalSubscriptionId: string | null;
  customSubscriptionId: string | null;
  shouldActivate: boolean;
  needsCapture: boolean;
}

interface PayPalLink {
  href?: string;
  rel?: string;
  method?: string;
}

function getHeaderString(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | null {
  const value = headers[name.toLowerCase()];
  if (Array.isArray(value)) {
    return value[0]?.trim() || null;
  }
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function getPayPalApiBase(mode: PayPalMode): string {
  return mode === 'LIVE' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
}

/**
 * Cliente oficial de PayPal REST API v2 (Orders + Capture + Webhooks).
 * Lee dinámicamente `paypalClientId`, `paypalClientSecret` y `paypalMode` desde `PlatformSetting`
 * (con respaldo en `.env`) sin requerir reinicio del servidor.
 */
class PayPalService {
  private async getRuntimeCredentials(): Promise<{
    clientId: string;
    clientSecret: string;
    mode: PayPalMode;
    apiBase: string;
  }> {
    const config = await platformService.getRuntimePaymentGatewayConfig();
    if (!config.paypal.isConfigured) {
      throw new AppError(
        400,
        'La pasarela PayPal no tiene credenciales configuradas. El administrador debe ingresar Client ID y Client Secret en Configuración de Plataforma.',
        'PAYPAL_NOT_CONFIGURED',
      );
    }

    return {
      clientId: config.paypal.clientId,
      clientSecret: config.paypal.clientSecret,
      mode: config.paypal.mode,
      apiBase: getPayPalApiBase(config.paypal.mode),
    };
  }

  public async getAccessToken(): Promise<{
    accessToken: string;
    apiBase: string;
    mode: PayPalMode;
  }> {
    const { clientId, clientSecret, mode, apiBase } = await this.getRuntimeCredentials();
    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

    const res = await fetch(`${apiBase}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new AppError(
        502,
        `No se pudo autenticar con PayPal (${res.status}): ${errText.slice(0, 200) || 'Credenciales inválidas'}`,
        'PAYPAL_AUTH_FAILED',
      );
    }

    const data = (await res.json()) as { access_token?: string };
    if (!data.access_token) {
      throw new AppError(502, 'PayPal no devolvió un access_token válido.', 'PAYPAL_AUTH_FAILED');
    }

    return { accessToken: data.access_token, apiBase, mode };
  }

  /**
   * Crea una orden en PayPal REST API v2 (`/v2/checkout/orders`) y devuelve el `orderId`
   * junto con el enlace oficial `approveUrl` para redirigir al usuario.
   */
  public async createOrder(params: {
    subscriptionId: string;
    planName: string;
    amountUsd: number;
    currency?: string;
  }): Promise<PayPalCreateOrderResult> {
    const { accessToken, apiBase, mode } = await this.getAccessToken();
    const currencyCode = (params.currency ?? 'USD').toUpperCase();
    const amountFormatted = Math.max(0.01, params.amountUsd).toFixed(2);

    const returnUrl = `${env.frontendUrl}/dashboard?tab=subscriptions&payment=paypal&subscriptionId=${encodeURIComponent(params.subscriptionId)}`;
    const cancelUrl = `${env.frontendUrl}/dashboard?tab=subscriptions&payment=cancelled&provider=paypal&subscriptionId=${encodeURIComponent(params.subscriptionId)}`;

    const payload = {
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: params.subscriptionId,
          custom_id: params.subscriptionId,
          description: `TikSync — ${params.planName}`.slice(0, 127),
          amount: {
            currency_code: currencyCode,
            value: amountFormatted,
          },
        },
      ],
      application_context: {
        brand_name: 'TikSync',
        landing_page: 'NO_PREFERENCE',
        shipping_preference: 'NO_SHIPPING',
        user_action: 'PAY_NOW',
        return_url: returnUrl,
        cancel_url: cancelUrl,
      },
    };

    const res = await fetch(`${apiBase}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'PayPal-Request-Id': `tiksync-create-${params.subscriptionId}`,
      },
      body: JSON.stringify(payload),
    });

    const rawBody = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const detail =
        typeof rawBody['message'] === 'string'
          ? rawBody['message']
          : `Error HTTP ${res.status} creando orden en PayPal`;
      throw new AppError(502, `PayPal rechazó la creación de la orden: ${detail}`, 'PAYPAL_CREATE_ORDER_FAILED');
    }

    const orderId = typeof rawBody['id'] === 'string' ? rawBody['id'] : null;
    const links = Array.isArray(rawBody['links']) ? (rawBody['links'] as PayPalLink[]) : [];
    const approveLink =
      links.find((l) => l.rel === 'approve')?.href ??
      links.find((l) => l.rel === 'payer-action')?.href ??
      null;

    if (!orderId || !approveLink) {
      throw new AppError(
        502,
        'PayPal respondió sin un enlace de aprobación (approveUrl) válido.',
        'PAYPAL_INVALID_RESPONSE',
      );
    }

    return {
      orderId,
      approveUrl: approveLink,
      mode,
      rawResponse: rawBody,
    };
  }

  /**
   * Consulta el estado actual de una orden en PayPal (`/v2/checkout/orders/:orderId`).
   */
  public async getOrder(orderId: string): Promise<PayPalCaptureOrderResult> {
    const { accessToken, apiBase } = await this.getAccessToken();

    const res = await fetch(`${apiBase}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    const rawBody = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new AppError(
        502,
        `No se pudo consultar la orden PayPal ${orderId} (${res.status}).`,
        'PAYPAL_ORDER_LOOKUP_FAILED',
      );
    }

    return this.parseOrderCaptureResponse(orderId, rawBody);
  }

  /**
   * Captura los fondos de una orden aprobada en PayPal (`/v2/checkout/orders/:orderId/capture`).
   * Si la orden ya había sido capturada previamente, consulta el detalle para mantener idempotencia.
   */
  public async captureOrder(orderId: string): Promise<PayPalCaptureOrderResult> {
    const { accessToken, apiBase } = await this.getAccessToken();

    const res = await fetch(
      `${apiBase}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'PayPal-Request-Id': `tiksync-capture-${orderId}`,
        },
        body: '{}',
      },
    );

    const rawBody = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (!res.ok) {
      const details = Array.isArray(rawBody['details'])
        ? (rawBody['details'] as Array<Record<string, unknown>>)
        : [];
      const alreadyCaptured = details.some((d) => d['issue'] === 'ORDER_ALREADY_CAPTURED');
      if (alreadyCaptured) {
        return this.getOrder(orderId);
      }

      const detailMsg =
        typeof rawBody['message'] === 'string'
          ? rawBody['message']
          : `Error HTTP ${res.status} capturando el pago en PayPal`;
      throw new AppError(
        502,
        `No se pudo capturar el pago en PayPal: ${detailMsg}`,
        'PAYPAL_CAPTURE_FAILED',
      );
    }

    return this.parseOrderCaptureResponse(orderId, rawBody);
  }

  private parseOrderCaptureResponse(
    orderId: string,
    rawBody: Record<string, unknown>,
  ): PayPalCaptureOrderResult {
    const status = typeof rawBody['status'] === 'string' ? rawBody['status'] : 'UNKNOWN';
    const purchaseUnits = Array.isArray(rawBody['purchase_units'])
      ? (rawBody['purchase_units'] as Array<Record<string, unknown>>)
      : [];
    const firstUnit = purchaseUnits[0] ?? {};

    let customId =
      typeof firstUnit['custom_id'] === 'string'
        ? firstUnit['custom_id']
        : typeof firstUnit['reference_id'] === 'string'
          ? firstUnit['reference_id']
          : null;

    let captureId: string | null = null;
    const payments = firstUnit['payments'] as Record<string, unknown> | undefined;
    const captures = Array.isArray(payments?.['captures'])
      ? (payments['captures'] as Array<Record<string, unknown>>)
      : [];
    if (captures[0]) {
      if (typeof captures[0]['id'] === 'string') {
        captureId = captures[0]['id'];
      }
      if (!customId && typeof captures[0]['custom_id'] === 'string') {
        customId = captures[0]['custom_id'];
      }
    }

    return {
      orderId,
      captureId,
      status,
      completed: status === 'COMPLETED',
      customId,
      rawResponse: rawBody,
    };
  }

  /**
   * Verifica la firma oficial de un webhook de PayPal utilizando `/v1/notifications/verify-webhook-signature`
   * con las credenciales dinámicas de `PlatformSetting`.
   */
  public async verifyWebhook(
    headers: Record<string, string | string[] | undefined>,
    payload: unknown,
  ): Promise<PayPalWebhookVerifyResult> {
    const body = (payload ?? {}) as Record<string, unknown>;
    const eventType = typeof body['event_type'] === 'string' ? body['event_type'] : 'UNKNOWN';
    const resource =
      body['resource'] && typeof body['resource'] === 'object'
        ? (body['resource'] as Record<string, unknown>)
        : {};

    const supplementaryData = resource['supplementary_data'] as Record<string, unknown> | undefined;
    const relatedIds = supplementaryData?.['related_ids'] as Record<string, unknown> | undefined;

    const purchaseUnits = Array.isArray(resource['purchase_units'])
      ? (resource['purchase_units'] as Array<Record<string, unknown>>)
      : [];
    const firstUnit = purchaseUnits[0] ?? {};

    const orderId =
      (typeof relatedIds?.['order_id'] === 'string' ? relatedIds['order_id'] : null) ??
      (eventType.startsWith('CHECKOUT.ORDER') && typeof resource['id'] === 'string'
        ? resource['id']
        : null) ??
      (typeof resource['id'] === 'string' ? resource['id'] : null);

    const customSubscriptionId =
      (typeof resource['custom_id'] === 'string' ? resource['custom_id'] : null) ??
      (typeof firstUnit['custom_id'] === 'string' ? firstUnit['custom_id'] : null) ??
      (typeof firstUnit['reference_id'] === 'string' ? firstUnit['reference_id'] : null);

    const externalSubscriptionId =
      (typeof resource['billing_agreement_id'] === 'string'
        ? resource['billing_agreement_id']
        : null) ??
      (eventType.startsWith('BILLING.SUBSCRIPTION') && typeof resource['id'] === 'string'
        ? resource['id']
        : null);

    const runtimeConfig = await platformService.getRuntimePaymentGatewayConfig();
    if (!runtimeConfig.paypal.isConfigured || env.PAYPAL_WEBHOOK_ID.trim().length === 0) {
      return {
        valid: false,
        reason:
          'PayPal Client ID, Client Secret y PAYPAL_WEBHOOK_ID deben estar configurados para validar webhooks.',
        eventType,
        orderId,
        externalSubscriptionId,
        customSubscriptionId,
        shouldActivate: false,
        needsCapture: false,
      };
    }

    const transmissionId = getHeaderString(headers, 'paypal-transmission-id');
    const transmissionTime = getHeaderString(headers, 'paypal-transmission-time');
    const transmissionSig = getHeaderString(headers, 'paypal-transmission-sig');
    const certUrl = getHeaderString(headers, 'paypal-cert-url');
    const authAlgo = getHeaderString(headers, 'paypal-auth-algo');

    if (!transmissionId || !transmissionTime || !transmissionSig || !certUrl || !authAlgo) {
      return {
        valid: false,
        reason: 'Faltan cabeceras obligatorias de verificación de webhook de PayPal.',
        eventType,
        orderId,
        externalSubscriptionId,
        customSubscriptionId,
        shouldActivate: false,
        needsCapture: false,
      };
    }

    try {
      const { accessToken, apiBase } = await this.getAccessToken();

      const verifyRes = await fetch(`${apiBase}/v1/notifications/verify-webhook-signature`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          auth_algo: authAlgo,
          cert_url: certUrl,
          transmission_id: transmissionId,
          transmission_sig: transmissionSig,
          transmission_time: transmissionTime,
          webhook_id: env.PAYPAL_WEBHOOK_ID,
          webhook_event: body,
        }),
      });

      if (!verifyRes.ok) {
        return {
          valid: false,
          reason: `Error verificando firma con PayPal (${verifyRes.status}).`,
          eventType,
          orderId,
          externalSubscriptionId,
          customSubscriptionId,
          shouldActivate: false,
          needsCapture: false,
        };
      }

      const verifyData = (await verifyRes.json()) as { verification_status?: string };
      const isValid = verifyData.verification_status === 'SUCCESS';
      const needsCapture = isValid && eventType === 'CHECKOUT.ORDER.APPROVED';
      const shouldActivate =
        isValid &&
        (eventType === 'PAYMENT.CAPTURE.COMPLETED' ||
          eventType === 'CHECKOUT.ORDER.APPROVED' ||
          eventType === 'BILLING.SUBSCRIPTION.ACTIVATED' ||
          eventType === 'PAYMENT.SALE.COMPLETED');

      return {
        valid: isValid,
        reason: isValid ? undefined : 'La firma del webhook de PayPal no fue verificada.',
        eventType,
        orderId,
        externalSubscriptionId,
        customSubscriptionId,
        shouldActivate,
        needsCapture,
      };
    } catch (error: unknown) {
      return {
        valid: false,
        reason:
          error instanceof Error
            ? `Error verificando webhook de PayPal: ${error.message}`
            : 'Error verificando webhook de PayPal.',
        eventType,
        orderId,
        externalSubscriptionId,
        customSubscriptionId,
        shouldActivate: false,
        needsCapture: false,
      };
    }
  }
}

export const paypalService = new PayPalService();
