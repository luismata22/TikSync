import './style.css';
import {
  TikSyncWebClient,
  type WebGameEventPayload,
  type WebGameUnauthorizedPayload,
} from '@tiksync/web-sdk';
import { ClientUI } from './ClientUI';
import { DEMO_COUNTRIES, parseCountryFromComment } from './countryParser';
import { KingHillEngine } from './KingHillEngine';
import { SoundEngine } from './SoundEngine';
import { loadPreferences, savePreferences } from './storage';
import {
  ALL_KING_HILL_ACTIONS,
  KING_HILL_ACTIONS_META,
  resolveKingHillActionKey,
  type KingHillActionKey,
  type StreamerPreferences,
  type ViewerAttribution,
} from './types';

const DEMO_VIEWERS: readonly string[] = [
  'camila_reina',
  'mateo_vzla',
  'sofia_mx',
  'diego_arg',
  'valen_co',
  'carlos_es',
  'luna_cl',
  'sebas_pe',
  'andrea_ec',
  'alex_rd',
];

function randomDemoViewer(withCountry = true): ViewerAttribution {
  const username = DEMO_VIEWERS[Math.floor(Math.random() * DEMO_VIEWERS.length)] ?? 'espectador';
  const country =
    withCountry && DEMO_COUNTRIES.length > 0
      ? DEMO_COUNTRIES[Math.floor(Math.random() * DEMO_COUNTRIES.length)] ?? null
      : null;
  return {
    username,
    displayName: username,
    avatarUrl: null,
    country,
  };
}

/**
 * Lee un posible token JWT desde `localStorage` como respaldo secundario si el juego se abrió
 * en el mismo dominio sin `?token=` en la URL (el SDK prioriza siempre `?token=` y `sessionStorage`).
 */
function readLocalStorageTokenFallback(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const directKeys = ['tiksync_token', 'tiksync_auth_token', 'auth_token', 'token'];
    for (const key of directKeys) {
      const raw = window.localStorage.getItem(key)?.trim();
      if (raw && raw.split('.').length === 3) {
        return raw;
      }
    }

    // Compatibilidad con persistencia JSON de Zustand (ej. `tiksync-auth` / `auth-storage`)
    for (const key of ['tiksync-auth', 'auth-storage', 'tiksync_auth']) {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { state?: { token?: unknown }; token?: unknown };
      const candidate = parsed?.state?.token ?? parsed?.token;
      if (typeof candidate === 'string' && candidate.trim().split('.').length === 3) {
        return candidate.trim();
      }
    }
  } catch {
    // Ignorar errores de acceso a localStorage en iframes/OBS restringidos
  }
  return undefined;
}

/**
 * Traduce códigos de rechazo del servidor (`401`, `403`, `404`) en títulos y mensajes claros.
 */
function describeUnauthorizedPayload(payload: WebGameUnauthorizedPayload): {
  title: string;
  message: string;
} {
  switch (payload.code) {
    case 'MISSING_CREDENTIALS':
    case 'INVALID_TOKEN':
    case 'INVALID_API_KEY':
      return {
        title: 'Sesión requerida (401)',
        message:
          payload.message ||
          'Tu sesión expiró o falta el token de acceso. Abre Rey de la Colina VS desde tu panel de TikSync o presiona Reintentar.',
      };
    case 'SUBSCRIPTION_REQUIRED':
    case 'ACCOUNT_DISABLED':
      return {
        title: 'Suscripción Inactiva (403)',
        message:
          payload.message ||
          'Activa un plan que incluya Rey de la Colina VS en apptiksync.com (o inicia sesión como ADMIN) para habilitar el juego en vivo.',
      };
    case 'GAME_NOT_FOUND':
    case 'GAME_DISABLED':
    case 'USER_NOT_FOUND':
      return {
        title: 'Juego no disponible (404)',
        message:
          payload.message ||
          'No se encontró "Rey de la Colina VS" activo en el servidor. Verifica que el juego esté registrado y habilitado, luego presiona Reintentar.',
      };
    default:
      return {
        title: 'Acceso restringido',
        message:
          payload.message ||
          'No se pudo validar tu acceso a Rey de la Colina VS. Presiona Reintentar.',
      };
  }
}

function bootstrapKingOfTheHill(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('No se encontró #game-canvas en index.html');
  }

  let prefs: StreamerPreferences = loadPreferences();
  const sound = new SoundEngine(prefs.muted);

  const sdkClient = new TikSyncWebClient({
    gameSlug: 'king-of-the-hill',
    token: readLocalStorageTokenFallback(),
    autoConnect: false,
    autoReadBrowserUrl: true,
    scrubUrlSecrets: true,
    autoAckEvents: true,
  });

  // Vista previa local opcional únicamente con `?preview=local` en localhost
  const urlParams = new URLSearchParams(window.location.search);
  const isLocalPreview =
    urlParams.get('preview') === 'local' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  let ui!: ClientUI;
  let engine!: KingHillEngine;
  let alertSeq = 1;
  let subscriptionCheckTimer: number | null = null;

  const clearSubscriptionCheckTimer = (): void => {
    if (subscriptionCheckTimer !== null) {
      window.clearTimeout(subscriptionCheckTimer);
      subscriptionCheckTimer = null;
    }
  };

  // Garantiza que la pantalla jamás quede colgada en "Verificando suscripción..."
  const startSubscriptionCheckTimer = (): void => {
    clearSubscriptionCheckTimer();
    subscriptionCheckTimer = window.setTimeout(() => {
      subscriptionCheckTimer = null;
      if (isLocalPreview || ui.isSubscriptionAuthorized()) return;
      if (sdkClient.getSubscriptionState() === 'CHECKING') {
        engine.setSubscriptionLocked(true);
        ui.setConnectionError(
          'Tiempo de espera agotado al verificar tu suscripción con TikSync Live. Comprueba tu conexión y presiona Reintentar.',
          'Tiempo de espera agotado',
        );
      }
    }, 9000);
  };

  const handleUnauthorizedOrBlocked = (payload: WebGameUnauthorizedPayload): void => {
    if (isLocalPreview) return;
    clearSubscriptionCheckTimer();
    engine.setSubscriptionLocked(true);
    const { title, message } = describeUnauthorizedPayload(payload);
    ui.setSubscriptionBlocked(message, title);
  };

  const dispatchAction = (
    actionKey: KingHillActionKey,
    viewer: ViewerAttribution,
    params: Record<string, unknown> = {},
    giftImageUrl?: string | null,
  ): void => {
    const meta = KING_HILL_ACTIONS_META[actionKey];
    engine.executeAction(actionKey, viewer, params);
    ui.pushActionAlert({
      id: `alert-${alertSeq++}`,
      actionKey,
      title: meta.shortLabel,
      subtitle: meta.label,
      emoji: meta.emoji,
      category: meta.category,
      username: viewer.username.replace(/^@+/, '') || 'espectador',
      avatarUrl: viewer.avatarUrl ?? null,
      giftImageUrl: giftImageUrl ?? null,
      flag: prefs.flagCommentsEnabled ? viewer.country?.flag ?? null : null,
    });
  };

  engine = new KingHillEngine(canvas, prefs, sound, {
    onHudUpdate: (snapshot) => {
      ui?.updateHud(snapshot);
    },
    onWinCelebration: (payload) => {
      ui?.showWinCelebration(payload);
    },
    onWinInterrupted: (username) => {
      ui?.triggerWinInterrupted(username);
    },
  });

  ui = new ClientUI(prefs, {
    onPrefsChanged: (next) => {
      prefs = { ...next };
      savePreferences(prefs);
      engine.applyPreferences(prefs);
    },
    onSimulateAction: (actionKey) => {
      sound.unlock();
      dispatchAction(actionKey, randomDemoViewer(prefs.flagCommentsEnabled), {});
    },
    onSimulateFlagChat: () => {
      sound.unlock();
      const demo = randomDemoViewer(true);
      if (demo.country) {
        engine.registerChatViewer(demo, demo.country);
        ui.pushFlagBubble(demo.username, demo.country, `¡Arriba ${demo.country.name}! ${demo.country.flag}`);
        if (prefs.chatCountryChallenges) {
          engine.executeAction('CHALLENGE_PUSH', demo, {});
        }
      }
    },
    onResetRound: () => {
      sound.unlock();
      ui.hideWinCountdownUi();
      engine.resetRound();
    },
    onResetHallOfFame: () => {
      sound.unlock();
      ui.hideWinCountdownUi();
      engine.resetHallOfFame();
    },
    onSyncRules: () => {
      sdkClient.requestConfig();
      ui.showBanner('📡 TIKSYNC', 'Reglas Sincronizadas', 'Actualizado desde tu panel web', 1600);
    },
    onCopyObsUrl: () => {
      const obsUrl = sdkClient.buildObsBrowserSourceUrl();
      if (!obsUrl) {
        ui.showBanner(
          '⚠️ URL OBS',
          'Abre desde TikSync',
          'Inicia el juego desde tu panel web para generar la URL autenticada de OBS',
          2400,
        );
        return;
      }
      void navigator.clipboard
        .writeText(obsUrl)
        .then(() =>
          ui.showBanner(
            '📋 OBS LISTO',
            'URL Copiada',
            'Pégala en OBS Browser Source (16:9 o 9:16)',
            2000,
          ),
        )
        .catch(() =>
          ui.showBanner('⚠️ ERROR', 'No se pudo copiar', 'Copia manualmente la dirección actual', 2000),
        );
    },
    onRecheckSubscription: async () => {
      clearSubscriptionCheckTimer();
      try {
        const result = await sdkClient.recheckSubscription(8000);
        if (!result.active && !isLocalPreview) {
          engine.setSubscriptionLocked(true);
          if (result.code === 'NETWORK_ERROR' || result.code === 'TIMEOUT') {
            ui.setConnectionError(result.message);
          } else {
            const desc = describeUnauthorizedPayload({
              code: result.code ?? 'SUBSCRIPTION_REQUIRED',
              message: result.message,
              gameId: null,
              timestamp: new Date().toISOString(),
            });
            ui.setSubscriptionBlocked(desc.message, desc.title);
          }
        }
        ui.setRecheckFeedback(result.message);
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo verificar la suscripción. Presiona Reintentar.';
        if (!isLocalPreview) {
          engine.setSubscriptionLocked(true);
          ui.setConnectionError(msg);
        }
        ui.setRecheckFeedback(msg);
      }
    },
    onToggleMute: () => {
      sound.unlock();
      prefs.muted = !prefs.muted;
      sound.setMuted(prefs.muted);
      savePreferences(prefs);
      ui.updatePrefs(prefs);
    },
  });

  // Registrar las 10 acciones oficiales en @tiksync/web-sdk
  const handleSdkEvent = (event: WebGameEventPayload): boolean => {
    const resolved = resolveKingHillActionKey(event.actionKey);
    if (!resolved) return false;
    sound.unlock();
    const viewer: ViewerAttribution = {
      username: event.source.tiktokUser || 'espectador',
      displayName: event.source.tiktokDisplayName,
      avatarUrl: event.source.avatarUrl ?? null,
    };
    dispatchAction(
      resolved,
      viewer,
      (event.params as Record<string, unknown>) ?? {},
      event.source.giftImageUrl ?? null,
    );
    return true;
  };

  for (const actionKey of ALL_KING_HILL_ACTIONS) {
    sdkClient.registerAction(actionKey, handleSdkEvent);
  }

  // Comentarios del chat: detectan países/banderas y nutren el pool de BOMBARDMENT_CROWD
  sdkClient.onChat((chat) => {
    const detectedCountry = prefs.flagCommentsEnabled
      ? parseCountryFromComment(chat.comment)
      : null;

    const viewer: ViewerAttribution = {
      username: chat.tiktokUser || 'espectador',
      displayName: chat.tiktokDisplayName,
      avatarUrl: chat.avatarUrl ?? null,
      country: detectedCountry,
    };

    engine.registerChatViewer(viewer, detectedCountry);

    if (detectedCountry && prefs.flagCommentsEnabled) {
      ui.pushFlagBubble(viewer.username, detectedCountry, chat.comment);
      if (prefs.chatCountryChallenges) {
        sound.unlock();
        engine.executeAction('CHALLENGE_PUSH', viewer, {});
      }
    }
  });

  sdkClient.onStatusChange((status, detail) => {
    ui.updateConnectionStatus(status, detail);
    if (
      (status === 'ERROR' || status === 'DISCONNECTED') &&
      !isLocalPreview &&
      !ui.isSubscriptionAuthorized()
    ) {
      clearSubscriptionCheckTimer();
      engine.setSubscriptionLocked(true);
      ui.setConnectionError(
        detail ||
          'No se pudo conectar con el servidor de TikSync. Revisa tu conexión y presiona Reintentar.',
      );
    }
  });

  sdkClient.onError((err) => {
    if (isLocalPreview || ui.isSubscriptionAuthorized()) return;
    clearSubscriptionCheckTimer();
    engine.setSubscriptionLocked(true);
    ui.setConnectionError(
      err.message ||
        'Error de red al conectar con TikSync Live. Presiona Reintentar.',
    );
  });

  sdkClient.onConnected((info) => {
    clearSubscriptionCheckTimer();
    engine.setSubscriptionLocked(false);
    const label = info.tiktokUsername
      ? `Conectado a @${info.tiktokUsername} (${info.gameName})`
      : `Conectado a TikSync (${info.gameName})`;
    ui.setSubscriptionAuthorized(label);
  });

  sdkClient.onConfig((config) => {
    if (!config.isAuthorized || !config.hasActiveSubscription) {
      handleUnauthorizedOrBlocked({
        code: 'SUBSCRIPTION_REQUIRED',
        message:
          'Suscripción inactiva — Activa un plan que incluya Rey de la Colina VS en apptiksync.com para habilitar el juego en vivo.',
        gameId: config.gameId,
        timestamp: config.serverTime,
      });
      return;
    }
    clearSubscriptionCheckTimer();
    engine.setSubscriptionLocked(false);
    ui.applySyncedConfig(config);
  });

  sdkClient.onSubscriptionInactive(handleUnauthorizedOrBlocked);
  sdkClient.onUnauthorized(handleUnauthorizedOrBlocked);

  // Atajos de teclado amigables para OBS
  window.addEventListener('keydown', (ev) => {
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    const key = ev.key.toLowerCase();
    if (key === 'p') {
      ui.togglePanel();
    } else if (key === 'escape') {
      ui.closePanel();
    } else if (key === 'o') {
      prefs.showOverlay = !prefs.showOverlay;
      savePreferences(prefs);
      ui.updatePrefs(prefs);
    } else if (key === 'm') {
      sound.unlock();
      prefs.muted = !prefs.muted;
      sound.setMuted(prefs.muted);
      savePreferences(prefs);
      ui.updatePrefs(prefs);
    } else if (key === 'r') {
      if (ui.isSubscriptionAuthorized()) {
        sound.unlock();
        ui.hideWinCountdownUi();
        engine.resetRound();
      }
    } else if (key === 'h') {
      ui.toggleCornerControls();
    }
  });

  window.addEventListener('pointerdown', () => sound.unlock(), { once: true });

  engine.start();

  if (isLocalPreview) {
    engine.setSubscriptionLocked(false);
    ui.setSubscriptionAuthorized('Modo Vista Previa Local (?preview=local)');
    ui.updateConnectionStatus('CONNECTED');
  } else {
    engine.setSubscriptionLocked(true);
    ui.setCheckingSubscription();
    startSubscriptionCheckTimer();
    sdkClient.connect();
  }
}

bootstrapKingOfTheHill();
