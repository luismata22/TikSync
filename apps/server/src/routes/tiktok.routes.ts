import { Router } from 'express';
import { SyncGiftsInputSchema } from '@tiksync/shared';
import { getAuthUser, requireAuth } from '../middleware/auth.js';
import { giftCatalogService, normalizeCountryCode } from '../services/giftCatalogService.js';
import { tiktokManager } from '../services/tiktokManager.js';
import { asyncHandler } from '../utils/errors.js';

export const tiktokRouter = Router();

tiktokRouter.use(requireAuth);

/**
 * POST /api/tiktok/sync-gifts
 * Sincroniza el catálogo regional de regalos desde TikTok Live para el país del streamer,
 * validando primero si la cuenta está en vivo (`roomId`) y utilizando caché/respaldo
 * regional de forma transparente si el usuario está offline.
 */
tiktokRouter.post(
  '/sync-gifts',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const input = SyncGiftsInputSchema.parse(req.body ?? {});

    const targetCountry = normalizeCountryCode(input.countryCode ?? user.countryCode);
    const activeConnection = tiktokManager.getActiveConnection(user.id);
    const regionalActiveConnection = tiktokManager.findActiveConnectionByCountry(targetCountry);

    const result = await giftCatalogService.syncGiftsForUser({
      user,
      explicitUsername: input.username,
      explicitCountryCode: targetCountry,
      activeConnection,
      regionalActiveConnection,
      force: input.force,
    });

    const gifts = await giftCatalogService.listGifts(result.countryCode);

    res.json({
      ...result,
      total: gifts.length,
      gifts,
    });
  }),
);
