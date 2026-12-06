import { Router, type Request } from 'express';
import { prisma } from '../db/prisma.js';
import { paymentGatewayService } from '../services/payment/paymentGatewayService.js';
import { subscriptionService } from '../services/subscriptionService.js';
import { asyncHandler } from '../utils/errors.js';

interface RequestWithRawBody extends Request {
  rawBody?: string;
}

export const webhooksRouter = Router();

/**
 * POST /api/webhooks/binance-pay
 * Endpoint preparado para recibir notificaciones automáticas de Binance Pay,
 * validar su firma HMAC-SHA512 y activar automáticamente la `UserSubscription`
 * vinculada mediante `externalTransactionId`.
 */
webhooksRouter.post(
  '/binance-pay',
  asyncHandler(async (req, res) => {
    const rawBody = (req as RequestWithRawBody).rawBody ?? JSON.stringify(req.body ?? {});

    const verification = await paymentGatewayService.verifyWebhook('BINANCE_PAY', {
      headers: req.headers,
      rawBody,
      payload: req.body,
    });

    if (!verification.valid) {
      res.status(401).json({
        returnCode: 'FAIL',
        returnMessage: verification.reason ?? 'Webhook de Binance Pay inválido.',
      });
      return;
    }

    if (verification.shouldActivate && verification.externalTransactionId) {
      const subscription = await prisma.userSubscription.findFirst({
        where: { externalTransactionId: verification.externalTransactionId },
      });

      if (subscription && subscription.status === 'PENDING') {
        await subscriptionService.activateSubscription(subscription.id, {
          externalTransactionId: verification.externalTransactionId,
          gatewayMetadataJson: verification.gatewayMetadataJson,
        });
      }
    }

    res.status(200).json({
      returnCode: 'SUCCESS',
      returnMessage: null,
    });
  }),
);

/**
 * POST /api/webhooks/paypal
 * Endpoint preparado para recibir notificaciones automáticas de PayPal (Orders/Subscriptions),
 * validar su firma con la API oficial de PayPal y activar automáticamente la `UserSubscription`
 * vinculada mediante `externalTransactionId` o `externalSubscriptionId`.
 */
webhooksRouter.post(
  '/paypal',
  asyncHandler(async (req, res) => {
    const rawBody = (req as RequestWithRawBody).rawBody ?? JSON.stringify(req.body ?? {});

    const verification = await paymentGatewayService.verifyWebhook('PAYPAL', {
      headers: req.headers,
      rawBody,
      payload: req.body,
    });

    if (!verification.valid) {
      res.status(401).json({
        ok: false,
        error: verification.reason ?? 'Webhook de PayPal inválido.',
      });
      return;
    }

    if (
      verification.shouldActivate &&
      (verification.externalTransactionId || verification.externalSubscriptionId)
    ) {
      const orFilters: Array<{
        externalTransactionId?: string;
        externalSubscriptionId?: string;
      }> = [];
      if (verification.externalTransactionId) {
        orFilters.push({ externalTransactionId: verification.externalTransactionId });
      }
      if (verification.externalSubscriptionId) {
        orFilters.push({ externalSubscriptionId: verification.externalSubscriptionId });
      }

      const subscription = await prisma.userSubscription.findFirst({
        where: { OR: orFilters },
      });

      if (subscription && subscription.status === 'PENDING') {
        await subscriptionService.activateSubscription(subscription.id, {
          externalTransactionId: verification.externalTransactionId,
          externalSubscriptionId: verification.externalSubscriptionId,
          gatewayMetadataJson: verification.gatewayMetadataJson,
        });
      }
    }

    res.status(200).json({
      ok: true,
      eventType: verification.eventType,
    });
  }),
);
