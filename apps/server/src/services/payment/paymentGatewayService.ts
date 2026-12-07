import type { PaymentProviderType } from '@tiksync/shared';
import { AppError } from '../../utils/errors.js';
import { BinancePayGateway } from './binancePayGateway.js';
import { ManualPaymentGateway } from './manualGateway.js';
import { PayPalGateway } from './paypalGateway.js';
import type {
  CreateCheckoutInput,
  CreateCheckoutResult,
  PaymentGatewayProvider,
  WebhookVerificationInput,
  WebhookVerificationResult,
} from './types.js';

export type {
  CreateCheckoutInput,
  CreateCheckoutResult,
  PaymentGatewayProvider,
  WebhookVerificationInput,
  WebhookVerificationResult,
};

/**
 * Orquestador desacoplado de pasarelas de pago.
 * Permite agregar nuevas pasarelas registrando un `PaymentGatewayProvider` sin acoplar rutas ni controladores.
 */
export class PaymentGatewayService {
  private readonly providers = new Map<PaymentProviderType, PaymentGatewayProvider>();

  constructor() {
    this.registerProvider(new ManualPaymentGateway());
    this.registerProvider(new BinancePayGateway());
    this.registerProvider(new PayPalGateway());
  }

  public registerProvider(provider: PaymentGatewayProvider): void {
    this.providers.set(provider.providerType, provider);
  }

  private getProvider(providerType: PaymentProviderType): PaymentGatewayProvider {
    const provider = this.providers.get(providerType);
    if (!provider) {
      throw new AppError(
        400,
        `Proveedor de pago no soportado: ${providerType}`,
        'UNSUPPORTED_PAYMENT_PROVIDER',
      );
    }
    return provider;
  }

  public async createCheckout(
    providerType: PaymentProviderType,
    input: CreateCheckoutInput,
  ): Promise<CreateCheckoutResult> {
    return this.getProvider(providerType).createCheckout(input);
  }

  public async verifyWebhook(
    providerType: PaymentProviderType,
    input: WebhookVerificationInput,
  ): Promise<WebhookVerificationResult> {
    return this.getProvider(providerType).verifyWebhook(input);
  }
}

export const paymentGatewayService = new PaymentGatewayService();
