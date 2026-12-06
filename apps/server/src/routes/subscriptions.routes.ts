import { Router } from 'express';
import {
  AdminAssignSubscriptionSchema,
  CreatePaymentMethodSchema,
  CreateSubscriptionPlanSchema,
  CreateSubscriptionRequestSchema,
  RejectSubscriptionSchema,
  UpdatePaymentMethodSchema,
  UpdateSubscriptionPlanSchema,
  UserSubscriptionStatusSchema,
  calculateDiscountedPrice,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { getAuthUser, requireAuth } from '../middleware/auth.js';
import { emailService } from '../services/emailService.js';
import { paymentGatewayService } from '../services/payment/paymentGatewayService.js';
import {
  PLAN_INCLUDE,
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
 * Lista los planes activos con cálculo personalizado de días gratuitos aplicables al usuario.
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
 * Devuelve el estado de la suscripción actual, solicitudes pendientes, historial y juegos desbloqueados.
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
 * POST /api/subscriptions/request
 * Crea una nueva solicitud de suscripción (o activa inmediatamente si el precio final es $0).
 * Bloquea el envío duplicado si el usuario ya posee una solicitud en estado PENDING.
 */
subscriptionsRouter.post(
  '/request',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const input = CreateSubscriptionRequestSchema.parse(req.body);

    await subscriptionService.syncExpiredSubscriptions(user.id);

    // Validación de seguridad: impedir múltiples solicitudes PENDING simultáneas
    const existingPending = await prisma.userSubscription.findFirst({
      where: { userId: user.id, status: 'PENDING' },
      select: { id: true },
    });
    if (existingPending) {
      throw new AppError(
        409,
        'Tienes un pago en revisión. Espera a que un administrador lo apruebe o rechace antes de enviar una nueva solicitud.',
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

    const amountPaid = calculateDiscountedPrice(plan.price, plan.discountPercent);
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
    const bonusEvaluation = await subscriptionService.evaluateBonusDays(user.id, plan);

    const createdSub = await prisma.userSubscription.create({
      data: {
        userId: user.id,
        planId: plan.id,
        paymentMethodId: paymentMethod?.id ?? null,
        status: 'PENDING',
        paymentReference: trimmedReference ?? (isFreeCheckout ? 'ACTIVACION_GRATUITA' : null),
        amountPaid,
        bonusDaysGranted: bonusEvaluation.bonusDays,
      },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
      },
    });

    const providerType = paymentMethod?.providerType ?? 'MANUAL';
    const checkout = await paymentGatewayService.createCheckout(providerType, {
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

    if (checkout.autoActivate) {
      const activated = await subscriptionService.activateSubscription(createdSub.id, {
        externalTransactionId: checkout.externalTransactionId,
        externalSubscriptionId: checkout.externalSubscriptionId,
        gatewayMetadataJson: checkout.gatewayMetadataJson,
      });

      res.status(201).json({
        subscription: activated,
        checkout,
      });
      return;
    }

    const updated = await prisma.userSubscription.update({
      where: { id: createdSub.id },
      data: {
        externalTransactionId: checkout.externalTransactionId,
        externalSubscriptionId: checkout.externalSubscriptionId,
        gatewayMetadataJson: checkout.gatewayMetadataJson,
      },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
      },
    });

    // Notificar por correo al administrador configurado (no bloquea la solicitud si falla)
    void emailService
      .sendPaymentPendingAdminNotification({
        username: user.username,
        userEmail: user.email,
        planName: plan.name,
        amountPaid,
        paymentMethodName: paymentMethod?.name ?? 'Pago Manual',
        paymentReference: updated.paymentReference,
      })
      .catch((err: unknown) => {
        console.error('[Subscriptions] Error notificando pago pendiente al admin:', err);
      });

    res.status(201).json({
      subscription: serializeUserSubscription(updated),
      checkout,
    });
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

    const isDateRange = input.freeDays > 0 && input.freeDaysCondition === 'DATE_RANGE';
    const created = await prisma.subscriptionPlan.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        price: input.price,
        discountPercent: input.discountPercent,
        durationDays: input.durationDays,
        freeDays: input.freeDaysCondition === 'NONE' ? 0 : input.freeDays,
        freeDaysCondition: input.freeDays === 0 ? 'NONE' : input.freeDaysCondition,
        freeDaysStartDate:
          isDateRange && input.freeDaysStartDate ? new Date(input.freeDaysStartDate) : null,
        freeDaysEndDate:
          isDateRange && input.freeDaysEndDate ? new Date(input.freeDaysEndDate) : null,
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

    const nextFreeDays = input.freeDays !== undefined ? input.freeDays : existing.freeDays;
    const nextCondition =
      input.freeDaysCondition !== undefined
        ? input.freeDaysCondition
        : existing.freeDaysCondition;

    const effectiveCondition = nextFreeDays <= 0 ? 'NONE' : nextCondition;
    const effectiveFreeDays = effectiveCondition === 'NONE' ? 0 : nextFreeDays;
    const isDateRange = effectiveCondition === 'DATE_RANGE';

    const nextStartDate =
      input.freeDaysStartDate !== undefined
        ? input.freeDaysStartDate
          ? new Date(input.freeDaysStartDate)
          : null
        : existing.freeDaysStartDate;
    const nextEndDate =
      input.freeDaysEndDate !== undefined
        ? input.freeDaysEndDate
          ? new Date(input.freeDaysEndDate)
          : null
        : existing.freeDaysEndDate;

    if (isDateRange && (!nextStartDate || !nextEndDate || nextEndDate <= nextStartDate)) {
      throw new AppError(
        400,
        'Para promociones por rango de fechas debes indicar fecha de inicio y fin válidas.',
        'INVALID_PROMO_DATE_RANGE',
      );
    }

    const updated = await prisma.subscriptionPlan.update({
      where: { id: planId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.price !== undefined ? { price: input.price } : {}),
        ...(input.discountPercent !== undefined ? { discountPercent: input.discountPercent } : {}),
        ...(input.durationDays !== undefined ? { durationDays: input.durationDays } : {}),
        freeDays: effectiveFreeDays,
        freeDaysCondition: effectiveCondition,
        freeDaysStartDate: isDateRange ? nextStartDate : null,
        freeDaysEndDate: isDateRange ? nextEndDate : null,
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
    const activated = await subscriptionService.activateSubscription(subscriptionId);
    res.json({ subscription: activated });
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
  '/assign',
  asyncHandler(async (req, res) => {
    const input = AdminAssignSubscriptionSchema.parse(req.body);
    const created = await subscriptionService.assignPlanManually({
      userId: input.userId,
      planId: input.planId,
      grantBonusDays: input.grantBonusDays,
      paymentReference: input.paymentReference,
    });
    res.status(201).json({ subscription: created });
  }),
);
