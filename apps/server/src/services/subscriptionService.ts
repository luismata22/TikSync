import type {
  Game,
  PaymentMethod,
  SubscriptionPlan,
  User,
  UserSubscription,
} from '@prisma/client';
import {
  calculateDiscountedPrice,
  type MySubscriptionSummary,
  type PaymentMethodDto,
  type PlanGameSummary,
  type StreamerPlanOffer,
  type SubscriptionPlanDto,
  type SubscriptionStatus,
  type UserSubscriptionDto,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { AppError } from '../utils/errors.js';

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

function formatShortSpanishDate(date: Date): string {
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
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
    finalPrice: calculateDiscountedPrice(plan.price, plan.discountPercent),
    durationDays: plan.durationDays,
    freeDays: plan.freeDays,
    freeDaysCondition: plan.freeDaysCondition,
    freeDaysStartDate: plan.freeDaysStartDate ? plan.freeDaysStartDate.toISOString() : null,
    freeDaysEndDate: plan.freeDaysEndDate ? plan.freeDaysEndDate.toISOString() : null,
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
 * Servicio central de Suscripciones, Días Gratuitos Promocionales y Acceso a Juegos.
 */
class SubscriptionService {
  /**
   * Marca como EXPIRED cualquier suscripción ACTIVE cuya fecha `expiresAt` ya venció
   * y sincroniza `User.subscriptionStatus` cuando corresponde.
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
   * Sincroniza la columna informativa `User.subscriptionStatus` con las suscripciones activas reales.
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
   * Evalúa automáticamente si el usuario califica para recibir `plan.freeDays`
   * según la condición configurada (`NONE`, `FIRST_PURCHASE`, `DATE_RANGE`, `ALWAYS`).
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
      const priorCount = await prisma.userSubscription.count({
        where: {
          userId,
          status: { in: ['ACTIVE', 'EXPIRED'] },
          ...(options?.excludeSubscriptionId
            ? { id: { not: options.excludeSubscriptionId } }
            : {}),
        },
      });

      if (priorCount === 0) {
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
   * Devuelve el conjunto de `gameId` desbloqueados actualmente por las suscripciones ACTIVE del usuario.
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
   * Verifica si un usuario tiene acceso a un `gameId` específico.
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
   * Obtiene los planes activos enriquecidos con el cálculo de días gratuitos aplicables para el usuario.
   */
  public async getStreamerPlanOffers(userId: string): Promise<StreamerPlanOffer[]> {
    await this.syncExpiredSubscriptions(userId);

    const plans = await prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      include: PLAN_INCLUDE,
      orderBy: [{ price: 'asc' }, { createdAt: 'asc' }],
    });

    const offers: StreamerPlanOffer[] = [];
    for (const plan of plans) {
      const dto = serializeSubscriptionPlan(plan);
      const evaluation = await this.evaluateBonusDays(userId, plan);
      offers.push({
        ...dto,
        eligibleBonusDays: evaluation.bonusDays,
        bonusLabel: evaluation.bonusLabel,
        totalDaysWithBonus: plan.durationDays + evaluation.bonusDays,
      });
    }
    return offers;
  }

  /**
   * Devuelve el resumen completo de suscripciones del usuario autenticado.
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
   * Activa una suscripción (por aprobación manual del Admin, plan gratuito o webhook automático),
   * calculando `startsAt` y `expiresAt = startsAt + durationDays + bonusDaysGranted`.
   */
  public async activateSubscription(
    subscriptionId: string,
    options?: {
      externalTransactionId?: string | null;
      externalSubscriptionId?: string | null;
      gatewayMetadataJson?: string | null;
      honorExistingBonusIfDateRange?: boolean;
    },
  ): Promise<UserSubscriptionDto> {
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

    if (existing.status === 'ACTIVE') {
      return serializeUserSubscription(existing);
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

    // Si era promoción DATE_RANGE y el usuario solicitó dentro del rango antes de la aprobación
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

    const updated = await prisma.userSubscription.update({
      where: { id: existing.id },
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
        ...(options?.gatewayMetadataJson !== undefined
          ? { gatewayMetadataJson: options.gatewayMetadataJson }
          : {}),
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

  /**
   * Asigna directamente un plan en estado ACTIVE a un usuario desde el panel Administrativo.
   */
  public async assignPlanManually(input: {
    userId: string;
    planId: string;
    grantBonusDays: boolean;
    paymentReference?: string | null;
  }): Promise<UserSubscriptionDto> {
    const [user, plan] = await Promise.all([
      prisma.user.findUnique({ where: { id: input.userId } }),
      prisma.subscriptionPlan.findUnique({
        where: { id: input.planId },
        include: PLAN_INCLUDE,
      }),
    ]);

    if (!user) {
      throw new AppError(404, 'Usuario no encontrado.', 'USER_NOT_FOUND');
    }
    if (!plan) {
      throw new AppError(404, 'Plan de suscripción no encontrado.', 'PLAN_NOT_FOUND');
    }

    let bonusDaysGranted = 0;
    if (input.grantBonusDays) {
      const evaluation = await this.evaluateBonusDays(user.id, plan);
      bonusDaysGranted = evaluation.bonusDays;
    }

    const startsAt = new Date();
    const totalDays = plan.durationDays + bonusDaysGranted;
    const expiresAt = new Date(startsAt.getTime() + totalDays * MS_PER_DAY);
    const amountPaid = calculateDiscountedPrice(plan.price, plan.discountPercent);

    const created = await prisma.userSubscription.create({
      data: {
        userId: user.id,
        planId: plan.id,
        paymentMethodId: null,
        status: 'ACTIVE',
        paymentReference: input.paymentReference?.trim() || 'Asignación manual por Administrador',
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
    return serializeUserSubscription(created);
  }
}

export const subscriptionService = new SubscriptionService();
