import { Router } from 'express';
import {
  AdminAssignSubscriptionSchema,
  CapturePayPalOrderSchema,
  CreatePaymentMethodSchema,
  CreateSubscriptionPlanSchema,
  CreateSubscriptionRequestSchema,
  RejectSubscriptionSchema,
  StartTrialRequestSchema,
  UpdatePaymentMethodSchema,
  UpdateSubscriptionPlanSchema,
  UserSubscriptionStatusSchema,
  VerifyBinanceOrderSchema,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { getAuthUser, requireAuth } from '../middleware/auth.js';
import { emailService } from '../services/emailService.js';
import { evaluatePlanDiscount } from '../services/discountService.js';
import { binancePayService } from '../services/payment/binance.service.js';
import { paymentGatewayService } from '../services/payment/paymentGatewayService.js';
import { paypalService } from '../services/payment/paypal.service.js';
import { evaluatePlanUpgradeAndProration } from '../services/prorationService.js';
import {
  PLAN_INCLUDE,
  mergeGatewayMetadata,
  serializePaymentMethod,
  serializeSubscriptionPlan,
  serializeUserSubscription,
  subscriptionService,
} from '../services/subscriptionService.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

// ============================================================================
// Rutas de Streamer: /api/subscriptions
// ============================================================================

export const subscriptionsRouter = Router();
subscriptionsRouter.use(requireAuth);

/**
 * GET /api/subscriptions/plans
 * Lista los planes activos con cálculo personalizado de días gratis, días de prueba y prorrateo.
 */
subscriptionsRouter.get(
  '/plans',
  asyncHandler(async (_req, res) => {
    const user = getAuthUser(res);
    const plans = await subscriptionService.getStreamerPlanOffers(user.id);
    res.json({ plans });
  }),
);

/**
 * GET /api/subscriptions/payment-methods
 * Lista las formas de pago activas disponibles para el checkout.
 */
subscriptionsRouter.get(
  '/payment-methods',
  asyncHandler(async (_req, res) => {
    const methods = await prisma.paymentMethod.findMany({
      where: { isActive: true },
      orderBy: [{ createdAt: 'asc' }, { name: 'asc' }],
    });
    res.json({ paymentMethods: methods.map(serializePaymentMethod) });
  }),
);

/**
 * GET /api/subscriptions/me
 * Devuelve el estado de la suscripción actual (con Lazy Expiration), pendientes, historial y juegos.
 */
subscriptionsRouter.get(
  '/me',
  asyncHandler(async (_req, res) => {
    const user = getAuthUser(res);
    const summary = await subscriptionService.getUserSubscriptionSummary(user);
    res.json(summary);
  }),
);

/**
 * POST /api/subscriptions/trial
 * Inicia inmediatamente una Prueba Gratuita ($0 USD, `isTrial: true`) si el usuario califica.
 */
subscriptionsRouter.post(
  '/trial',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const input = StartTrialRequestSchema.parse(req.body);
    const subscription = await subscriptionService.startFreeTrial(user.id, input.planId);
    res.status(201).json({ subscription });
  }),
);

/**
 * POST /api/subscriptions/request
 * Crea una nueva solicitud de suscripción (aplicando Regla de Plan Único y Prorrateo si es Upgrade):
 * - Si el monto final es $0 -> activa inmediatamente y envía factura.
 * - Si el método es PAYPAL -> crea orden en PayPal REST v2 y devuelve `approveUrl`.
 * - Si el método es BINANCE_PAY -> crea orden en Binance Pay API v3 y devuelve `checkoutUrl` + QR.
 * - Si el método es MANUAL -> registra comprobante `PENDING` y notifica por correo al Administrador.
 */
subscriptionsRouter.post(
  '/request',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const input = CreateSubscriptionRequestSchema.parse(req.body);

    const activeSub = await subscriptionService.getActiveSubscription(user.id);

    // Validación de seguridad: impedir múltiples solicitudes PENDING simultáneas
    const existingPending = await prisma.userSubscription.findFirst({
      where: { userId: user.id, status: 'PENDING' },
      select: { id: true },
    });
    if (existingPending) {
      throw new AppError(
        409,
        'Tienes un pago en revisión o un checkout pendiente. Espera a que se complete o cancélalo antes de enviar una nueva solicitud.',
        'PENDING_SUBSCRIPTION_EXISTS',
      );
    }

    const plan = await prisma.subscriptionPlan.findUnique({
      where: { id: input.planId },
      include: PLAN_INCLUDE,
    });
    if (!plan || !plan.isActive) {
      throw new AppError(
        404,
        'El plan de suscripción seleccionado no existe o no está disponible.',
        'PLAN_NOT_AVAILABLE',
      );
    }

    // Evaluación centralizada de elegibilidad del descuento del plan
    const now = new Date();
    const discountEval = await evaluatePlanDiscount(user.id, plan, { now });

    // Regla de Plan Único + Cálculo de Prorrateo para Upgrades (usando effectivePrice)
    const upgradeEval = evaluatePlanUpgradeAndProration(activeSub, plan, discountEval, now);
    if (!upgradeEval.canPurchase) {
      throw new AppError(
        409,
        upgradeEval.blockedReason ??
          'Ya cuentas con un plan activo vigente. Solo puedes cambiar a un plan superior mientras esté activo.',
        'ACTIVE_PLAN_ALREADY_EXISTS',
      );
    }

    const amountPaid = upgradeEval.effectivePriceToPay;
    const isFreeCheckout = amountPaid <= 0;

    let paymentMethod = null;
    if (input.paymentMethodId) {
      paymentMethod = await prisma.paymentMethod.findUnique({
        where: { id: input.paymentMethodId },
      });
      if (!paymentMethod || !paymentMethod.isActive) {
        throw new AppError(
          404,
          'La forma de pago seleccionada no está disponible.',
          'PAYMENT_METHOD_NOT_AVAILABLE',
        );
      }
    } else if (!isFreeCheckout) {
      throw new AppError(
        400,
        'Debes seleccionar una forma de pago para continuar.',
        'PAYMENT_METHOD_REQUIRED',
      );
    }

    const trimmedReference = input.paymentReference?.trim() || null;
    if (
      !isFreeCheckout &&
      paymentMethod &&
      paymentMethod.providerType === 'MANUAL' &&
      !trimmedReference
    ) {
      throw new AppError(
        400,
        'Debes ingresar el número de referencia o comprobante del pago.',
        'PAYMENT_REFERENCE_REQUIRED',
      );
    }

    // Evaluar días gratuitos promocionales aplicables
    const bonusEvaluation = await subscriptionService.evaluateBonusDays(user.id, plan, { now });
    const initialMetadata = JSON.stringify({
      appliedDiscount: discountEval,
      ...(upgradeEval.proration ? { proration: upgradeEval.proration } : {}),
    });

    const createdSub = await prisma.userSubscription.create({
      data: {
        userId: user.id,
        planId: plan.id,
        paymentMethodId: paymentMethod?.id ?? null,
        status: 'PENDING',
        isTrial: false,
        paymentReference:
          trimmedReference ??
          (isFreeCheckout
            ? upgradeEval.proration
              ? 'UPGRADE_CUBIERTO_PRORRATEO'
              : 'ACTIVACION_GRATUITA'
            : null),
        amountPaid,
        bonusDaysGranted: bonusEvaluation.bonusDays,
        gatewayMetadataJson: initialMetadata,
      },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
      },
    });

    const providerType = paymentMethod?.providerType ?? 'MANUAL';
    let checkout;
    try {
      checkout = await paymentGatewayService.createCheckout(providerType, {
        subscriptionId: createdSub.id,
        userId: user.id,
        userEmail: user.email,
        planId: plan.id,
        planName: plan.name,
        externalPayPalPlanId: plan.externalPayPalPlanId,
        amountPaid,
        currency: 'USD',
        paymentReference: trimmedReference,
        paymentMethodName: paymentMethod?.name ?? 'Plan Gratuito',
        paymentMethodDetails: paymentMethod?.details ?? '',
      });
    } catch (gatewayErr: unknown) {
      // Si falla la creación en la pasarela externa, limpiamos el registro PENDING para no bloquear al usuario
      await prisma.userSubscription.delete({ where: { id: createdSub.id } }).catch(() => undefined);
      throw gatewayErr;
    }

    const combinedMetadata = mergeGatewayMetadata(initialMetadata, {
      gatewayCheckout: checkout.gatewayMetadataJson
        ? (() => {
            try {
              return JSON.parse(checkout.gatewayMetadataJson) as unknown;
            } catch {
              return checkout.gatewayMetadataJson;
            }
          })()
        : null,
      ...(upgradeEval.proration ? { proration: upgradeEval.proration } : {}),
      appliedDiscount: discountEval,
    });

    if (checkout.autoActivate) {
      await prisma.userSubscription.update({
        where: { id: createdSub.id },
        data: { gatewayMetadataJson: combinedMetadata },
      });

      const activation = await subscriptionService.activateSubscription(createdSub.id, {
        externalTransactionId: checkout.externalTransactionId,
        externalSubscriptionId: checkout.externalSubscriptionId,
        sendInvoiceEmail: true,
      });

      res.status(201).json({
        subscription: activation.subscription,
        checkout,
      });
      return;
    }

    const updated = await prisma.userSubscription.update({
      where: { id: createdSub.id },
      data: {
        externalTransactionId: checkout.externalTransactionId,
        externalSubscriptionId: checkout.externalSubscriptionId,
        gatewayMetadataJson: combinedMetadata,
      },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
      },
    });

    // Solo enviamos aviso de revisión manual al Admin cuando es un pago MANUAL (no PayPal/Binance directo)
    if (providerType === 'MANUAL') {
      void emailService
        .sendPaymentPendingAdminNotification({
          username: user.username,
          userName: user.name,
          userEmail: user.email,
          planName: plan.name,
          amountPaid,
          paymentMethodName: paymentMethod?.name ?? 'Pago Manual',
          paymentReference: updated.paymentReference,
          proration: upgradeEval.proration,
        })
        .catch((err: unknown) => {
          console.error('[Subscriptions] Error notificando pago pendiente al admin:', err);
        });
    }

    res.status(201).json({
      subscription: serializeUserSubscription(updated),
      checkout,
    });
  }),
);

/**
 * POST /api/subscriptions/paypal/capture
 * Captura una orden aprobada en PayPal al regresar el usuario desde `approveUrl`.
 * Estrictamente idempotente: si ya está `ACTIVE`, responde `200 OK` sin modificar fechas ni reenviar factura.
 */
subscriptionsRouter.post(
  '/paypal/capture',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const input = CapturePayPalOrderSchema.parse(req.body);

    const orFilters: Array<{ id?: string; externalTransactionId?: string }> = [
      { externalTransactionId: input.orderId },
    ];
    if (input.subscriptionId) {
      orFilters.push({ id: input.subscriptionId });
    }

    const subscription = await prisma.userSubscription.findFirst({
      where: {
        userId: user.id,
        OR: orFilters,
      },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
      },
    });

    if (!subscription) {
      throw new AppError(
        404,
        'No se encontró la suscripción asociada a esta orden de PayPal.',
        'SUBSCRIPTION_NOT_FOUND',
      );
    }

    // Idempotencia estricta: si ya está ACTIVE (por ejemplo, el webhook llegó primero), devolver 200 OK sin tocar nada
    if (subscription.status === 'ACTIVE') {
      res.status(200).json({
        subscription: serializeUserSubscription(subscription),
        alreadyActive: true,
      });
      return;
    }

    if (subscription.status !== 'PENDING') {
      throw new AppError(
        400,
        `La suscripción se encuentra en estado ${subscription.status} y no puede ser capturada.`,
        'INVALID_SUBSCRIPTION_STATE',
      );
    }

    const capture = await paypalService.captureOrder(input.orderId);
    if (!capture.completed) {
      throw new AppError(
        402,
        `El pago en PayPal aún no fue completado (estado: ${capture.status}).`,
        'PAYPAL_PAYMENT_NOT_COMPLETED',
      );
    }

    const activation = await subscriptionService.activateSubscription(subscription.id, {
      externalTransactionId: capture.captureId ?? input.orderId,
      gatewayMetadataJson: JSON.stringify({
        paypalCapture: capture.rawResponse,
        paypalOrderId: input.orderId,
        paypalCaptureId: capture.captureId,
      }),
      sendInvoiceEmail: true,
    });

    res.status(200).json({
      subscription: activation.subscription,
      alreadyActive: activation.alreadyActive,
    });
  }),
);

/**
 * POST /api/subscriptions/binance/verify
 * Consulta el estado de una orden de Binance Pay y activa la suscripción automáticamente si fue pagada.
 * Estrictamente idempotente: si ya está `ACTIVE`, responde `200 OK` sin modificar fechas ni reenviar factura.
 */
subscriptionsRouter.post(
  '/binance/verify',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const input = VerifyBinanceOrderSchema.parse(req.body);

    const subscription = await prisma.userSubscription.findFirst({
      where: {
        id: input.subscriptionId,
        userId: user.id,
      },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
      },
    });

    if (!subscription) {
      throw new AppError(404, 'Suscripción de Binance Pay no encontrada.', 'SUBSCRIPTION_NOT_FOUND');
    }

    // Idempotencia estricta: si ya está ACTIVE (activada por webhook), devolver 200 OK inmediatamente
    if (subscription.status === 'ACTIVE') {
      res.status(200).json({
        subscription: serializeUserSubscription(subscription),
        alreadyActive: true,
        paid: true,
        gatewayStatus: 'PAID',
      });
      return;
    }

    if (subscription.status !== 'PENDING') {
      res.status(200).json({
        subscription: serializeUserSubscription(subscription),
        alreadyActive: false,
        paid: false,
        gatewayStatus: subscription.status,
      });
      return;
    }

    const queryResult = await binancePayService.queryOrder({
      merchantTradeNo: subscription.externalTransactionId,
      prepayId: subscription.externalSubscriptionId,
    });

    if (queryResult.paid) {
      const activation = await subscriptionService.activateSubscription(subscription.id, {
        externalTransactionId:
          queryResult.transactionId ??
          queryResult.merchantTradeNo ??
          subscription.externalTransactionId,
        gatewayMetadataJson: JSON.stringify({
          binanceQuery: queryResult.rawResponse,
        }),
        sendInvoiceEmail: true,
      });

      res.status(200).json({
        subscription: activation.subscription,
        alreadyActive: activation.alreadyActive,
        paid: true,
        gatewayStatus: queryResult.status,
      });
      return;
    }

    res.status(200).json({
      subscription: serializeUserSubscription(subscription),
      alreadyActive: false,
      paid: false,
      gatewayStatus: queryResult.status,
    });
  }),
);

/**
 * POST /api/subscriptions/:subscriptionId/cancel-pending
 * Permite descartar un checkout PENDING abandonado en PayPal o Binance Pay (no aplica a pagos MANUAL).
 */
subscriptionsRouter.post(
  '/:subscriptionId/cancel-pending',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const subscriptionId = requireRouteParam(req.params['subscriptionId'], 'subscriptionId');

    const existing = await prisma.userSubscription.findFirst({
      where: {
        id: subscriptionId,
        userId: user.id,
      },
      include: { paymentMethod: true },
    });

    if (!existing) {
      res.status(200).json({ cancelled: false });
      return;
    }

    if (existing.status !== 'PENDING') {
      res.status(200).json({ cancelled: false, status: existing.status });
      return;
    }

    if (!existing.paymentMethod || existing.paymentMethod.providerType === 'MANUAL') {
      throw new AppError(
        400,
        'Los comprobantes manuales en revisión solo pueden ser procesados por un administrador.',
        'CANNOT_CANCEL_MANUAL_PENDING',
      );
    }

    await prisma.userSubscription.delete({ where: { id: existing.id } });
    res.status(200).json({ cancelled: true });
  }),
);

// ============================================================================
// Rutas de Administrador: Planes (/api/admin/plans)
// ============================================================================

export const adminPlansRouter = Router();

adminPlansRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const plans = await prisma.subscriptionPlan.findMany({
      include: {
        ...PLAN_INCLUDE,
        _count: {
          select: { subscriptions: true },
        },
      },
      orderBy: [{ price: 'asc' }, { createdAt: 'desc' }],
    });

    res.json({
      plans: plans.map((plan) => ({
        ...serializeSubscriptionPlan(plan),
        _count: plan._count,
      })),
    });
  }),
);

adminPlansRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = CreateSubscriptionPlanSchema.parse(req.body);

    const existingName = await prisma.subscriptionPlan.findUnique({
      where: { name: input.name },
      select: { id: true },
    });
    if (existingName) {
      throw new AppError(
        409,
        `Ya existe un plan de suscripción llamado "${input.name}".`,
        'PLAN_NAME_EXISTS',
      );
    }

    const isDiscountDateRange =
      input.discountPercent > 0 && input.discountCondition === 'DATE_RANGE';
    const isFreeDateRange = input.freeDays > 0 && input.freeDaysCondition === 'DATE_RANGE';
    const isTrialDateRange = input.trialDays > 0 && input.trialCondition === 'DATE_RANGE';

    const created = await prisma.subscriptionPlan.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        price: input.price,
        discountPercent: input.discountPercent,
        discountCondition: input.discountPercent === 0 ? 'ALWAYS' : input.discountCondition,
        discountStartDate:
          isDiscountDateRange && input.discountStartDate
            ? new Date(input.discountStartDate)
            : null,
        discountEndDate:
          isDiscountDateRange && input.discountEndDate ? new Date(input.discountEndDate) : null,
        durationDays: input.durationDays,
        freeDays: input.freeDaysCondition === 'NONE' ? 0 : input.freeDays,
        freeDaysCondition: input.freeDays === 0 ? 'NONE' : input.freeDaysCondition,
        freeDaysStartDate:
          isFreeDateRange && input.freeDaysStartDate ? new Date(input.freeDaysStartDate) : null,
        freeDaysEndDate:
          isFreeDateRange && input.freeDaysEndDate ? new Date(input.freeDaysEndDate) : null,
        trialDays: input.trialCondition === 'NONE' ? 0 : input.trialDays,
        trialCondition: input.trialDays === 0 ? 'NONE' : input.trialCondition,
        trialStartDate:
          isTrialDateRange && input.trialStartDate ? new Date(input.trialStartDate) : null,
        trialEndDate:
          isTrialDateRange && input.trialEndDate ? new Date(input.trialEndDate) : null,
        isActive: input.isActive,
        externalPayPalPlanId: input.externalPayPalPlanId ?? null,
        planGames: {
          connect: input.gameIds.map((id) => ({ id })),
        },
      },
      include: PLAN_INCLUDE,
    });

    res.status(201).json({ plan: serializeSubscriptionPlan(created) });
  }),
);

adminPlansRouter.patch(
  '/:planId',
  asyncHandler(async (req, res) => {
    const planId = requireRouteParam(req.params['planId'], 'planId');
    const input = UpdateSubscriptionPlanSchema.parse(req.body);

    const existing = await prisma.subscriptionPlan.findUnique({ where: { id: planId } });
    if (!existing) {
      throw new AppError(404, 'Plan de suscripción no encontrado.', 'PLAN_NOT_FOUND');
    }

    if (input.name !== undefined && input.name !== existing.name) {
      const conflict = await prisma.subscriptionPlan.findUnique({
        where: { name: input.name },
        select: { id: true },
      });
      if (conflict) {
        throw new AppError(
          409,
          `Ya existe otro plan llamado "${input.name}".`,
          'PLAN_NAME_EXISTS',
        );
      }
    }

    const nextDiscountPercent =
      input.discountPercent !== undefined ? input.discountPercent : existing.discountPercent;
    const nextDiscountCondition =
      input.discountCondition !== undefined
        ? input.discountCondition
        : existing.discountCondition;
    const effectiveDiscountCondition =
      nextDiscountPercent <= 0 ? 'ALWAYS' : nextDiscountCondition;
    const isDiscountDateRange =
      nextDiscountPercent > 0 && effectiveDiscountCondition === 'DATE_RANGE';

    const nextDiscountStartDate =
      input.discountStartDate !== undefined
        ? input.discountStartDate
          ? new Date(input.discountStartDate)
          : null
        : existing.discountStartDate;
    const nextDiscountEndDate =
      input.discountEndDate !== undefined
        ? input.discountEndDate
          ? new Date(input.discountEndDate)
          : null
        : existing.discountEndDate;

    if (
      isDiscountDateRange &&
      (!nextDiscountStartDate ||
        !nextDiscountEndDate ||
        nextDiscountEndDate <= nextDiscountStartDate)
    ) {
      throw new AppError(
        400,
        'Para descuentos por rango de fechas debes indicar fecha de inicio y fin válidas.',
        'INVALID_DISCOUNT_DATE_RANGE',
      );
    }

    const nextFreeDays = input.freeDays !== undefined ? input.freeDays : existing.freeDays;
    const nextFreeCondition =
      input.freeDaysCondition !== undefined
        ? input.freeDaysCondition
        : existing.freeDaysCondition;

    const effectiveFreeCondition = nextFreeDays <= 0 ? 'NONE' : nextFreeCondition;
    const effectiveFreeDays = effectiveFreeCondition === 'NONE' ? 0 : nextFreeDays;
    const isFreeDateRange = effectiveFreeCondition === 'DATE_RANGE';

    const nextFreeStartDate =
      input.freeDaysStartDate !== undefined
        ? input.freeDaysStartDate
          ? new Date(input.freeDaysStartDate)
          : null
        : existing.freeDaysStartDate;
    const nextFreeEndDate =
      input.freeDaysEndDate !== undefined
        ? input.freeDaysEndDate
          ? new Date(input.freeDaysEndDate)
          : null
        : existing.freeDaysEndDate;

    if (
      isFreeDateRange &&
      (!nextFreeStartDate || !nextFreeEndDate || nextFreeEndDate <= nextFreeStartDate)
    ) {
      throw new AppError(
        400,
        'Para promociones por rango de fechas debes indicar fecha de inicio y fin válidas.',
        'INVALID_PROMO_DATE_RANGE',
      );
    }

    const nextTrialDays = input.trialDays !== undefined ? input.trialDays : existing.trialDays;
    const nextTrialCondition =
      input.trialCondition !== undefined ? input.trialCondition : existing.trialCondition;

    const effectiveTrialCondition = nextTrialDays <= 0 ? 'NONE' : nextTrialCondition;
    const effectiveTrialDays = effectiveTrialCondition === 'NONE' ? 0 : nextTrialDays;
    const isTrialDateRange = effectiveTrialCondition === 'DATE_RANGE';

    const nextTrialStartDate =
      input.trialStartDate !== undefined
        ? input.trialStartDate
          ? new Date(input.trialStartDate)
          : null
        : existing.trialStartDate;
    const nextTrialEndDate =
      input.trialEndDate !== undefined
        ? input.trialEndDate
          ? new Date(input.trialEndDate)
          : null
        : existing.trialEndDate;

    if (
      isTrialDateRange &&
      (!nextTrialStartDate || !nextTrialEndDate || nextTrialEndDate <= nextTrialStartDate)
    ) {
      throw new AppError(
        400,
        'Para el período de prueba por rango de fechas debes indicar fecha de inicio y fin válidas.',
        'INVALID_TRIAL_DATE_RANGE',
      );
    }

    const updated = await prisma.subscriptionPlan.update({
      where: { id: planId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.price !== undefined ? { price: input.price } : {}),
        ...(input.discountPercent !== undefined ? { discountPercent: input.discountPercent } : {}),
        discountCondition: effectiveDiscountCondition,
        discountStartDate: isDiscountDateRange ? nextDiscountStartDate : null,
        discountEndDate: isDiscountDateRange ? nextDiscountEndDate : null,
        ...(input.durationDays !== undefined ? { durationDays: input.durationDays } : {}),
        freeDays: effectiveFreeDays,
        freeDaysCondition: effectiveFreeCondition,
        freeDaysStartDate: isFreeDateRange ? nextFreeStartDate : null,
        freeDaysEndDate: isFreeDateRange ? nextFreeEndDate : null,
        trialDays: effectiveTrialDays,
        trialCondition: effectiveTrialCondition,
        trialStartDate: isTrialDateRange ? nextTrialStartDate : null,
        trialEndDate: isTrialDateRange ? nextTrialEndDate : null,
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.externalPayPalPlanId !== undefined
          ? { externalPayPalPlanId: input.externalPayPalPlanId }
          : {}),
        ...(input.gameIds !== undefined
          ? {
              planGames: {
                set: input.gameIds.map((id) => ({ id })),
              },
            }
          : {}),
      },
      include: PLAN_INCLUDE,
    });

    res.json({ plan: serializeSubscriptionPlan(updated) });
  }),
);

adminPlansRouter.delete(
  '/:planId',
  asyncHandler(async (req, res) => {
    const planId = requireRouteParam(req.params['planId'], 'planId');

    const existing = await prisma.subscriptionPlan.findUnique({
      where: { id: planId },
      include: { _count: { select: { subscriptions: true } } },
    });
    if (!existing) {
      throw new AppError(404, 'Plan de suscripción no encontrado.', 'PLAN_NOT_FOUND');
    }

    if (existing._count.subscriptions > 0) {
      throw new AppError(
        409,
        'No se puede eliminar un plan con historial de suscripciones. Desactívalo (`isActive: false`) para ocultarlo de nuevos usuarios.',
        'PLAN_IN_USE',
      );
    }

    await prisma.subscriptionPlan.delete({ where: { id: planId } });
    res.status(204).send();
  }),
);

// ============================================================================
// Rutas de Administrador: Formas de Pago (/api/admin/payment-methods)
// ============================================================================

export const adminPaymentMethodsRouter = Router();

adminPaymentMethodsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const methods = await prisma.paymentMethod.findMany({
      orderBy: [{ createdAt: 'asc' }, { name: 'asc' }],
    });
    res.json({ paymentMethods: methods.map(serializePaymentMethod) });
  }),
);

adminPaymentMethodsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = CreatePaymentMethodSchema.parse(req.body);

    const existingName = await prisma.paymentMethod.findUnique({
      where: { name: input.name },
      select: { id: true },
    });
    if (existingName) {
      throw new AppError(
        409,
        `Ya existe una forma de pago llamada "${input.name}".`,
        'PAYMENT_METHOD_EXISTS',
      );
    }

    const created = await prisma.paymentMethod.create({
      data: {
        name: input.name,
        providerType: input.providerType,
        details: input.details,
        iconType: input.iconType,
        isActive: input.isActive,
      },
    });

    res.status(201).json({ paymentMethod: serializePaymentMethod(created) });
  }),
);

adminPaymentMethodsRouter.patch(
  '/:methodId',
  asyncHandler(async (req, res) => {
    const methodId = requireRouteParam(req.params['methodId'], 'methodId');
    const input = UpdatePaymentMethodSchema.parse(req.body);

    const existing = await prisma.paymentMethod.findUnique({ where: { id: methodId } });
    if (!existing) {
      throw new AppError(404, 'Forma de pago no encontrada.', 'PAYMENT_METHOD_NOT_FOUND');
    }

    if (input.name !== undefined && input.name !== existing.name) {
      const conflict = await prisma.paymentMethod.findUnique({
        where: { name: input.name },
        select: { id: true },
      });
      if (conflict) {
        throw new AppError(
          409,
          `Ya existe otra forma de pago llamada "${input.name}".`,
          'PAYMENT_METHOD_EXISTS',
        );
      }
    }

    const updated = await prisma.paymentMethod.update({
      where: { id: methodId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.providerType !== undefined ? { providerType: input.providerType } : {}),
        ...(input.details !== undefined ? { details: input.details } : {}),
        ...(input.iconType !== undefined ? { iconType: input.iconType } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });

    res.json({ paymentMethod: serializePaymentMethod(updated) });
  }),
);

adminPaymentMethodsRouter.delete(
  '/:methodId',
  asyncHandler(async (req, res) => {
    const methodId = requireRouteParam(req.params['methodId'], 'methodId');
    const existing = await prisma.paymentMethod.findUnique({ where: { id: methodId } });
    if (!existing) {
      throw new AppError(404, 'Forma de pago no encontrada.', 'PAYMENT_METHOD_NOT_FOUND');
    }
    await prisma.paymentMethod.delete({ where: { id: methodId } });
    res.status(204).send();
  }),
);

// ============================================================================
// Rutas de Administrador: Suscripciones y Pagos (/api/admin/subscriptions)
// ============================================================================

export const adminUserSubscriptionsRouter = Router();

adminUserSubscriptionsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    await subscriptionService.syncExpiredSubscriptions();

    const rawStatus = typeof req.query['status'] === 'string' ? req.query['status'].trim() : '';
    const parsedStatus = rawStatus ? UserSubscriptionStatusSchema.safeParse(rawStatus) : null;
    if (rawStatus && (!parsedStatus || !parsedStatus.success)) {
      throw new AppError(400, 'Filtro de estado de suscripción inválido.', 'INVALID_STATUS_FILTER');
    }

    const [subscriptions, pendingCount] = await Promise.all([
      prisma.userSubscription.findMany({
        where: parsedStatus?.success ? { status: parsedStatus.data } : undefined,
        include: {
          plan: { include: PLAN_INCLUDE },
          paymentMethod: true,
          user: {
            select: {
              id: true,
              username: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }],
      }),
      prisma.userSubscription.count({ where: { status: 'PENDING' } }),
    ]);

    res.json({
      pendingCount,
      subscriptions: subscriptions.map(serializeUserSubscription),
    });
  }),
);

adminUserSubscriptionsRouter.post(
  '/:subscriptionId/approve',
  asyncHandler(async (req, res) => {
    const subscriptionId = requireRouteParam(req.params['subscriptionId'], 'subscriptionId');
    const result = await subscriptionService.activateSubscription(subscriptionId, {
      sendInvoiceEmail: true,
    });
    res.json({
      subscription: result.subscription,
      alreadyActive: result.alreadyActive,
      emailDelivery: result.emailDelivery,
    });
  }),
);

adminUserSubscriptionsRouter.post(
  '/:subscriptionId/reject',
  asyncHandler(async (req, res) => {
    const subscriptionId = requireRouteParam(req.params['subscriptionId'], 'subscriptionId');
    const input = RejectSubscriptionSchema.parse(req.body);

    const existing = await prisma.userSubscription.findUnique({ where: { id: subscriptionId } });
    if (!existing) {
      throw new AppError(404, 'Solicitud de suscripción no encontrada.', 'SUBSCRIPTION_NOT_FOUND');
    }
    if (existing.status !== 'PENDING') {
      throw new AppError(
        400,
        'Solo se pueden rechazar solicitudes que estén en estado PENDING.',
        'INVALID_SUBSCRIPTION_TRANSITION',
      );
    }

    const updated = await prisma.userSubscription.update({
      where: { id: subscriptionId },
      data: {
        status: 'REJECTED',
        rejectionReason: input.reason,
      },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
        user: {
          select: {
            id: true,
            username: true,
            name: true,
            email: true,
          },
        },
      },
    });

    const emailDelivery = await emailService.sendSubscriptionRejectedEmail({
      to: updated.user.email,
      userName: updated.user.name,
      username: updated.user.username,
      planName: updated.plan.name,
      amountPaid: updated.amountPaid,
      paymentReference: updated.paymentReference,
      reason: input.reason,
    });

    res.json({
      subscription: serializeUserSubscription(updated),
      emailDelivery,
    });
  }),
);

adminUserSubscriptionsRouter.post(
  '/:subscriptionId/cancel',
  asyncHandler(async (req, res) => {
    const subscriptionId = requireRouteParam(req.params['subscriptionId'], 'subscriptionId');
    const cancelled = await subscriptionService.cancelActiveSubscription(subscriptionId);
    res.json({ subscription: cancelled });
  }),
);

adminUserSubscriptionsRouter.post(
  '/assign',
  asyncHandler(async (req, res) => {
    const input = AdminAssignSubscriptionSchema.parse(req.body);
    const result = await subscriptionService.assignPlanManually({
      userId: input.userId,
      planId: input.planId,
      grantBonusDays: input.grantBonusDays,
      paymentReference: input.paymentReference,
    });
    res.status(201).json({
      subscription: result.subscription,
      emailDelivery: result.emailDelivery,
    });
  }),
);
