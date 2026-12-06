import { Router, type Request } from 'express';
import { prisma } from '../db/prisma.js';
import { paymentGatewayService } from '../services/payment/paymentGatewayService.js';
import { paypalService } from '../services/payment/paypal.service.js';
import { subscriptionService } from '../services/subscriptionService.js';
import { asyncHandler } from '../utils/errors.js';

interface RequestWithRawBody extends Request {
  rawBody?: string;
}

export const webhooksRouter = Router();

/**
 * POST /api/webhooks/binance-pay
 * Recibe notificaciones automáticas de Binance Pay, valida firma HMAC-SHA512 con
 * credenciales de `PlatformSetting` y activa la `UserSubscription` de forma estrictamente idempotente.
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

      // Idempotencia estricta: si ya está ACTIVE, responder 200 OK sin alterar fechas ni reenviar correo
      if (subscription && subscription.status === 'ACTIVE') {
        res.status(200).json({
          returnCode: 'SUCCESS',
          returnMessage: null,
        });
        return;
      }

      if (subscription && subscription.status === 'PENDING') {
        await subscriptionService.activateSubscription(subscription.id, {
          externalTransactionId: verification.externalTransactionId,
          externalSubscriptionId: verification.externalSubscriptionId,
          gatewayMetadataJson: verification.gatewayMetadataJson,
          sendInvoiceEmail: true,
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
 * Recibe notificaciones automáticas de PayPal (Orders/Subscriptions), verifica firma oficial
 * usando credenciales de `PlatformSetting` y activa la `UserSubscription` de forma estrictamente idempotente.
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
      (verification.internalSubscriptionId ||
        verification.externalTransactionId ||
        verification.externalSubscriptionId)
    ) {
      const orFilters: Array<{
        id?: string;
        externalTransactionId?: string;
        externalSubscriptionId?: string;
      }> = [];
      if (verification.internalSubscriptionId) {
        orFilters.push({ id: verification.internalSubscriptionId });
      }
      if (verification.externalTransactionId) {
        orFilters.push({ externalTransactionId: verification.externalTransactionId });
      }
      if (verification.externalSubscriptionId) {
        orFilters.push({ externalSubscriptionId: verification.externalSubscriptionId });
      }

      const subscription = await prisma.userSubscription.findFirst({
        where: { OR: orFilters },
      });

      // Idempotencia estricta: si ya está ACTIVE, responder 200 OK inmediatamente sin reenviar factura
      if (subscription && subscription.status === 'ACTIVE') {
        res.status(200).json({
          ok: true,
          alreadyActive: true,
          eventType: verification.eventType,
        });
        return;
      }

      if (subscription && subscription.status === 'PENDING') {
        let finalExternalTxId = verification.externalTransactionId;
        let finalMetadata = verification.gatewayMetadataJson;

        // Si el evento es CHECKOUT.ORDER.APPROVED y todavía no se capturó, capturamos la orden en PayPal
        if (verification.needsCapture && verification.externalTransactionId) {
          const capture = await paypalService.captureOrder(verification.externalTransactionId);
          if (!capture.completed) {
            res.status(200).json({
              ok: true,
              eventType: verification.eventType,
              capturePending: true,
            });
            return;
          }
          finalExternalTxId = capture.captureId ?? verification.externalTransactionId;
          finalMetadata = JSON.stringify({
            webhookEvent: req.body,
            paypalCapture: capture.rawResponse,
          });
        }

        await subscriptionService.activateSubscription(subscription.id, {
          externalTransactionId: finalExternalTxId,
          externalSubscriptionId: verification.externalSubscriptionId,
          gatewayMetadataJson: finalMetadata,
          sendInvoiceEmail: true,
        });
      }
    }

    res.status(200).json({
      ok: true,
      eventType: verification.eventType,
    });
  }),
);
