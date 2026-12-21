import './style.css';
import { TikSyncWebClient, type WebGameEventPayload } from '@tiksync/web-sdk';
import { ClientUI } from './ClientUI';
import { LavaClimbEngine } from './LavaClimbEngine';
import { SoundEngine } from './SoundEngine';
import { loadPreferences, savePreferences } from './storage';
import {
  ALL_LAVA_CLIMB_ACTIONS,
  LAVA_CLIMB_ACTIONS_META,
  resolveLavaClimbActionKey,
  type LavaClimbActionKey,
  type StreamerPreferences,
  type ViewerAttribution,
} from './types';

const DEMO_VIEWERS: readonly string[] = [
  'camila_live',
  'mateo_pro',
  'sofia_tk',
  'diego_lava',
  'valen_ve',
  'carlos_mx',
  'luna_gg',
  'sebas_co',
  'andrea_cl',
  'alex_stream',
];

function randomDemoViewer(): ViewerAttribution {
  const username = DEMO_VIEWERS[Math.floor(Math.random() * DEMO_VIEWERS.length)] ?? 'espectador';
  return {
    username,
    displayName: username,
    avatarUrl: null,
  };
}

function bootstrapLavaClimb(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('No se encontró #game-canvas en index.html');
  }

  let prefs: StreamerPreferences = loadPreferences();
  const sound = new SoundEngine(prefs.muted);

  const sdkClient = new TikSyncWebClient({
    gameSlug: 'lava-climb',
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
  let engine!: LavaClimbEngine;
  let alertSeq = 1;
  let subscriptionCheckTimer: number | null = null;

  const clearSubscriptionCheckTimer = (): void => {
    if (subscriptionCheckTimer !== null) {
      window.clearTimeout(subscriptionCheckTimer);
      subscriptionCheckTimer = null;
    }
  };

  const startSubscriptionCheckTimer = (): void => {
    clearSubscriptionCheckTimer();
    subscriptionCheckTimer = window.setTimeout(() => {
      subscriptionCheckTimer = null;
      if (isLocalPreview || ui.isSubscriptionAuthorized()) return;
      if (sdkClient.getSubscriptionState() === 'CHECKING') {
        engine.setSubscriptionLocked(true);
        ui.setConnectionError(
          'Tiempo de espera agotado al verificar la suscripción con TikSync. Presiona el botón para reintentar.',
        );
      }
    }, 10000);
  };

  const dispatchAction = (
    actionKey: LavaClimbActionKey,
    viewer: ViewerAttribution,
    params: Record<string, unknown> = {},
    giftImageUrl?: string | null,
  ): void => {
    const meta = LAVA_CLIMB_ACTIONS_META[actionKey];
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

  engine = new LavaClimbEngine(canvas, prefs, sound, {
    onHudUpdate: (snapshot) => {
      ui?.updateHud(snapshot);
    },
    onStatsChanged: (wins, bestHeight) => {
      prefs.wins = wins;
      prefs.bestHeight = bestHeight;
      savePreferences(prefs);
    },
    onRunOutcome: (outcome) => {
      ui?.showRunOutcome(outcome);
    },
    onModeChanged: (isAutoMode) => {
      ui?.setAutoModeState(isAutoMode);
    },
    onWinInterrupted: (username) => {
      ui?.triggerWinInterrupted(username);
    },
  });

  // Estado combinado de teclado + controles táctiles para evitar bloqueos al combinarlos
  const leftKeysDown = new Set<string>();
  const rightKeysDown = new Set<string>();
  const jumpKeysDown = new Set<string>();
  let touchLeftActive = false;
  let touchRightActive = false;

  const syncDirectionalInput = (): void => {
    engine.setMoveLeft(leftKeysDown.size > 0 || touchLeftActive);
    engine.setMoveRight(rightKeysDown.size > 0 || touchRightActive);
  };

  const clearAllManualInputs = (): void => {
    leftKeysDown.clear();
    rightKeysDown.clear();
    jumpKeysDown.clear();
    touchLeftActive = false;
    touchRightActive = false;
    engine.clearManualInput();
  };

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
    onSimulateChat: (comment) => {
      const demo = randomDemoViewer();
      ui.pushChatReaction({
        tiktokUser: demo.username,
        avatarUrl: null,
        comment,
      });
    },
    onResetClimb: () => {
      sound.unlock();
      ui.hideWinCountdownUi();
      engine.resetClimb(false);
    },
    onResetWins: () => {
      sound.unlock();
      ui.hideWinCountdownUi();
      prefs.wins = 0;
      prefs.bestHeight = 0;
      savePreferences(prefs);
      engine.resetClimb(true);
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
        const result = await sdkClient.recheckSubscription();
        if (!result.active && !isLocalPreview) {
          engine.setSubscriptionLocked(true);
          if (result.code === 'NETWORK_ERROR' || result.code === 'TIMEOUT') {
            ui.setConnectionError(result.message);
          } else {
            ui.setSubscriptionBlocked(result.message);
          }
        }
        ui.setRecheckFeedback(result.message);
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo verificar la suscripción. Intenta nuevamente.';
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
    onToggleAutoMode: () => {
      sound.unlock();
      engine.toggleAutoMode();
    },
    onSetAutoMode: (isAuto) => {
      sound.unlock();
      engine.setAutoMode(isAuto, true);
    },
    onTouchLeftChange: (active) => {
      if (active) sound.unlock();
      touchLeftActive = active;
      syncDirectionalInput();
    },
    onTouchRightChange: (active) => {
      if (active) sound.unlock();
      touchRightActive = active;
      syncDirectionalInput();
    },
    onTouchJumpPress: () => {
      sound.unlock();
      engine.pressJump();
    },
    onTouchJumpRelease: () => {
      if (jumpKeysDown.size === 0) {
        engine.releaseJump();
      }
    },
    onPanelVisibilityChanged: (open) => {
      if (open) {
        clearAllManualInputs();
      }
    },
  });

  // Registrar las 10 acciones oficiales en @tiksync/web-sdk
  const handleSdkEvent = (event: WebGameEventPayload): boolean => {
    const resolved = resolveLavaClimbActionKey(event.actionKey);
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

  for (const actionKey of ALL_LAVA_CLIMB_ACTIONS) {
    sdkClient.registerAction(actionKey, handleSdkEvent);
  }

  // Reacciones en vivo del chat como burbujas flotantes
  sdkClient.onChat((chat) => {
    ui.pushChatReaction(chat);
  });

  sdkClient.onStatusChange((status, detail) => {
    ui.updateConnectionStatus(status, detail);
    if (status === 'ERROR' && !isLocalPreview && !ui.isSubscriptionAuthorized()) {
      clearSubscriptionCheckTimer();
      engine.setSubscriptionLocked(true);
      ui.setConnectionError(
        detail ||
          'No se pudo conectar con el servidor de TikSync. Revisa tu conexión e intenta nuevamente.',
      );
    }
  });

  sdkClient.onError((err) => {
    if (isLocalPreview || ui.isSubscriptionAuthorized()) return;
    clearSubscriptionCheckTimer();
    engine.setSubscriptionLocked(true);
    ui.setConnectionError(
      err.message ||
        'No se pudo conectar con el servidor de TikSync. Revisa tu conexión e intenta nuevamente.',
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
      if (isLocalPreview) return;
      clearSubscriptionCheckTimer();
      engine.setSubscriptionLocked(true);
      ui.setSubscriptionBlocked(
        'Suscripción inactiva — Activa un plan que incluya Lava Climb TikTok en apptiksync.com para habilitar las interacciones en vivo.',
      );
      return;
    }
    clearSubscriptionCheckTimer();
    engine.setSubscriptionLocked(false);
    ui.applySyncedConfig(config);
  });

  sdkClient.onSubscriptionInactive((payload) => {
    if (isLocalPreview) return;
    clearSubscriptionCheckTimer();
    engine.setSubscriptionLocked(true);
    ui.setSubscriptionBlocked(payload.message);
  });

  sdkClient.onUnauthorized((payload) => {
    if (isLocalPreview) return;
    clearSubscriptionCheckTimer();
    engine.setSubscriptionLocked(true);
    ui.setSubscriptionBlocked(payload.message);
  });

  // Controles de juego Manual + Atajos de teclado amigables para OBS
  const isLeftCode = (code: string, key: string): boolean =>
    code === 'ArrowLeft' || code === 'KeyA' || key === 'arrowleft' || key === 'a';
  const isRightCode = (code: string, key: string): boolean =>
    code === 'ArrowRight' || code === 'KeyD' || key === 'arrowright' || key === 'd';
  const isJumpCode = (code: string, key: string): boolean =>
    code === 'Space' || code === 'KeyW' || code === 'ArrowUp' || key === ' ' || key === 'w' || key === 'arrowup';

  window.addEventListener('keydown', (ev) => {
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    const code = ev.code;
    const key = ev.key.toLowerCase();

    // Tecla rápida Tab para alternar entre Modo Manual y Modo Auto
    if (code === 'Tab' || key === 'tab') {
      if (!ui.isSubscriptionAuthorized() || ui.isPanelOpen()) return;
      ev.preventDefault();
      if (!ev.repeat) {
        sound.unlock();
        engine.toggleAutoMode();
      }
      return;
    }

    // Controles Manuales de movimiento y salto (activos cuando no está abierto el Panel)
    if (ui.isSubscriptionAuthorized() && !ui.isPanelOpen()) {
      if (isLeftCode(code, key)) {
        ev.preventDefault();
        sound.unlock();
        leftKeysDown.add(code);
        syncDirectionalInput();
        return;
      }
      if (isRightCode(code, key)) {
        ev.preventDefault();
        sound.unlock();
        rightKeysDown.add(code);
        syncDirectionalInput();
        return;
      }
      if (isJumpCode(code, key)) {
        ev.preventDefault();
        sound.unlock();
        const isFirstPress = !ev.repeat && !jumpKeysDown.has(code);
        jumpKeysDown.add(code);
        if (isFirstPress) {
          engine.pressJump();
        }
        return;
      }
    }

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
    } else if (key === 'r') {
      sound.unlock();
      ui.hideWinCountdownUi();
      engine.resetClimb(false);
    }
  });

  window.addEventListener('keyup', (ev) => {
    const code = ev.code;
    const key = ev.key.toLowerCase();

    if (isLeftCode(code, key)) {
      leftKeysDown.delete(code);
      syncDirectionalInput();
    } else if (isRightCode(code, key)) {
      rightKeysDown.delete(code);
      syncDirectionalInput();
    } else if (isJumpCode(code, key)) {
      jumpKeysDown.delete(code);
      if (jumpKeysDown.size === 0) {
        engine.releaseJump();
      }
    }
  });

  window.addEventListener('blur', () => clearAllManualInputs());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearAllManualInputs();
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

bootstrapLavaClimb();
