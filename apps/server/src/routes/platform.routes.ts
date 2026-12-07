import { Router } from 'express';
import { platformService } from '../services/platformService.js';
import { asyncHandler } from '../utils/errors.js';

export const platformRouter = Router();

/**
 * GET /api/platform/public
 * Ruta pública para que el formulario de Registro y el Sidebar lean
 * los Términos y Condiciones vigentes y las redes sociales activas de TikSync.
 */
platformRouter.get(
  '/public',
  asyncHandler(async (_req, res) => {
    const config = await platformService.getPublicConfig();
    res.json(config);
  }),
);
