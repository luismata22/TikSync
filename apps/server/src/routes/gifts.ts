import { Router } from 'express';
import {
  CreateGiftCatalogItemSchema,
  SyncGiftsInputSchema,
  resolveDefaultRobloxAssetId,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { getAuthUser, requireAuth } from '../middleware/auth.js';
import { giftCatalogService, normalizeCountryCode } from '../services/giftCatalogService.js';
import { tiktokManager } from '../services/tiktokManager.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

export const giftsRouter = Router();

giftsRouter.use(requireAuth);

/**
 * GET /api/gifts?countryCode=VE&q=rosa
 * Devuelve el catálogo regional de regalos en caché para el país del streamer (o el indicado).
 */
giftsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const rawCountry =
      typeof req.query['countryCode'] === 'string' ? req.query['countryCode'] : user.countryCode;
    const rawQuery = typeof req.query['q'] === 'string' ? req.query['q'] : undefined;

    const countryCode = normalizeCountryCode(rawCountry);
    const gifts = await giftCatalogService.listGifts(countryCode, rawQuery);

    res.json({ countryCode, total: gifts.length, gifts });
  }),
);

/**
 * POST /api/gifts/sync
 * Sincroniza el catálogo completo de regalos de TikTok (imágenes y costos en monedas)
 * usando `tiktok-live-connector`. Acepta opcionalmente `username` (@usuario en vivo) y `countryCode`.
 */
giftsRouter.post(
  '/sync',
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

/**
 * POST /api/gifts
 * Permite agregar o actualizar un regalo personalizado en el catálogo regional.
 * Solo los administradores pueden asignar manualmente un `robloxAssetId`; para los streamers
 * se asigna automáticamente desde el diccionario interno.
 */
giftsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const input = CreateGiftCatalogItemSchema.parse({
      ...req.body,
      countryCode:
        typeof req.body?.countryCode === 'string' && req.body.countryCode.trim()
          ? req.body.countryCode
          : normalizeCountryCode(user.countryCode),
    });

    const autoRobloxAssetId = resolveDefaultRobloxAssetId(input.giftId, input.name);
    const resolvedRobloxAssetId =
      user.role === 'ADMIN' && input.robloxAssetId !== undefined
        ? input.robloxAssetId
        : autoRobloxAssetId;

    const gift = await prisma.giftCatalog.upsert({
      where: {
        giftId_countryCode: {
          giftId: input.giftId,
          countryCode: input.countryCode,
        },
      },
      update: {
        name: input.name,
        diamondCount: input.diamondCount,
        imageUrl: input.imageUrl ?? null,
        isCustom: input.isCustom,
        ...(user.role === 'ADMIN' && input.robloxAssetId !== undefined
          ? { robloxAssetId: input.robloxAssetId }
          : {}),
      },
      create: {
        giftId: input.giftId,
        name: input.name,
        diamondCount: input.diamondCount,
        imageUrl: input.imageUrl ?? null,
        robloxAssetId: resolvedRobloxAssetId,
        countryCode: input.countryCode,
        isCustom: input.isCustom,
      },
    });

    res.status(201).json({ gift });
  }),
);

/**
 * DELETE /api/gifts/:id
 * Elimina un regalo personalizado (o cualquier regalo si el usuario es ADMIN).
 */
giftsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const user = getAuthUser(res);
    const id = requireRouteParam(req.params['id'], 'id');

    const existing = await prisma.giftCatalog.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Regalo no encontrado en el catálogo.', 'GIFT_NOT_FOUND');
    }

    if (!existing.isCustom && user.role !== 'ADMIN') {
      throw new AppError(
        403,
        'Solo los administradores pueden eliminar regalos oficiales del catálogo.',
        'FORBIDDEN',
      );
    }

    await prisma.giftCatalog.delete({ where: { id } });
    res.status(204).send();
  }),
);
