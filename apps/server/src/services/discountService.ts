import type { SubscriptionPlan } from '@prisma/client';
import { calculateDiscountedPrice } from '@tiksync/shared';
import { prisma } from '../db/prisma.js';

export type PlanDiscountFields = Pick<
  SubscriptionPlan,
  'price' | 'discountPercent' | 'discountCondition' | 'discountStartDate' | 'discountEndDate'
>;

export interface PlanDiscountEvaluation {
  isDiscountEligible: boolean;
  effectiveDiscountPercent: number;
  effectivePrice: number;
  discountLabel: string | null;
}

function roundCurrency(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Helper centralizado para evaluar si el usuario autenticado cumple la condición de descuento
 * del plan (`ALWAYS` | `FIRST_TIME_USER` | `DATE_RANGE`) y devolver el precio efectivo (`effectivePrice`).
 *
 * - `ALWAYS`: aplica a todos los usuarios.
 * - `FIRST_TIME_USER`: aplica únicamente a usuarios que nunca hayan tenido una suscripción pagada o activa previamente
 *   (excluye estados `PENDING` y `REJECTED`).
 * - `DATE_RANGE`: aplica únicamente dentro del rango `[discountStartDate, discountEndDate]`.
 */
export async function evaluatePlanDiscount(
  userId: string,
  plan: PlanDiscountFields,
  options?: {
    now?: Date;
    excludeSubscriptionId?: string;
    hasPriorActiveOrPaidSub?: boolean;
  },
): Promise<PlanDiscountEvaluation> {
  const basePrice = roundCurrency(plan.price);
  const safePercent = Math.min(100, Math.max(0, Math.round(plan.discountPercent)));

  if (safePercent <= 0) {
    return {
      isDiscountEligible: false,
      effectiveDiscountPercent: 0,
      effectivePrice: basePrice,
      discountLabel: null,
    };
  }

  const now = options?.now ?? new Date();
  const discountedPrice = calculateDiscountedPrice(basePrice, safePercent);

  if (plan.discountCondition === 'ALWAYS') {
    return {
      isDiscountEligible: true,
      effectiveDiscountPercent: safePercent,
      effectivePrice: discountedPrice,
      discountLabel: null,
    };
  }

  if (plan.discountCondition === 'FIRST_TIME_USER') {
    let hasPrior = options?.hasPriorActiveOrPaidSub;
    if (hasPrior === undefined) {
      const priorCount = await prisma.userSubscription.count({
        where: {
          userId,
          status: { in: ['ACTIVE', 'EXPIRED'] },
          ...(options?.excludeSubscriptionId
            ? { id: { not: options.excludeSubscriptionId } }
            : {}),
        },
      });
      hasPrior = priorCount > 0;
    }

    if (!hasPrior) {
      return {
        isDiscountEligible: true,
        effectiveDiscountPercent: safePercent,
        effectivePrice: discountedPrice,
        discountLabel: 'Descuento 1ra compra',
      };
    }

    return {
      isDiscountEligible: false,
      effectiveDiscountPercent: 0,
      effectivePrice: basePrice,
      discountLabel: null,
    };
  }

  if (plan.discountCondition === 'DATE_RANGE') {
    if (
      plan.discountStartDate &&
      plan.discountEndDate &&
      now >= plan.discountStartDate &&
      now <= plan.discountEndDate
    ) {
      return {
        isDiscountEligible: true,
        effectiveDiscountPercent: safePercent,
        effectivePrice: discountedPrice,
        discountLabel: 'Oferta por tiempo limitado',
      };
    }

    return {
      isDiscountEligible: false,
      effectiveDiscountPercent: 0,
      effectivePrice: basePrice,
      discountLabel: null,
    };
  }

  return {
    isDiscountEligible: false,
    effectiveDiscountPercent: 0,
    effectivePrice: basePrice,
    discountLabel: null,
  };
}
