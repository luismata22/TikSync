import { env } from '../../config/env.js';
import type {
  CreateCheckoutInput,
  CreateCheckoutResult,
  PaymentGatewayProvider,
  WebhookVerificationInput,
  WebhookVerificationResult,
} from './types.js';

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

/**
 * Adaptador preparado para PayPal Orders / Subscriptions REST API v2 y Webhooks.
 * Soporta enlace con `SubscriptionPlan.externalPayPalPlanId` y conciliación vía
 * `externalTransactionId` o `externalSubscriptionId`.
 */
export class PayPalGateway implements PaymentGatewayProvider {
  public readonly providerType = 'PAYPAL' as const;

  public async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const isFree = input.amountPaid <= 0;
    const orderReference = `TSPP-${input.subscriptionId.replace(/-/g, '').slice(0, 20).toUpperCase()}`;

    if (isFree) {
      return {
        providerType: this.providerType,
        autoActivate: true,
        externalTransactionId: null,
        externalSubscriptionId: null,
        checkoutUrl: null,
        instructions: 'Plan gratuito activado inmediatamente.',
        gatewayMetadataJson: JSON.stringify({ provider: 'PAYPAL', freeActivation: true }),
      };
    }

    const apiReady = env.isPayPalConfigured;

    return {
      providerType: this.providerType,
      autoActivate: false,
      externalTransactionId: orderReference,
      externalSubscriptionId: input.externalPayPalPlanId ? `SUB-${orderReference}` : null,
      checkoutUrl: null,
      instructions: apiReady
        ? `Orden PayPal preparada (${orderReference}). Tu suscripción se activará automáticamente al confirmarse el webhook de PayPal.`
        : `Solicitud PayPal registrada (${orderReference}). Mientras se activan las credenciales API de PayPal, un administrador confirmará tu comprobante manualmente.`,
      gatewayMetadataJson: JSON.stringify({
        provider: 'PAYPAL',
        apiConfigured: apiReady,
        externalPayPalPlanId: input.externalPayPalPlanId,
        orderReference,
        amountUsd: input.amountPaid,
        paymentReference: input.paymentReference ?? null,
        createdAt: new Date().toISOString(),
      }),
    };
  }

  public async verifyWebhook(input: WebhookVerificationInput): Promise<WebhookVerificationResult> {
    const body = (input.payload ?? {}) as Record<string, unknown>;
    const eventType = typeof body['event_type'] === 'string' ? body['event_type'] : 'UNKNOWN';
    const resource =
      body['resource'] && typeof body['resource'] === 'object'
        ? (body['resource'] as Record<string, unknown>)
        : {};

    const externalTransactionId =
      (typeof resource['custom_id'] === 'string' ? resource['custom_id'] : null) ??
      (typeof resource['invoice_id'] === 'string' ? resource['invoice_id'] : null) ??
      (typeof resource['id'] === 'string' ? resource['id'] : null);

    const externalSubscriptionId =
      (typeof resource['billing_agreement_id'] === 'string'
        ? resource['billing_agreement_id']
        : null) ??
      (eventType.startsWith('BILLING.SUBSCRIPTION') && typeof resource['id'] === 'string'
        ? resource['id']
        : null);

    if (!env.isPayPalConfigured || env.PAYPAL_WEBHOOK_ID.trim().length === 0) {
      return {
        valid: false,
        reason:
          'PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET y PAYPAL_WEBHOOK_ID deben estar configurados para validar webhooks de PayPal.',
        eventType,
        externalTransactionId,
        externalSubscriptionId,
        shouldActivate: false,
        gatewayMetadataJson: null,
      };
    }

    const transmissionId = getHeaderString(input.headers, 'paypal-transmission-id');
    const transmissionTime = getHeaderString(input.headers, 'paypal-transmission-time');
    const transmissionSig = getHeaderString(input.headers, 'paypal-transmission-sig');
    const certUrl = getHeaderString(input.headers, 'paypal-cert-url');
    const authAlgo = getHeaderString(input.headers, 'paypal-auth-algo');

    if (!transmissionId || !transmissionTime || !transmissionSig || !certUrl || !authAlgo) {
      return {
        valid: false,
        reason: 'Faltan cabeceras obligatorias de verificación de webhook de PayPal.',
        eventType,
        externalTransactionId,
        externalSubscriptionId,
        shouldActivate: false,
        gatewayMetadataJson: null,
      };
    }

    // Estructura lista para llamar al endpoint oficial `/v1/notifications/verify-webhook-signature`
    // usando OAuth token de PayPal en producción.
    const apiBase =
      env.NODE_ENV === 'production'
        ? 'https://api-m.paypal.com'
        : 'https://api-m.sandbox.paypal.com';

    try {
      const credentials = Buffer.from(
        `${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`,
      ).toString('base64');

      const tokenRes = await fetch(`${apiBase}/v1/oauth2/token`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${credentials}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
      });

      if (!tokenRes.ok) {
        return {
          valid: false,
          reason: `No se pudo autenticar con PayPal OAuth (${tokenRes.status}).`,
          eventType,
          externalTransactionId,
          externalSubscriptionId,
          shouldActivate: false,
          gatewayMetadataJson: null,
        };
      }

      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        return {
          valid: false,
          reason: 'Respuesta OAuth de PayPal sin access_token.',
          eventType,
          externalTransactionId,
          externalSubscriptionId,
          shouldActivate: false,
          gatewayMetadataJson: null,
        };
      }

      const verifyRes = await fetch(`${apiBase}/v1/notifications/verify-webhook-signature`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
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
          reason: `Error al verificar firma con PayPal (${verifyRes.status}).`,
          eventType,
          externalTransactionId,
          externalSubscriptionId,
          shouldActivate: false,
          gatewayMetadataJson: null,
        };
      }

      const verifyData = (await verifyRes.json()) as { verification_status?: string };
      const isValid = verifyData.verification_status === 'SUCCESS';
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
        externalTransactionId,
        externalSubscriptionId,
        shouldActivate,
        gatewayMetadataJson: JSON.stringify(body),
      };
    } catch (error: unknown) {
      return {
        valid: false,
        reason:
          error instanceof Error
            ? `Error de red verificando webhook de PayPal: ${error.message}`
            : 'Error verificando webhook de PayPal.',
        eventType,
        externalTransactionId,
        externalSubscriptionId,
        shouldActivate: false,
        gatewayMetadataJson: null,
      };
    }
  }
}
