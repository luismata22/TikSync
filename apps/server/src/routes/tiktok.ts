import { Router } from 'express';
import { SyncGiftsInputSchema } from '@tiksync/shared';
import { getAuthUser, requireAuth } from '../middleware/auth.js';
import { giftCatalogService } from '../services/giftCatalogService.js';
import { tiktokManager } from '../services/tiktokManager.js';
import { asyncHandler } from '../utils/errors.js';

export const tiktokRouter = Router();

tiktokRouter.use(requireAuth);

/**
 * POST /api/tiktok/sync-gifts
 * Sincroniza el catálogo regional de regalos desde TikTok Live para el país del streamer,
 * almacenándolo en `GiftCatalog` (con respaldo LATAM/VE si TikTok no responde).
 */
tiktokRouter.post(
  '/sync-gifts',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const input = SyncGiftsInputSchema.parse(req.body ?? {});

    const activeConnection = tiktokManager.getActiveConnection(user.id);
    const result = await giftCatalogService.syncGiftsForUser({
      user,
      explicitUsername: input.username,
      explicitCountryCode: input.countryCode,
      activeConnection,
      force: input.force,
    });

    const gifts = await giftCatalogService.listGifts(result.countryCode);

    res.json({
      ...result,
      gifts,
    });
  }),
);
