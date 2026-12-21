import './style.css';
import { TikSyncWebClient, type WebGameEventPayload } from '@tiksync/web-sdk';
import { ClientUI } from './ClientUI';
import { PenaltyEngine } from './PenaltyEngine';
import { SoundEngine } from './SoundEngine';
import { loadPreferences, savePreferences } from './storage';
import {
  ALL_PENALTY_ACTIONS,
  PENALTY_ACTIONS_META,
  resolvePenaltyActionKey,
  type PenaltyActionKey,
  type ShotZoneId,
  type StreamerPreferences,
  type ViewerAttribution,
} from './types';

const DEMO_VIEWERS: readonly string[] = [
  'camila_gol',
  'mateo_10',
  'sofia_live',
  'diego_cr7',
  'luna_fut',
  'carlos_mx',
  'valen_ve',
  'alex_pro',
  'andrea_cl',
  'sebas_co',
];

function randomDemoViewer(): ViewerAttribution {
  const username = DEMO_VIEWERS[Math.floor(Math.random() * DEMO_VIEWERS.length)] ?? 'espectador';
  return {
    username,
    displayName: username,
    avatarUrl: null,
  };
}

function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Interpreta un comentario del chat de TikTok Live:
 * - Detecta zona explícita `1` a `5` (o frases como "arriba izq", "centro", "abajo der").
 * - Detecta palabras clave configurables por el streamer (ej. `gol, penal, tiro`).
 * - Si `anyCommentShoots` está activo, dispara a zona aleatoria.
 */
function parseChatShot(
  rawComment: string,
  prefs: StreamerPreferences,
): { shouldShoot: boolean; zone?: ShotZoneId } {
  if (!prefs.chatEnabled) {
    return { shouldShoot: false };
  }

  const normalized = normalizeText(rawComment);
  if (!normalized) return { shouldShoot: false };

  // 1) Coincidencia directa con zona 1..5
  const zoneMatch = normalized.match(/(?:^|\s|#|zona\s*)([1-5])(?=$|\s|[!?.])/);
  if (zoneMatch?.[1]) {
    const z = Number.parseInt(zoneMatch[1], 10);
    if (z >= 1 && z <= 5) {
      return { shouldShoot: true, zone: z as ShotZoneId };
    }
  }

  // 2) Direcciones escritas en español
  if (normalized.includes('arriba izq') || normalized.includes('izq arriba')) {
    return { shouldShoot: true, zone: 1 };
  }
  if (normalized.includes('abajo izq') || normalized.includes('izq abajo')) {
    return { shouldShoot: true, zone: 2 };
  }
  if (normalized === 'centro' || normalized.includes('al centro')) {
    return { shouldShoot: true, zone: 3 };
  }
  if (normalized.includes('arriba der') || normalized.includes('der arriba')) {
    return { shouldShoot: true, zone: 4 };
  }
  if (normalized.includes('abajo der') || normalized.includes('der abajo')) {
    return { shouldShoot: true, zone: 5 };
  }

  // 3) Palabras clave configurables del streamer
  const keywords = prefs.chatKeywords
    .split(',')
    .map((k) => normalizeText(k))
    .filter((k) => k.length > 0);

  for (const kw of keywords) {
    if (normalized.includes(kw)) {
      return { shouldShoot: true };
    }
  }

  // 4) Modo opcional: cualquier comentario dispara
  if (prefs.anyCommentShoots) {
    return { shouldShoot: true };
  }

  return { shouldShoot: false };
}

function bootstrapPenaltyShootout(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('No se encontró #game-canvas en index.html');
  }

  let prefs: StreamerPreferences = loadPreferences();
  const sound = new SoundEngine(prefs.muted);

  const sdkClient = new TikSyncWebClient({
    gameSlug: 'penalty-shootout-vs',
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
  let engine!: PenaltyEngine;
  let alertSeq = 1;

  const dispatchAction = (
    actionKey: PenaltyActionKey,
    viewer: ViewerAttribution,
    params: Record<string, unknown> = {},
    giftImageUrl?: string | null,
  ): void => {
    const meta = PENALTY_ACTIONS_META[actionKey];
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
    });
  };

  engine = new PenaltyEngine(canvas, prefs, sound, {
    onHudUpdate: (snapshot) => {
      ui.updateHud(snapshot);
    },
    onWinsChanged: (wins) => {
      prefs.wins = wins;
      savePreferences(prefs);
    },
    onWinCelebration: (payload) => {
      ui.showWinCelebration(payload);
    },
    onWinInterrupted: (username) => {
      ui.triggerWinInterrupted(username);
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
      dispatchAction(actionKey, randomDemoViewer(), {});
    },
    onSimulateChat: (zone) => {
      sound.unlock();
      engine.shootFromChat(randomDemoViewer(), zone);
    },
    onResetRound: () => {
      sound.unlock();
      ui.hideWinCountdownOverlays();
      engine.resetRound();
    },
    onResetSession: () => {
      sound.unlock();
      ui.hideWinCountdownOverlays();
      prefs.wins = 0;
      savePreferences(prefs);
      engine.resetAllSession();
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
      const result = await sdkClient.recheckSubscription();
      ui.setRecheckFeedback(result.message);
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
    const resolved = resolvePenaltyActionKey(event.actionKey);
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

  for (const actionKey of ALL_PENALTY_ACTIONS) {
    sdkClient.registerAction(actionKey, handleSdkEvent);
  }

  // Comentarios del chat (1–5 o palabras clave configurables) disparan penales con avatar del espectador
  sdkClient.onChat((chat) => {
    const parsed = parseChatShot(chat.comment, prefs);
    if (!parsed.shouldShoot) return;
    sound.unlock();
    engine.shootFromChat(
      {
        username: chat.tiktokUser || 'espectador',
        displayName: chat.tiktokDisplayName,
        avatarUrl: chat.avatarUrl ?? null,
      },
      parsed.zone,
    );
  });

  sdkClient.onStatusChange((status, detail) => {
    ui.updateConnectionStatus(status, detail);
  });

  sdkClient.onConnected((info) => {
    engine.setSubscriptionLocked(false);
    const label = info.tiktokUsername
      ? `Conectado a @${info.tiktokUsername} (${info.gameName})`
      : `Conectado a TikSync (${info.gameName})`;
    ui.setSubscriptionAuthorized(label);
  });

  sdkClient.onConfig((config) => {
    engine.setSubscriptionLocked(false);
    ui.applySyncedConfig(config);
  });

  sdkClient.onSubscriptionInactive((payload) => {
    if (isLocalPreview) return;
    engine.setSubscriptionLocked(true);
    ui.setSubscriptionBlocked(payload.message);
  });

  // Atajos de teclado amigables para OBS y pruebas rápidas
  window.addEventListener('keydown', (ev) => {
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    const key = ev.key.toLowerCase();
    if (key >= '1' && key <= '5') {
      sound.unlock();
      engine.shootFromChat(randomDemoViewer(), Number.parseInt(key, 10) as ShotZoneId);
    } else if (key === 'p') {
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
    sdkClient.connect();
  }
}

bootstrapPenaltyShootout();
