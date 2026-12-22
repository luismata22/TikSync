import crypto from 'node:crypto';
import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import {
  CreateLandingSectionSchema,
  ReorderLandingSectionsSchema,
  UpdateLandingSectionSchema,
  type LandingSectionConfig,
  type LandingSectionDto,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { buildDefaultConfigForType } from '../services/landingDefaults.js';
import { AppError, asyncHandler, requireRouteParam } from '../utils/errors.js';

export const adminLandingRouter = Router();

function serializeSection(row: {
  id: string;
  key: string;
  type: LandingSectionDto['type'];
  order: number;
  isVisible: boolean;
  config: unknown;
  createdAt: Date;
  updatedAt: Date;
}): LandingSectionDto {
  const safeConfig =
    row.config && typeof row.config === 'object' && !Array.isArray(row.config)
      ? (row.config as LandingSectionConfig)
      : {};
  return {
    id: row.id,
    key: row.key,
    type: row.type,
    order: row.order,
    isVisible: row.isVisible,
    config: safeConfig,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * GET /api/admin/landing
 * Lista todas las secciones de la Landing Page (visibles y ocultas) ordenadas por `order` ascendente.
 */
adminLandingRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const rows = await prisma.landingSection.findMany({
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    });

    res.json({
      sections: rows.map(serializeSection),
    });
  }),
);

/**
 * POST /api/admin/landing
 * Crea una nueva sección al final de la Landing Page asignando automáticamente el siguiente `order`.
 */
adminLandingRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = CreateLandingSectionSchema.parse(req.body);

    const lastSection = await prisma.landingSection.findFirst({
      orderBy: { order: 'desc' },
      select: { order: true },
    });
    const nextOrder = (lastSection?.order ?? -1) + 1;

    const generatedKey =
      input.key ??
      `${input.type.toLowerCase().replace(/_/g, '-')}-${crypto.randomBytes(3).toString('hex')}`;

    const existingKey = await prisma.landingSection.findUnique({
      where: { key: generatedKey },
      select: { id: true },
    });
    if (existingKey) {
      throw new AppError(
        409,
        `Ya existe una sección con la clave "${generatedKey}".`,
        'LANDING_SECTION_KEY_EXISTS',
      );
    }

    const hasProvidedConfig = input.config && Object.keys(input.config).length > 0;
    const configToStore = hasProvidedConfig
      ? input.config
      : buildDefaultConfigForType(input.type);

    const created = await prisma.landingSection.create({
      data: {
        key: generatedKey,
        type: input.type,
        order: nextOrder,
        isVisible: input.isVisible,
        config: configToStore as Prisma.InputJsonValue,
      },
    });

    res.status(201).json({
      section: serializeSection(created),
    });
  }),
);

/**
 * PATCH /api/admin/landing/reorder
 * Reordena todas las secciones en una sola transacción de Prisma para evitar colisiones de orden.
 * Acepta `{ orderedIds: string[] }` o `{ items: { id: string, order: number }[] }`.
 */
adminLandingRouter.patch(
  '/reorder',
  asyncHandler(async (req, res) => {
    const parsed = ReorderLandingSectionsSchema.parse(req.body);

    const updates: Array<{ id: string; order: number }> =
      'orderedIds' in parsed
        ? parsed.orderedIds.map((id, idx) => ({ id, order: idx }))
        : [...parsed.items]
            .sort((a, b) => a.order - b.order)
            .map((item, idx) => ({ id: item.id, order: idx }));

    const uniqueIds = new Set(updates.map((u) => u.id));
    if (uniqueIds.size !== updates.length) {
      throw new AppError(
        400,
        'La lista de reordenamiento contiene IDs duplicados.',
        'DUPLICATE_REORDER_IDS',
      );
    }

    const existing = await prisma.landingSection.findMany({
      where: { id: { in: Array.from(uniqueIds) } },
      select: { id: true },
    });
    if (existing.length !== uniqueIds.size) {
      throw new AppError(
        404,
        'Una o más secciones indicadas para reordenar no existen.',
        'LANDING_SECTION_NOT_FOUND',
      );
    }

    await prisma.$transaction(
      updates.map((item) =>
        prisma.landingSection.update({
          where: { id: item.id },
          data: { order: item.order },
        }),
      ),
    );

    const reordered = await prisma.landingSection.findMany({
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    });

    res.json({
      sections: reordered.map(serializeSection),
    });
  }),
);

/**
 * PUT /api/admin/landing/:id
 * Actualiza los campos de una sección (visibilidad, tipo, contenido multilenguaje `config`, orden).
 */
adminLandingRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = requireRouteParam(req.params['id'], 'id');
    const input = UpdateLandingSectionSchema.parse(req.body);

    const existing = await prisma.landingSection.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Sección de landing no encontrada.', 'LANDING_SECTION_NOT_FOUND');
    }

    if (input.key && input.key !== existing.key) {
      const duplicate = await prisma.landingSection.findUnique({
        where: { key: input.key },
        select: { id: true },
      });
      if (duplicate) {
        throw new AppError(
          409,
          `Ya existe otra sección con la clave "${input.key}".`,
          'LANDING_SECTION_KEY_EXISTS',
        );
      }
    }

    const data: Prisma.LandingSectionUpdateInput = {};
    if (input.key !== undefined) data.key = input.key;
    if (input.type !== undefined) data.type = input.type;
    if (input.order !== undefined) data.order = input.order;
    if (input.isVisible !== undefined) data.isVisible = input.isVisible;
    if (input.config !== undefined) data.config = input.config as Prisma.InputJsonValue;

    const updated = await prisma.landingSection.update({
      where: { id },
      data,
    });

    res.json({
      section: serializeSection(updated),
    });
  }),
);

/**
 * DELETE /api/admin/landing/:id
 * Elimina una sección y re-compacta los valores `order` secuencialmente dentro de una transacción.
 */
adminLandingRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = requireRouteParam(req.params['id'], 'id');

    const existing = await prisma.landingSection.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      throw new AppError(404, 'Sección de landing no encontrada.', 'LANDING_SECTION_NOT_FOUND');
    }

    await prisma.$transaction(async (tx) => {
      await tx.landingSection.delete({ where: { id } });
      const remaining = await tx.landingSection.findMany({
        orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        select: { id: true },
      });
      for (let i = 0; i < remaining.length; i += 1) {
        const item = remaining[i];
        if (!item) continue;
        await tx.landingSection.update({
          where: { id: item.id },
          data: { order: i },
        });
      }
    });

    const sections = await prisma.landingSection.findMany({
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    });

    res.json({
      deleted: true,
      sections: sections.map(serializeSection),
    });
  }),
);
