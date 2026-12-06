import { z } from 'zod';
import { GameFeedbackStatusSchema, GameFeedbackTypeSchema } from './enums.js';

export const CreateGameFeedbackSchema = z.object({
  gameId: z.string().uuid('Juego inválido.'),
  type: GameFeedbackTypeSchema,
  title: z
    .string()
    .trim()
    .min(4, 'El título debe tener al menos 4 caracteres.')
    .max(140, 'El título no puede superar los 140 caracteres.'),
  description: z
    .string()
    .trim()
    .min(10, 'Describe el error o sugerencia con al menos 10 caracteres.')
    .max(4000, 'La descripción no puede superar los 4000 caracteres.'),
});
export type CreateGameFeedbackInput = z.infer<typeof CreateGameFeedbackSchema>;

export const UpdateAdminGameFeedbackSchema = z
  .object({
    status: GameFeedbackStatusSchema.optional(),
    adminNotes: z
      .string()
      .trim()
      .max(4000, 'La nota administrativa no puede superar los 4000 caracteres.')
      .nullable()
      .optional(),
  })
  .refine((data) => data.status !== undefined || data.adminNotes !== undefined, {
    message: 'Debes indicar al menos un estado o una nota administrativa para actualizar.',
  });
export type UpdateAdminGameFeedbackInput = z.infer<typeof UpdateAdminGameFeedbackSchema>;

export interface GameFeedbackGameSummary {
  id: string;
  name: string;
  slug: string;
  isBeta: boolean;
}

export interface GameFeedbackUserSummary {
  id: string;
  username: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'STREAMER';
}

export interface GameFeedbackDto {
  id: string;
  userId: string;
  gameId: string;
  type: 'BUG' | 'IMPROVEMENT';
  title: string;
  description: string;
  status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED';
  adminNotes: string | null;
  createdAt: string;
  updatedAt: string;
  game?: GameFeedbackGameSummary;
  user?: GameFeedbackUserSummary;
}

export interface AdminFeedbackCounts {
  OPEN: number;
  IN_REVIEW: number;
  RESOLVED: number;
  DISMISSED: number;
}
