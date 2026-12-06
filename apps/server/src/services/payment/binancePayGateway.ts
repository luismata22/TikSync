import crypto from 'node:crypto';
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
 * Adaptador preparado para Binance Pay Merchant API v3 y Webhooks.
 * Cuando `BINANCE_PAY_API_KEY` y `BINANCE_PAY_SECRET_KEY` estén configurados,
 * genera un identificador de orden (`merchantTradeNo`) para conciliación automática.
 */
export class BinancePayGateway implements PaymentGatewayProvider {
  public readonly providerType = 'BINANCE_PAY' as const;

  public async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const isFree = input.amountPaid <= 0;
    const merchantTradeNo = `TSB${input.subscriptionId.replace(/-/g, '').slice(0, 24).toUpperCase()}`;

    if (isFree) {
      return {
        providerType: this.providerType,
        autoActivate: true,
        externalTransactionId: null,
        externalSubscriptionId: null,
        checkoutUrl: null,
        instructions: 'Plan gratuito activado inmediatamente.',
        gatewayMetadataJson: JSON.stringify({ provider: 'BINANCE_PAY', freeActivation: true }),
      };
    }

    const apiReady = env.isBinancePayConfigured;

    return {
      providerType: this.providerType,
      autoActivate: false,
      externalTransactionId: merchantTradeNo,
      externalSubscriptionId: null,
      checkoutUrl: null,
      instructions: apiReady
        ? `Orden Binance Pay generada (${merchantTradeNo}). El sistema activará tu suscripción automáticamente al recibir el webhook de confirmación.`
        : `Solicitud Binance Pay registrada (${merchantTradeNo}). Mientras se habilitan las credenciales API automáticas, un administrador validará tu comprobante manualmente.`,
      gatewayMetadataJson: JSON.stringify({
        provider: 'BINANCE_PAY',
        apiConfigured: apiReady,
        merchantTradeNo,
        amountUsd: input.amountPaid,
        paymentReference: input.paymentReference ?? null,
        createdAt: new Date().toISOString(),
      }),
    };
  }

  public async verifyWebhook(input: WebhookVerificationInput): Promise<WebhookVerificationResult> {
    const body = (input.payload ?? {}) as Record<string, unknown>;
    const bizType = typeof body['bizType'] === 'string' ? body['bizType'] : 'UNKNOWN';
    const bizStatus = typeof body['bizStatus'] === 'string' ? body['bizStatus'] : '';
    const rawData = body['data'];

    let parsedData: Record<string, unknown> = {};
    if (typeof rawData === 'string') {
      try {
        parsedData = JSON.parse(rawData) as Record<string, unknown>;
      } catch {
        parsedData = {};
      }
    } else if (rawData && typeof rawData === 'object') {
      parsedData = rawData as Record<string, unknown>;
    }

    const externalTransactionId =
      (typeof parsedData['merchantTradeNo'] === 'string' ? parsedData['merchantTradeNo'] : null) ??
      (typeof parsedData['prepayId'] === 'string' ? parsedData['prepayId'] : null) ??
      (typeof body['externalTransactionId'] === 'string' ? body['externalTransactionId'] : null);

    // Validación de firma cuando `BINANCE_PAY_SECRET_KEY` está configurado en entorno
    if (env.BINANCE_PAY_SECRET_KEY.trim().length > 0) {
      const timestamp = getHeaderString(input.headers, 'binancepay-timestamp');
      const nonce = getHeaderString(input.headers, 'binancepay-nonce');
      const signature = getHeaderString(input.headers, 'binancepay-signature');

      if (!timestamp || !nonce || !signature) {
        return {
          valid: false,
          reason: 'Faltan cabeceras de firma de Binance Pay (timestamp/nonce/signature).',
          eventType: `${bizType}:${bizStatus}`,
          externalTransactionId,
          externalSubscriptionId: null,
          shouldActivate: false,
          gatewayMetadataJson: null,
        };
      }

      const payloadToSign = `${timestamp}\n${nonce}\n${input.rawBody}\n`;
      const expectedHex = crypto
        .createHmac('sha512', env.BINANCE_PAY_SECRET_KEY)
        .update(payloadToSign)
        .digest('hex')
        .toUpperCase();

      const providedUpper = signature.toUpperCase();
      const expectedBuf = Buffer.from(expectedHex, 'utf8');
      const providedBuf = Buffer.from(providedUpper, 'utf8');
      const matches =
        expectedBuf.length === providedBuf.length &&
        crypto.timingSafeEqual(expectedBuf, providedBuf);

      if (!matches) {
        return {
          valid: false,
          reason: 'Firma HMAC de Binance Pay inválida.',
          eventType: `${bizType}:${bizStatus}`,
          externalTransactionId,
          externalSubscriptionId: null,
          shouldActivate: false,
          gatewayMetadataJson: null,
        };
      }
    } else {
      return {
        valid: false,
        reason:
          'BINANCE_PAY_SECRET_KEY no está configurado en el servidor. Configura las credenciales antes de habilitar webhooks en producción.',
        eventType: `${bizType}:${bizStatus}`,
        externalTransactionId,
        externalSubscriptionId: null,
        shouldActivate: false,
        gatewayMetadataJson: null,
      };
    }

    const shouldActivate =
      (bizType === 'PAY' && bizStatus === 'PAY_SUCCESS') || bizStatus === 'SUCCESS';

    return {
      valid: true,
      eventType: `${bizType}:${bizStatus}`,
      externalTransactionId,
      externalSubscriptionId: null,
      shouldActivate,
      gatewayMetadataJson: JSON.stringify(body),
    };
  }
}
