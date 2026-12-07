import { Router } from 'express';
import { SimulateEventSchema } from '@tiksync/shared';
import { getAuthUser, requireAuth } from '../middleware/auth.js';
import { requireGameAccess } from '../middlewares/gameAccess.middleware.js';
import { eventProcessorService } from '../services/eventProcessor.js';
import { asyncHandler } from '../utils/errors.js';

export const simulateRouter = Router();

simulateRouter.use(requireAuth);

/**
 * Endpoint de simulación manual: permite al streamer disparar eventos/regalos o acciones
 * directas dirigidas a su `robloxUsername` sin necesidad de estar conectado a TikTok Live.
 */
simulateRouter.post(
  '/',
  requireGameAccess,
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const input = SimulateEventSchema.parse(req.body);
    const outcome = await eventProcessorService.processSimulatedEvent(user, input);

    res.status(200).json({
      ok: true,
      ...outcome,
    });
  }),
);
