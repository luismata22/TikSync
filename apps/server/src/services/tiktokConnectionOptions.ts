import {
  SignConfig,
  type TikTokLiveConstructorConnectionOptions,
} from 'tiktok-live-connector';
import { platformService } from './platformService.js';

const DEFAULT_TT_TARGET_IDC = 'useast1a';

export interface BaseTikTokConnectionOptions {
  processInitialData?: boolean;
  fetchRoomInfoOnConnect?: boolean;
  enableExtendedGiftInfo?: boolean;
}

/**
 * Construye dinámicamente el objeto de opciones para `TikTokLiveConnection`
 * leyendo `tiktokSignApiKey` y `tiktokSessionId` desde `PlatformSetting`
 * (usando `SIGN_API_KEY`/`TIKTOK_SIGN_API_KEY` y `TIKTOK_SESSION_ID` de `.env` como respaldo).
 *
 * Sincroniza además el singleton `SignConfig` de `tiktok-live-connector` para que cualquier
 * cambio o limpieza de la API Key desde el Panel Admin surta efecto en caliente sin reiniciar.
 */
export async function buildDynamicTikTokConnectionOptions(
  base: BaseTikTokConnectionOptions,
): Promise<TikTokLiveConstructorConnectionOptions> {
  const { signApiKey, sessionId } = await platformService.getRuntimeTikTokConfig();

  const nextApiKey = signApiKey || undefined;
  if (SignConfig.apiKey !== nextApiKey) {
    SignConfig.apiKey = nextApiKey;
    SignConfig.cachedInstances = undefined;
  }

  const common = {
    processInitialData: base.processInitialData ?? false,
    fetchRoomInfoOnConnect: base.fetchRoomInfoOnConnect ?? true,
    enableExtendedGiftInfo: base.enableExtendedGiftInfo ?? false,
    ...(signApiKey ? { apiKey: signApiKey, signApiKey } : {}),
  };

  if (sessionId) {
    return {
      ...common,
      session: {
        cookie: {
          type: 'cookie',
          value: {
            sessionId,
            ttTargetIdc: DEFAULT_TT_TARGET_IDC,
          },
        },
      },
    };
  }

  return common;
}
