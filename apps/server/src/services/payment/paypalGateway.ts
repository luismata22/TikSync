import { paypalService } from './paypal.service.js';
import type {
  CreateCheckoutInput,
  CreateCheckoutResult,
  PaymentGatewayProvider,
  WebhookVerificationInput,
  WebhookVerificationResult,
} from './types.js';

/**
 * Adaptador de pasarela PayPal REST API v2 (Orders) conectado a `paypalService`.
 */
export class PayPalGateway implements PaymentGatewayProvider {
  public readonly providerType = 'PAYPAL' as const;

  public async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    if (input.amountPaid <= 0) {
      return {
        providerType: this.providerType,
        autoActivate: true,
        externalTransactionId: null,
        externalSubscriptionId: null,
        checkoutUrl: null,
        instructions: 'Plan con saldo $0.00 activado inmediatamente.',
        gatewayMetadataJson: JSON.stringify({ provider: 'PAYPAL', freeActivation: true }),
      };
    }

    const order = await paypalService.createOrder({
      subscriptionId: input.subscriptionId,
      planName: input.planName,
      amountUsd: input.amountPaid,
      currency: input.currency ?? 'USD',
    });

    return {
      providerType: this.providerType,
      autoActivate: false,
      externalTransactionId: order.orderId,
      externalSubscriptionId: null,
      checkoutUrl: order.approveUrl,
      instructions: `Orden PayPal creada (${order.orderId}). Redirigiendo a PayPal para completar el pago...`,
      gatewayMetadataJson: JSON.stringify({
        provider: 'PAYPAL',
        mode: order.mode,
        orderId: order.orderId,
        approveUrl: order.approveUrl,
        amountUsd: input.amountPaid,
        createdAt: new Date().toISOString(),
      }),
    };
  }

  public async verifyWebhook(input: WebhookVerificationInput): Promise<WebhookVerificationResult> {
    const result = await paypalService.verifyWebhook(input.headers, input.payload);

    return {
      valid: result.valid,
      reason: result.reason,
      eventType: result.eventType,
      externalTransactionId: result.orderId,
      externalSubscriptionId: result.externalSubscriptionId,
      internalSubscriptionId: result.customSubscriptionId,
      shouldActivate: result.shouldActivate,
      needsCapture: result.needsCapture,
      gatewayMetadataJson: result.valid ? JSON.stringify(input.payload ?? {}) : null,
    };
  }
}
