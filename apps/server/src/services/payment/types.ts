import type { PaymentProviderType } from '@tiksync/shared';

export interface CreateCheckoutInput {
  subscriptionId: string;
  userId: string;
  userEmail: string;
  planId: string;
  planName: string;
  externalPayPalPlanId: string | null;
  amountPaid: number;
  currency?: string;
  paymentReference?: string | null;
  paymentMethodName: string;
  paymentMethodDetails: string;
}

export interface CreateCheckoutResult {
  providerType: PaymentProviderType;
  /** Si el pago queda automáticamente aprobado (ej. monto $0 o confirmación inmediata). */
  autoActivate: boolean;
  externalTransactionId: string | null;
  externalSubscriptionId: string | null;
  checkoutUrl: string | null;
  qrCodeUrl?: string | null;
  universalUrl?: string | null;
  instructions: string;
  gatewayMetadataJson: string | null;
}

export interface WebhookVerificationInput {
  headers: Record<string, string | string[] | undefined>;
  rawBody: string;
  payload: unknown;
}

export interface WebhookVerificationResult {
  valid: boolean;
  reason?: string;
  eventType: string;
  externalTransactionId: string | null;
  externalSubscriptionId: string | null;
  /** Opcional: ID interno de UserSubscription embebido en custom_id / reference_id. */
  internalSubscriptionId?: string | null;
  shouldActivate: boolean;
  needsCapture?: boolean;
  gatewayMetadataJson: string | null;
}

/**
 * Contrato desacoplado que implementa cada pasarela de pagos (MANUAL, BINANCE_PAY, PAYPAL).
 */
export interface PaymentGatewayProvider {
  readonly providerType: PaymentProviderType;
  createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult>;
  verifyWebhook(input: WebhookVerificationInput): Promise<WebhookVerificationResult>;
}
