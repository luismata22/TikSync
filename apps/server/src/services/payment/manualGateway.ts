import type {
  CreateCheckoutInput,
  CreateCheckoutResult,
  PaymentGatewayProvider,
  WebhookVerificationInput,
  WebhookVerificationResult,
} from './types.js';

/**
 * Proveedor para pagos manuales (Pago Móvil, Zelle, transferencia, Binance/PayPal manual).
 * - Si el precio final es 0, activa la suscripción de forma inmediata.
 * - Si el precio final es > 0, deja la solicitud en PENDING para aprobación del Administrador.
 */
export class ManualPaymentGateway implements PaymentGatewayProvider {
  public readonly providerType = 'MANUAL' as const;

  public async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const isFree = input.amountPaid <= 0;

    return {
      providerType: this.providerType,
      autoActivate: isFree,
      externalTransactionId: null,
      externalSubscriptionId: null,
      checkoutUrl: null,
      instructions: isFree
        ? 'Plan gratuito activado inmediatamente sin requerir pago.'
        : `Pago manual registrado mediante ${input.paymentMethodName}. Un administrador verificará tu referencia y activará tu plan.`,
      gatewayMetadataJson: JSON.stringify({
        mode: 'MANUAL',
        methodName: input.paymentMethodName,
        reference: input.paymentReference ?? null,
        submittedAt: new Date().toISOString(),
      }),
    };
  }

  public async verifyWebhook(
    _input: WebhookVerificationInput,
  ): Promise<WebhookVerificationResult> {
    return {
      valid: false,
      reason: 'Los métodos MANUAL no utilizan webhooks automáticos.',
      eventType: 'UNSUPPORTED',
      externalTransactionId: null,
      externalSubscriptionId: null,
      shouldActivate: false,
      gatewayMetadataJson: null,
    };
  }
}
