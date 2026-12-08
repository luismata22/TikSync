import { z } from 'zod';
import {
  DiscountConditionSchema,
  FreeDaysConditionSchema,
  PaymentProviderTypeSchema,
  PlanUpgradeActionSchema,
  TrialConditionSchema,
  UserSubscriptionStatusSchema,
} from './enums.js';

/**
 * Calcula el precio final aplicando un porcentaje de descuento (redondeado a 2 decimales).
 */
export function calculateDiscountedPrice(price: number, discountPercent: number): number {
  const safePrice = Number.isFinite(price) && price > 0 ? price : 0;
  const safeDiscount = Math.min(100, Math.max(0, Math.round(discountPercent)));
  const finalPrice = safePrice * (1 - safeDiscount / 100);
  return Math.max(0, Math.round(finalPrice * 100) / 100);
}

// ============================================================================
// Planes de Suscripción (SubscriptionPlan)
// ============================================================================

export const PlanGameSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  isBeta: z.boolean(),
  imageUrl: z.string().nullable(),
  isActive: z.boolean(),
});
export type PlanGameSummary = z.infer<typeof PlanGameSummarySchema>;

export const GamePlanBadgeSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  price: z.number(),
  discountPercent: z.number().int(),
  discountCondition: DiscountConditionSchema,
  discountStartDate: z.string().datetime().nullable(),
  discountEndDate: z.string().datetime().nullable(),
  finalPrice: z.number(),
});
export type GamePlanBadge = z.infer<typeof GamePlanBadgeSchema>;

const OptionalIsoDateSchema = z
  .string()
  .trim()
  .refine((val) => val === '' || !Number.isNaN(Date.parse(val)), {
    message: 'Fecha/hora promocional inválida',
  })
  .transform((val) => (val === '' ? null : new Date(val).toISOString()))
  .nullable()
  .optional();

const SubscriptionPlanBaseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'El nombre del plan debe tener al menos 2 caracteres')
    .max(80, 'El nombre del plan no puede superar 80 caracteres'),
  description: z.string().trim().max(500).nullable().optional(),
  price: z.coerce
    .number()
    .min(0, 'El precio no puede ser negativo')
    .max(100_000, 'El precio es demasiado elevado'),
  discountPercent: z.coerce
    .number()
    .int('El descuento debe ser un número entero')
    .min(0, 'El descuento mínimo es 0%')
    .max(100, 'El descuento máximo es 100%')
    .default(0),
  discountCondition: DiscountConditionSchema.default('ALWAYS'),
  discountStartDate: OptionalIsoDateSchema,
  discountEndDate: OptionalIsoDateSchema,
  durationDays: z.coerce
    .number()
    .int('La duración debe ser un entero positivo')
    .min(1, 'La duración mínima es 1 día')
    .max(3650, 'La duración máxima es 3650 días')
    .default(30),
  freeDays: z.coerce
    .number()
    .int('Los días gratuitos deben ser un número entero')
    .min(0, 'Los días gratuitos no pueden ser negativos')
    .max(365, 'Máximo 365 días gratuitos promocionales')
    .default(0),
  freeDaysCondition: FreeDaysConditionSchema.default('NONE'),
  freeDaysStartDate: OptionalIsoDateSchema,
  freeDaysEndDate: OptionalIsoDateSchema,
  trialDays: z.coerce
    .number()
    .int('Los días de prueba deben ser un número entero')
    .min(0, 'Los días de prueba no pueden ser negativos')
    .max(365, 'Máximo 365 días de prueba')
    .default(0),
  trialCondition: TrialConditionSchema.default('NONE'),
  trialStartDate: OptionalIsoDateSchema,
  trialEndDate: OptionalIsoDateSchema,
  isActive: z.boolean().default(true),
  externalPayPalPlanId: z
    .string()
    .trim()
    .max(120)
    .transform((v) => (v.length > 0 ? v : null))
    .nullable()
    .optional(),
  gameIds: z.array(z.string().uuid()).default([]),
});

export const CreateSubscriptionPlanSchema = SubscriptionPlanBaseSchema.superRefine((data, ctx) => {
  if (data.discountPercent > 0 && data.discountCondition === 'DATE_RANGE') {
    if (!data.discountStartDate || !data.discountEndDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Debes indicar fecha de inicio y fin para el descuento por rango de fechas.',
        path: ['discountStartDate'],
      });
    } else if (Date.parse(data.discountEndDate) <= Date.parse(data.discountStartDate)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'La fecha de fin del descuento debe ser posterior a la fecha de inicio.',
        path: ['discountEndDate'],
      });
    }
  }

  if (data.freeDays > 0 && data.freeDaysCondition === 'DATE_RANGE') {
    if (!data.freeDaysStartDate || !data.freeDaysEndDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Debes indicar fecha de inicio y fin para la promoción por rango de fechas.',
        path: ['freeDaysStartDate'],
      });
    } else if (Date.parse(data.freeDaysEndDate) <= Date.parse(data.freeDaysStartDate)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'La fecha de fin debe ser posterior a la fecha de inicio.',
        path: ['freeDaysEndDate'],
      });
    }
  }

  if (data.trialDays > 0 && data.trialCondition === 'DATE_RANGE') {
    if (!data.trialStartDate || !data.trialEndDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Debes indicar fecha de inicio y fin para el período de prueba por rango de fechas.',
        path: ['trialStartDate'],
      });
    } else if (Date.parse(data.trialEndDate) <= Date.parse(data.trialStartDate)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'La fecha de fin de prueba debe ser posterior a la fecha de inicio.',
        path: ['trialEndDate'],
      });
    }
  }
});
export type CreateSubscriptionPlanInput = z.infer<typeof CreateSubscriptionPlanSchema>;

export const UpdateSubscriptionPlanSchema = SubscriptionPlanBaseSchema.partial().superRefine(
  (data, ctx) => {
    if (
      data.discountCondition === 'DATE_RANGE' &&
      data.discountStartDate &&
      data.discountEndDate &&
      Date.parse(data.discountEndDate) <= Date.parse(data.discountStartDate)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'La fecha de fin del descuento debe ser posterior a la fecha de inicio.',
        path: ['discountEndDate'],
      });
    }

    if (
      data.freeDaysCondition === 'DATE_RANGE' &&
      data.freeDaysStartDate &&
      data.freeDaysEndDate &&
      Date.parse(data.freeDaysEndDate) <= Date.parse(data.freeDaysStartDate)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'La fecha de fin debe ser posterior a la fecha de inicio.',
        path: ['freeDaysEndDate'],
      });
    }

    if (
      data.trialCondition === 'DATE_RANGE' &&
      data.trialStartDate &&
      data.trialEndDate &&
      Date.parse(data.trialEndDate) <= Date.parse(data.trialStartDate)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'La fecha de fin de prueba debe ser posterior a la fecha de inicio.',
        path: ['trialEndDate'],
      });
    }
  },
);
export type UpdateSubscriptionPlanInput = z.infer<typeof UpdateSubscriptionPlanSchema>;

export const SubscriptionPlanDtoSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  price: z.number(),
  discountPercent: z.number().int(),
  discountCondition: DiscountConditionSchema,
  discountStartDate: z.string().datetime().nullable(),
  discountEndDate: z.string().datetime().nullable(),
  finalPrice: z.number(),
  durationDays: z.number().int(),
  freeDays: z.number().int(),
  freeDaysCondition: FreeDaysConditionSchema,
  freeDaysStartDate: z.string().datetime().nullable(),
  freeDaysEndDate: z.string().datetime().nullable(),
  trialDays: z.number().int(),
  trialCondition: TrialConditionSchema,
  trialStartDate: z.string().datetime().nullable(),
  trialEndDate: z.string().datetime().nullable(),
  isActive: z.boolean(),
  externalPayPalPlanId: z.string().nullable(),
  planGames: z.array(PlanGameSummarySchema),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type SubscriptionPlanDto = z.infer<typeof SubscriptionPlanDtoSchema>;

export const ProrationBreakdownSchema = z.object({
  replacedSubscriptionId: z.string().uuid(),
  currentPlanName: z.string(),
  currentAmountPaid: z.number(),
  currentTotalDays: z.number().int().positive(),
  dailyRate: z.number().nonnegative(),
  remainingDays: z.number().int().nonnegative(),
  creditAmount: z.number().nonnegative(),
  newPlanBasePrice: z.number().nonnegative(),
  newPlanDiscountPercent: z.number().int().min(0).max(100),
  newPlanDiscountedPrice: z.number().nonnegative(),
  finalAmountToPay: z.number().nonnegative(),
});
export type ProrationBreakdown = z.infer<typeof ProrationBreakdownSchema>;

export const StreamerPlanOfferSchema = SubscriptionPlanDtoSchema.extend({
  isDiscountEligible: z.boolean(),
  effectiveDiscountPercent: z.number().int().min(0).max(100),
  effectivePrice: z.number().nonnegative(),
  discountLabel: z.string().nullable(),
  eligibleBonusDays: z.number().int().nonnegative(),
  bonusLabel: z.string().nullable(),
  totalDaysWithBonus: z.number().int().positive(),
  eligibleTrialDays: z.number().int().nonnegative(),
  trialLabel: z.string().nullable(),
  canStartTrial: z.boolean(),
  upgradeAction: PlanUpgradeActionSchema,
  blockedReason: z.string().nullable(),
  proration: ProrationBreakdownSchema.nullable(),
  effectivePriceToPay: z.number().nonnegative(),
});
export type StreamerPlanOffer = z.infer<typeof StreamerPlanOfferSchema>;

// ============================================================================
// Formas de Pago (PaymentMethod)
// ============================================================================

export const PaymentMethodDtoSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  providerType: PaymentProviderTypeSchema,
  details: z.string(),
  iconType: z.string(),
  isActive: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type PaymentMethodDto = z.infer<typeof PaymentMethodDtoSchema>;

export const CreatePaymentMethodSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'El nombre de la forma de pago debe tener al menos 2 caracteres')
    .max(80),
  providerType: PaymentProviderTypeSchema.default('MANUAL'),
  details: z
    .string()
    .trim()
    .min(4, 'Ingresa las instrucciones o datos de cuenta para el pago')
    .max(2000),
  iconType: z.string().trim().min(1).max(40).default('wallet'),
  isActive: z.boolean().default(true),
});
export type CreatePaymentMethodInput = z.infer<typeof CreatePaymentMethodSchema>;

export const UpdatePaymentMethodSchema = CreatePaymentMethodSchema.partial();
export type UpdatePaymentMethodInput = z.infer<typeof UpdatePaymentMethodSchema>;

// ============================================================================
// Suscripciones de Usuario (UserSubscription)
// ============================================================================

export const CreateSubscriptionRequestSchema = z.object({
  planId: z.string().uuid('Debes seleccionar un plan válido'),
  paymentMethodId: z.string().uuid('Forma de pago inválida').nullable().optional(),
  paymentReference: z
    .string()
    .trim()
    .max(200, 'La referencia de pago no puede superar 200 caracteres')
    .nullable()
    .optional(),
});
export type CreateSubscriptionRequestInput = z.infer<typeof CreateSubscriptionRequestSchema>;

export const StartTrialRequestSchema = z.object({
  planId: z.string().uuid('Debes seleccionar un plan válido para iniciar la prueba gratuita'),
});
export type StartTrialRequestInput = z.infer<typeof StartTrialRequestSchema>;

export const CapturePayPalOrderSchema = z.object({
  orderId: z.string().trim().min(3, 'Order ID de PayPal inválido'),
  subscriptionId: z.string().uuid().optional(),
});
export type CapturePayPalOrderInput = z.infer<typeof CapturePayPalOrderSchema>;

export const VerifyBinanceOrderSchema = z.object({
  subscriptionId: z.string().uuid('ID de suscripción inválido'),
});
export type VerifyBinanceOrderInput = z.infer<typeof VerifyBinanceOrderSchema>;

export const AdminAssignSubscriptionSchema = z.object({
  userId: z.string().uuid('Usuario inválido'),
  planId: z.string().uuid('Plan inválido'),
  grantBonusDays: z.boolean().default(true),
  paymentReference: z.string().trim().max(200).nullable().optional(),
});
export type AdminAssignSubscriptionInput = z.infer<typeof AdminAssignSubscriptionSchema>;

export const RejectSubscriptionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Debes indicar el motivo del rechazo (mínimo 3 caracteres)')
    .max(1000, 'El motivo del rechazo no puede superar 1000 caracteres'),
});
export type RejectSubscriptionInput = z.infer<typeof RejectSubscriptionSchema>;

export const UserSubscriptionDtoSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  planId: z.string().uuid(),
  paymentMethodId: z.string().uuid().nullable(),
  status: UserSubscriptionStatusSchema,
  paymentReference: z.string().nullable(),
  rejectionReason: z.string().nullable(),
  externalTransactionId: z.string().nullable(),
  externalSubscriptionId: z.string().nullable(),
  gatewayMetadataJson: z.string().nullable(),
  amountPaid: z.number(),
  bonusDaysGranted: z.number().int(),
  isTrial: z.boolean(),
  startsAt: z.string().datetime().nullable(),
  expiresAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  plan: SubscriptionPlanDtoSchema,
  paymentMethod: PaymentMethodDtoSchema.nullable(),
  user: z
    .object({
      id: z.string().uuid(),
      username: z.string(),
      name: z.string(),
      email: z.string().email(),
    })
    .optional(),
});
export type UserSubscriptionDto = z.infer<typeof UserSubscriptionDtoSchema>;

export const MySubscriptionSummarySchema = z.object({
  activeSubscriptions: z.array(UserSubscriptionDtoSchema),
  pendingSubscription: UserSubscriptionDtoSchema.nullable(),
  history: z.array(UserSubscriptionDtoSchema),
  unlockedGameIds: z.array(z.string().uuid()),
  hasPendingRequest: z.boolean(),
});
export type MySubscriptionSummary = z.infer<typeof MySubscriptionSummarySchema>;
