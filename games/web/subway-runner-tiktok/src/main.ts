import './style.css';
import { TikSyncWebClient } from '@tiksync/web-sdk';
import { ActionHandlers } from './ActionHandlers';
import { ClientUI } from './ClientUI';
import { SoundEngine } from './SoundEngine';
import { loadPreferences, savePreferences } from './storage';
import { SubwayRunnerEngine } from './SubwayRunnerEngine';
import type { StreamerPreferences, SubwayActionKey, ViewerAttribution } from './types';

const DEMO_VIEWERS: readonly string[] = [
  'camila_live',
  'mateo_vzla',
  'goku_ssj',
  'gojo_satoru',
  'sofia_gamer',
  'diego_runner',
  'luna_neon',
  'carlos_mx',
  'valen_tk',
  'naruto_9tails',
];

function randomDemoViewer(): ViewerAttribution {
  const username = DEMO_VIEWERS[Math.floor(Math.random() * DEMO_VIEWERS.length)] ?? 'espectador';
  return {
    username,
    displayName: username,
    avatarUrl: null,
  };
}

function bootstrapSubwayRunner(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('No se encontró #game-canvas en index.html');
  }

  let prefs: StreamerPreferences = loadPreferences();
  const sound = new SoundEngine(prefs.muted);

  const sdkClient = new TikSyncWebClient({
    gameSlug: 'subway-runner-tiktok',
    autoConnect: false,
    autoReadBrowserUrl: true,
    scrubUrlSecrets: true,
    autoAckEvents: true,
  });

  // Modo de prueba local opcional únicamente con `?preview=local` en desarrollo
  const urlParams = new URLSearchParams(window.location.search);
  const isLocalPreview =
    urlParams.get('preview') === 'local' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  let ui!: ClientUI;
  let engine!: SubwayRunnerEngine;
  let actions!: ActionHandlers;

  engine = new SubwayRunnerEngine(canvas, prefs, sound, {
    onHudUpdate: (snapshot) => {
      ui.updateHud(snapshot);
    },
    onRoundVictory: (payload) => {
      prefs.wins = payload.wins;
      savePreferences(prefs);
      ui.showVictoryBanner(payload);
    },
    onPlayerImpact: (kind) => {
      if (kind === 'shield_blocked') {
        ui.showQuickBanner('🛡️ INFINITO GOJO', '¡CHOQUE ABSORBIDO!', 'La barrera destruyó el obstáculo', 1800);
      } else if (kind === 'kurama_revived') {
        ui.showQuickBanner('🦊 SALVAVIDAS KURAMA', '¡REVIVISTE AL 100%!', 'Onda naranja despejó las vías', 2200);
      } else if (kind === 'tornado_pushed') {
        ui.showQuickBanner('🌪️ TORNADO', '¡EMPUJADO!', 'Velocidad reducida temporalmente', 1600);
      } else {
        ui.showQuickBanner('💥 ¡IMPACTO!', '-180 METROS', '¡Esquiva trenes y sabotajes!', 1500);
      }
    },
    onWinInterrupted: (username) => {
      ui.triggerWinInterrupted(username);
    },
  });

  actions = new ActionHandlers(engine, {
    onActionAlert: (alert) => {
      ui.pushActionAlert(alert);
    },
  });

  ui = new ClientUI(prefs, {
    onPrefsChanged: (next) => {
      prefs = { ...next };
      savePreferences(prefs);
      engine.applyPreferences(prefs);
    },
    onSimulateAction: (actionKey: SubwayActionKey) => {
      sound.unlock();
      actions.execute(actionKey, randomDemoViewer(), {});
    },
    onSimulateChat: (comment: string) => {
      sound.unlock();
      const viewer = randomDemoViewer();
      ui.pushChatReaction({
        tiktokUser: viewer.username,
        avatarUrl: null,
        comment,
      });
    },
    onRestartRound: () => {
      sound.unlock();
      ui.hideWinCountdownOverlays();
      engine.resetRound(true);
    },
    onResetWins: () => {
      sound.unlock();
      ui.hideWinCountdownOverlays();
      prefs.wins = 0;
      savePreferences(prefs);
      engine.applyPreferences(prefs);
      engine.resetRound(false);
    },
    onSyncRules: () => {
      sdkClient.requestConfig();
      ui.showQuickBanner('📡 TIKSYNC', 'Reglas Actualizadas', 'Sincronizado con tu panel web', 1600);
    },
    onCopyObsUrl: () => {
      const obsUrl = sdkClient.buildObsBrowserSourceUrl();
      if (!obsUrl) {
        ui.showQuickBanner(
          '⚠️ URL OBS',
          'Abre desde TikSync',
          'Inicia el juego desde tu panel para generar URL OBS autenticada',
          2400,
        );
        return;
      }
      void navigator.clipboard
        .writeText(obsUrl)
        .then(() =>
          ui.showQuickBanner('📋 OBS LISTO', 'URL Copiada', 'Pégala en OBS Browser Source (9:16 o 16:9)', 2000),
        )
        .catch(() =>
          ui.showQuickBanner('⚠️ ERROR', 'No se pudo copiar', 'Copia manualmente la dirección actual', 2000),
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

  // Vincular las 12 acciones + alias con @tiksync/web-sdk
  actions.bindToSdk(sdkClient);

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

  sdkClient.onChat((chat) => {
    ui.pushChatReaction(chat);
  });

  sdkClient.onSubscriptionInactive((payload) => {
    if (isLocalPreview) return;
    engine.setSubscriptionLocked(true);
    ui.setSubscriptionBlocked(payload.message);
  });

  // Atajos OBS-friendly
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

  // Arrancar motor 3D y conexión SDK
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

bootstrapSubwayRunner();
