import type { SubscriptionPlan, UserSubscription } from '@prisma/client';
import {
  calculateDiscountedPrice,
  type PlanUpgradeAction,
  type ProrationBreakdown,
} from '@tiksync/shared';
import type { PlanDiscountEvaluation } from './discountService.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type ActiveSubscriptionForProration = Pick<
  UserSubscription,
  'id' | 'planId' | 'amountPaid' | 'bonusDaysGranted' | 'isTrial' | 'startsAt' | 'expiresAt'
> & {
  plan: Pick<SubscriptionPlan, 'id' | 'name' | 'price' | 'discountPercent' | 'durationDays'>;
};

export type TargetPlanForProration = Pick<
  SubscriptionPlan,
  'id' | 'name' | 'price' | 'discountPercent' | 'durationDays'
>;

export interface PlanUpgradeEvaluation {
  upgradeAction: PlanUpgradeAction;
  canPurchase: boolean;
  blockedReason: string | null;
  proration: ProrationBreakdown | null;
  effectivePriceToPay: number;
}

function roundCurrency(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 100) / 100;
}

function roundRate(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 10_000) / 10_000;
}

function formatDateEs(date: Date | null): string {
  if (!date) return '';
  return date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Determina si `targetPlan` es estrictamente superior a `currentPlan`
 * (mayor precio base/final o mayor duración en días).
 */
export function isSuperiorPlan(
  currentPlan: Pick<SubscriptionPlan, 'id' | 'price' | 'discountPercent' | 'durationDays'>,
  targetPlan: Pick<SubscriptionPlan, 'id' | 'price' | 'discountPercent' | 'durationDays'>,
  targetEffectivePrice?: number,
): boolean {
  if (targetPlan.id === currentPlan.id) {
    return false;
  }

  const currentFinalPrice = calculateDiscountedPrice(currentPlan.price, currentPlan.discountPercent);
  const targetFinalPrice =
    targetEffectivePrice ?? calculateDiscountedPrice(targetPlan.price, targetPlan.discountPercent);

  return (
    targetFinalPrice > currentFinalPrice ||
    targetPlan.price > currentPlan.price ||
    targetPlan.durationDays > currentPlan.durationDays
  );
}

/**
 * Evalúa la regla de Plan Único (sin solapamiento) y calcula el prorrateo por upgrade:
 * - valorDiarioActual = amountPaid / diasTotalesPlanActual
 * - diasRestantes = Math.max(0, Math.ceil((expiresAt - now) / (1000 * 60 * 60 * 24)))
 * - saldoFavor = valorDiarioActual * diasRestantes (topado a amountPaid)
 * - montoFinal = Math.max(0, precioEfectivoNuevoPlan - saldoFavor)
 */
export function evaluatePlanUpgradeAndProration(
  activeSub: ActiveSubscriptionForProration | null,
  targetPlan: TargetPlanForProration,
  discountEval: PlanDiscountEvaluation,
  now: Date = new Date(),
): PlanUpgradeEvaluation {
  const newPlanDiscountedPrice = discountEval.effectivePrice;

  // Caso 1: El usuario no tiene ninguna suscripción activa
  if (!activeSub) {
    return {
      upgradeAction: 'NEW',
      canPurchase: true,
      blockedReason: null,
      proration: null,
      effectivePriceToPay: newPlanDiscountedPrice,
    };
  }

  // Caso 2: El usuario está en período de prueba gratuita (isTrial === true)
  // Puede convertir/comprar cualquier plan sin saldo a favor (la prueba cuesta $0).
  if (activeSub.isTrial) {
    return {
      upgradeAction: 'TRIAL_CONVERT',
      canPurchase: true,
      blockedReason: null,
      proration: null,
      effectivePriceToPay: newPlanDiscountedPrice,
    };
  }

  // Caso 3: El usuario ya tiene este mismo plan activo pagado
  if (activeSub.plan.id === targetPlan.id) {
    const expiryLabel = activeSub.expiresAt
      ? ` vigente hasta el ${formatDateEs(activeSub.expiresAt)}`
      : '';
    return {
      upgradeAction: 'CURRENT',
      canPurchase: false,
      blockedReason: `Ya cuentas con el plan "${activeSub.plan.name}" activo${expiryLabel}.`,
      proration: null,
      effectivePriceToPay: newPlanDiscountedPrice,
    };
  }

  // Caso 4: El plan destino NO es superior (igual o inferior en precio y duración)
  if (!isSuperiorPlan(activeSub.plan, targetPlan, newPlanDiscountedPrice)) {
    const expiryLabel = activeSub.expiresAt
      ? ` hasta el ${formatDateEs(activeSub.expiresAt)}`
      : '';
    return {
      upgradeAction: 'LOWER_OR_EQUAL_BLOCKED',
      canPurchase: false,
      blockedReason: `Ya cuentas con un plan activo vigente ("${activeSub.plan.name}"${expiryLabel}). Solo puedes cambiar a un plan superior mientras tu suscripción siga activa.`,
      proration: null,
      effectivePriceToPay: newPlanDiscountedPrice,
    };
  }

  // Caso 5: Upgrade a un plan superior con cálculo de prorrateo
  const currentTotalDays = Math.max(1, activeSub.plan.durationDays + activeSub.bonusDaysGranted);
  const currentAmountPaid = Math.max(0, activeSub.amountPaid);
  const rawDailyRate = currentAmountPaid / currentTotalDays;

  const remainingMs = activeSub.expiresAt ? activeSub.expiresAt.getTime() - now.getTime() : 0;
  const remainingDays = Math.max(0, Math.ceil(remainingMs / MS_PER_DAY));
  const creditAmount = roundCurrency(Math.min(currentAmountPaid, rawDailyRate * remainingDays));
  const finalAmountToPay = roundCurrency(Math.max(0, newPlanDiscountedPrice - creditAmount));

  const proration: ProrationBreakdown = {
    replacedSubscriptionId: activeSub.id,
    currentPlanName: activeSub.plan.name,
    currentAmountPaid,
    currentTotalDays,
    dailyRate: roundRate(rawDailyRate),
    remainingDays,
    creditAmount,
    newPlanBasePrice: targetPlan.price,
    newPlanDiscountPercent: discountEval.effectiveDiscountPercent,
    newPlanDiscountedPrice,
    finalAmountToPay,
  };

  return {
    upgradeAction: 'UPGRADE',
    canPurchase: true,
    blockedReason: null,
    proration,
    effectivePriceToPay: finalAmountToPay,
  };
}
