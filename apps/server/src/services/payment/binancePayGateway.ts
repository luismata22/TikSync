import { binancePayService } from './binance.service.js';
import type {
  CreateCheckoutInput,
  CreateCheckoutResult,
  PaymentGatewayProvider,
  WebhookVerificationInput,
  WebhookVerificationResult,
} from './types.js';

/**
 * Adaptador de pasarela Binance Pay Merchant API v3 conectado a `binancePayService`.
 */
export class BinancePayGateway implements PaymentGatewayProvider {
  public readonly providerType = 'BINANCE_PAY' as const;

  public async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    if (input.amountPaid <= 0) {
      return {
        providerType: this.providerType,
        autoActivate: true,
        externalTransactionId: null,
        externalSubscriptionId: null,
        checkoutUrl: null,
        instructions: 'Plan con saldo $0.00 activado inmediatamente.',
        gatewayMetadataJson: JSON.stringify({ provider: 'BINANCE_PAY', freeActivation: true }),
      };
    }

    const order = await binancePayService.createOrder({
      subscriptionId: input.subscriptionId,
      planId: input.planId,
      planName: input.planName,
      amountUsd: input.amountPaid,
      currency: 'USDT',
    });

    return {
      providerType: this.providerType,
      autoActivate: false,
      externalTransactionId: order.merchantTradeNo,
      externalSubscriptionId: order.prepayId || null,
      checkoutUrl: order.checkoutUrl,
      qrCodeUrl: order.qrcodeLink,
      universalUrl: order.universalUrl,
      instructions: `Orden Binance Pay generada (${order.merchantTradeNo}). Escanea el código QR o abre el enlace directo para completar el pago en USDT.`,
      gatewayMetadataJson: JSON.stringify({
        provider: 'BINANCE_PAY',
        merchantTradeNo: order.merchantTradeNo,
        prepayId: order.prepayId,
        checkoutUrl: order.checkoutUrl,
        qrcodeLink: order.qrcodeLink,
        universalUrl: order.universalUrl,
        expireTime: order.expireTime,
        amountUsd: input.amountPaid,
        createdAt: new Date().toISOString(),
      }),
    };
  }

  public async verifyWebhook(input: WebhookVerificationInput): Promise<WebhookVerificationResult> {
    const result = await binancePayService.verifyWebhook(
      input.headers,
      input.rawBody,
      input.payload,
    );

    return {
      valid: result.valid,
      reason: result.reason,
      eventType: result.eventType,
      externalTransactionId: result.merchantTradeNo,
      externalSubscriptionId: result.prepayId,
      shouldActivate: result.shouldActivate,
      gatewayMetadataJson: result.valid ? JSON.stringify(input.payload ?? {}) : null,
    };
  }
}
