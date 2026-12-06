import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import { platformService } from '../platformService.js';

const BINANCE_PAY_BASE_URL = 'https://bpay.binanceapi.com';

export interface BinanceCreateOrderResult {
  merchantTradeNo: string;
  prepayId: string;
  checkoutUrl: string;
  qrcodeLink: string | null;
  universalUrl: string | null;
  expireTime: number | null;
  rawResponse: Record<string, unknown>;
}

export interface BinanceQueryOrderResult {
  merchantTradeNo: string | null;
  prepayId: string | null;
  transactionId: string | null;
  status: string;
  paid: boolean;
  rawResponse: Record<string, unknown>;
}

export interface BinanceWebhookVerifyResult {
  valid: boolean;
  reason?: string;
  eventType: string;
  merchantTradeNo: string | null;
  prepayId: string | null;
  shouldActivate: boolean;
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

function generateNonce(length = 32): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += chars[bytes[i]! % chars.length];
  }
  return out;
}

/**
 * Cliente oficial de Binance Pay Merchant API (v3 Create Order + v2 Query Order + HMAC-SHA512 Webhooks).
 * Lee dinámicamente `binancePayApiKey` y `binancePaySecretKey` desde `PlatformSetting`
 * (con respaldo en `.env`) sin requerir reinicio del servidor.
 */
class BinancePayService {
  private async getRuntimeCredentials(): Promise<{ apiKey: string; secretKey: string }> {
    const config = await platformService.getRuntimePaymentGatewayConfig();
    if (!config.binancePay.isConfigured) {
      throw new AppError(
        400,
        'La pasarela Binance Pay no tiene credenciales configuradas. El administrador debe ingresar API Key y Secret Key en Configuración de Plataforma.',
        'BINANCE_PAY_NOT_CONFIGURED',
      );
    }
    return {
      apiKey: config.binancePay.apiKey,
      secretKey: config.binancePay.secretKey,
    };
  }

  private signRequest(bodyJson: string, apiKey: string, secretKey: string): Record<string, string> {
    const timestamp = String(Date.now());
    const nonce = generateNonce(32);
    const payloadToSign = `${timestamp}\n${nonce}\n${bodyJson}\n`;
    const signature = crypto
      .createHmac('sha512', secretKey)
      .update(payloadToSign)
      .digest('hex')
      .toUpperCase();

    return {
      'Content-Type': 'application/json',
      'BinancePay-Timestamp': timestamp,
      'BinancePay-Nonce': nonce,
      'BinancePay-Certificate-SN': apiKey,
      'BinancePay-Signature': signature,
    };
  }

  /**
   * Crea una orden oficial en Binance Pay (`/binancepay/openapi/v3/order`) y retorna
   * el `checkoutUrl`, `qrcodeLink` y `universalUrl` para pago directo en USDT.
   */
  public async createOrder(params: {
    subscriptionId: string;
    planId: string;
    planName: string;
    amountUsd: number;
    currency?: string;
  }): Promise<BinanceCreateOrderResult> {
    const { apiKey, secretKey } = await this.getRuntimeCredentials();

    // Binance Pay exige alfanumérico sin guiones de máximo 32 caracteres
    const merchantTradeNo = `TSB${params.subscriptionId.replace(/-/g, '').slice(0, 24).toUpperCase()}`;
    const currency = (params.currency ?? 'USDT').toUpperCase() === 'USD' ? 'USDT' : (params.currency ?? 'USDT').toUpperCase();
    const orderAmount = Number(Math.max(0.01, params.amountUsd).toFixed(2));

    const returnUrl = `${env.frontendUrl}/dashboard?tab=subscriptions&payment=binance&subscriptionId=${encodeURIComponent(params.subscriptionId)}`;
    const cancelUrl = `${env.frontendUrl}/dashboard?tab=subscriptions&payment=cancelled&provider=binance&subscriptionId=${encodeURIComponent(params.subscriptionId)}`;
    const webhookUrl = `${env.oauthCallbackBaseUrl}/api/webhooks/binance-pay`;

    const requestBody = {
      env: {
        terminalType: 'WEB',
      },
      merchantTradeNo,
      orderAmount,
      currency,
      description: `Suscripcion TikSync - ${params.planName}`.slice(0, 250),
      goodsDetails: [
        {
          goodsType: '02',
          goodsCategory: 'Z000',
          referenceGoodsId: params.planId.slice(0, 32),
          goodsName: params.planName.slice(0, 250),
          goodsDetail: `Plan interactivo TikSync (${params.planName})`.slice(0, 250),
        },
      ],
      returnUrl,
      cancelUrl,
      webhookUrl,
    };

    const bodyJson = JSON.stringify(requestBody);
    const headers = this.signRequest(bodyJson, apiKey, secretKey);

    const res = await fetch(`${BINANCE_PAY_BASE_URL}/binancepay/openapi/v3/order`, {
      method: 'POST',
      headers,
      body: bodyJson,
    });

    const rawBody = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const status = typeof rawBody['status'] === 'string' ? rawBody['status'] : 'FAIL';

    if (!res.ok || status !== 'SUCCESS') {
      const errMsg =
        typeof rawBody['errorMessage'] === 'string'
          ? rawBody['errorMessage']
          : `Error HTTP ${res.status} creando orden en Binance Pay`;
      throw new AppError(
        502,
        `Binance Pay rechazó la creación de la orden: ${errMsg}`,
        'BINANCE_PAY_CREATE_ORDER_FAILED',
      );
    }

    const data =
      rawBody['data'] && typeof rawBody['data'] === 'object'
        ? (rawBody['data'] as Record<string, unknown>)
        : {};

    const prepayId = typeof data['prepayId'] === 'string' ? data['prepayId'] : '';
    const checkoutUrl = typeof data['checkoutUrl'] === 'string' ? data['checkoutUrl'] : '';
    const qrcodeLink = typeof data['qrcodeLink'] === 'string' ? data['qrcodeLink'] : null;
    const universalUrl = typeof data['universalUrl'] === 'string' ? data['universalUrl'] : null;
    const expireTime = typeof data['expireTime'] === 'number' ? data['expireTime'] : null;

    if (!checkoutUrl) {
      throw new AppError(
        502,
        'Binance Pay no devolvió un enlace checkoutUrl válido.',
        'BINANCE_PAY_INVALID_RESPONSE',
      );
    }

    return {
      merchantTradeNo,
      prepayId,
      checkoutUrl,
      qrcodeLink,
      universalUrl,
      expireTime,
      rawResponse: rawBody,
    };
  }

  /**
   * Consulta el estado real de una orden en Binance Pay (`/binancepay/openapi/v2/order/query`).
   * Permite activar la suscripción cuando el usuario regresa del checkout aunque el webhook tarde.
   */
  public async queryOrder(params: {
    merchantTradeNo?: string | null;
    prepayId?: string | null;
  }): Promise<BinanceQueryOrderResult> {
    const { apiKey, secretKey } = await this.getRuntimeCredentials();

    if (!params.merchantTradeNo && !params.prepayId) {
      throw new AppError(
        400,
        'Se requiere merchantTradeNo o prepayId para verificar la orden en Binance Pay.',
        'BINANCE_PAY_ORDER_ID_REQUIRED',
      );
    }

    const requestBody = {
      ...(params.merchantTradeNo ? { merchantTradeNo: params.merchantTradeNo } : {}),
      ...(params.prepayId ? { prepayId: params.prepayId } : {}),
    };

    const bodyJson = JSON.stringify(requestBody);
    const headers = this.signRequest(bodyJson, apiKey, secretKey);

    const res = await fetch(`${BINANCE_PAY_BASE_URL}/binancepay/openapi/v2/order/query`, {
      method: 'POST',
      headers,
      body: bodyJson,
    });

    const rawBody = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || rawBody['status'] !== 'SUCCESS') {
      const errMsg =
        typeof rawBody['errorMessage'] === 'string'
          ? rawBody['errorMessage']
          : `Error HTTP ${res.status} consultando la orden en Binance Pay`;
      throw new AppError(
        502,
        `No se pudo verificar el estado de la orden en Binance Pay: ${errMsg}`,
        'BINANCE_PAY_QUERY_FAILED',
      );
    }

    const data =
      rawBody['data'] && typeof rawBody['data'] === 'object'
        ? (rawBody['data'] as Record<string, unknown>)
        : {};

    const orderStatus = typeof data['status'] === 'string' ? data['status'] : 'UNKNOWN';
    return {
      merchantTradeNo:
        typeof data['merchantTradeNo'] === 'string'
          ? data['merchantTradeNo']
          : (params.merchantTradeNo ?? null),
      prepayId:
        typeof data['prepayId'] === 'string' ? data['prepayId'] : (params.prepayId ?? null),
      transactionId: typeof data['transactionId'] === 'string' ? data['transactionId'] : null,
      status: orderStatus,
      paid: orderStatus === 'PAID',
      rawResponse: rawBody,
    };
  }

  /**
   * Verifica la firma HMAC-SHA512 del webhook de Binance Pay usando las credenciales
   * dinámicas de `PlatformSetting` (con respaldo en `.env`).
   */
  public async verifyWebhook(
    headers: Record<string, string | string[] | undefined>,
    rawBody: string,
    payload: unknown,
  ): Promise<BinanceWebhookVerifyResult> {
    const body = (payload ?? {}) as Record<string, unknown>;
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

    const merchantTradeNo =
      (typeof parsedData['merchantTradeNo'] === 'string' ? parsedData['merchantTradeNo'] : null) ??
      (typeof body['externalTransactionId'] === 'string' ? body['externalTransactionId'] : null);
    const prepayId = typeof parsedData['prepayId'] === 'string' ? parsedData['prepayId'] : null;

    const runtimeConfig = await platformService.getRuntimePaymentGatewayConfig();
    if (!runtimeConfig.binancePay.secretKey) {
      return {
        valid: false,
        reason:
          'Binance Pay Secret Key no está configurado en Configuración de Plataforma ni en .env.',
        eventType: `${bizType}:${bizStatus}`,
        merchantTradeNo,
        prepayId,
        shouldActivate: false,
      };
    }

    const timestamp = getHeaderString(headers, 'binancepay-timestamp');
    const nonce = getHeaderString(headers, 'binancepay-nonce');
    const signature = getHeaderString(headers, 'binancepay-signature');

    if (!timestamp || !nonce || !signature) {
      return {
        valid: false,
        reason: 'Faltan cabeceras de firma de Binance Pay (timestamp/nonce/signature).',
        eventType: `${bizType}:${bizStatus}`,
        merchantTradeNo,
        prepayId,
        shouldActivate: false,
      };
    }

    const payloadToSign = `${timestamp}\n${nonce}\n${rawBody}\n`;
    const expectedHex = crypto
      .createHmac('sha512', runtimeConfig.binancePay.secretKey)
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
        reason: 'Firma HMAC-SHA512 de Binance Pay inválida.',
        eventType: `${bizType}:${bizStatus}`,
        merchantTradeNo,
        prepayId,
        shouldActivate: false,
      };
    }

    const shouldActivate =
      (bizType === 'PAY' && bizStatus === 'PAY_SUCCESS') || bizStatus === 'SUCCESS';

    return {
      valid: true,
      eventType: `${bizType}:${bizStatus}`,
      merchantTradeNo,
      prepayId,
      shouldActivate,
    };
  }
}

export const binancePayService = new BinancePayService();
