import { z } from 'zod';
import { AnnouncementCategorySchema } from './enums.js';

export const CreateAnnouncementSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, 'El título debe tener al menos 3 caracteres.')
    .max(160, 'El título no puede superar los 160 caracteres.'),
  content: z
    .string()
    .trim()
    .min(10, 'El contenido debe tener al menos 10 caracteres.')
    .max(10000, 'El contenido no puede superar los 10000 caracteres.'),
  category: AnnouncementCategorySchema.default('PLATFORM'),
  gameId: z.string().uuid('Juego inválido.').nullable().optional(),
  version: z
    .string()
    .trim()
    .max(40, 'La versión no puede superar los 40 caracteres.')
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  isPublished: z.boolean().default(true),
});
export type CreateAnnouncementInput = z.infer<typeof CreateAnnouncementSchema>;

export const UpdateAnnouncementSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, 'El título debe tener al menos 3 caracteres.')
      .max(160, 'El título no puede superar los 160 caracteres.')
      .optional(),
    content: z
      .string()
      .trim()
      .min(10, 'El contenido debe tener al menos 10 caracteres.')
      .max(10000, 'El contenido no puede superar los 10000 caracteres.')
      .optional(),
    category: AnnouncementCategorySchema.optional(),
    gameId: z.string().uuid('Juego inválido.').nullable().optional(),
    version: z
      .string()
      .trim()
      .max(40, 'La versión no puede superar los 40 caracteres.')
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
    isPublished: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Debes proporcionar al menos un campo para actualizar.',
  });
export type UpdateAnnouncementInput = z.infer<typeof UpdateAnnouncementSchema>;

export interface AnnouncementGameSummary {
  id: string;
  name: string;
  slug: string;
  isBeta: boolean;
}

export interface PlatformAnnouncementDto {
  id: string;
  title: string;
  content: string;
  category: 'NEW_GAME' | 'GAME_UPDATE' | 'PLATFORM' | 'EVENT';
  gameId: string | null;
  version: string | null;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
  game?: AnnouncementGameSummary | null;
}

export interface PublicAnnouncementsResponse {
  announcements: PlatformAnnouncementDto[];
  recentCount: number;
  hasRecent: boolean;
  latestCreatedAt: string | null;
}
