import './style.css';
import { TikSyncWebClient, type WebGameEventPayload } from '@tiksync/web-sdk';
import { ClientUI } from './ClientUI';
import { PlinkoEngine } from './PlinkoEngine';
import { SoundEngine } from './SoundEngine';
import { loadPreferences, savePreferences } from './storage';
import {
  ALL_PLINKO_ACTIONS,
  PLINKO_ACTIONS_META,
  resolvePlinkoActionKey,
  type PlinkoActionKey,
  type StreamerPreferences,
  type ViewerAttribution,
} from './types';

const DEMO_VIEWERS: readonly string[] = [
  'camila_live',
  'mateo_vzla',
  'sofia_neon',
  'diego_pro',
  'luna_arcade',
  'carlos_mx',
  'valen_tk',
  'alex_gamer',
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

function bootstrapPlinkoChaos(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('No se encontró #game-canvas en index.html');
  }

  let prefs: StreamerPreferences = loadPreferences();
  const sound = new SoundEngine(prefs.muted);

  const sdkClient = new TikSyncWebClient({
    gameSlug: 'plinko-chaos',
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
  let engine!: PlinkoEngine;
  let alertSeq = 1;

  const dispatchAction = (
    actionKey: PlinkoActionKey,
    viewer: ViewerAttribution,
    params: Record<string, unknown> = {},
    giftImageUrl?: string | null,
  ): void => {
    const meta = PLINKO_ACTIONS_META[actionKey];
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

  engine = new PlinkoEngine(canvas, prefs, sound, {
    onHudUpdate: (snapshot) => {
      ui.updateHud(snapshot);
    },
    onWinsChanged: (wins) => {
      prefs.wins = wins;
      savePreferences(prefs);
    },
    onGoalReached: (payload) => {
      ui.showGoalCelebration(payload);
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
    onSimulateChat: () => {
      sound.unlock();
      const viewer = randomDemoViewer();
      engine.spawnChatBall(viewer);
    },
    onClearBalls: () => {
      sound.unlock();
      engine.clearBalls();
    },
    onResetSession: () => {
      sound.unlock();
      ui.hideWinCountdownOverlays();
      prefs.wins = 0;
      savePreferences(prefs);
      engine.resetSession();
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
          ui.showBanner('📋 OBS LISTO', 'URL Copiada', 'Pégala en OBS Browser Source (9:16)', 2000),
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
    const resolved = resolvePlinkoActionKey(event.actionKey);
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

  for (const actionKey of ALL_PLINKO_ACTIONS) {
    sdkClient.registerAction(actionKey, handleSdkEvent);
  }

  // Comentarios del chat en vivo lanzan 1 bola con el avatar del espectador si autoChatBalls está activo
  sdkClient.onChat((chat) => {
    if (!prefs.autoChatBalls) return;
    sound.unlock();
    engine.spawnChatBall({
      username: chat.tiktokUser || 'espectador',
      displayName: chat.tiktokDisplayName,
      avatarUrl: chat.avatarUrl ?? null,
    });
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
    } else if (key === 'h') {
      ui.toggleCornerControls();
    }
  });

  window.addEventListener('pointerdown', () => sound.unlock(), { once: true });

  // Arrancar motor 60 FPS y conexión SDK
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

bootstrapPlinkoChaos();
