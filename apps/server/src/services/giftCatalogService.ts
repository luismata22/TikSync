import type { GiftCatalog, User } from '@prisma/client';
import {
  TikTokLiveConnection,
  type TikTokLiveConstructorConnectionOptions,
} from 'tiktok-live-connector';
import {
  DEFAULT_TIKTOK_GIFTS,
  isValidCountryCode,
  type SyncGiftsResponse,
} from '@tiksync/shared';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
const DEFAULT_COUNTRY_CODE = 'VE';
const DEFAULT_PUBLIC_TIKTOK_HANDLE = 'tiktok';
const UPSERT_BATCH_SIZE = 100;

const SPANISH_COUNTRIES = new Set([
  'AR',
  'BO',
  'CL',
  'CO',
  'CR',
  'CU',
  'DO',
  'EC',
  'ES',
  'GQ',
  'GT',
  'HN',
  'MX',
  'NI',
  'PA',
  'PE',
  'PR',
  'PY',
  'SV',
  'UY',
  'VE',
]);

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
  if (typeof imageObj === 'string') {
    const trimmed = imageObj.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return trimmed;
    }
    return null;
  }
  if (!isRecord(imageObj)) {
    return null;
  }
  const urlList = imageObj['url_list'] ?? imageObj['urlList'] ?? imageObj['urls'];
  if (Array.isArray(urlList)) {
    // Preferir URLs https válidas
    for (const entry of urlList) {
      if (typeof entry === 'string' && entry.trim().startsWith('https://')) {
        return entry.trim();
      }
    }
    for (const entry of urlList) {
      if (typeof entry === 'string' && entry.trim().startsWith('http://')) {
        return entry.trim();
      }
    }
  }
  const directUrl = imageObj['url'] ?? imageObj['uri'];
  if (typeof directUrl === 'string') {
    const trimmed = directUrl.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return trimmed;
    }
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

  const rawDiamonds =
    raw['diamond_count'] ?? raw['diamondCount'] ?? raw['coins'] ?? raw['coinValue'] ?? 1;
  const diamondCount =
    typeof rawDiamonds === 'number' && Number.isFinite(rawDiamonds)
      ? Math.max(0, Math.floor(rawDiamonds))
      : typeof rawDiamonds === 'string' && Number.isFinite(Number(rawDiamonds))
        ? Math.max(0, Math.floor(Number(rawDiamonds)))
        : 1;

  // Orden estricto de prioridad para garantizar que ningún regalo quede sin su imagen oficial
  const imageUrl =
    extractFirstUrl(raw['image']) ??
    extractFirstUrl(raw['icon']) ??
    extractFirstUrl(raw['giftPictureUrl']) ??
    extractFirstUrl(raw['gift_picture_url']) ??
    extractFirstUrl(raw['imageUrl']) ??
    extractFirstUrl(raw['image_url']) ??
    extractFirstUrl(raw['preview_image']) ??
    extractFirstUrl(raw['giftImage']) ??
    null;

  return {
    giftId,
    name,
    diamondCount,
    imageUrl,
  };
}

/**
 * Extrae una lista normalizada y deduplicada de regalos a partir de cualquier formato
 * devuelto por `tiktok-live-connector` (`gift/list/`, `fetchAvailableGifts()` o `availableGifts`),
 * recolectando tanto `gifts` principales como todas las páginas en `pages[].gifts`.
 */
function extractGiftListFromResponse(rawResponse: unknown): ParsedTikTokGift[] {
  const candidateList: unknown[] = [];

  const collectFromContainer = (container: unknown): void => {
    if (Array.isArray(container)) {
      candidateList.push(...container);
      return;
    }
    if (!isRecord(container)) {
      return;
    }
    if (Array.isArray(container['gifts'])) {
      candidateList.push(...container['gifts']);
    }
    if (Array.isArray(container['pages'])) {
      for (const page of container['pages']) {
        if (isRecord(page) && Array.isArray(page['gifts'])) {
          candidateList.push(...page['gifts']);
        }
      }
    } else if (isRecord(container['pages'])) {
      for (const page of Object.values(container['pages'])) {
        if (isRecord(page) && Array.isArray(page['gifts'])) {
          candidateList.push(...page['gifts']);
        } else {
          candidateList.push(page);
        }
      }
    }
    if (isRecord(container['data'])) {
      collectFromContainer(container['data']);
    }
  };

  collectFromContainer(rawResponse);

  const byId = new Map<number, ParsedTikTokGift>();
  for (const item of candidateList) {
    const parsed = parseRawGiftEntry(item);
    if (!parsed) continue;
    const existing = byId.get(parsed.giftId);
    if (!existing) {
      byId.set(parsed.giftId, parsed);
    } else if (!existing.imageUrl && parsed.imageUrl) {
      byId.set(parsed.giftId, parsed);
    }
  }

  return Array.from(byId.values());
}

function getLocaleParamsForCountry(countryCode: string): Record<string, string> {
  if (SPANISH_COUNTRIES.has(countryCode)) {
    const browserLocale = countryCode === 'ES' ? 'es-ES' : `es-${countryCode}`;
    return {
      app_language: 'es',
      browser_language: browserLocale,
      webcast_language: 'es',
      region: countryCode,
    };
  }
  return {
    app_language: 'en',
    browser_language: 'en-US',
    webcast_language: 'en',
    region: countryCode,
  };
}

function buildTempConnectionOptions(): TikTokLiveConstructorConnectionOptions {
  return {
    processInitialData: false,
    fetchRoomInfoOnConnect: false,
    enableExtendedGiftInfo: false,
    ...(env.TIKTOK_SIGN_API_KEY ? { signApiKey: env.TIKTOK_SIGN_API_KEY } : {}),
  };
}

/**
 * Normaliza el código de país ISO 3166-1 alpha-2 validándolo contra `ALL_COUNTRIES` (por defecto VE).
 */
export function normalizeCountryCode(raw?: string | null): string {
  const clean = raw?.trim().toUpperCase();
  if (clean && isValidCountryCode(clean)) {
    return clean;
  }
  return DEFAULT_COUNTRY_CODE;
}

/**
 * Servicio de catálogo y caché regional de regalos de TikTok Live (`GiftCatalog`).
 * Obtiene el catálogo completo oficial (800+ regalos con imágenes reales del CDN de TikTok)
 * mediante `TikTokLiveConnection` de `tiktok-live-connector`, preservando siempre cualquier
 * `robloxAssetId` asignado manualmente por el Administrador.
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

    return this.seedFallbackUpsert(countryCode);
  }

  /**
   * Obtiene el catálogo de regalos para un país, con búsqueda opcional por nombre,
   * costo en monedas (`diamondCount`) o `giftId`.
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
      (gift) =>
        gift.name.toLowerCase().includes(query) ||
        String(gift.giftId).includes(query) ||
        String(gift.diamondCount).includes(query),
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
   * Sincroniza el catálogo completo de regalos reales desde TikTok usando `tiktok-live-connector`.
   *
   * Estrategia en cascada:
   * 1. Si el streamer tiene una conexión activa con `roomId`, consulta los regalos de su sala.
   * 2. Si se indicó un `@username` (explícito o del perfil) y está en vivo, obtiene el catálogo
   *    de esa sesión en vivo.
   * 3. Si existe otra sala activa en la misma región en el servidor, la aprovecha.
   * 4. Como consulta principal/respaldo sin requerir sala activa, consulta el catálogo oficial
   *    completo de TikTok Webcast (`gift/list/`) con la instancia de `TikTokLiveConnection`
   *    localizada según `countryCode`.
   * 5. Guarda todo con `upsert` masivo en lotes preservando `robloxAssetId` existente.
   */
  public async syncGiftsForUser(params: {
    user: Pick<User, 'id' | 'tiktokUsername' | 'countryCode'>;
    explicitUsername?: string;
    explicitCountryCode?: string;
    activeConnection?: TikTokLiveConnection | null;
    regionalActiveConnection?: TikTokLiveConnection | null;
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
      if (count >= 100) {
        return {
          countryCode,
          syncedCount: count,
          source: 'cache',
          message: `Catálogo sincronizado correctamente para tu región (${count} regalos disponibles).`,
          updatedAt: new Date().toISOString(),
        };
      }
    }

    let parsedGifts: ParsedTikTokGift[] = [];
    let liveSourceLabel: string | null = null;

    // 1. Conexión activa del propio streamer
    if (params.activeConnection && params.activeConnection.roomId) {
      const fetched = await this.fetchGiftsFromConnection(
        params.activeConnection,
        countryCode,
        params.activeConnection.roomId,
      );
      if (fetched.length > 0) {
        parsedGifts = fetched;
        liveSourceLabel = username ? `la sesión en vivo de @${username}` : 'tu sesión en vivo';
      }
    }

    // 2. Si se proporcionó @username (explícito o del perfil), intentar resolver su sala en vivo
    if (parsedGifts.length === 0 && username) {
      const fetched = await this.tryFetchGiftsForUsername(username, countryCode);
      if (fetched.length > 0) {
        parsedGifts = fetched;
        liveSourceLabel = `la sesión de @${username}`;
      }
    }

    // 3. Sala activa de la misma región en el servidor
    if (
      parsedGifts.length === 0 &&
      params.regionalActiveConnection &&
      params.regionalActiveConnection.roomId
    ) {
      const fetched = await this.fetchGiftsFromConnection(
        params.regionalActiveConnection,
        countryCode,
        params.regionalActiveConnection.roomId,
      );
      if (fetched.length > 0) {
        parsedGifts = fetched;
        liveSourceLabel = 'una transmisión activa regional';
      }
    }

    // 4. Catálogo global oficial de TikTok Webcast mediante TikTokLiveConnection (no requiere live activo)
    if (parsedGifts.length === 0) {
      const handle = username || DEFAULT_PUBLIC_TIKTOK_HANDLE;
      const tempConn = new TikTokLiveConnection(handle, buildTempConnectionOptions());
      const fetched = await this.fetchGiftsFromConnection(tempConn, countryCode);
      if (fetched.length > 0) {
        parsedGifts = fetched;
        liveSourceLabel = 'el catálogo oficial de TikTok';
      }
    }

    if (parsedGifts.length > 0) {
      await this.upsertGiftsBatch(parsedGifts, countryCode);

      const totalCount = await prisma.giftCatalog.count({ where: { countryCode } });
      return {
        countryCode,
        syncedCount: totalCount,
        source: 'tiktok_live',
        message: `Catálogo sincronizado desde ${liveSourceLabel ?? 'TikTok'} (${parsedGifts.length} regalos obtenidos, ${totalCount} disponibles para ${countryCode}).`,
        updatedAt: new Date().toISOString(),
      };
    }

    // 5. Respaldo seguro si TikTok no responde temporalmente
    const cachedCount = await prisma.giftCatalog.count({ where: { countryCode } });
    if (cachedCount > 0) {
      return {
        countryCode,
        syncedCount: cachedCount,
        source: 'cache',
        message: `TikTok no respondió en este momento; se mantiene la caché local (${cachedCount} regalos disponibles). Puedes indicar un @usuario en vivo para reintentar.`,
        updatedAt: new Date().toISOString(),
      };
    }

    const fallbackCount = await this.seedFallbackUpsert(countryCode);
    return {
      countryCode,
      syncedCount: fallbackCount,
      source: 'fallback',
      message: `Se cargó el catálogo base de respaldo (${fallbackCount} regalos). Intenta sincronizar nuevamente o indica un @usuario de TikTok en vivo.`,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Consulta el catálogo real de regalos usando una instancia de `TikTokLiveConnection`.
   * Primero consulta `webcast/gift/list/` directamente a través de `conn.webClient` (sin firma
   * de pago Euler Business, localizado al idioma/región y opcionalmente con `room_id`),
   * y como respaldo intenta `conn.fetchAvailableGifts()` / `conn.availableGifts`.
   */
  private async fetchGiftsFromConnection(
    conn: TikTokLiveConnection,
    countryCode: string,
    roomId?: string | null,
  ): Promise<ParsedTikTokGift[]> {
    const localeParams = getLocaleParamsForCountry(countryCode);
    const queryParams: Record<string, string> = {
      ...conn.webClient.clientParams,
      ...localeParams,
      ...(roomId ? { room_id: roomId } : {}),
    };

    // Intento A: API Webcast `gift/list/` directa mediante el webClient de TikTokLiveConnection
    try {
      const response = await conn.webClient.getJsonObjectFromWebcastApi<Record<string, unknown>>(
        'gift/list/',
        queryParams,
        false,
      );
      const parsed = extractGiftListFromResponse(response);
      if (parsed.length > 0) {
        return parsed;
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[GiftCatalogService] Consulta directa gift/list/ falló (${countryCode}): ${msg}`);
    }

    // Intento B: Si se pasó room_id y devolvió vacío, reintentar sin room_id (catálogo global)
    if (roomId) {
      try {
        const globalParams: Record<string, string> = {
          ...conn.webClient.clientParams,
          ...localeParams,
        };
        const response = await conn.webClient.getJsonObjectFromWebcastApi<Record<string, unknown>>(
          'gift/list/',
          globalParams,
          false,
        );
        const parsed = extractGiftListFromResponse(response);
        if (parsed.length > 0) {
          return parsed;
        }
      } catch {
        // Continuar al intento C
      }
    }

    // Intento C: Caché interna `availableGifts` o `fetchAvailableGifts()` estándar de tiktok-live-connector
    try {
      if (conn.availableGifts) {
        const parsed = extractGiftListFromResponse(conn.availableGifts);
        if (parsed.length > 0) {
          return parsed;
        }
      }
      if (conn.roomId) {
        const rawGifts = await conn.fetchAvailableGifts();
        const parsed = extractGiftListFromResponse(rawGifts);
        if (parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Ignorar para permitir el siguiente fallback sin lanzar excepción
    }

    return [];
  }

  /**
   * Comprueba si `@username` está transmitiendo en vivo actualmente resolviendo su `roomId`
   * mediante `fetchRoomInfo()`. Si está en vivo, consulta los regalos de esa sala;
   * si está offline, igualmente permite obtener el catálogo oficial vía `fetchGiftsFromConnection`.
   */
  private async tryFetchGiftsForUsername(
    username: string,
    countryCode: string,
  ): Promise<ParsedTikTokGift[]> {
    const tempConn = new TikTokLiveConnection(username, buildTempConnectionOptions());
    let resolvedRoomId: string | null = null;

    try {
      const roomInfo = await tempConn.fetchRoomInfo();
      const candidateRoomId = tempConn.roomId?.trim() || null;
      const roomStatus =
        isRecord(roomInfo) && isRecord(roomInfo['data']) ? roomInfo['data']['status'] : undefined;

      // En TikTok Live API: status === 4 significa offline; status === 2 significa EN VIVO
      if (candidateRoomId && roomStatus !== 4) {
        resolvedRoomId = candidateRoomId;
      }
    } catch {
      // Usuario offline o sin roomId público disponible -> continuar con consulta global
    }

    return this.fetchGiftsFromConnection(tempConn, countryCode, resolvedRoomId);
  }

  /**
   * Guarda o actualiza masivamente el catálogo usando `upsert` por `(giftId, countryCode)`
   * en lotes transaccionales rápidos.
   * - Actualiza `name`, `diamondCount` e `imageUrl` oficial de TikTok.
   * - NUNCA sobrescribe `robloxAssetId` si ya existía en base de datos.
   * - Si el regalo ya tiene un `robloxAssetId` asignado en otra región, lo hereda al crearse.
   * - Refresca además `EventMapping.giftImageUrl` de reglas existentes para que no muestren
   *   imágenes rotas antiguas.
   */
  private async upsertGiftsBatch(
    parsedGifts: ParsedTikTokGift[],
    countryCode: string,
  ): Promise<void> {
    const giftIds = parsedGifts.map((g) => g.giftId);

    // Heredar robloxAssetId ya personalizado en cualquier región al crear nuevas regiones
    const existingAssets = await prisma.giftCatalog.findMany({
      where: {
        giftId: { in: giftIds },
        robloxAssetId: { not: null },
      },
      select: { giftId: true, robloxAssetId: true },
    });
    const assetByGiftId = new Map<number, string>();
    for (const row of existingAssets) {
      if (row.robloxAssetId && !assetByGiftId.has(row.giftId)) {
        assetByGiftId.set(row.giftId, row.robloxAssetId);
      }
    }

    for (let i = 0; i < parsedGifts.length; i += UPSERT_BATCH_SIZE) {
      const chunk = parsedGifts.slice(i, i + UPSERT_BATCH_SIZE);
      await prisma.$transaction(
        chunk.map((gift) =>
          prisma.giftCatalog.upsert({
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
              robloxAssetId: assetByGiftId.get(gift.giftId) ?? null,
              countryCode,
              isCustom: false,
            },
          }),
        ),
      );
    }

    // Actualizar giftImageUrl en EventMapping existentes que coincidan por tiktokGiftId
    const mappingsToRefresh = await prisma.eventMapping.findMany({
      where: {
        eventType: 'GIFT',
        tiktokGiftId: { in: giftIds },
      },
      select: { id: true, tiktokGiftId: true, giftImageUrl: true },
    });

    if (mappingsToRefresh.length > 0) {
      const imageByGiftId = new Map<number, string>();
      for (const g of parsedGifts) {
        if (g.imageUrl) {
          imageByGiftId.set(g.giftId, g.imageUrl);
        }
      }

      const updates = mappingsToRefresh
        .map((m) => {
          const freshUrl = m.tiktokGiftId ? imageByGiftId.get(m.tiktokGiftId) : undefined;
          if (!freshUrl || freshUrl === m.giftImageUrl) return null;
          return prisma.eventMapping.update({
            where: { id: m.id },
            data: { giftImageUrl: freshUrl },
          });
        })
        .filter((op): op is NonNullable<typeof op> => op !== null);

      if (updates.length > 0) {
        await prisma.$transaction(updates);
      }
    }
  }

  private async seedFallbackUpsert(countryCode: string): Promise<number> {
    await prisma.$transaction(
      DEFAULT_TIKTOK_GIFTS.map((gift) =>
        prisma.giftCatalog.upsert({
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
            robloxAssetId: null,
            countryCode,
            isCustom: false,
          },
        }),
      ),
    );
    return DEFAULT_TIKTOK_GIFTS.length;
  }
}

export const giftCatalogService = new GiftCatalogService();
