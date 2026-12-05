import { Router } from 'express';
import { UpdatePlatformSettingsSchema } from '@tiksync/shared';
import { platformService } from '../services/platformService.js';
import { asyncHandler } from '../utils/errors.js';

export const adminPlatformRouter = Router();

/**
 * GET /api/admin/platform
 * Devuelve la configuración completa de Términos y Condiciones y Redes Sociales para el editor Admin.
 */
adminPlatformRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const config = await platformService.getAdminConfig();
    res.json(config);
  }),
);

/**
 * PUT /api/admin/platform
 * Actualiza Términos y Condiciones vigentes y los enlaces oficiales de Redes Sociales de TikSync.
 */
adminPlatformRouter.put(
  '/',
  asyncHandler(async (req, res) => {
    const input = UpdatePlatformSettingsSchema.parse(req.body);
    const updated = await platformService.updateSettings(input);
    res.json(updated);
  }),
);
