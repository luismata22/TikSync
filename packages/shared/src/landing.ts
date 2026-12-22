import { z } from 'zod';
import {
  AnnouncementCategorySchema,
  FreeDaysConditionSchema,
  GamePlatformSchema,
  LandingSectionTypeSchema,
  TrialConditionSchema,
  type LandingSectionType,
} from './enums.js';

export const LandingSlideSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  imageUrl: z.string().max(2048).default(''),
  alt: z.string().max(250).default(''),
  badge: z.string().max(80).optional(),
  title: z.string().max(160).optional(),
  description: z.string().max(400).optional(),
  ctaText: z.string().max(80).optional(),
  ctaHref: z.string().max(300).optional(),
  accent: z.string().max(40).optional(),
});
export type LandingSlide = z.infer<typeof LandingSlideSchema>;

export const LandingFaqItemSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  question: z.string().min(1).max(300),
  answer: z.string().min(1).max(2000),
});
export type LandingFaqItem = z.infer<typeof LandingFaqItemSchema>;

export const LandingStepItemSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  stepNumber: z.string().max(12).optional(),
  icon: z.string().max(40).optional(),
  title: z.string().min(1).max(160),
  description: z.string().min(1).max(500),
});
export type LandingStepItem = z.infer<typeof LandingStepItemSchema>;

export const LandingFeatureItemSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  icon: z.string().max(40).optional(),
  badge: z.string().max(60).optional(),
  title: z.string().min(1).max(160),
  description: z.string().min(1).max(500),
});
export type LandingFeatureItem = z.infer<typeof LandingFeatureItemSchema>;

export const LandingCompatibilityItemSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  icon: z.string().max(40).optional(),
  name: z.string().min(1).max(100),
  subtitle: z.string().max(120).optional(),
});
export type LandingCompatibilityItem = z.infer<typeof LandingCompatibilityItemSchema>;

export const LandingStatLabelsSchema = z.object({
  users: z.string().max(80).optional(),
  events: z.string().max(80).optional(),
  games: z.string().max(80).optional(),
  gifts: z.string().max(80).optional(),
});
export type LandingStatLabels = z.infer<typeof LandingStatLabelsSchema>;

export const LandingLocalizedContentSchema = z
  .object({
    badge: z.string().max(120).optional(),
    title: z.string().max(240).optional(),
    highlight: z.string().max(160).optional(),
    subtitle: z.string().max(600).optional(),
    description: z.string().max(2000).optional(),
    primaryCtaText: z.string().max(80).optional(),
    primaryCtaHref: z.string().max(300).optional(),
    secondaryCtaText: z.string().max(80).optional(),
    secondaryCtaHref: z.string().max(300).optional(),
    quickAccessTitle: z.string().max(140).optional(),
    quickAccessSubtitle: z.string().max(300).optional(),
    imageUrl: z.string().max(2048).optional(),
    imageAlt: z.string().max(250).optional(),
    slides: z.array(LandingSlideSchema).optional(),
    faqs: z.array(LandingFaqItemSchema).optional(),
    steps: z.array(LandingStepItemSchema).optional(),
    features: z.array(LandingFeatureItemSchema).optional(),
    platforms: z.array(LandingCompatibilityItemSchema).optional(),
    statLabels: LandingStatLabelsSchema.optional(),
  })
  .passthrough();
export type LandingLocalizedContent = z.infer<typeof LandingLocalizedContentSchema>;

export const LandingSectionConfigSchema = z
  .object({
    es: LandingLocalizedContentSchema.optional(),
    en: LandingLocalizedContentSchema.optional(),
    autoplayMs: z.number().int().min(2000).max(20000).optional(),
  })
  .passthrough();
export type LandingSectionConfig = z.infer<typeof LandingSectionConfigSchema>;

export interface LandingSectionDto {
  id: string;
  key: string;
  type: LandingSectionType;
  order: number;
  isVisible: boolean;
  config: LandingSectionConfig;
  createdAt: string;
  updatedAt: string;
}

export const CreateLandingSectionSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'El identificador debe usar minúsculas, números y guiones.')
    .optional(),
  type: LandingSectionTypeSchema,
  isVisible: z.boolean().optional().default(true),
  config: LandingSectionConfigSchema.optional().default({}),
});
export type CreateLandingSectionInput = z.infer<typeof CreateLandingSectionSchema>;

export const UpdateLandingSectionSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'El identificador debe usar minúsculas, números y guiones.')
    .optional(),
  type: LandingSectionTypeSchema.optional(),
  order: z.number().int().min(0).optional(),
  isVisible: z.boolean().optional(),
  config: LandingSectionConfigSchema.optional(),
});
export type UpdateLandingSectionInput = z.infer<typeof UpdateLandingSectionSchema>;

export const ReorderLandingSectionsSchema = z.union([
  z.object({
    orderedIds: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    items: z
      .array(
        z.object({
          id: z.string().min(1),
          order: z.number().int().min(0),
        }),
      )
      .min(1),
  }),
]);
export type ReorderLandingSectionsInput = z.infer<typeof ReorderLandingSectionsSchema>;

export interface PublicStatsDto {
  totalUsers: number;
  totalEvents: number;
  activeGames: number;
  syncedGifts: number;
  cachedAt: string;
}

export const PublicGameSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  platform: GamePlatformSchema,
  imageUrl: z.string().nullable(),
  isBeta: z.boolean(),
});
export type PublicGameSummaryDto = z.infer<typeof PublicGameSummarySchema>;

export interface PublicGameActionDto {
  id: string;
  actionKey: string;
  displayName: string;
  description: string | null;
  category: string;
}

export interface PublicGameDetailDto extends PublicGameSummaryDto {
  actions: PublicGameActionDto[];
}

export const PublicPlanSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  price: z.number(),
  discountPercent: z.number(),
  discountedPrice: z.number(),
  durationDays: z.number(),
  freeDays: z.number(),
  freeDaysCondition: FreeDaysConditionSchema,
  trialDays: z.number(),
  trialCondition: TrialConditionSchema,
  planGames: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      slug: z.string(),
      platform: GamePlatformSchema,
      isBeta: z.boolean(),
    }),
  ),
});
export type PublicPlanSummaryDto = z.infer<typeof PublicPlanSummarySchema>;

export const PublicAnnouncementSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  content: z.string(),
  category: AnnouncementCategorySchema,
  version: z.string().nullable(),
  createdAt: z.string(),
  game: z
    .object({
      id: z.string(),
      name: z.string(),
      slug: z.string(),
      isBeta: z.boolean(),
    })
    .nullable(),
});
export type PublicAnnouncementSummaryDto = z.infer<typeof PublicAnnouncementSummarySchema>;
