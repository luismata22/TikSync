import sharp from 'sharp';
import type { RobloxAssetUploadStatus } from '@tiksync/shared';
import { prisma } from '../../db/prisma.js';
import { platformService, type RuntimeRobloxOpenCloudConfig } from '../platformService.js';

const ROBLOX_ASSETS_API_URL = 'https://apis.roblox.com/assets/v1/assets';
const ROBLOX_OPERATIONS_API_BASE = 'https://apis.roblox.com/assets/v1/operations';

const DELAY_BETWEEN_UPLOADS_MS = 1200;
const DOWNLOAD_TIMEOUT_MS = 15_000;
const ROBLOX_REQUEST_TIMEOUT_MS = 25_000;
const MAX_RATE_LIMIT_RETRIES = 4;
const OPERATION_POLL_MAX_ATTEMPTS = 15;
const OPERATION_POLL_INTERVAL_MS = 1200;

interface PendingGiftTarget {
  giftId: number;
  name: string;
  imageUrl: string;
}

interface RobloxOperationResponse {
  path?: string;
  operationId?: string;
  done?: boolean;
  error?: {
    code?: number | string;
    message?: string;
  };
  response?: {
    assetId?: string | number;
    id?: string | number;
    revisionId?: string;
  };
}

class RobloxAuthFatalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RobloxAuthFatalError';
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function sanitizeDisplayName(name: string, giftId: number): string {
  const cleaned = name
    .replace(/[\r\n\t\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned.length > 0 ? cleaned : `TikTok Gift ${giftId}`;
  return base.length > 50 ? base.slice(0, 50).trim() : base;
}

function parseRetryAfterMs(retryAfterHeader: string | null, attempt: number): number {
  if (retryAfterHeader) {
    const seconds = Number.parseFloat(retryAfterHeader.trim());
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(60_000, Math.max(2000, Math.ceil(seconds * 1000)));
    }
  }
  // Backoff progresivo seguro para 429 Too Many Requests: 5s, 10s, 20s, 30s
  return Math.min(30_000, 5000 * Math.pow(2, attempt));
}

function extractOperationId(op: RobloxOperationResponse): string | null {
  if (typeof op.operationId === 'string' && op.operationId.trim().length > 0) {
    return op.operationId.trim();
  }
  if (typeof op.path === 'string' && op.path.trim().length > 0) {
    const trimmed = op.path.trim().replace(/^\/+/, '');
    const match = trimmed.match(/operations\/([^/?#]+)/i);
    if (match && match[1]) {
      return match[1];
    }
    return trimmed;
  }
  return null;
}

function extractAssetId(op: RobloxOperationResponse): string | null {
  const raw = op.response?.assetId ?? op.response?.id;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return String(Math.floor(raw));
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    return raw.trim();
  }
  return null;
}

/**
 * Servicio modular de subida automática de imágenes de regalos de TikTok hacia Roblox
 * mediante Roblox Open Cloud Assets API v1 (`assetType: "Image"`).
 *
 * - Descarga `imageUrl` (habitualmente `.webp` de TikTok) y convierte a `.png` limpio con `sharp`.
 * - Sube cada imagen en segundo plano con pausas de 1.2s y reintentos ante `429 Too Many Requests`.
 * - Guarda `rbxassetid://<assetId>` en `GiftCatalog` y propaga a regiones/mapeos sin duplicar subidas.
 */
export class RobloxAssetUploaderService {
  private status: RobloxAssetUploadStatus = {
    isUploading: false,
    total: 0,
    processed: 0,
    failed: 0,
    lastError: null,
  };

  /**
   * Devuelve una instantánea del progreso actual de la cola en memoria.
   */
  public getStatus(): RobloxAssetUploadStatus {
    return { ...this.status };
  }

  /**
   * Comprueba si Roblox Open Cloud está configurado y, de ser así, inicia en segundo plano
   * la subida de todos los regalos en `GiftCatalog` que tengan `imageUrl` y carezcan de
   * `robloxAssetId`. Nunca bloquea la respuesta HTTP de sincronización.
   */
  public async startBackgroundUploadIfConfigured(): Promise<{
    started: boolean;
    alreadyRunning: boolean;
    status: RobloxAssetUploadStatus;
  }> {
    if (this.status.isUploading) {
      return {
        started: false,
        alreadyRunning: true,
        status: this.getStatus(),
      };
    }

    const config = await platformService.getRuntimeRobloxOpenCloudConfig();
    if (!config.isConfigured) {
      return {
        started: false,
        alreadyRunning: false,
        status: this.getStatus(),
      };
    }

    // Heredar robloxAssetId entre regiones que compartan el mismo giftId antes de subir
    await this.propagateExistingAssetsAcrossRegions();

    const pendingGifts = await this.collectPendingUniqueGifts();
    if (pendingGifts.length === 0) {
      this.status = {
        isUploading: false,
        total: 0,
        processed: 0,
        failed: 0,
        lastError: null,
      };
      return {
        started: false,
        alreadyRunning: false,
        status: this.getStatus(),
      };
    }

    this.status = {
      isUploading: true,
      total: pendingGifts.length,
      processed: 0,
      failed: 0,
      lastError: null,
    };

    // Lanzar en segundo plano sin bloquear la petición HTTP
    void this.runUploadQueue(pendingGifts, config);

    return {
      started: true,
      alreadyRunning: false,
      status: this.getStatus(),
    };
  }

  /**
   * Si un mismo `giftId` ya posee `robloxAssetId` en una región, lo copia a otras regiones
   * donde aún esté vacío para evitar subir la misma imagen más de una vez a Roblox.
   */
  private async propagateExistingAssetsAcrossRegions(): Promise<void> {
    const existingWithAsset = await prisma.giftCatalog.findMany({
      where: {
        AND: [{ robloxAssetId: { not: null } }, { robloxAssetId: { not: '' } }],
      },
      select: { giftId: true, robloxAssetId: true },
      orderBy: { updatedAt: 'desc' },
    });

    if (existingWithAsset.length === 0) return;

    const assetByGiftId = new Map<number, string>();
    for (const row of existingWithAsset) {
      if (row.robloxAssetId && !assetByGiftId.has(row.giftId)) {
        assetByGiftId.set(row.giftId, row.robloxAssetId);
      }
    }

    const missingInOtherRegions = await prisma.giftCatalog.findMany({
      where: {
        giftId: { in: Array.from(assetByGiftId.keys()) },
        OR: [{ robloxAssetId: null }, { robloxAssetId: '' }],
      },
      select: { id: true, giftId: true },
    });

    if (missingInOtherRegions.length === 0) return;

    await prisma.$transaction(
      missingInOtherRegions.map((row) =>
        prisma.giftCatalog.update({
          where: { id: row.id },
          data: { robloxAssetId: assetByGiftId.get(row.giftId) ?? null },
        }),
      ),
    );
  }

  /**
   * Obtiene los regalos únicos por `giftId` que poseen `imageUrl` válida y aún no tienen
   * `robloxAssetId`, ordenados por costo ascendente para priorizar los regalos más comunes.
   */
  private async collectPendingUniqueGifts(): Promise<PendingGiftTarget[]> {
    const rows = await prisma.giftCatalog.findMany({
      where: {
        AND: [
          { imageUrl: { not: null } },
          { imageUrl: { not: '' } },
          { OR: [{ robloxAssetId: null }, { robloxAssetId: '' }] },
        ],
      },
      orderBy: [{ diamondCount: 'asc' }, { name: 'asc' }],
      select: {
        giftId: true,
        name: true,
        imageUrl: true,
      },
    });

    const uniqueByGiftId = new Map<number, PendingGiftTarget>();
    for (const row of rows) {
      const cleanUrl = row.imageUrl?.trim();
      if (!cleanUrl || (!cleanUrl.startsWith('https://') && !cleanUrl.startsWith('http://'))) {
        continue;
      }
      if (!uniqueByGiftId.has(row.giftId)) {
        uniqueByGiftId.set(row.giftId, {
          giftId: row.giftId,
          name: row.name,
          imageUrl: cleanUrl,
        });
      }
    }

    return Array.from(uniqueByGiftId.values());
  }

  /**
   * Ejecuta secuencialmente la cola de subida con pausas de 1.2s entre solicitudes.
   */
  private async runUploadQueue(
    pendingGifts: PendingGiftTarget[],
    config: RuntimeRobloxOpenCloudConfig,
  ): Promise<void> {
    console.log(
      `[RobloxAssetUploader] Iniciando subida automática de ${pendingGifts.length} imágenes a Roblox Open Cloud (${config.creatorType}:${config.creatorId})...`,
    );

    try {
      for (let i = 0; i < pendingGifts.length; i += 1) {
        const gift = pendingGifts[i];
        if (!gift) continue;

        try {
          const pngBuffer = await this.downloadAndConvertToPng(gift.imageUrl);
          const assetId = await this.uploadImageToRoblox(gift, pngBuffer, config);
          const robloxAssetId = `rbxassetid://${assetId}`;

          await prisma.$transaction([
            prisma.giftCatalog.updateMany({
              where: {
                giftId: gift.giftId,
                OR: [{ robloxAssetId: null }, { robloxAssetId: '' }],
              },
              data: { robloxAssetId },
            }),
            prisma.eventMapping.updateMany({
              where: {
                tiktokGiftId: gift.giftId,
                OR: [{ robloxAssetId: null }, { robloxAssetId: '' }],
              },
              data: { robloxAssetId },
            }),
          ]);

          this.status.processed += 1;
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          this.status.failed += 1;
          this.status.processed += 1;
          this.status.lastError = `[${gift.name} #${gift.giftId}] ${message}`;
          console.warn(`[RobloxAssetUploader] Error subiendo "${gift.name}" (#${gift.giftId}): ${message}`);

          if (err instanceof RobloxAuthFatalError) {
            console.error(
              `[RobloxAssetUploader] Error de autenticación/permisos en Roblox Open Cloud. Se detiene la cola para proteger la cuota.`,
            );
            break;
          }
        }

        // Pausa de 1.2s entre cada subida para respetar los límites de Roblox Open Cloud
        if (i < pendingGifts.length - 1) {
          await sleep(DELAY_BETWEEN_UPLOADS_MS);
        }
      }
    } finally {
      this.status.isUploading = false;
      console.log(
        `[RobloxAssetUploader] Cola finalizada. Procesados: ${this.status.processed}/${this.status.total}, Fallidos: ${this.status.failed}.`,
      );
    }
  }

  /**
   * Descarga la imagen original del regalo de TikTok (habitualmente `.webp`) y la convierte
   * a un buffer `.png` limpio compatible con Roblox Open Cloud Assets API.
   */
  private async downloadAndConvertToPng(imageUrl: string): Promise<Buffer> {
    const response = await fetch(imageUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TikSync/1.0)',
        Accept: 'image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
      },
    });

    if (!response.ok) {
      throw new Error(`No se pudo descargar la imagen de TikTok (HTTP ${response.status}).`);
    }

    const rawBytes = Buffer.from(await response.arrayBuffer());
    if (rawBytes.length === 0) {
      throw new Error('La imagen descargada desde TikTok está vacía.');
    }

    return sharp(rawBytes).png().toBuffer();
  }

  /**
   * Sube el buffer PNG a `POST https://apis.roblox.com/assets/v1/assets` con `assetType: "Image"`
   * y espera la resolución de la operación asíncrona hasta extraer el `assetId`.
   */
  private async uploadImageToRoblox(
    gift: PendingGiftTarget,
    pngBuffer: Buffer,
    config: RuntimeRobloxOpenCloudConfig,
  ): Promise<string> {
    const creator =
      config.creatorType === 'GROUP'
        ? { groupId: config.creatorId }
        : { userId: config.creatorId };

    const requestPayload = {
      assetType: 'Image',
      displayName: sanitizeDisplayName(gift.name, gift.giftId),
      description: 'TikSync Gift Icon',
      creationContext: {
        creator,
      },
    };

    const createResponse = await this.fetchWithRateLimitRetry(async () => {
      const formData = new FormData();
      formData.append('request', JSON.stringify(requestPayload));
      formData.append(
        'fileContent',
        new Blob([new Uint8Array(pngBuffer)], { type: 'image/png' }),
        `gift-${gift.giftId}.png`,
      );

      return fetch(ROBLOX_ASSETS_API_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(ROBLOX_REQUEST_TIMEOUT_MS),
        headers: {
          'x-api-key': config.apiKey,
        },
        body: formData,
      });
    });

    const createRawText = await createResponse.text();
    let createData: RobloxOperationResponse | null = null;
    try {
      createData = createRawText ? (JSON.parse(createRawText) as RobloxOperationResponse) : null;
    } catch {
      createData = null;
    }

    if (!createResponse.ok) {
      const detail =
        createData?.error?.message ||
        (createRawText ? createRawText.slice(0, 240) : `HTTP ${createResponse.status}`);
      if (createResponse.status === 401 || createResponse.status === 403) {
        throw new RobloxAuthFatalError(
          `Roblox Open Cloud rechazó la API Key o permisos (${createResponse.status}): ${detail}`,
        );
      }
      throw new Error(`Error al crear asset en Roblox (${createResponse.status}): ${detail}`);
    }

    if (!createData) {
      throw new Error('Roblox Open Cloud devolvió una respuesta vacía al crear el asset.');
    }

    // Si Roblox resolvió la operación de forma inmediata
    if (createData.done) {
      if (createData.error) {
        throw new Error(
          `Operación fallida en Roblox: ${createData.error.message ?? JSON.stringify(createData.error)}`,
        );
      }
      const immediateId = extractAssetId(createData);
      if (immediateId) {
        return immediateId;
      }
    }

    const operationId = extractOperationId(createData);
    if (!operationId) {
      throw new Error('Roblox Open Cloud no devolvió un operationId ni un assetId válido.');
    }

    return this.pollOperationForAssetId(operationId, config.apiKey);
  }

  /**
   * Consulta `GET https://apis.roblox.com/assets/v1/operations/{operationId}` con reintentos
   * breves hasta obtener `done: true` y el `response.assetId`.
   */
  private async pollOperationForAssetId(operationId: string, apiKey: string): Promise<string> {
    const cleanOpId = operationId.replace(/^operations\//i, '');
    const opUrl = `${ROBLOX_OPERATIONS_API_BASE}/${encodeURIComponent(cleanOpId)}`;

    for (let attempt = 1; attempt <= OPERATION_POLL_MAX_ATTEMPTS; attempt += 1) {
      await sleep(OPERATION_POLL_INTERVAL_MS);

      const response = await this.fetchWithRateLimitRetry(() =>
        fetch(opUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(ROBLOX_REQUEST_TIMEOUT_MS),
          headers: {
            'x-api-key': apiKey,
          },
        }),
      );

      const rawText = await response.text();
      let data: RobloxOperationResponse | null = null;
      try {
        data = rawText ? (JSON.parse(rawText) as RobloxOperationResponse) : null;
      } catch {
        data = null;
      }

      if (!response.ok) {
        const detail =
          data?.error?.message || (rawText ? rawText.slice(0, 200) : `HTTP ${response.status}`);
        if (response.status === 401 || response.status === 403) {
          throw new RobloxAuthFatalError(
            `Error de permisos al consultar operación en Roblox (${response.status}): ${detail}`,
          );
        }
        // En errores transitorios 5xx o 404 recién creado, permitir siguiente reintento
        if ((response.status >= 500 || response.status === 404) && attempt < OPERATION_POLL_MAX_ATTEMPTS) {
          continue;
        }
        throw new Error(`Error consultando operación ${cleanOpId} (${response.status}): ${detail}`);
      }

      if (!data) {
        continue;
      }

      if (data.done) {
        if (data.error) {
          throw new Error(
            `Roblox rechazó el asset: ${data.error.message ?? JSON.stringify(data.error)}`,
          );
        }
        const assetId = extractAssetId(data);
        if (!assetId) {
          throw new Error(
            `Operación ${cleanOpId} finalizó sin assetId en la respuesta de Roblox.`,
          );
        }
        return assetId;
      }
    }

    throw new Error(
      `Tiempo de espera agotado consultando la operación de Roblox (${cleanOpId}).`,
    );
  }

  /**
   * Ejecuta una petición HTTP hacia Roblox manejando automáticamente respuestas `429 Too Many Requests`
   * mediante espera inteligente (`Retry-After` o backoff exponencial) y reintento.
   */
  private async fetchWithRateLimitRetry(makeRequest: () => Promise<Response>): Promise<Response> {
    let lastResponse: Response | null = null;

    for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt += 1) {
      const response = await makeRequest();
      lastResponse = response;

      if (response.status !== 429) {
        return response;
      }

      if (attempt === MAX_RATE_LIMIT_RETRIES) {
        break;
      }

      const waitMs = parseRetryAfterMs(response.headers.get('retry-after'), attempt);
      console.warn(
        `[RobloxAssetUploader] Recibido HTTP 429 Too Many Requests. Esperando ${Math.round(waitMs / 1000)}s antes de reintentar (intento ${attempt + 1}/${MAX_RATE_LIMIT_RETRIES})...`,
      );
      await sleep(waitMs);
    }

    return lastResponse!;
  }
}

export const robloxAssetUploaderService = new RobloxAssetUploaderService();
