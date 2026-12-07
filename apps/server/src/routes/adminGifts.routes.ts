import { Router } from 'express';
import { AdminUpdateGiftCatalogItemSchema, SyncGiftsInputSchema } from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { getAuthUser } from '../middleware/auth.js';
import { giftCatalogService, normalizeCountryCode } from '../services/giftCatalogService.js';
import { robloxAssetUploaderService } from '../services/roblox/RobloxAssetUploaderService.js';
import { tiktokManager } from '../services/tiktokManager.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

export const adminGiftsRouter = Router();

/**
 * GET /api/admin/gifts?countryCode=VE&q=rosa
 * Lista el catálogo global/regional de regalos con su `robloxAssetId` real en base de datos.
 */
adminGiftsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const rawCountry =
      typeof req.query['countryCode'] === 'string' ? req.query['countryCode'] : 'VE';
    const rawQuery = typeof req.query['q'] === 'string' ? req.query['q'] : undefined;
    const countryCode = normalizeCountryCode(rawCountry);

    const gifts = await giftCatalogService.listGifts(countryCode, rawQuery);
    res.json({
      countryCode,
      total: gifts.length,
      gifts,
    });
  }),
);

/**
 * GET /api/admin/gifts/roblox-upload-status
 * Alias administrativo del estado en memoria de subida automática a Roblox Open Cloud.
 */
adminGiftsRouter.get(
  '/roblox-upload-status',
  asyncHandler(async (_req, res) => {
    res.json(robloxAssetUploaderService.getStatus());
  }),
);

/**
 * POST /api/admin/gifts/sync
 * Permite al Administrador sincronizar manualmente el catálogo completo oficial de regalos
 * desde TikTok (`tiktok-live-connector`), preservando todos los `robloxAssetId` asignados
 * y disparando automáticamente en segundo plano la subida a Roblox Open Cloud para regalos
 * que aún no tengan `robloxAssetId`.
 */
adminGiftsRouter.post(
  '/sync',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const input = SyncGiftsInputSchema.parse({
      force: true,
      ...(req.body ?? {}),
    });

    const targetCountry = normalizeCountryCode(input.countryCode ?? 'VE');
    const activeConnection = tiktokManager.getActiveConnection(user.id);
    const regionalActiveConnection = tiktokManager.findActiveConnectionByCountry(targetCountry);

    const result = await giftCatalogService.syncGiftsForUser({
      user,
      explicitUsername: input.username,
      explicitCountryCode: targetCountry,
      activeConnection,
      regionalActiveConnection,
      force: true,
    });

    const uploadTrigger = await robloxAssetUploaderService.startBackgroundUploadIfConfigured();
    const gifts = await giftCatalogService.listGifts(result.countryCode);

    res.json({
      ...result,
      robloxUploadStarted: uploadTrigger.started || uploadTrigger.alreadyRunning,
      robloxUploadStatus: uploadTrigger.status,
      total: gifts.length,
      gifts,
    });
  }),
);

/**
 * PATCH /api/admin/gifts/:id
 * Permite exclusivamente al Administrador editar el `robloxAssetId` (y metadatos)
 * de un regalo en el catálogo global. También actualiza todas las regiones del mismo `giftId`
 * si `applyAllRegions === true` en el body (por defecto true para consistencia global).
 */
adminGiftsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = requireRouteParam(req.params['id'], 'id');
    const input = AdminUpdateGiftCatalogItemSchema.parse(req.body);
    const applyAllRegions = req.body?.applyAllRegions !== false;

    const existing = await prisma.giftCatalog.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Regalo no encontrado en el catálogo.', 'GIFT_NOT_FOUND');
    }

    const updated = await prisma.giftCatalog.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.diamondCount !== undefined ? { diamondCount: input.diamondCount } : {}),
        ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
        ...(input.robloxAssetId !== undefined ? { robloxAssetId: input.robloxAssetId } : {}),
      },
    });

    if (applyAllRegions && input.robloxAssetId !== undefined) {
      await prisma.giftCatalog.updateMany({
        where: { giftId: existing.giftId },
        data: { robloxAssetId: input.robloxAssetId },
      });
      await prisma.eventMapping.updateMany({
        where: { tiktokGiftId: existing.giftId },
        data: { robloxAssetId: input.robloxAssetId },
      });
    }

    res.json({ gift: updated });
  }),
);
