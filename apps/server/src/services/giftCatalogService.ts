import type { GiftCatalog, User } from '@prisma/client';
import {
  TikTokLiveConnection,
  type TikTokLiveConstructorConnectionOptions,
} from 'tiktok-live-connector';
import {
  DEFAULT_TIKTOK_GIFTS,
  type SyncGiftsResponse,
} from '@tiksync/shared';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
const DEFAULT_COUNTRY_CODE = 'VE';

interface ParsedTikTokGift {
  giftId: number;
  name: string;
  diamondCount: number;
  imageUrl: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractFirstUrl(imageObj: unknown): string | null {
  if (typeof imageObj === 'string' && imageObj.startsWith('http')) {
    return imageObj;
  }
  if (!isRecord(imageObj)) {
    return null;
  }
  const urlList = imageObj['url_list'] ?? imageObj['urlList'] ?? imageObj['urls'];
  if (Array.isArray(urlList)) {
    for (const entry of urlList) {
      if (typeof entry === 'string' && entry.startsWith('http')) {
        return entry;
      }
    }
  }
  const directUrl = imageObj['url'] ?? imageObj['uri'];
  if (typeof directUrl === 'string' && directUrl.startsWith('http')) {
    return directUrl;
  }
  return null;
}

function parseRawGiftEntry(raw: unknown): ParsedTikTokGift | null {
  if (!isRecord(raw)) {
    return null;
  }
  const rawId = raw['id'] ?? raw['giftId'] ?? raw['gift_id'];
  const giftId =
    typeof rawId === 'number'
      ? Math.floor(rawId)
      : typeof rawId === 'string'
        ? Number.parseInt(rawId, 10)
        : Number.NaN;

  if (!Number.isFinite(giftId) || giftId <= 0) {
    return null;
  }

  const rawName = raw['name'];
  const name = typeof rawName === 'string' && rawName.trim().length > 0 ? rawName.trim() : null;
  if (!name) {
    return null;
  }

  const rawDiamonds = raw['diamond_count'] ?? raw['diamondCount'] ?? raw['coinValue'] ?? 1;
  const diamondCount =
    typeof rawDiamonds === 'number' && Number.isFinite(rawDiamonds)
      ? Math.max(0, Math.floor(rawDiamonds))
      : 1;

  const imageUrl =
    extractFirstUrl(raw['image']) ??
    extractFirstUrl(raw['icon']) ??
    extractFirstUrl(raw['giftImage']) ??
    extractFirstUrl(raw['imageUrl']) ??
    null;

  return {
    giftId,
    name,
    diamondCount,
    imageUrl,
  };
}

/**
 * Extrae una lista normalizada de regalos a partir de la respuesta cruda
 * devuelta por `tiktok-live-connector` (`fetchAvailableGifts()` / `availableGifts`).
 */
function extractGiftListFromResponse(rawResponse: unknown): ParsedTikTokGift[] {
  let candidateList: unknown[] = [];

  if (Array.isArray(rawResponse)) {
    candidateList = rawResponse;
  } else if (isRecord(rawResponse)) {
    if (Array.isArray(rawResponse['gifts'])) {
      candidateList = rawResponse['gifts'];
    } else if (isRecord(rawResponse['data']) && Array.isArray(rawResponse['data']['gifts'])) {
      candidateList = rawResponse['data']['gifts'];
    } else if (isRecord(rawResponse['pages'])) {
      candidateList = Object.values(rawResponse['pages']);
    } else if (Array.isArray(rawResponse['pages'])) {
      for (const page of rawResponse['pages']) {
        if (isRecord(page) && Array.isArray(page['gifts'])) {
          candidateList.push(...page['gifts']);
        }
      }
    }
  }

  const byId = new Map<number, ParsedTikTokGift>();
  for (const item of candidateList) {
    const parsed = parseRawGiftEntry(item);
    if (parsed && !byId.has(parsed.giftId)) {
      byId.set(parsed.giftId, parsed);
    }
  }

  return Array.from(byId.values());
}

/**
 * Normaliza el código de país ISO-2 (por defecto VE).
 */
export function normalizeCountryCode(raw?: string | null): string {
  const clean = raw?.trim().toUpperCase();
  if (clean && /^[A-Z]{2}$/.test(clean)) {
    return clean;
  }
  return DEFAULT_COUNTRY_CODE;
}

/**
 * Servicio de caché regional de regalos por país (`GiftCatalog`).
 * Evita consultas excesivas a TikTok manteniendo un TTL de 24 horas por país
 * y garantizando siempre un catálogo base completo de respaldo (LATAM/VE).
 */
export class GiftCatalogService {
  /**
   * Garantiza que el país indicado tenga al menos el catálogo base de respaldo sembrado.
   */
  public async ensureFallbackCatalog(rawCountryCode?: string | null): Promise<number> {
    const countryCode = normalizeCountryCode(rawCountryCode);
    const existingCount = await prisma.giftCatalog.count({
      where: { countryCode },
    });

    if (existingCount > 0) {
      return existingCount;
    }

    for (const gift of DEFAULT_TIKTOK_GIFTS) {
      await prisma.giftCatalog.upsert({
        where: {
          giftId_countryCode: {
            giftId: gift.giftId,
            countryCode,
          },
        },
        update: {
          name: gift.name,
          diamondCount: gift.diamondCount,
          imageUrl: gift.imageUrl,
        },
        create: {
          giftId: gift.giftId,
          name: gift.name,
          diamondCount: gift.diamondCount,
          imageUrl: gift.imageUrl,
          countryCode,
          isCustom: false,
        },
      });
    }

    return DEFAULT_TIKTOK_GIFTS.length;
  }

  /**
   * Obtiene el catálogo de regalos para un país, con búsqueda opcional por nombre o giftId.
   */
  public async listGifts(rawCountryCode?: string | null, search?: string): Promise<GiftCatalog[]> {
    const countryCode = normalizeCountryCode(rawCountryCode);
    await this.ensureFallbackCatalog(countryCode);

    const allGifts = await prisma.giftCatalog.findMany({
      where: { countryCode },
      orderBy: [{ diamondCount: 'asc' }, { name: 'asc' }],
    });

    const query = search?.trim().toLowerCase() ?? '';
    if (!query) {
      return allGifts;
    }

    return allGifts.filter(
      (gift) => gift.name.toLowerCase().includes(query) || String(gift.giftId).includes(query),
    );
  }

  /**
   * Comprueba si la caché regional de ese país no existe o tiene más de 24 horas.
   */
  public async isCacheStale(rawCountryCode?: string | null): Promise<boolean> {
    const countryCode = normalizeCountryCode(rawCountryCode);
    const latest = await prisma.giftCatalog.findFirst({
      where: { countryCode, isCustom: false },
      orderBy: { updatedAt: 'desc' },
      select: { updatedAt: true },
    });

    if (!latest) {
      return true;
    }

    return Date.now() - latest.updatedAt.getTime() > CACHE_TTL_MS;
  }

  /**
   * Sincroniza los regalos desde `tiktok-live-connector` si la caché del país
   * expiró (>24h) o si `force === true`.
   */
  public async syncGiftsForUser(params: {
    user: Pick<User, 'id' | 'tiktokUsername' | 'countryCode'>;
    explicitUsername?: string;
    explicitCountryCode?: string;
    activeConnection?: TikTokLiveConnection | null;
    force?: boolean;
  }): Promise<SyncGiftsResponse> {
    const countryCode = normalizeCountryCode(
      params.explicitCountryCode ?? params.user.countryCode,
    );
    const username = (params.explicitUsername ?? params.user.tiktokUsername ?? '')
      .trim()
      .replace(/^@+/, '');

    const stale = await this.isCacheStale(countryCode);
    if (!params.force && !stale) {
      const count = await prisma.giftCatalog.count({ where: { countryCode } });
      return {
        countryCode,
        syncedCount: count,
        source: 'cache',
        message: `Catálogo regional (${countryCode}) vigente en caché (<24h).`,
        updatedAt: new Date().toISOString(),
      };
    }

    let rawGifts: unknown = null;
    let fetchErrorMessage: string | null = null;

    // 1. Intentar obtener regalos desde la conexión activa si ya existe
    if (params.activeConnection) {
      try {
        if (params.activeConnection.availableGifts) {
          rawGifts = params.activeConnection.availableGifts;
        } else {
          rawGifts = await params.activeConnection.fetchAvailableGifts();
        }
      } catch (error: unknown) {
        fetchErrorMessage = error instanceof Error ? error.message : 'Error consultando TikTok';
      }
    }

    // 2. Si no hubo conexión activa (o no devolvió regalos), intentar consulta directa con TikTokLiveConnection
    if (!rawGifts && username) {
      try {
        const options: TikTokLiveConstructorConnectionOptions = {
          processInitialData: false,
          fetchRoomInfoOnConnect: false,
          enableExtendedGiftInfo: false,
          ...(env.TIKTOK_SIGN_API_KEY ? { signApiKey: env.TIKTOK_SIGN_API_KEY } : {}),
        };
        const tempConn = new TikTokLiveConnection(username, options);
        rawGifts = await tempConn.fetchAvailableGifts();
      } catch (error: unknown) {
        fetchErrorMessage = error instanceof Error ? error.message : 'Error consultando TikTok';
      }
    }

    const parsedGifts = rawGifts ? extractGiftListFromResponse(rawGifts) : [];

    if (parsedGifts.length > 0) {
      // Guardar regalos oficiales obtenidos desde TikTok Live para ese país
      for (const gift of parsedGifts) {
        await prisma.giftCatalog.upsert({
          where: {
            giftId_countryCode: {
              giftId: gift.giftId,
              countryCode,
            },
          },
          update: {
            name: gift.name,
            diamondCount: gift.diamondCount,
            ...(gift.imageUrl ? { imageUrl: gift.imageUrl } : {}),
          },
          create: {
            giftId: gift.giftId,
            name: gift.name,
            diamondCount: gift.diamondCount,
            imageUrl: gift.imageUrl,
            countryCode,
            isCustom: false,
          },
        });
      }

      return {
        countryCode,
        syncedCount: parsedGifts.length,
        source: 'tiktok_live',
        message: `Se sincronizaron ${parsedGifts.length} regalos oficiales de TikTok para ${countryCode}.`,
        updatedAt: new Date().toISOString(),
      };
    }

    // 3. Respaldo elegante con catálogo base LATAM/Venezuela si TikTok no respondió
    const fallbackCount = await this.seedFallbackUpsert(countryCode);
    const reasonDetail = !username
      ? 'Configura tu @usuario_tiktok para consultar regalos en vivo.'
      : fetchErrorMessage
        ? `TikTok no devolvió regalos en este momento (${fetchErrorMessage.slice(0, 120)}).`
        : 'TikTok no devolvió regalos disponibles en este momento.';

    return {
      countryCode,
      syncedCount: fallbackCount,
      source: 'fallback',
      message: `${reasonDetail} Se cargó el catálogo base de respaldo (${fallbackCount} regalos para ${countryCode}).`,
      updatedAt: new Date().toISOString(),
    };
  }

  private async seedFallbackUpsert(countryCode: string): Promise<number> {
    for (const gift of DEFAULT_TIKTOK_GIFTS) {
      await prisma.giftCatalog.upsert({
        where: {
          giftId_countryCode: {
            giftId: gift.giftId,
            countryCode,
          },
        },
        update: {
          name: gift.name,
          diamondCount: gift.diamondCount,
          imageUrl: gift.imageUrl,
        },
        create: {
          giftId: gift.giftId,
          name: gift.name,
          diamondCount: gift.diamondCount,
          imageUrl: gift.imageUrl,
          countryCode,
          isCustom: false,
        },
      });
    }
    return DEFAULT_TIKTOK_GIFTS.length;
  }
}

export const giftCatalogService = new GiftCatalogService();
