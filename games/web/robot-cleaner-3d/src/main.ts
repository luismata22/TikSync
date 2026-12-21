import './style.css';
import {
  TikSyncWebClient,
  type TikSyncWebConnectionStatus,
  type WebGameConfigPayload,
  type WebGameEventPayload,
  type WebGameRuleItem,
} from '@tiksync/web-sdk';
import { GiftListAutoScroller } from './giftAutoScroll';
import { RobotCleaner3DEngine } from './RobotCleaner3DEngine';
import { SoundEngine } from './SoundEngine';
import {
  DEFAULT_BASE_DIRT_CAPACITY,
  DEFAULT_WIN_TIMER_DURATION_SEC,
  loadStreamerPreferences,
  MAX_BASE_DIRT_CAPACITY,
  MAX_WIN_TIMER_DURATION_SEC,
  MIN_BASE_DIRT_CAPACITY,
  MIN_WIN_TIMER_DURATION_SEC,
  saveStreamerPreferences,
} from './storage';
import {
  formatCompactAmount,
  formatDirtCounter,
  formatSignedCompactAmount,
  getDirtStepForValue,
  resolveActionAmount,
} from './scoreUtils';
import type { EngineSnapshot, VictoryCallbackPayload } from './types';

function mustGetElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Elemento DOM requerido no encontrado: #${id}`);
  }
  return el as T;
}

const ACTION_ICONS: Record<string, string> = {
  MUD_SPLASH: '💩',
  SOCK_JAM: '🧦',
  TRASH_RAIN: '🗑️',
  SHRINK_ROBOT: '🔽',
  CONFUSE_PATH: '💫',
  MOUSE_INVASION: '🐭',
  GARBAGE_TRUCK: '🚛',
  MUD_BUCKETS: '🪣',
  OIL_SPILL: '🛢️',
  MISCHIEVOUS_PET: '🐾',
  DUST_TORNADO: '🌪️',
  ROBOT_SQUAD: '🤖',
  TURBO_BOOST: '🔥',
  MOP_MODE: '🧽',
  CLEAN_BOMB: '🫧',
  SHIELD_BUBBLE: '🛡️',
};

const SABOTAGE_ACTION_KEYS = new Set<string>([
  'MUD_SPLASH',
  'SOCK_JAM',
  'TRASH_RAIN',
  'SHRINK_ROBOT',
  'CONFUSE_PATH',
  'REVERSE_CONTROLS',
  'MOUSE_INVASION',
  'GARBAGE_TRUCK',
  'MUD_BUCKETS',
  'OIL_SPILL',
  'MISCHIEVOUS_PET',
  'DUST_TORNADO',
]);

function resolveColumnTitle(
  customLocal: string,
  serverTitle: string | undefined,
  defaultTitle: string,
): string {
  const localTrimmed = customLocal.trim();
  if (localTrimmed) return localTrimmed;
  const serverTrimmed = serverTitle?.trim() ?? '';
  if (serverTrimmed) {
    return serverTrimmed;
  }
  return defaultTitle;
}

function normalizeViewerHandle(username: string): string {
  const cleaned = username.trim().replace(/^@+/, '');
  return `@${cleaned || 'espectador'}`;
}

function formatEngagementTrigger(rule: WebGameRuleItem): { icon: string; label: string } {
  switch (rule.eventType) {
    case 'LIKE_THRESHOLD':
      return { icon: '❤️', label: `${formatCompactAmount(rule.threshold ?? 100)} LIKES` };
    case 'FOLLOW':
      return { icon: '➕', label: 'FOLLOW' };
    case 'SHARE':
      return { icon: '🔁', label: 'SHARE' };
    case 'CHAT_COMMAND': {
      const kw = rule.chatKeyword?.trim();
      return { icon: '💬', label: kw ? kw.toUpperCase() : 'CHAT' };
    }
    case 'JOIN':
      return { icon: '👋', label: 'JOIN' };
    default:
      return { icon: '⚡', label: rule.eventType };
  }
}

function bootstrapRobotCleaner3D(): void {
  const prefs = loadStreamerPreferences();
  const sound = new SoundEngine(prefs.muted);

  // Referencias DOM del HUD y paneles
  const workspaceShell = mustGetElement<HTMLDivElement>('workspace-shell');
  const canvas = mustGetElement<HTMLCanvasElement>('game-canvas');
  const connDot = mustGetElement<HTMLSpanElement>('conn-dot');
  const hudLevelText = mustGetElement<HTMLSpanElement>('hud-level-text');
  const hudWinsText = mustGetElement<HTMLSpanElement>('hud-wins-text');
  const dirtCounterCard = mustGetElement<HTMLDivElement>('dirt-counter-card');
  const hudDirtValue = mustGetElement<HTMLSpanElement>('hud-dirt-value');
  const hudDirtBar = mustGetElement<HTMLDivElement>('hud-dirt-bar');
  const hudDirtPercent = mustGetElement<HTMLSpanElement>('hud-dirt-percent');
  const activeEffectsBar = mustGetElement<HTMLDivElement>('active-effects-bar');

  const floatingScoreLayer = mustGetElement<HTMLDivElement>('floating-score-layer');

  const winInterruptFlash = mustGetElement<HTMLDivElement>('win-interrupt-flash');
  const winCountdownOverlay = mustGetElement<HTMLDivElement>('win-countdown-overlay');
  const winCountdownValue = mustGetElement<HTMLDivElement>('win-countdown-value');
  const winCountdownBar = mustGetElement<HTMLDivElement>('win-countdown-bar');

  const centerAlert = mustGetElement<HTMLDivElement>('center-alert');
  const centerAlertTitle = mustGetElement<HTMLDivElement>('center-alert-title');
  const centerAlertSubtitle = mustGetElement<HTMLDivElement>('center-alert-subtitle');

  const alertsStack = mustGetElement<HTMLElement>('alerts-stack');
  const celebrationBanner = mustGetElement<HTMLDivElement>('celebration-banner');
  const celebrationBadge = mustGetElement<HTMLDivElement>('celebration-badge');
  const celebrationTitle = mustGetElement<HTMLHeadingElement>('celebration-title');
  const celebrationSubtitle = mustGetElement<HTMLParagraphElement>('celebration-subtitle');

  const giftsOverlay = mustGetElement<HTMLElement>('gifts-overlay');
  const sabotageGroup = mustGetElement<HTMLDivElement>('gifts-sabotage-group');
  const helpGroup = mustGetElement<HTMLDivElement>('gifts-help-group');
  const overlaySabotageTitle = mustGetElement<HTMLSpanElement>('overlay-sabotage-title');
  const overlayHelpTitle = mustGetElement<HTMLSpanElement>('overlay-help-title');
  const overlaySabotageEngagement = mustGetElement<HTMLDivElement>('overlay-sabotage-engagement');
  const overlayHelpEngagement = mustGetElement<HTMLDivElement>('overlay-help-engagement');
  const overlaySabotageList = mustGetElement<HTMLDivElement>('overlay-sabotage-list');
  const overlayHelpList = mustGetElement<HTMLDivElement>('overlay-help-list');

  const giftAutoScroller = new GiftListAutoScroller(3400);
  giftAutoScroller.register(overlaySabotageList);
  giftAutoScroller.register(overlayHelpList);

  const cornerControls = mustGetElement<HTMLDivElement>('corner-controls');
  const btnOpenPanel = mustGetElement<HTMLButtonElement>('btn-open-panel');
  const btnToggleAuto = mustGetElement<HTMLButtonElement>('btn-toggle-auto');
  const autoIcon = mustGetElement<HTMLSpanElement>('auto-icon');
  const autoLabel = mustGetElement<HTMLSpanElement>('auto-label');
  const btnToggleMute = mustGetElement<HTMLButtonElement>('btn-toggle-mute');
  const muteIcon = mustGetElement<HTMLSpanElement>('mute-icon');

  // Panel de Configuración del Streamer
  const panelBackdrop = mustGetElement<HTMLDivElement>('streamer-panel-backdrop');
  const btnClosePanel = mustGetElement<HTMLButtonElement>('btn-close-panel');
  const panelConnSummary = mustGetElement<HTMLParagraphElement>('panel-conn-summary');
  const btnWinsDec = mustGetElement<HTMLButtonElement>('btn-wins-dec');
  const btnWinsInc = mustGetElement<HTMLButtonElement>('btn-wins-inc');
  const inputTargetWins = mustGetElement<HTMLInputElement>('input-target-wins');
  const chkWinTimerEnabled = mustGetElement<HTMLInputElement>('chk-win-timer-enabled');
  const btnWinTimerDec = mustGetElement<HTMLButtonElement>('btn-win-timer-dec');
  const btnWinTimerInc = mustGetElement<HTMLButtonElement>('btn-win-timer-inc');
  const inputWinTimerSec = mustGetElement<HTMLInputElement>('input-win-timer-sec');
  const btnDirtDec = mustGetElement<HTMLButtonElement>('btn-dirt-dec');
  const btnDirtInc = mustGetElement<HTMLButtonElement>('btn-dirt-inc');
  const inputBaseDirt = mustGetElement<HTMLInputElement>('input-base-dirt');
  const btnLevelDec = mustGetElement<HTMLButtonElement>('btn-level-dec');
  const btnLevelInc = mustGetElement<HTMLButtonElement>('btn-level-inc');
  const inputCurrentLevel = mustGetElement<HTMLInputElement>('input-current-level');
  const inputMaxLevels = mustGetElement<HTMLInputElement>('input-max-levels');
  const chkInfiniteLevels = mustGetElement<HTMLInputElement>('chk-infinite-levels');
  const chkAutoMode = mustGetElement<HTMLInputElement>('chk-auto-mode');
  const chkSoundEnabled = mustGetElement<HTMLInputElement>('chk-sound-enabled');
  const chkShowOverlay = mustGetElement<HTMLInputElement>('chk-show-overlay');
  const inputOverlayScale = mustGetElement<HTMLInputElement>('input-overlay-scale');
  const overlayScaleValue = mustGetElement<HTMLSpanElement>('overlay-scale-value');
  const btnResetOverlayScale = mustGetElement<HTMLButtonElement>('btn-reset-overlay-scale');
  const inputSabotageTitle = mustGetElement<HTMLInputElement>('input-sabotage-title');
  const inputHelpTitle = mustGetElement<HTMLInputElement>('input-help-title');
  const btnRestartLevel = mustGetElement<HTMLButtonElement>('btn-restart-level');
  const btnResetMatch = mustGetElement<HTMLButtonElement>('btn-reset-match');
  const btnSyncRules = mustGetElement<HTMLButtonElement>('btn-sync-rules');
  const btnCopyObs = mustGetElement<HTMLButtonElement>('btn-copy-obs');

  // Pantalla de bloqueo por suscripción (`subscription:inactive` / `unauthorized`)
  const unauthorizedOverlay = mustGetElement<HTMLDivElement>('unauthorized-overlay');
  const unauthorizedIcon = mustGetElement<HTMLDivElement>('unauthorized-icon');
  const unauthorizedTitle = mustGetElement<HTMLHeadingElement>('unauthorized-title');
  const unauthorizedMessage = mustGetElement<HTMLParagraphElement>('unauthorized-message');
  const unauthorizedFeedback = mustGetElement<HTMLDivElement>('unauthorized-feedback');
  const btnRecheckSubscription = mustGetElement<HTMLButtonElement>('btn-recheck-subscription');
  const unauthorizedCode = mustGetElement<HTMLDivElement>('unauthorized-code');

  const INACTIVE_SUBSCRIPTION_MESSAGE =
    'Suscripción inactiva — Activa un plan que incluya este juego en apptiksync.com para habilitar las interacciones en vivo.';
  const STILL_INACTIVE_NOTICE = 'Aún no tienes una suscripción activa para este juego';
  const RECHECK_COOLDOWN_SECONDS = 3;

  let isSubscriptionAuthorized = false;
  let isRechecking = false;
  let recheckCooldownSec = 0;
  let recheckCooldownInterval: number | null = null;
  let latestServerConfig: WebGameConfigPayload | null = null;
  let pendingForceSyncTitles = false;
  let celebrationHideTimeout: number | null = null;
  let centerAlertHideTimeout: number | null = null;
  let interruptFlashHideTimeout: number | null = null;
  let counterPulseTimeout: number | null = null;
  let floatingLaneIndex = 0;
  let simAmountOverride: number | null = null;
  let lastEffectsHash = '';
  let lastDisplayedCountdownSec = -1;

  const winTimerPresetButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-win-timer-preset]'),
  );
  const dirtPresetButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-dirt-preset]'),
  );
  const simAmountPresetButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-sim-amount]'),
  );
  const simButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-sim-action]'),
  );
  const simButtonBaseLabels = new Map<HTMLButtonElement, string>();
  for (const btn of simButtons) {
    simButtonBaseLabels.set(btn, (btn.textContent ?? '').trim());
  }

  const persistPrefs = (): void => {
    saveStreamerPreferences(prefs);
  };

  // ==========================================================================
  // Renderizado del HUD, Texto Flotante y Alertas Rápidas en Tiempo Real
  // ==========================================================================

  const pulseDirtCounter = (variant: 'help' | 'sabotage'): void => {
    if (counterPulseTimeout !== null) {
      window.clearTimeout(counterPulseTimeout);
    }
    dirtCounterCard.classList.remove('pulse-help', 'pulse-sabotage');
    void dirtCounterCard.offsetWidth;
    dirtCounterCard.classList.add(variant === 'help' ? 'pulse-help' : 'pulse-sabotage');
    counterPulseTimeout = window.setTimeout(() => {
      dirtCounterCard.classList.remove('pulse-help', 'pulse-sabotage');
    }, 360);
  };

  const spawnFloatingScore = (options: {
    scoreDelta: number;
    username: string;
    blockedByShield?: boolean;
  }): void => {
    const { scoreDelta, username, blockedByShield = false } = options;
    if (!blockedByShield && scoreDelta === 0) return;

    const pop = document.createElement('div');
    const variantClass = blockedByShield ? 'shield' : scoreDelta > 0 ? 'sabotage' : 'help';
    pop.className = `floating-score-pop ${variantClass}`;

    // Distribuir en carriles suaves para evitar colisiones en ráfagas de regalos
    const laneOffsets = [0, -10, 10, -5, 5, -13, 13];
    const laneX = laneOffsets[floatingLaneIndex % laneOffsets.length] ?? 0;
    const jitterX = (Math.random() - 0.5) * 4;
    const staggerY = (floatingLaneIndex % 3) * 14;
    floatingLaneIndex = (floatingLaneIndex + 1) % 21;

    pop.style.left = `calc(50% + ${(laneX + jitterX).toFixed(1)}%)`;
    pop.style.top = `${staggerY}px`;

    const amountEl = document.createElement('div');
    amountEl.className = 'floating-score-amount';
    amountEl.textContent = blockedByShield
      ? '🛡️ BLOQUEADO'
      : formatSignedCompactAmount(Math.abs(scoreDelta), scoreDelta > 0);

    const userEl = document.createElement('div');
    userEl.className = 'floating-score-user';
    userEl.textContent = normalizeViewerHandle(username);

    pop.appendChild(amountEl);
    pop.appendChild(userEl);
    floatingScoreLayer.appendChild(pop);

    while (floatingScoreLayer.children.length > 12) {
      floatingScoreLayer.firstElementChild?.remove();
    }

    window.setTimeout(() => {
      pop.remove();
    }, 1780);
  };

  const showCenterAlert = (
    title: string,
    subtitle: string | undefined,
    variant: 'sabotage' | 'help' | 'shield' | 'interrupt',
  ): void => {
    if (centerAlertHideTimeout !== null) {
      window.clearTimeout(centerAlertHideTimeout);
    }
    centerAlert.className = `center-alert ${variant}`;
    centerAlertTitle.textContent = title;
    centerAlertSubtitle.textContent = subtitle ?? '';
    centerAlertSubtitle.classList.toggle('hidden', !subtitle);

    // Reiniciar animación CSS
    void centerAlert.offsetWidth;
    centerAlertHideTimeout = window.setTimeout(
      () => {
        centerAlert.classList.add('hidden');
      },
      variant === 'interrupt' ? 2100 : 1850,
    );
  };

  const triggerWinInterruptedFeedback = (username: string): void => {
    // Ocultar de inmediato el temporizador central
    winCountdownOverlay.classList.add('hidden');
    winCountdownOverlay.classList.remove('urgent');
    lastDisplayedCountdownSec = -1;

    // Destello rojo rápido en pantalla
    if (interruptFlashHideTimeout !== null) {
      window.clearTimeout(interruptFlashHideTimeout);
    }
    winInterruptFlash.classList.add('hidden');
    void winInterruptFlash.offsetWidth;
    winInterruptFlash.classList.remove('hidden');
    interruptFlashHideTimeout = window.setTimeout(() => {
      winInterruptFlash.classList.add('hidden');
    }, 700);

    showCenterAlert(
      '🚨 ¡WIN INTERRUMPIDA!',
      `${normalizeViewerHandle(username)} envió suciedad · ¡Limpia todo de nuevo!`,
      'interrupt',
    );
  };

  const updateHudFromSnapshot = (snap: EngineSnapshot): void => {
    hudLevelText.textContent = snap.infiniteLevels
      ? `NIVEL ${snap.level}`
      : `NIVEL ${snap.level} / ${snap.maxLevels}`;
    hudWinsText.textContent = `VICTORIAS ${snap.wins} / ${snap.targetWins}`;
    hudDirtValue.textContent = formatDirtCounter(snap.dirtLeft);

    const pct = Math.max(0, Math.min(100, snap.dirtPercent));
    hudDirtBar.style.width = `${pct.toFixed(1)}%`;
    hudDirtPercent.textContent = `${Math.ceil(pct)}%`;

    // Temporizador Central de Win: oculto y detenido mientras haya suciedad (`dirtLeft > 0`)
    if (!snap.isCountdownActive || snap.dirtLeft > 0) {
      if (!winCountdownOverlay.classList.contains('hidden')) {
        winCountdownOverlay.classList.add('hidden');
      }
      winCountdownOverlay.classList.remove('urgent');
      lastDisplayedCountdownSec = -1;
    } else {
      const secDisplay = Math.max(0, Math.ceil(snap.winTimerRemainingSec));
      const barPct =
        snap.winTimerDurationSec > 0
          ? Math.max(0, Math.min(100, (snap.winTimerRemainingSec / snap.winTimerDurationSec) * 100))
          : 0;
      winCountdownOverlay.classList.remove('hidden');
      winCountdownOverlay.classList.toggle('urgent', secDisplay <= 5);
      winCountdownBar.style.width = `${barPct.toFixed(1)}%`;

      if (secDisplay !== lastDisplayedCountdownSec) {
        lastDisplayedCountdownSec = secDisplay;
        winCountdownValue.textContent = `${secDisplay}s`;
        winCountdownValue.classList.remove('tick-pulse');
        void winCountdownValue.offsetWidth;
        winCountdownValue.classList.add('tick-pulse');
      }
    }

    const effectsHash = snap.activeEffects.map((e) => `${e.key}:${e.label}`).join('|');
    if (effectsHash !== lastEffectsHash) {
      lastEffectsHash = effectsHash;
      activeEffectsBar.replaceChildren(
        ...snap.activeEffects.map((eff) => {
          const chip = document.createElement('span');
          chip.className = `effect-chip ${eff.kind}`;
          chip.textContent = eff.label;
          return chip;
        }),
      );
    }
  };

  const handleVictory = (victory: VictoryCallbackPayload): void => {
    prefs.wins = victory.wins;
    prefs.currentLevel = victory.nextLevel;
    persistPrefs();
    inputCurrentLevel.value = String(prefs.currentLevel);

    if (celebrationHideTimeout !== null) {
      window.clearTimeout(celebrationHideTimeout);
    }

    if (victory.reachedTargetWins) {
      celebrationBadge.textContent = '🏆 ¡META DEL DIRECTO ALCANZADA!';
      celebrationTitle.textContent = `¡${victory.wins} / ${victory.targetWins} VICTORIAS COMPLETADAS!`;
      celebrationSubtitle.textContent = `¡Supermercado impecable! Continuando al Nivel ${victory.nextLevel}...`;
    } else {
      celebrationBadge.textContent = '✨ ¡PASILLOS 100% RELUCIENTES!';
      celebrationTitle.textContent = `¡NIVEL ${victory.completedLevel} COMPLETADO!`;
      celebrationSubtitle.textContent = `+1 VICTORIA (${victory.wins} / ${victory.targetWins}) · Avanzando al Nivel ${victory.nextLevel}`;
    }

    celebrationBanner.classList.remove('hidden');
    celebrationHideTimeout = window.setTimeout(
      () => {
        celebrationBanner.classList.add('hidden');
      },
      victory.reachedTargetWins ? 3200 : 2100,
    );
  };

  // ==========================================================================
  // Inicializar Motor 3D a 60 FPS (Three.js)
  // ==========================================================================

  const engine = new RobotCleaner3DEngine({
    canvas,
    sound,
    initialLevel: prefs.currentLevel,
    maxLevels: prefs.maxLevels,
    infiniteLevels: prefs.infiniteLevels,
    baseDirtCapacity: prefs.baseDirtCapacity,
    winTimerEnabled: prefs.winTimerEnabled,
    winTimerDurationSec: prefs.winTimerDurationSec,
    wins: prefs.wins,
    targetWins: prefs.targetWins,
    autoMode: prefs.autoMode,
    onSnapshot: updateHudFromSnapshot,
    onVictory: handleVictory,
  });

  const syncViewportLayout = (): void => {
    const rect = workspaceShell.getBoundingClientRect();
    const width = Math.max(1, rect.width || window.innerWidth);
    const height = Math.max(1, rect.height || window.innerHeight);
    const isLandscape = width >= height;
    workspaceShell.classList.toggle('layout-landscape', isLandscape);
    workspaceShell.classList.toggle('layout-portrait', !isLandscape);
    engine.handleResize();
  };

  const resizeObserver = new ResizeObserver(() => {
    syncViewportLayout();
  });
  resizeObserver.observe(workspaceShell);
  resizeObserver.observe(canvas);
  window.addEventListener('resize', syncViewportLayout);
  window.addEventListener('orientationchange', syncViewportLayout);

  // ==========================================================================
  // Columnas Laterales Sincronizadas (`HÉROES` vs `VILLANOS` — `game:config`)
  // ==========================================================================

  const buildEngagementRuleElement = (rule: WebGameRuleItem): HTMLDivElement => {
    const isSabotage = rule.actionType === 'SABOTAGE';
    const amount = resolveActionAmount(rule.actionKey, rule.params);
    const trigger = formatEngagementTrigger(rule);

    const pill = document.createElement('div');
    pill.className = `engagement-rule-row ${isSabotage ? 'is-sabotage' : 'is-help'}`;

    const triggerEl = document.createElement('span');
    triggerEl.className = 'engagement-trigger';
    triggerEl.textContent = `${trigger.icon} ${trigger.label}`;

    const arrowEl = document.createElement('span');
    arrowEl.className = 'engagement-arrow';
    arrowEl.textContent = '→';

    const valueEl = document.createElement('span');
    valueEl.className = `engagement-value ${isSabotage ? 'is-sabotage' : 'is-help'}`;
    valueEl.textContent = formatSignedCompactAmount(amount, isSabotage);

    pill.appendChild(triggerEl);
    pill.appendChild(arrowEl);
    pill.appendChild(valueEl);
    return pill;
  };

  const buildGiftRuleRowElement = (rule: WebGameRuleItem): HTMLDivElement => {
    const isSabotage = rule.actionType === 'SABOTAGE';
    const amount = resolveActionAmount(rule.actionKey, rule.params);
    const row = document.createElement('div');
    row.className = `gift-rule-row ${isSabotage ? 'is-sabotage' : 'is-help'}`;

    const visualWrap = document.createElement('div');
    visualWrap.className = 'gift-visual-wrap';

    const fallbackEmoji = ACTION_ICONS[rule.actionKey] ?? '🎁';

    if (rule.giftImageUrl) {
      const img = document.createElement('img');
      img.className = 'gift-thumb';
      img.src = rule.giftImageUrl;
      img.alt = formatSignedCompactAmount(amount, isSabotage);
      img.loading = 'lazy';
      img.onerror = () => {
        const fallback = document.createElement('div');
        fallback.className = 'gift-thumb-fallback';
        fallback.textContent = fallbackEmoji;
        img.replaceWith(fallback);
      };
      visualWrap.appendChild(img);
    } else {
      const fallback = document.createElement('div');
      fallback.className = 'gift-thumb-fallback';
      fallback.textContent = fallbackEmoji;
      visualWrap.appendChild(fallback);
    }

    row.appendChild(visualWrap);

    const amountEl = document.createElement('div');
    amountEl.className = `gift-amount-value ${isSabotage ? 'is-sabotage' : 'is-help'}`;
    amountEl.textContent = formatSignedCompactAmount(amount, isSabotage);
    row.appendChild(amountEl);

    return row;
  };

  const sortGiftRules = (list: readonly WebGameRuleItem[]): WebGameRuleItem[] => {
    return [...list].sort((a, b) => {
      const amtDiff =
        resolveActionAmount(a.actionKey, a.params) - resolveActionAmount(b.actionKey, b.params);
      if (amtDiff !== 0) return amtDiff;
      return (a.giftCoinValue ?? 0) - (b.giftCoinValue ?? 0);
    });
  };

  const renderGiftsOverlay = (): void => {
    const hlpTitle = resolveColumnTitle(
      prefs.customHelpTitle,
      latestServerConfig?.helpColumnTitle,
      'HÉROES',
    );
    const sabTitle = resolveColumnTitle(
      prefs.customSabotageTitle,
      latestServerConfig?.sabotageColumnTitle,
      'VILLANOS',
    );

    overlayHelpTitle.textContent = hlpTitle;
    overlaySabotageTitle.textContent = sabTitle;

    if (!prefs.showOverlay) {
      giftsOverlay.classList.add('hidden');
      workspaceShell.classList.remove('has-side-overlay');
      return;
    }

    const rules = latestServerConfig?.rules ?? [];
    if (rules.length === 0) {
      giftsOverlay.classList.add('hidden');
      workspaceShell.classList.remove('has-side-overlay');
      return;
    }

    const helpRules = rules.filter((r) => r.actionType === 'HELP');
    const sabotageRules = rules.filter((r) => r.actionType === 'SABOTAGE');

    const helpEngagement = helpRules.filter((r) => r.eventType !== 'GIFT');
    const helpGifts = sortGiftRules(helpRules.filter((r) => r.eventType === 'GIFT'));

    const sabotageEngagement = sabotageRules.filter((r) => r.eventType !== 'GIFT');
    const sabotageGifts = sortGiftRules(sabotageRules.filter((r) => r.eventType === 'GIFT'));

    overlayHelpEngagement.replaceChildren(...helpEngagement.map(buildEngagementRuleElement));
    overlayHelpEngagement.classList.toggle('hidden', helpEngagement.length === 0);

    overlaySabotageEngagement.replaceChildren(
      ...sabotageEngagement.map(buildEngagementRuleElement),
    );
    overlaySabotageEngagement.classList.toggle('hidden', sabotageEngagement.length === 0);

    overlayHelpList.replaceChildren(...helpGifts.map(buildGiftRuleRowElement));
    overlaySabotageList.replaceChildren(...sabotageGifts.map(buildGiftRuleRowElement));

    helpGroup.classList.toggle('hidden', helpRules.length === 0);
    sabotageGroup.classList.toggle('hidden', sabotageRules.length === 0);
    giftsOverlay.classList.remove('hidden');
    workspaceShell.classList.add('has-side-overlay');
    giftAutoScroller.resetPositions();
  };

  // ==========================================================================
  // Banners Flotantes de Regalos y Espectadores de TikTok
  // ==========================================================================

  const showViewerAlert = (
    event: WebGameEventPayload,
    blockedByShield: boolean,
    scoreDelta: number,
  ): void => {
    const card = document.createElement('div');
    const variantClass = blockedByShield
      ? 'blocked'
      : event.actionType === 'SABOTAGE'
        ? 'sabotage'
        : 'help';
    card.className = `viewer-alert ${variantClass}`;

    const displayUser = event.source.tiktokDisplayName || `@${event.source.tiktokUser}`;
    const initial = displayUser.replace(/^@+/, '').trim().charAt(0).toUpperCase() || 'T';

    const makeFallbackAvatar = (): HTMLDivElement => {
      const div = document.createElement('div');
      div.className = 'alert-avatar-fallback';
      div.textContent = initial;
      return div;
    };

    if (event.source.avatarUrl) {
      const avatar = document.createElement('img');
      avatar.className = 'alert-avatar';
      avatar.src = event.source.avatarUrl;
      avatar.alt = displayUser;
      avatar.onerror = () => {
        avatar.replaceWith(makeFallbackAvatar());
      };
      card.appendChild(avatar);
    } else {
      card.appendChild(makeFallbackAvatar());
    }

    const content = document.createElement('div');
    content.className = 'alert-content';

    const userEl = document.createElement('div');
    userEl.className = 'alert-user';
    userEl.textContent = normalizeViewerHandle(event.source.tiktokUser);

    const actionEl = document.createElement('div');
    actionEl.className = 'alert-action';
    const icon = ACTION_ICONS[event.actionKey] ?? '⚡';
    if (blockedByShield) {
      actionEl.textContent = '🛡️ ¡Bloqueado por Escudo!';
    } else {
      const deltaLabel =
        scoreDelta !== 0
          ? ` ${formatSignedCompactAmount(Math.abs(scoreDelta), scoreDelta > 0)}`
          : '';
      actionEl.textContent = `${icon}${deltaLabel} · ${event.actionDisplayName
        .replace(/^[^\p{L}\p{N}]+/u, '')
        .trim()}`;
    }

    content.appendChild(userEl);
    content.appendChild(actionEl);
    card.appendChild(content);

    if (event.source.giftImageUrl) {
      const giftImg = document.createElement('img');
      giftImg.className = 'alert-gift-img';
      giftImg.src = event.source.giftImageUrl;
      giftImg.alt = 'Gift';
      giftImg.onerror = () => giftImg.remove();
      card.appendChild(giftImg);
    }

    alertsStack.prepend(card);
    while (alertsStack.children.length > 3) {
      alertsStack.lastElementChild?.remove();
    }

    window.setTimeout(() => {
      card.classList.add('leaving');
      window.setTimeout(() => card.remove(), 250);
    }, 3100);
  };

  // ==========================================================================
  // Conexión en Tiempo Real con TikSync Web SDK (`sdks/web-js`)
  // ==========================================================================

  const sdkClient = new TikSyncWebClient({
    gameSlug: 'robot-cleaner-3d',
    autoConnect: false,
  });

  const clearRecheckCooldown = (): void => {
    if (recheckCooldownInterval !== null) {
      window.clearInterval(recheckCooldownInterval);
      recheckCooldownInterval = null;
    }
    recheckCooldownSec = 0;
  };

  const syncRecheckButtonUi = (): void => {
    if (isRechecking) {
      btnRecheckSubscription.disabled = true;
      btnRecheckSubscription.textContent = '⏳ Verificando suscripción...';
    } else if (recheckCooldownSec > 0) {
      btnRecheckSubscription.disabled = true;
      btnRecheckSubscription.textContent = `🔄 Verificar Suscripción / Refrescar (${recheckCooldownSec}s)`;
    } else {
      btnRecheckSubscription.disabled = false;
      btnRecheckSubscription.textContent = '🔄 Verificar Suscripción / Refrescar';
    }
  };

  const startRecheckCooldown = (): void => {
    clearRecheckCooldown();
    recheckCooldownSec = RECHECK_COOLDOWN_SECONDS;
    syncRecheckButtonUi();
    recheckCooldownInterval = window.setInterval(() => {
      recheckCooldownSec -= 1;
      if (recheckCooldownSec <= 0) {
        clearRecheckCooldown();
      }
      syncRecheckButtonUi();
    }, 1000);
  };

  const showOverlayFeedback = (text: string, isError = false): void => {
    unauthorizedFeedback.textContent = text;
    unauthorizedFeedback.classList.toggle('error', isError);
    unauthorizedFeedback.classList.remove('hidden');
  };

  const hideOverlayFeedback = (): void => {
    unauthorizedFeedback.textContent = '';
    unauthorizedFeedback.classList.add('hidden');
    unauthorizedFeedback.classList.remove('error');
  };

  const setCheckingOverlayState = (): void => {
    isSubscriptionAuthorized = false;
    engine.stop();
    winCountdownOverlay.classList.add('hidden');
    winInterruptFlash.classList.add('hidden');
    panelBackdrop.classList.add('hidden');
    cornerControls.classList.add('hidden');
    workspaceShell.classList.add('controls-hidden');
    unauthorizedIcon.textContent = '⏳';
    unauthorizedTitle.textContent = 'Verificando suscripción...';
    unauthorizedMessage.textContent =
      'Validando tu suscripción activa en TikSync para habilitar las interacciones en vivo.';
    unauthorizedCode.textContent = 'CHECKING_SUBSCRIPTION';
    unauthorizedOverlay.classList.remove('hidden');
    isRechecking = true;
    syncRecheckButtonUi();
  };

  const lockForInactiveSubscription = (code = 'SUBSCRIPTION_REQUIRED'): void => {
    isSubscriptionAuthorized = false;
    latestServerConfig = null;
    engine.stop();
    winCountdownOverlay.classList.add('hidden');
    winInterruptFlash.classList.add('hidden');
    panelBackdrop.classList.add('hidden');
    cornerControls.classList.add('hidden');
    workspaceShell.classList.add('controls-hidden');
    giftsOverlay.classList.add('hidden');
    workspaceShell.classList.remove('has-side-overlay');
    unauthorizedIcon.textContent = '🔒';
    unauthorizedTitle.textContent = 'Suscripción inactiva';
    unauthorizedMessage.textContent = INACTIVE_SUBSCRIPTION_MESSAGE;
    unauthorizedCode.textContent = code;
    unauthorizedOverlay.classList.remove('hidden');
    isRechecking = false;
    syncRecheckButtonUi();
  };

  const unlockForActiveSubscription = (): void => {
    isSubscriptionAuthorized = true;
    isRechecking = false;
    clearRecheckCooldown();
    hideOverlayFeedback();
    unauthorizedOverlay.classList.add('hidden');
    cornerControls.classList.toggle('hidden', prefs.hideCornerControls);
    workspaceShell.classList.toggle('controls-hidden', prefs.hideCornerControls);
    engine.start();
  };

  sdkClient.registerAction('*', (ev: WebGameEventPayload) => {
    if (!isSubscriptionAuthorized || !sdkClient.isSubscriptionActive()) {
      return false;
    }
    const outcome = engine.executeAction(
      ev.actionKey,
      ev.params,
      {
        username: ev.source.tiktokUser,
        displayName: ev.source.tiktokDisplayName ?? undefined,
        avatarUrl: ev.source.avatarUrl,
      },
      ev.actionType,
    );
    if (!outcome.executed) {
      return false;
    }
    if (outcome.blockedByShield) {
      spawnFloatingScore({
        scoreDelta: 0,
        username: ev.source.tiktokUser,
        blockedByShield: true,
      });
    } else if (outcome.scoreDelta !== 0) {
      spawnFloatingScore({
        scoreDelta: outcome.scoreDelta,
        username: ev.source.tiktokUser,
      });
      pulseDirtCounter(outcome.scoreDelta > 0 ? 'sabotage' : 'help');
    }
    if (outcome.interruptedWinCountdown) {
      triggerWinInterruptedFeedback(ev.source.tiktokUser);
    } else if (outcome.centerAlert) {
      showCenterAlert(
        outcome.centerAlert.title,
        outcome.centerAlert.subtitle,
        outcome.centerAlert.variant,
      );
    }
    showViewerAlert(ev, outcome.blockedByShield, outcome.scoreDelta);
    return true;
  });

  const updateConnectionBadge = (status: TikSyncWebConnectionStatus, detail?: string): void => {
    connDot.className = 'conn-dot';
    if (status === 'CONNECTED' && sdkClient.isSubscriptionActive()) {
      connDot.classList.add('connected');
      const info = sdkClient.getConnectedInfo();
      const streamerTag = info?.tiktokUsername
        ? `@${info.tiktokUsername}`
        : info?.username
          ? `@${info.username}`
          : 'En línea';
      connDot.title = `Conectado a TikSync (${streamerTag})`;
      panelConnSummary.textContent = `🟢 Conectado a TikSync · ${streamerTag}`;
    } else if (status === 'CONNECTING' || status === 'RECONNECTING') {
      connDot.classList.add('connecting');
      connDot.title = 'Verificando suscripción con TikSync...';
      panelConnSummary.textContent = '🟡 Verificando suscripción con TikSync...';
    } else if (status === 'UNAUTHORIZED') {
      connDot.classList.add('error');
      connDot.title = detail || 'Suscripción inactiva';
      panelConnSummary.textContent = `🔴 Bloqueado: ${detail || 'Suscripción inactiva'}`;
    } else if (status === 'ERROR') {
      connDot.classList.add('error');
      connDot.title = detail || 'Error de conexión';
      panelConnSummary.textContent = `🔴 Error de red: ${detail || 'Reintentando...'}`;
    } else {
      connDot.classList.add('disconnected');
      connDot.title = detail || 'Sin conexión activa con TikSync';
      panelConnSummary.textContent = detail || '⚪ Sin conexión activa con TikSync';
    }
  };

  sdkClient.onStatusChange((status, detail) => {
    updateConnectionBadge(status, detail);
    if (status === 'ERROR' && !isSubscriptionAuthorized) {
      lockForInactiveSubscription('CONNECTION_ERROR');
      showOverlayFeedback('No se pudo conectar con el servidor de TikSync. Intenta refrescar.', true);
    }
  });

  sdkClient.onConfig((config) => {
    if (!config.isAuthorized || !config.hasActiveSubscription) {
      lockForInactiveSubscription('SUBSCRIPTION_REQUIRED');
      return;
    }
    latestServerConfig = config;

    const serverSab = config.sabotageColumnTitle?.trim() || 'VILLANOS';
    const serverHelp = config.helpColumnTitle?.trim() || 'HÉROES';

    const sabChangedOnServer =
      prefs.syncedServerSabotageTitle !== '' && prefs.syncedServerSabotageTitle !== serverSab;
    const helpChangedOnServer =
      prefs.syncedServerHelpTitle !== '' && prefs.syncedServerHelpTitle !== serverHelp;
    const isInitialServerSync =
      prefs.syncedServerSabotageTitle === '' && prefs.syncedServerHelpTitle === '';

    if (
      pendingForceSyncTitles ||
      sabChangedOnServer ||
      (isInitialServerSync && serverSab.toUpperCase() !== 'VILLANOS')
    ) {
      prefs.customSabotageTitle = '';
      inputSabotageTitle.value = '';
    }
    if (
      pendingForceSyncTitles ||
      helpChangedOnServer ||
      (isInitialServerSync && serverHelp.toUpperCase() !== 'HÉROES')
    ) {
      prefs.customHelpTitle = '';
      inputHelpTitle.value = '';
    }
    pendingForceSyncTitles = false;

    prefs.syncedServerSabotageTitle = serverSab;
    prefs.syncedServerHelpTitle = serverHelp;
    persistPrefs();

    inputSabotageTitle.placeholder = serverSab;
    inputHelpTitle.placeholder = serverHelp;

    unlockForActiveSubscription();
    updateConnectionBadge('CONNECTED');
    renderGiftsOverlay();
    syncSimulatorButtonsUi();
  });

  sdkClient.onSubscriptionInactive((payload) => {
    lockForInactiveSubscription(payload.code);
  });

  btnRecheckSubscription.addEventListener('click', () => {
    if (isRechecking || recheckCooldownSec > 0) return;

    isRechecking = true;
    hideOverlayFeedback();
    syncRecheckButtonUi();

    void sdkClient.recheckSubscription().then((result) => {
      isRechecking = false;
      if (result.active) {
        unlockForActiveSubscription();
        return;
      }

      lockForInactiveSubscription(result.code ?? 'SUBSCRIPTION_REQUIRED');
      if (result.code === 'NETWORK_ERROR' || result.code === 'TIMEOUT') {
        showOverlayFeedback(result.message, true);
      } else {
        showOverlayFeedback(STILL_INACTIVE_NOTICE, false);
      }
      startRecheckCooldown();
    });
  });

  if (sdkClient.hasCredentials()) {
    setCheckingOverlayState();
    sdkClient.connect();
  } else {
    lockForInactiveSubscription('MISSING_CREDENTIALS');
  }

  // ==========================================================================
  // Sincronización UI del Panel Streamer y Controles de Esquina
  // ==========================================================================

  const syncCornerButtonsUi = (): void => {
    const isAuto = engine.isAutoMode();
    autoIcon.textContent = isAuto ? '🤖' : '🎮';
    autoLabel.textContent = isAuto ? 'Auto' : 'Manual';
    btnToggleAuto.classList.toggle('active-cyan', isAuto);

    muteIcon.textContent = sound.isMuted() ? '🔇' : '🔊';
    const hideControls = !isSubscriptionAuthorized || prefs.hideCornerControls;
    cornerControls.classList.toggle('hidden', hideControls);
    workspaceShell.classList.toggle('controls-hidden', hideControls);
  };

  const applyOverlayScale = (rawScale: number, shouldPersist = true): void => {
    const clamped = Math.round(Math.max(0.65, Math.min(1.35, rawScale || 1)) * 100) / 100;
    prefs.overlayScale = clamped;
    workspaceShell.style.setProperty('--overlay-scale', String(clamped));
    inputOverlayScale.value = String(clamped);
    overlayScaleValue.textContent = `${Math.round(clamped * 100)}%`;
    if (shouldPersist) {
      persistPrefs();
    }
  };

  const syncWinTimerControlsUi = (): void => {
    chkWinTimerEnabled.checked = prefs.winTimerEnabled;
    inputWinTimerSec.value = String(prefs.winTimerDurationSec);
    const disabled = !prefs.winTimerEnabled;
    inputWinTimerSec.disabled = disabled;
    btnWinTimerDec.disabled = disabled;
    btnWinTimerInc.disabled = disabled;
    for (const btn of winTimerPresetButtons) {
      const presetVal = Number.parseInt(btn.dataset['winTimerPreset'] ?? '', 10);
      btn.disabled = disabled;
      btn.classList.toggle('active', !disabled && presetVal === prefs.winTimerDurationSec);
    }
  };

  const syncDirtPresetButtonsUi = (): void => {
    for (const btn of dirtPresetButtons) {
      const presetVal = Number.parseInt(btn.dataset['dirtPreset'] ?? '', 10);
      btn.classList.toggle('active', presetVal === prefs.baseDirtCapacity);
    }
  };

  const resolveSimulatorAmount = (actionKey: string): number => {
    if (simAmountOverride !== null && simAmountOverride > 0) {
      return simAmountOverride;
    }
    const matchingRule = latestServerConfig?.rules.find(
      (r) => r.actionKey.trim().toUpperCase() === actionKey.trim().toUpperCase(),
    );
    return resolveActionAmount(actionKey, matchingRule?.params);
  };

  const syncSimulatorButtonsUi = (): void => {
    for (const btn of simAmountPresetButtons) {
      const raw = btn.dataset['simAmount'] ?? 'auto';
      const isSelected =
        raw === 'auto' ? simAmountOverride === null : Number(raw) === simAmountOverride;
      btn.classList.toggle('active', isSelected);
    }
    for (const btn of simButtons) {
      const actionKey = btn.dataset['simAction'];
      if (!actionKey) continue;
      const baseLabel = simButtonBaseLabels.get(btn) ?? actionKey;
      const isSabotage = SABOTAGE_ACTION_KEYS.has(actionKey.toUpperCase());
      const amount = resolveSimulatorAmount(actionKey);
      const signed = formatSignedCompactAmount(amount, isSabotage);
      btn.textContent = `${baseLabel} (${signed})`;
    }
  };

  const syncStreamerPanelInputs = (): void => {
    inputTargetWins.value = String(prefs.targetWins);
    syncWinTimerControlsUi();
    inputBaseDirt.value = String(prefs.baseDirtCapacity);
    syncDirtPresetButtonsUi();
    syncSimulatorButtonsUi();
    inputCurrentLevel.value = String(prefs.currentLevel);
    inputMaxLevels.value = String(prefs.maxLevels);
    inputMaxLevels.disabled = prefs.infiniteLevels;
    chkInfiniteLevels.checked = prefs.infiniteLevels;
    chkAutoMode.checked = prefs.autoMode;
    chkSoundEnabled.checked = !prefs.muted;
    chkShowOverlay.checked = prefs.showOverlay;
    inputOverlayScale.value = String(prefs.overlayScale);
    overlayScaleValue.textContent = `${Math.round(prefs.overlayScale * 100)}%`;
    inputSabotageTitle.value = prefs.customSabotageTitle;
    inputHelpTitle.value = prefs.customHelpTitle;
  };

  const openPanel = (): void => {
    if (!isSubscriptionAuthorized) return;
    sound.unlock();
    syncStreamerPanelInputs();
    panelBackdrop.classList.remove('hidden');
  };

  const closePanel = (): void => {
    panelBackdrop.classList.add('hidden');
  };

  btnOpenPanel.addEventListener('click', openPanel);
  btnClosePanel.addEventListener('click', closePanel);
  panelBackdrop.addEventListener('click', (ev) => {
    if (ev.target === panelBackdrop) {
      closePanel();
    }
  });

  const applyAutoMode = (enabled: boolean): void => {
    sound.unlock();
    prefs.autoMode = enabled;
    engine.setAutoMode(enabled);
    chkAutoMode.checked = enabled;
    persistPrefs();
    syncCornerButtonsUi();
  };

  const applyMuted = (muted: boolean): void => {
    prefs.muted = muted;
    if (!muted) sound.unlock();
    sound.setMuted(muted);
    chkSoundEnabled.checked = !muted;
    persistPrefs();
    syncCornerButtonsUi();
  };

  btnToggleAuto.addEventListener('click', () => applyAutoMode(!engine.isAutoMode()));
  chkAutoMode.addEventListener('change', () => applyAutoMode(chkAutoMode.checked));

  btnToggleMute.addEventListener('click', () => applyMuted(!sound.isMuted()));
  chkSoundEnabled.addEventListener('change', () => applyMuted(!chkSoundEnabled.checked));

  const applyTargetWins = (val: number): void => {
    const clamped = Math.max(1, Math.min(100, Math.round(val) || 10));
    prefs.targetWins = clamped;
    inputTargetWins.value = String(clamped);
    engine.setTargetWins(clamped);
    persistPrefs();
  };

  btnWinsDec.addEventListener('click', () => applyTargetWins(prefs.targetWins - 1));
  btnWinsInc.addEventListener('click', () => applyTargetWins(prefs.targetWins + 1));
  inputTargetWins.addEventListener('change', () => {
    applyTargetWins(Number.parseInt(inputTargetWins.value, 10));
  });

  const applyWinTimerEnabled = (enabled: boolean): void => {
    prefs.winTimerEnabled = enabled;
    syncWinTimerControlsUi();
    engine.setWinTimerConfig({ enabled });
    persistPrefs();
  };

  const applyWinTimerDurationSec = (val: number): void => {
    const clamped = Math.max(
      MIN_WIN_TIMER_DURATION_SEC,
      Math.min(MAX_WIN_TIMER_DURATION_SEC, Math.round(val) || DEFAULT_WIN_TIMER_DURATION_SEC),
    );
    prefs.winTimerDurationSec = clamped;
    syncWinTimerControlsUi();
    engine.setWinTimerConfig({ durationSec: clamped });
    persistPrefs();
  };

  chkWinTimerEnabled.addEventListener('change', () => {
    applyWinTimerEnabled(chkWinTimerEnabled.checked);
  });

  for (const btn of winTimerPresetButtons) {
    btn.addEventListener('click', () => {
      const presetVal = Number.parseInt(btn.dataset['winTimerPreset'] ?? '', 10);
      if (Number.isFinite(presetVal) && presetVal > 0) {
        applyWinTimerDurationSec(presetVal);
      }
    });
  }

  btnWinTimerDec.addEventListener('click', () => {
    applyWinTimerDurationSec(prefs.winTimerDurationSec - 1);
  });
  btnWinTimerInc.addEventListener('click', () => {
    applyWinTimerDurationSec(prefs.winTimerDurationSec + 1);
  });
  inputWinTimerSec.addEventListener('change', () => {
    applyWinTimerDurationSec(Number.parseInt(inputWinTimerSec.value, 10));
  });

  const applyBaseDirtCapacity = (val: number): void => {
    const clamped = Math.max(
      MIN_BASE_DIRT_CAPACITY,
      Math.min(MAX_BASE_DIRT_CAPACITY, Math.round(val) || DEFAULT_BASE_DIRT_CAPACITY),
    );
    prefs.baseDirtCapacity = clamped;
    inputBaseDirt.value = String(clamped);
    syncDirtPresetButtonsUi();
    engine.setBaseDirtCapacity(clamped, true);
    persistPrefs();
  };

  for (const btn of dirtPresetButtons) {
    btn.addEventListener('click', () => {
      const presetVal = Number.parseInt(btn.dataset['dirtPreset'] ?? '', 10);
      if (Number.isFinite(presetVal) && presetVal > 0) {
        applyBaseDirtCapacity(presetVal);
      }
    });
  }

  btnDirtDec.addEventListener('click', () => {
    const step = getDirtStepForValue(prefs.baseDirtCapacity);
    applyBaseDirtCapacity(prefs.baseDirtCapacity - step);
  });
  btnDirtInc.addEventListener('click', () => {
    const step = getDirtStepForValue(prefs.baseDirtCapacity);
    applyBaseDirtCapacity(prefs.baseDirtCapacity + step);
  });
  inputBaseDirt.addEventListener('change', () => {
    applyBaseDirtCapacity(Number.parseInt(inputBaseDirt.value, 10));
  });

  // Selector de monto exacto de prueba en el Simulador
  for (const btn of simAmountPresetButtons) {
    btn.addEventListener('click', () => {
      const raw = btn.dataset['simAmount'] ?? 'auto';
      if (raw === 'auto') {
        simAmountOverride = null;
      } else {
        const parsed = Number.parseInt(raw, 10);
        simAmountOverride = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
      }
      syncSimulatorButtonsUi();
    });
  }

  // Botones del Simulador de Pruebas en el Panel Streamer (con params.amount exacto + texto flotante)
  simButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const actionKey = btn.dataset['simAction'];
      if (!actionKey) return;
      sound.unlock();
      const amount = resolveSimulatorAmount(actionKey);
      const isSabotage = SABOTAGE_ACTION_KEYS.has(actionKey.toUpperCase());
      const outcome = engine.executeAction(
        actionKey,
        { amount },
        { username: 'Simulador', displayName: 'Simulador' },
        isSabotage ? 'SABOTAGE' : 'HELP',
      );
      if (outcome.blockedByShield) {
        spawnFloatingScore({
          scoreDelta: 0,
          username: 'Simulador',
          blockedByShield: true,
        });
      } else if (outcome.scoreDelta !== 0) {
        spawnFloatingScore({
          scoreDelta: outcome.scoreDelta,
          username: 'Simulador',
        });
        pulseDirtCounter(outcome.scoreDelta > 0 ? 'sabotage' : 'help');
      }
      if (outcome.interruptedWinCountdown) {
        triggerWinInterruptedFeedback('Simulador');
      } else if (outcome.centerAlert) {
        showCenterAlert(
          outcome.centerAlert.title,
          outcome.centerAlert.subtitle,
          outcome.centerAlert.variant,
        );
      }
      closePanel();
    });
  });

  const applyCurrentLevel = (val: number): void => {
    const maxCap = prefs.infiniteLevels ? 999 : prefs.maxLevels;
    const clamped = Math.max(1, Math.min(maxCap, Math.round(val) || 1));
    prefs.currentLevel = clamped;
    inputCurrentLevel.value = String(clamped);
    engine.setLevelConfig({ currentLevel: clamped, reloadFloor: true });
    persistPrefs();
  };

  btnLevelDec.addEventListener('click', () => applyCurrentLevel(prefs.currentLevel - 1));
  btnLevelInc.addEventListener('click', () => applyCurrentLevel(prefs.currentLevel + 1));
  inputCurrentLevel.addEventListener('change', () => {
    applyCurrentLevel(Number.parseInt(inputCurrentLevel.value, 10));
  });

  inputMaxLevels.addEventListener('change', () => {
    const clamped = Math.max(1, Math.min(999, Number.parseInt(inputMaxLevels.value, 10) || 10));
    prefs.maxLevels = clamped;
    inputMaxLevels.value = String(clamped);
    if (!prefs.infiniteLevels && prefs.currentLevel > clamped) {
      prefs.currentLevel = clamped;
      inputCurrentLevel.value = String(clamped);
      engine.setLevelConfig({
        maxLevels: clamped,
        currentLevel: clamped,
        reloadFloor: true,
      });
    } else {
      engine.setLevelConfig({ maxLevels: clamped });
    }
    persistPrefs();
  });

  chkInfiniteLevels.addEventListener('change', () => {
    prefs.infiniteLevels = chkInfiniteLevels.checked;
    inputMaxLevels.disabled = prefs.infiniteLevels;
    engine.setLevelConfig({ infiniteLevels: prefs.infiniteLevels });
    persistPrefs();
  });

  chkShowOverlay.addEventListener('change', () => {
    prefs.showOverlay = chkShowOverlay.checked;
    persistPrefs();
    renderGiftsOverlay();
  });

  inputOverlayScale.addEventListener('input', () => {
    applyOverlayScale(Number.parseFloat(inputOverlayScale.value));
  });

  btnResetOverlayScale.addEventListener('click', () => {
    applyOverlayScale(1);
  });

  inputSabotageTitle.addEventListener('input', () => {
    prefs.customSabotageTitle = inputSabotageTitle.value.slice(0, 40);
    if (latestServerConfig?.sabotageColumnTitle?.trim()) {
      prefs.syncedServerSabotageTitle = latestServerConfig.sabotageColumnTitle.trim();
    }
    persistPrefs();
    renderGiftsOverlay();
  });

  inputHelpTitle.addEventListener('input', () => {
    prefs.customHelpTitle = inputHelpTitle.value.slice(0, 40);
    if (latestServerConfig?.helpColumnTitle?.trim()) {
      prefs.syncedServerHelpTitle = latestServerConfig.helpColumnTitle.trim();
    }
    persistPrefs();
    renderGiftsOverlay();
  });

  btnRestartLevel.addEventListener('click', () => {
    engine.restartCurrentLevel();
    closePanel();
  });

  btnResetMatch.addEventListener('click', () => {
    prefs.wins = 0;
    prefs.currentLevel = 1;
    inputCurrentLevel.value = '1';
    persistPrefs();
    engine.resetMatchAndWins(1);
    closePanel();
  });

  btnSyncRules.addEventListener('click', () => {
    pendingForceSyncTitles = true;
    prefs.customSabotageTitle = '';
    prefs.customHelpTitle = '';
    inputSabotageTitle.value = '';
    inputHelpTitle.value = '';
    persistPrefs();
    renderGiftsOverlay();

    if (sdkClient.getStatus() === 'CONNECTED') {
      sdkClient.requestConfig();
      btnSyncRules.textContent = '✅ Reglas sincronizadas';
    } else {
      sdkClient.connect();
      btnSyncRules.textContent = '📡 Reconectando...';
    }
    window.setTimeout(() => {
      btnSyncRules.textContent = '📡 Sincronizar Reglas';
    }, 1500);
  });

  btnCopyObs.addEventListener('click', () => {
    const obsUrl = sdkClient.buildObsBrowserSourceUrl() ?? window.location.href;
    void navigator.clipboard
      .writeText(obsUrl)
      .then(() => {
        btnCopyObs.textContent = '✅ URL Copiada';
        window.setTimeout(() => {
          btnCopyObs.textContent = '📋 Copiar URL OBS';
        }, 1600);
      })
      .catch(() => {
        btnCopyObs.textContent = '⚠️ No disponible';
        window.setTimeout(() => {
          btnCopyObs.textContent = '📋 Copiar URL OBS';
        }, 1600);
      });
  });

  // Atajos de teclado rápidos para transmisión en vivo (bloqueados si no hay suscripción activa)
  window.addEventListener('keydown', (ev) => {
    if (!isSubscriptionAuthorized) return;
    const target = ev.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      if (ev.key === 'Escape') {
        closePanel();
      }
      return;
    }

    if (ev.key === 'Escape') {
      closePanel();
    } else if (ev.code === 'KeyP') {
      if (panelBackdrop.classList.contains('hidden')) openPanel();
      else closePanel();
    } else if (ev.code === 'KeyM') {
      applyMuted(!sound.isMuted());
    } else if (ev.code === 'KeyH') {
      prefs.hideCornerControls = !prefs.hideCornerControls;
      persistPrefs();
      syncCornerButtonsUi();
    }
  });

  applyOverlayScale(prefs.overlayScale, false);
  syncCornerButtonsUi();
  syncStreamerPanelInputs();
  renderGiftsOverlay();
  syncViewportLayout();
}

bootstrapRobotCleaner3D();
