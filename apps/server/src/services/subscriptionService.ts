import type {
  Game,
  PaymentMethod,
  SubscriptionPlan,
  User,
  UserSubscription,
} from '@prisma/client';
import {
  ProrationBreakdownSchema,
  calculateDiscountedPrice,
  type MySubscriptionSummary,
  type PaymentMethodDto,
  type PlanGameSummary,
  type ProrationBreakdown,
  type StreamerPlanOffer,
  type SubscriptionPlanDto,
  type SubscriptionStatus,
  type UserSubscriptionDto,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { AppError } from '../utils/errors.js';
import { emailService, type EmailDeliveryStatus } from './emailService.js';
import { evaluatePlanDiscount } from './discountService.js';
import { evaluatePlanUpgradeAndProration } from './prorationService.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type PlanWithGames = SubscriptionPlan & {
  planGames: Pick<Game, 'id' | 'name' | 'slug' | 'isBeta' | 'imageUrl' | 'isActive'>[];
};

export type FullUserSubscription = UserSubscription & {
  plan: PlanWithGames;
  paymentMethod: PaymentMethod | null;
  user?: Pick<User, 'id' | 'username' | 'name' | 'email'>;
};

export interface BonusDaysEvaluation {
  bonusDays: number;
  bonusLabel: string | null;
}

export interface TrialDaysEvaluation {
  trialDays: number;
  trialLabel: string | null;
  canStartTrial: boolean;
}

export interface ActivateSubscriptionResult {
  subscription: UserSubscriptionDto;
  alreadyActive: boolean;
  emailDelivery?: { deliveredVia: EmailDeliveryStatus };
}

function formatShortSpanishDate(date: Date): string {
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function extractProrationFromMetadata(
  gatewayMetadataJson: string | null | undefined,
): ProrationBreakdown | null {
  if (!gatewayMetadataJson) return null;
  try {
    const parsed: unknown = JSON.parse(gatewayMetadataJson);
    if (!parsed || typeof parsed !== 'object') return null;
    const prorationRaw = (parsed as Record<string, unknown>)['proration'];
    if (!prorationRaw) return null;
    const validated = ProrationBreakdownSchema.safeParse(prorationRaw);
    return validated.success ? validated.data : null;
  } catch {
    return null;
  }
}

export function mergeGatewayMetadata(
  existingJson: string | null | undefined,
  extra: Record<string, unknown>,
): string {
  let base: Record<string, unknown> = {};
  if (existingJson) {
    try {
      const parsed: unknown = JSON.parse(existingJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        base = parsed as Record<string, unknown>;
      }
    } catch {
      base = {};
    }
  }
  return JSON.stringify({ ...base, ...extra });
}

export function extractAppliedDiscountFromMetadata(
  gatewayMetadataJson: string | null | undefined,
): { effectiveDiscountPercent: number; effectivePrice: number } | null {
  if (!gatewayMetadataJson) return null;
  try {
    const parsed: unknown = JSON.parse(gatewayMetadataJson);
    if (!parsed || typeof parsed !== 'object') return null;
    const raw = (parsed as Record<string, unknown>)['appliedDiscount'];
    if (!raw || typeof raw !== 'object') return null;
    const record = raw as Record<string, unknown>;
    const pct = record['effectiveDiscountPercent'];
    const price = record['effectivePrice'];
    if (typeof pct === 'number' && typeof price === 'number') {
      return { effectiveDiscountPercent: pct, effectivePrice: price };
    }
    return null;
  } catch {
    return null;
  }
}

export function serializePlanGame(
  game: Pick<Game, 'id' | 'name' | 'slug' | 'isBeta' | 'imageUrl' | 'isActive'>,
): PlanGameSummary {
  return {
    id: game.id,
    name: game.name,
    slug: game.slug,
    isBeta: game.isBeta,
    imageUrl: game.imageUrl,
    isActive: game.isActive,
  };
}

export function serializeSubscriptionPlan(plan: PlanWithGames): SubscriptionPlanDto {
  return {
    id: plan.id,
    name: plan.name,
    description: plan.description,
    price: plan.price,
    discountPercent: plan.discountPercent,
    discountCondition: plan.discountCondition,
    discountStartDate: plan.discountStartDate ? plan.discountStartDate.toISOString() : null,
    discountEndDate: plan.discountEndDate ? plan.discountEndDate.toISOString() : null,
    finalPrice: calculateDiscountedPrice(plan.price, plan.discountPercent),
    durationDays: plan.durationDays,
    freeDays: plan.freeDays,
    freeDaysCondition: plan.freeDaysCondition,
    freeDaysStartDate: plan.freeDaysStartDate ? plan.freeDaysStartDate.toISOString() : null,
    freeDaysEndDate: plan.freeDaysEndDate ? plan.freeDaysEndDate.toISOString() : null,
    trialDays: plan.trialDays,
    trialCondition: plan.trialCondition,
    trialStartDate: plan.trialStartDate ? plan.trialStartDate.toISOString() : null,
    trialEndDate: plan.trialEndDate ? plan.trialEndDate.toISOString() : null,
    isActive: plan.isActive,
    externalPayPalPlanId: plan.externalPayPalPlanId,
    planGames: plan.planGames.map(serializePlanGame),
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString(),
  };
}

export function serializePaymentMethod(method: PaymentMethod): PaymentMethodDto {
  return {
    id: method.id,
    name: method.name,
    providerType: method.providerType,
    details: method.details,
    iconType: method.iconType,
    isActive: method.isActive,
    createdAt: method.createdAt.toISOString(),
    updatedAt: method.updatedAt.toISOString(),
  };
}

export function serializeUserSubscription(sub: FullUserSubscription): UserSubscriptionDto {
  return {
    id: sub.id,
    userId: sub.userId,
    planId: sub.planId,
    paymentMethodId: sub.paymentMethodId,
    status: sub.status,
    paymentReference: sub.paymentReference,
    rejectionReason: sub.rejectionReason ?? null,
    externalTransactionId: sub.externalTransactionId,
    externalSubscriptionId: sub.externalSubscriptionId,
    gatewayMetadataJson: sub.gatewayMetadataJson,
    amountPaid: sub.amountPaid,
    bonusDaysGranted: sub.bonusDaysGranted,
    isTrial: sub.isTrial,
    startsAt: sub.startsAt ? sub.startsAt.toISOString() : null,
    expiresAt: sub.expiresAt ? sub.expiresAt.toISOString() : null,
    createdAt: sub.createdAt.toISOString(),
    updatedAt: sub.updatedAt.toISOString(),
    plan: serializeSubscriptionPlan(sub.plan),
    paymentMethod: sub.paymentMethod ? serializePaymentMethod(sub.paymentMethod) : null,
    ...(sub.user ? { user: sub.user } : {}),
  };
}

function inferUserSubscriptionTier(planName: string): SubscriptionStatus {
  const lower = planName.toLowerCase();
  if (lower.includes('vip') || lower.includes('ultra') || lower.includes('partner')) {
    return 'VIP';
  }
  return 'PRO';
}

export const PLAN_INCLUDE = {
  planGames: {
    select: {
      id: true,
      name: true,
      slug: true,
      isBeta: true,
      imageUrl: true,
      isActive: true,
    },
    orderBy: { name: 'asc' as const },
  },
};

/**
 * Servicio central de Suscripciones, Días de Prueba, Días Gratuitos Promocionales,
 * Regla de Plan Único con Prorrateo y Expiración Automática en Tiempo Real (Lazy Expiration).
 */
class SubscriptionService {
  /**
   * Lazy Expiration en tiempo real:
   * Marca como EXPIRED cualquier suscripción ACTIVE cuya fecha `expiresAt <= now`
   * y sincroniza `User.subscriptionStatus` automáticamente.
   */
  public async syncExpiredSubscriptions(userId?: string): Promise<void> {
    const now = new Date();
    const expiredWhere = {
      status: 'ACTIVE' as const,
      expiresAt: { lte: now },
      ...(userId ? { userId } : {}),
    };

    const expiredRows = await prisma.userSubscription.findMany({
      where: expiredWhere,
      select: { id: true, userId: true },
    });

    if (expiredRows.length === 0) {
      return;
    }

    await prisma.userSubscription.updateMany({
      where: { id: { in: expiredRows.map((r) => r.id) } },
      data: { status: 'EXPIRED' },
    });

    const affectedUserIds = Array.from(new Set(expiredRows.map((r) => r.userId)));
    for (const uid of affectedUserIds) {
      await this.syncUserSubscriptionStatus(uid);
    }
  }

  /**
   * Sincroniza la columna informativa `User.subscriptionStatus` con la suscripción activa real.
   */
  public async syncUserSubscriptionStatus(userId: string): Promise<void> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });
    if (!user || user.role === 'ADMIN') {
      return;
    }

    const now = new Date();
    const activeSubs = await prisma.userSubscription.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      include: { plan: { select: { name: true, price: true } } },
      orderBy: { plan: { price: 'desc' } },
    });

    const nextStatus: SubscriptionStatus =
      activeSubs.length === 0
        ? 'FREE'
        : activeSubs.some((s) => inferUserSubscriptionTier(s.plan.name) === 'VIP')
          ? 'VIP'
          : 'PRO';

    await prisma.user.update({
      where: { id: userId },
      data: { subscriptionStatus: nextStatus },
    });
  }

  /**
   * Devuelve la suscripción ACTIVE vigente del usuario (tras ejecutar Lazy Expiration).
   */
  public async getActiveSubscription(userId: string): Promise<FullUserSubscription | null> {
    await this.syncExpiredSubscriptions(userId);
    const now = new Date();

    return prisma.userSubscription.findFirst({
      where: {
        userId,
        status: 'ACTIVE',
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
      },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  /**
   * Evalúa automáticamente si el usuario califica para recibir `plan.freeDays`
   * según la condición configurada (`NONE`, `FIRST_PURCHASE`, `DATE_RANGE`, `ALWAYS`).
   * Nota: Los períodos de prueba (`isTrial: true`) no anulan la elegibilidad de `FIRST_PURCHASE`.
   */
  public async evaluateBonusDays(
    userId: string,
    plan: Pick<
      SubscriptionPlan,
      'freeDays' | 'freeDaysCondition' | 'freeDaysStartDate' | 'freeDaysEndDate'
    >,
    options?: { excludeSubscriptionId?: string; now?: Date },
  ): Promise<BonusDaysEvaluation> {
    if (plan.freeDays <= 0 || plan.freeDaysCondition === 'NONE') {
      return { bonusDays: 0, bonusLabel: null };
    }

    const now = options?.now ?? new Date();

    if (plan.freeDaysCondition === 'ALWAYS') {
      return {
        bonusDays: plan.freeDays,
        bonusLabel: `+${plan.freeDays} DÍAS GRATIS incluidos en este plan`,
      };
    }

    if (plan.freeDaysCondition === 'FIRST_PURCHASE') {
      const priorPaidCount = await prisma.userSubscription.count({
        where: {
          userId,
          isTrial: false,
          status: { in: ['ACTIVE', 'EXPIRED'] },
          ...(options?.excludeSubscriptionId
            ? { id: { not: options.excludeSubscriptionId } }
            : {}),
        },
      });

      if (priorPaidCount === 0) {
        return {
          bonusDays: plan.freeDays,
          bonusLabel: `+${plan.freeDays} DÍAS GRATIS en tu primera compra`,
        };
      }
      return { bonusDays: 0, bonusLabel: null };
    }

    if (plan.freeDaysCondition === 'DATE_RANGE') {
      if (
        plan.freeDaysStartDate &&
        plan.freeDaysEndDate &&
        now >= plan.freeDaysStartDate &&
        now <= plan.freeDaysEndDate
      ) {
        return {
          bonusDays: plan.freeDays,
          bonusLabel: `+${plan.freeDays} DÍAS GRATIS válido hasta el ${formatShortSpanishDate(plan.freeDaysEndDate)}`,
        };
      }
      return { bonusDays: 0, bonusLabel: null };
    }

    return { bonusDays: 0, bonusLabel: null };
  }

  /**
   * Evalúa si el usuario califica para iniciar una Prueba Gratuita (`trialDays` a costo $0).
   * Requiere que el usuario NO tenga un plan activo en este momento (regla de plan único).
   */
  public async evaluateTrialDays(
    userId: string,
    plan: Pick<
      SubscriptionPlan,
      'id' | 'trialDays' | 'trialCondition' | 'trialStartDate' | 'trialEndDate'
    >,
    options?: { hasActiveSubscription?: boolean; now?: Date },
  ): Promise<TrialDaysEvaluation> {
    if (plan.trialDays <= 0 || plan.trialCondition === 'NONE') {
      return { trialDays: 0, trialLabel: null, canStartTrial: false };
    }

    // Regla de plan único: no se permite iniciar prueba si ya tiene un plan activo
    if (options?.hasActiveSubscription) {
      return { trialDays: 0, trialLabel: null, canStartTrial: false };
    }

    const now = options?.now ?? new Date();

    if (plan.trialCondition === 'FIRST_TIME_USER') {
      const priorAnySub = await prisma.userSubscription.count({
        where: {
          userId,
          status: { in: ['ACTIVE', 'EXPIRED'] },
        },
      });

      if (priorAnySub === 0) {
        return {
          trialDays: plan.trialDays,
          trialLabel: `Prueba gratuita de ${plan.trialDays} día${plan.trialDays === 1 ? '' : 's'} ($0 USD)`,
          canStartTrial: true,
        };
      }
      return { trialDays: 0, trialLabel: null, canStartTrial: false };
    }

    // Para DATE_RANGE y ALWAYS evitamos que el mismo usuario reutilice infinitamente la prueba del mismo plan
    const priorTrialForPlan = await prisma.userSubscription.count({
      where: {
        userId,
        planId: plan.id,
        isTrial: true,
      },
    });
    if (priorTrialForPlan > 0) {
      return { trialDays: 0, trialLabel: null, canStartTrial: false };
    }

    if (plan.trialCondition === 'DATE_RANGE') {
      if (
        plan.trialStartDate &&
        plan.trialEndDate &&
        now >= plan.trialStartDate &&
        now <= plan.trialEndDate
      ) {
        return {
          trialDays: plan.trialDays,
          trialLabel: `Prueba gratuita de ${plan.trialDays} día${plan.trialDays === 1 ? '' : 's'} hasta el ${formatShortSpanishDate(plan.trialEndDate)}`,
          canStartTrial: true,
        };
      }
      return { trialDays: 0, trialLabel: null, canStartTrial: false };
    }

    if (plan.trialCondition === 'ALWAYS') {
      return {
        trialDays: plan.trialDays,
        trialLabel: `Prueba gratuita de ${plan.trialDays} día${plan.trialDays === 1 ? '' : 's'} ($0 USD)`,
        canStartTrial: true,
      };
    }

    return { trialDays: 0, trialLabel: null, canStartTrial: false };
  }

  /**
   * Inicia una Prueba Gratuita (`isTrial: true`, costo $0) sin pasar por pago ni revisión manual.
   */
  public async startFreeTrial(userId: string, planId: string): Promise<UserSubscriptionDto> {
    await this.syncExpiredSubscriptions(userId);

    const existingPending = await prisma.userSubscription.findFirst({
      where: { userId, status: 'PENDING' },
      select: { id: true },
    });
    if (existingPending) {
      throw new AppError(
        409,
        'Tienes un pago en revisión. Espera a que se resuelva antes de activar una prueba gratuita.',
        'PENDING_SUBSCRIPTION_EXISTS',
      );
    }

    const activeSub = await this.getActiveSubscription(userId);
    if (activeSub) {
      throw new AppError(
        409,
        `Ya tienes un plan activo vigente ("${activeSub.plan.name}"). No puedes activar una prueba gratuita mientras tu suscripción esté activa.`,
        'ACTIVE_SUBSCRIPTION_EXISTS',
      );
    }

    const plan = await prisma.subscriptionPlan.findUnique({
      where: { id: planId },
      include: PLAN_INCLUDE,
    });
    if (!plan || !plan.isActive) {
      throw new AppError(
        404,
        'El plan de suscripción seleccionado no existe o no está disponible.',
        'PLAN_NOT_AVAILABLE',
      );
    }

    const trialEval = await this.evaluateTrialDays(userId, plan, {
      hasActiveSubscription: false,
    });

    if (!trialEval.canStartTrial || trialEval.trialDays <= 0) {
      throw new AppError(
        400,
        'No calificas para el período de prueba gratuita de este plan.',
        'TRIAL_NOT_ELIGIBLE',
      );
    }

    const startsAt = new Date();
    const expiresAt = new Date(startsAt.getTime() + trialEval.trialDays * MS_PER_DAY);

    const created = await prisma.userSubscription.create({
      data: {
        userId,
        planId: plan.id,
        paymentMethodId: null,
        status: 'ACTIVE',
        isTrial: true,
        paymentReference: `PRUEBA_GRATUITA_${trialEval.trialDays}D`,
        amountPaid: 0,
        bonusDaysGranted: 0,
        startsAt,
        expiresAt,
        gatewayMetadataJson: JSON.stringify({
          mode: 'FREE_TRIAL',
          trialDays: trialEval.trialDays,
          startedAt: startsAt.toISOString(),
        }),
      },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
        user: { select: { id: true, username: true, name: true, email: true } },
      },
    });

    await this.syncUserSubscriptionStatus(userId);

    if (created.user?.email) {
      void emailService
        .sendTrialStartedEmail({
          to: created.user.email,
          userName: created.user.name,
          planName: created.plan.name,
          trialDays: trialEval.trialDays,
          startsAt,
          expiresAt,
          includedGames: created.plan.planGames.map((g) => g.name),
        })
        .catch((err: unknown) => {
          console.error('[Subscriptions] Error enviando comprobante de prueba gratuita:', err);
        });
    }

    return serializeUserSubscription(created);
  }

  /**
   * Devuelve el conjunto de `gameId` desbloqueados actualmente por la suscripción ACTIVE del usuario.
   * Ejecuta Lazy Expiration antes de consultar.
   */
  public async getUserUnlockedGameIds(userId: string): Promise<Set<string>> {
    await this.syncExpiredSubscriptions(userId);
    const now = new Date();

    const activeSubs = await prisma.userSubscription.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      include: {
        plan: {
          include: {
            planGames: {
              select: { id: true },
            },
          },
        },
      },
    });

    const unlocked = new Set<string>();
    for (const sub of activeSubs) {
      for (const game of sub.plan.planGames) {
        unlocked.add(game.id);
      }
    }
    return unlocked;
  }

  /**
   * Verifica si un usuario tiene acceso a un `gameId` específico (con Lazy Expiration automática).
   * Los usuarios con rol `ADMIN` siempre tienen acceso completo.
   */
  public async userHasGameAccess(
    user: Pick<User, 'id' | 'role'>,
    gameId: string,
  ): Promise<boolean> {
    if (user.role === 'ADMIN') {
      return true;
    }
    const unlockedIds = await this.getUserUnlockedGameIds(user.id);
    return unlockedIds.has(gameId);
  }

  /**
   * Obtiene los planes activos enriquecidos con días gratis promocionales,
   * elegibilidad de prueba gratuita (`trialDays`) y desglose de prorrateo por upgrade.
   */
  public async getStreamerPlanOffers(userId: string): Promise<StreamerPlanOffer[]> {
    const activeSub = await this.getActiveSubscription(userId);
    const now = new Date();

    const [plans, priorSubCount] = await Promise.all([
      prisma.subscriptionPlan.findMany({
        where: { isActive: true },
        include: PLAN_INCLUDE,
        orderBy: [{ price: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.userSubscription.count({
        where: {
          userId,
          status: { in: ['ACTIVE', 'EXPIRED'] },
        },
      }),
    ]);
    const hasPriorActiveOrPaidSub = priorSubCount > 0;

    const offers: StreamerPlanOffer[] = [];
    for (const plan of plans) {
      const dto = serializeSubscriptionPlan(plan);
      const [discountEval, bonusEval, trialEval] = await Promise.all([
        evaluatePlanDiscount(userId, plan, { now, hasPriorActiveOrPaidSub }),
        this.evaluateBonusDays(userId, plan, { now }),
        this.evaluateTrialDays(userId, plan, {
          hasActiveSubscription: activeSub !== null,
          now,
        }),
      ]);
      const upgradeEval = evaluatePlanUpgradeAndProration(activeSub, plan, discountEval, now);

      offers.push({
        ...dto,
        isDiscountEligible: discountEval.isDiscountEligible,
        effectiveDiscountPercent: discountEval.effectiveDiscountPercent,
        effectivePrice: discountEval.effectivePrice,
        discountLabel: discountEval.discountLabel,
        eligibleBonusDays: bonusEval.bonusDays,
        bonusLabel: bonusEval.bonusLabel,
        totalDaysWithBonus: plan.durationDays + bonusEval.bonusDays,
        eligibleTrialDays: trialEval.trialDays,
        trialLabel: trialEval.trialLabel,
        canStartTrial: trialEval.canStartTrial,
        upgradeAction: upgradeEval.upgradeAction,
        blockedReason: upgradeEval.blockedReason,
        proration: upgradeEval.proration,
        effectivePriceToPay: upgradeEval.effectivePriceToPay,
      });
    }
    return offers;
  }

  /**
   * Devuelve el resumen completo de suscripciones del usuario autenticado (con Lazy Expiration).
   */
  public async getUserSubscriptionSummary(
    user: Pick<User, 'id' | 'role'>,
  ): Promise<MySubscriptionSummary> {
    await this.syncExpiredSubscriptions(user.id);
    const now = new Date();

    const allSubs = await prisma.userSubscription.findMany({
      where: { userId: user.id },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const serialized = allSubs.map(serializeUserSubscription);
    const activeSubscriptions = serialized.filter(
      (s) => s.status === 'ACTIVE' && (!s.expiresAt || new Date(s.expiresAt) > now),
    );
    const pendingSubscription = serialized.find((s) => s.status === 'PENDING') ?? null;

    let unlockedGameIds: string[];
    if (user.role === 'ADMIN') {
      const allActiveGames = await prisma.game.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      unlockedGameIds = allActiveGames.map((g) => g.id);
    } else {
      const unlockedSet = new Set<string>();
      for (const sub of activeSubscriptions) {
        for (const game of sub.plan.planGames) {
          unlockedSet.add(game.id);
        }
      }
      unlockedGameIds = Array.from(unlockedSet);
    }

    return {
      activeSubscriptions,
      pendingSubscription,
      history: serialized,
      unlockedGameIds,
      hasPendingRequest: pendingSubscription !== null,
    };
  }

  /**
   * Activa una suscripción de forma estrictamente idempotente y bajo la regla de Plan Único:
   * - Si ya está en estado `ACTIVE`, responde inmediatamente sin modificar fechas ni reenviar factura.
   * - Usa transición atómica `PENDING -> ACTIVE` para evitar duplicados ante carreras entre webhook y retorno.
   * - Marca cualquier suscripción `ACTIVE` previa del mismo usuario como `EXPIRED` (reemplazada).
   * - Envía la Factura / Recibo de Compra al correo del usuario (cuando `sendInvoiceEmail !== false`).
   */
  public async activateSubscription(
    subscriptionId: string,
    options?: {
      externalTransactionId?: string | null;
      externalSubscriptionId?: string | null;
      gatewayMetadataJson?: string | null;
      honorExistingBonusIfDateRange?: boolean;
      sendInvoiceEmail?: boolean;
    },
  ): Promise<ActivateSubscriptionResult> {
    const existing = await prisma.userSubscription.findUnique({
      where: { id: subscriptionId },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
        user: { select: { id: true, username: true, name: true, email: true } },
      },
    });

    if (!existing) {
      throw new AppError(404, 'Suscripción no encontrada.', 'SUBSCRIPTION_NOT_FOUND');
    }

    // Idempotencia rápida: si ya estaba ACTIVE, no tocar fechas ni reenviar correo de factura
    if (existing.status === 'ACTIVE') {
      return {
        subscription: serializeUserSubscription(existing),
        alreadyActive: true,
      };
    }

    if (existing.status === 'REJECTED' || existing.status === 'EXPIRED') {
      throw new AppError(
        400,
        `No se puede activar una suscripción en estado ${existing.status}.`,
        'INVALID_SUBSCRIPTION_TRANSITION',
      );
    }

    // Evaluar elegibilidad real de días gratuitos promocionales
    const evaluation = await this.evaluateBonusDays(existing.userId, existing.plan, {
      excludeSubscriptionId: existing.id,
    });

    let bonusDaysGranted = evaluation.bonusDays;
    if (
      bonusDaysGranted === 0 &&
      options?.honorExistingBonusIfDateRange !== false &&
      existing.plan.freeDaysCondition === 'DATE_RANGE' &&
      existing.bonusDaysGranted > 0
    ) {
      bonusDaysGranted = existing.bonusDaysGranted;
    }

    const startsAt = new Date();
    const totalDays = existing.plan.durationDays + bonusDaysGranted;
    const expiresAt = new Date(startsAt.getTime() + totalDays * MS_PER_DAY);

    const existingProration = extractProrationFromMetadata(existing.gatewayMetadataJson);
    const existingAppliedDiscount = extractAppliedDiscountFromMetadata(
      existing.gatewayMetadataJson,
    );
    const mergedMetadata =
      options?.gatewayMetadataJson !== undefined
        ? mergeGatewayMetadata(existing.gatewayMetadataJson, {
            activationEvent: options.gatewayMetadataJson
              ? (() => {
                  try {
                    return JSON.parse(options.gatewayMetadataJson) as unknown;
                  } catch {
                    return options.gatewayMetadataJson;
                  }
                })()
              : null,
            ...(existingProration ? { proration: existingProration } : {}),
            ...(existingAppliedDiscount ? { appliedDiscount: existingAppliedDiscount } : {}),
          })
        : existing.gatewayMetadataJson;

    // Transición atómica PENDING -> ACTIVE para blindar idempotencia ante webhooks/capturas simultáneas
    const transitionResult = await prisma.$transaction(async (tx) => {
      const claimed = await tx.userSubscription.updateMany({
        where: {
          id: existing.id,
          status: 'PENDING',
        },
        data: {
          status: 'ACTIVE',
          bonusDaysGranted,
          startsAt,
          expiresAt,
          ...(options?.externalTransactionId !== undefined
            ? { externalTransactionId: options.externalTransactionId }
            : {}),
          ...(options?.externalSubscriptionId !== undefined
            ? { externalSubscriptionId: options.externalSubscriptionId }
            : {}),
          ...(mergedMetadata !== undefined ? { gatewayMetadataJson: mergedMetadata } : {}),
        },
      });

      if (claimed.count === 0) {
        return { claimed: false as const };
      }

      // Regla de Plan Único: expirar cualquier suscripción ACTIVE previa del mismo usuario (upgrade / reemplazo de prueba)
      await tx.userSubscription.updateMany({
        where: {
          userId: existing.userId,
          status: 'ACTIVE',
          id: { not: existing.id },
        },
        data: {
          status: 'EXPIRED',
          expiresAt: startsAt,
        },
      });

      return { claimed: true as const };
    });

    const refreshed = await prisma.userSubscription.findUnique({
      where: { id: existing.id },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
        user: { select: { id: true, username: true, name: true, email: true } },
      },
    });

    if (!refreshed) {
      throw new AppError(404, 'Suscripción no encontrada tras activación.', 'SUBSCRIPTION_NOT_FOUND');
    }

    if (!transitionResult.claimed) {
      return {
        subscription: serializeUserSubscription(refreshed),
        alreadyActive: true,
      };
    }

    await this.syncUserSubscriptionStatus(refreshed.userId);

    // Envío de Factura / Recibo de Compra al correo del usuario (solo la primera vez que pasa a ACTIVE)
    let emailDelivery: { deliveredVia: EmailDeliveryStatus } | undefined;
    if (options?.sendInvoiceEmail !== false && refreshed.user) {
      const proration = extractProrationFromMetadata(refreshed.gatewayMetadataJson);
      const appliedDiscount = extractAppliedDiscountFromMetadata(refreshed.gatewayMetadataJson);
      const effectiveDiscountPercent =
        appliedDiscount?.effectiveDiscountPercent ??
        proration?.newPlanDiscountPercent ??
        (refreshed.amountPaid < refreshed.plan.price ? refreshed.plan.discountPercent : 0);
      const planDiscountedPrice =
        appliedDiscount?.effectivePrice ??
        proration?.newPlanDiscountedPrice ??
        calculateDiscountedPrice(refreshed.plan.price, effectiveDiscountPercent);
      emailDelivery = await emailService.sendPurchaseInvoiceEmail({
        to: refreshed.user.email,
        subscriptionId: refreshed.id,
        userName: refreshed.user.name,
        username: refreshed.user.username,
        planName: refreshed.plan.name,
        planBasePrice: refreshed.plan.price,
        planDiscountPercent: effectiveDiscountPercent,
        planDiscountedPrice,
        amountPaid: refreshed.amountPaid,
        durationDays: refreshed.plan.durationDays,
        bonusDaysGranted: refreshed.bonusDaysGranted,
        paymentMethodName: refreshed.paymentMethod?.name ?? 'Activación Directa',
        transactionReference:
          refreshed.externalTransactionId ?? refreshed.paymentReference ?? null,
        startsAt: refreshed.startsAt ?? startsAt,
        expiresAt: refreshed.expiresAt ?? expiresAt,
        includedGames: refreshed.plan.planGames.map((g) => g.name),
        proration,
      });
    }

    return {
      subscription: serializeUserSubscription(refreshed),
      alreadyActive: false,
      emailDelivery,
    };
  }

  /**
   * Asigna directamente un plan en estado ACTIVE a un usuario desde el panel Administrativo.
   * Aplica estrictamente la Regla de Plan Único: bloquea si el usuario ya tiene un plan ACTIVE.
   * Envía notificación por correo al usuario con los juegos incluidos y vencimiento.
   */
  public async assignPlanManually(input: {
    userId: string;
    planId: string;
    grantBonusDays: boolean;
    paymentReference?: string | null;
  }): Promise<{
    subscription: UserSubscriptionDto;
    emailDelivery: { deliveredVia: EmailDeliveryStatus };
  }> {
    await this.syncExpiredSubscriptions(input.userId);

    const [user, plan, existingActive] = await Promise.all([
      prisma.user.findUnique({ where: { id: input.userId } }),
      prisma.subscriptionPlan.findUnique({
        where: { id: input.planId },
        include: PLAN_INCLUDE,
      }),
      this.getActiveSubscription(input.userId),
    ]);

    if (!user) {
      throw new AppError(404, 'Usuario no encontrado.', 'USER_NOT_FOUND');
    }
    if (!plan) {
      throw new AppError(404, 'Plan de suscripción no encontrado.', 'PLAN_NOT_FOUND');
    }

    if (existingActive) {
      throw new AppError(
        409,
        `El usuario @${user.username} ya tiene un plan activo vigente ("${existingActive.plan.name}"). Debes quitar o cancelar su plan actual antes de asignarle uno nuevo.`,
        'USER_ALREADY_HAS_ACTIVE_PLAN',
      );
    }

    let bonusDaysGranted = 0;
    if (input.grantBonusDays) {
      const evaluation = await this.evaluateBonusDays(user.id, plan);
      bonusDaysGranted = evaluation.bonusDays;
    }

    const startsAt = new Date();
    const totalDays = plan.durationDays + bonusDaysGranted;
    const expiresAt = new Date(startsAt.getTime() + totalDays * MS_PER_DAY);
    const discountEval = await evaluatePlanDiscount(user.id, plan, { now: startsAt });
    const amountPaid = discountEval.effectivePrice;
    const note = input.paymentReference?.trim() || 'Asignación manual por Administrador';

    const created = await prisma.userSubscription.create({
      data: {
        userId: user.id,
        planId: plan.id,
        paymentMethodId: null,
        status: 'ACTIVE',
        isTrial: false,
        paymentReference: note,
        amountPaid,
        bonusDaysGranted,
        startsAt,
        expiresAt,
      },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
        user: { select: { id: true, username: true, name: true, email: true } },
      },
    });

    await this.syncUserSubscriptionStatus(user.id);

    const emailDelivery = await emailService.sendManualPlanAssignedEmail({
      to: user.email,
      userName: user.name,
      username: user.username,
      planName: plan.name,
      durationDays: plan.durationDays,
      bonusDaysGranted,
      startsAt,
      expiresAt,
      includedGames: plan.planGames.map((g) => g.name),
      note,
    });

    return {
      subscription: serializeUserSubscription(created),
      emailDelivery,
    };
  }

  /**
   * Cancela / quita una suscripción ACTIVE actual (desde el panel Administrativo),
   * marcándola inmediatamente como EXPIRED y actualizando el estado del usuario.
   */
  public async cancelActiveSubscription(subscriptionId: string): Promise<UserSubscriptionDto> {
    const existing = await prisma.userSubscription.findUnique({
      where: { id: subscriptionId },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
        user: { select: { id: true, username: true, name: true, email: true } },
      },
    });

    if (!existing) {
      throw new AppError(404, 'Suscripción no encontrada.', 'SUBSCRIPTION_NOT_FOUND');
    }

    if (existing.status !== 'ACTIVE') {
      throw new AppError(
        400,
        'Solo se pueden cancelar suscripciones que se encuentren actualmente activas.',
        'SUBSCRIPTION_NOT_ACTIVE',
      );
    }

    const now = new Date();
    const updated = await prisma.userSubscription.update({
      where: { id: existing.id },
      data: {
        status: 'EXPIRED',
        expiresAt: now,
        gatewayMetadataJson: mergeGatewayMetadata(existing.gatewayMetadataJson, {
          cancelledByAdminAt: now.toISOString(),
        }),
      },
      include: {
        plan: { include: PLAN_INCLUDE },
        paymentMethod: true,
        user: { select: { id: true, username: true, name: true, email: true } },
      },
    });

    await this.syncUserSubscriptionStatus(updated.userId);
    return serializeUserSubscription(updated);
  }
}

export const subscriptionService = new SubscriptionService();
