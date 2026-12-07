import { Router } from 'express';
import {
  AdminUpdateGiftCatalogItemSchema,
  resolveDefaultRobloxAssetId,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { giftCatalogService, normalizeCountryCode } from '../services/giftCatalogService.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

export const adminGiftsRouter = Router();

/**
 * GET /api/admin/gifts?countryCode=VE&q=rosa
 * Lista el catálogo global/regional de regalos con su `robloxAssetId` para administración.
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
      gifts: gifts.map((gift) => ({
        ...gift,
        robloxAssetId:
          gift.robloxAssetId ?? resolveDefaultRobloxAssetId(gift.giftId, gift.name),
      })),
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
