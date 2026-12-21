import './style.css';
import {
  TikSyncWebClient,
  type TikSyncWebConnectionStatus,
  type WebGameConfigPayload,
  type WebGameEventPayload,
  type WebGameRuleItem,
} from '@tiksync/web-sdk';
import { GiftListAutoScroller } from './giftAutoScroll';
import { RobotCleanerEngine, type VictoryCallbackPayload } from './RobotCleanerEngine';
import { SoundEngine } from './SoundEngine';
import {
  DEFAULT_WIN_TIMER_DURATION_SEC,
  loadStreamerPreferences,
  MAX_WIN_TIMER_DURATION_SEC,
  MIN_WIN_TIMER_DURATION_SEC,
  saveStreamerPreferences,
} from './storage';
import type { EngineSnapshot, RobotCleanerActionKey } from './types';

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
  REVERSE_CONTROLS: '💫',
  ROBOT_SQUAD: '🤖',
  TURBO_BOOST: '🔥',
  MOP_MODE: '🧽',
  CLEAN_BOMB: '🫧',
  SHIELD_BUBBLE: '🛡️',
};

const ALL_ROBOT_ACTIONS: readonly RobotCleanerActionKey[] = [
  'MUD_SPLASH',
  'SOCK_JAM',
  'TRASH_RAIN',
  'SHRINK_ROBOT',
  'REVERSE_CONTROLS',
  'ROBOT_SQUAD',
  'TURBO_BOOST',
  'MOP_MODE',
  'CLEAN_BOMB',
  'SHIELD_BUBBLE',
];

function bootstrapRobotCleaner(): void {
  const prefs = loadStreamerPreferences();
  const sound = new SoundEngine(prefs.muted);

  // Referencias DOM del HUD y paneles
  const workspaceShell = mustGetElement<HTMLDivElement>('workspace-shell');
  const canvas = mustGetElement<HTMLCanvasElement>('game-canvas');
  const connDot = mustGetElement<HTMLSpanElement>('conn-dot');
  const hudLevelText = mustGetElement<HTMLSpanElement>('hud-level-text');
  const hudWinsText = mustGetElement<HTMLSpanElement>('hud-wins-text');
  const hudDirtValue = mustGetElement<HTMLSpanElement>('hud-dirt-value');
  const hudDirtBar = mustGetElement<HTMLDivElement>('hud-dirt-bar');
  const hudDirtPercent = mustGetElement<HTMLSpanElement>('hud-dirt-percent');
  const activeEffectsBar = mustGetElement<HTMLDivElement>('active-effects-bar');

  const alertsStack = mustGetElement<HTMLElement>('alerts-stack');
  const winInterruptFlash = mustGetElement<HTMLDivElement>('win-interrupt-flash');
  const winCountdownOverlay = mustGetElement<HTMLDivElement>('win-countdown-overlay');
  const winCountdownValue = mustGetElement<HTMLDivElement>('win-countdown-value');
  const winCountdownBar = mustGetElement<HTMLDivElement>('win-countdown-bar');
  const centerAlert = mustGetElement<HTMLDivElement>('center-alert');
  const centerAlertTitle = mustGetElement<HTMLDivElement>('center-alert-title');
  const centerAlertSubtitle = mustGetElement<HTMLDivElement>('center-alert-subtitle');
  const celebrationBanner = mustGetElement<HTMLDivElement>('celebration-banner');
  const celebrationBadge = mustGetElement<HTMLDivElement>('celebration-badge');
  const celebrationTitle = mustGetElement<HTMLHeadingElement>('celebration-title');
  const celebrationSubtitle = mustGetElement<HTMLParagraphElement>('celebration-subtitle');

  const giftsOverlay = mustGetElement<HTMLElement>('gifts-overlay');
  const giftsPanelGroups = giftsOverlay.querySelector<HTMLDivElement>('.gifts-panel-groups');
  const sabotageGroup = mustGetElement<HTMLDivElement>('gifts-sabotage-group');
  const helpGroup = mustGetElement<HTMLDivElement>('gifts-help-group');
  const overlaySabotageTitle = mustGetElement<HTMLSpanElement>('overlay-sabotage-title');
  const overlayHelpTitle = mustGetElement<HTMLSpanElement>('overlay-help-title');
  const overlaySabotageList = mustGetElement<HTMLDivElement>('overlay-sabotage-list');
  const overlayHelpList = mustGetElement<HTMLDivElement>('overlay-help-list');

  const giftAutoScroller = new GiftListAutoScroller(3400);
  if (giftsPanelGroups) {
    giftAutoScroller.register(giftsPanelGroups);
  }
  giftAutoScroller.register(overlaySabotageList);
  giftAutoScroller.register(overlayHelpList);

  const cornerControls = mustGetElement<HTMLDivElement>('corner-controls');
  const btnOpenPanel = mustGetElement<HTMLButtonElement>('btn-open-panel');
  const btnToggleAuto = mustGetElement<HTMLButtonElement>('btn-toggle-auto');
  const autoIcon = mustGetElement<HTMLSpanElement>('auto-icon');
  const autoLabel = mustGetElement<HTMLSpanElement>('auto-label');
  const btnToggleMute = mustGetElement<HTMLButtonElement>('btn-toggle-mute');
  const muteIcon = mustGetElement<HTMLSpanElement>('mute-icon');

  // Panel Streamer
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
  const btnLevelDec = mustGetElement<HTMLButtonElement>('btn-level-dec');
  const btnLevelInc = mustGetElement<HTMLButtonElement>('btn-level-inc');
  const inputCurrentLevel = mustGetElement<HTMLInputElement>('input-current-level');
  const inputMaxLevels = mustGetElement<HTMLInputElement>('input-max-levels');
  const chkInfiniteLevels = mustGetElement<HTMLInputElement>('chk-infinite-levels');
  const chkShowOverlay = mustGetElement<HTMLInputElement>('chk-show-overlay');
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
  let lastEffectsHash = '';
  let lastDisplayedCountdownSec = -1;

  const winTimerPresetButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-win-timer-preset]'),
  );

  const persistPrefs = (): void => {
    saveStreamerPreferences(prefs);
  };

  const hideWinCountdownUi = (): void => {
    winCountdownOverlay.classList.add('hidden');
    winCountdownOverlay.classList.remove('urgent');
    winInterruptFlash.classList.add('hidden');
    centerAlert.classList.add('hidden');
    lastDisplayedCountdownSec = -1;
  };

  const triggerWinInterruptedFeedback = (username: string): void => {
    winCountdownOverlay.classList.add('hidden');
    winCountdownOverlay.classList.remove('urgent');
    lastDisplayedCountdownSec = -1;

    if (interruptFlashHideTimeout !== null) {
      window.clearTimeout(interruptFlashHideTimeout);
    }
    winInterruptFlash.classList.add('hidden');
    void winInterruptFlash.offsetWidth;
    winInterruptFlash.classList.remove('hidden');
    interruptFlashHideTimeout = window.setTimeout(() => {
      winInterruptFlash.classList.add('hidden');
    }, 700);

    if (centerAlertHideTimeout !== null) {
      window.clearTimeout(centerAlertHideTimeout);
    }
    const handle = `@${username.trim().replace(/^@+/, '') || 'espectador'}`;
    centerAlert.className = 'center-alert interrupt';
    centerAlertTitle.textContent = '🚨 ¡WIN INTERRUMPIDA!';
    centerAlertSubtitle.textContent = `${handle} envió un sabotaje · ¡Limpia todo de nuevo!`;
    void centerAlert.offsetWidth;
    centerAlertHideTimeout = window.setTimeout(() => {
      centerAlert.classList.add('hidden');
    }, 2100);
  };

  // ==========================================================================
  // Renderizado del HUD en Tiempo Real
  // ==========================================================================

  const updateHudFromSnapshot = (snap: EngineSnapshot): void => {
    hudLevelText.textContent = snap.infiniteLevels
      ? `LEVEL ${snap.level}`
      : `LEVEL ${snap.level} / ${snap.maxLevels}`;
    hudWinsText.textContent = `WINS ${snap.wins} / ${snap.targetWins}`;
    hudDirtValue.textContent = snap.dirtLeft.toLocaleString('en-US');

    const pct = Math.max(0, Math.min(100, snap.dirtPercent));
    hudDirtBar.style.width = `${pct.toFixed(1)}%`;
    hudDirtPercent.textContent = `${Math.ceil(pct)}%`;

    // Temporizador Central de Win: oculto y detenido mientras haya suciedad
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
      celebrationBadge.textContent = '🏆 ¡META DEL STREAM ALCANZADA!';
      celebrationTitle.textContent = `¡${victory.wins} / ${victory.targetWins} WINS COMPLETADAS!`;
      celebrationSubtitle.textContent = `¡Piso impecable! Continuando al Nivel ${victory.nextLevel}...`;
    } else {
      celebrationBadge.textContent = '✨ ¡PISO 100% RELUCIENTE!';
      celebrationTitle.textContent = `¡LEVEL ${victory.completedLevel} COMPLETADO!`;
      celebrationSubtitle.textContent = `+1 WIN (${victory.wins} / ${victory.targetWins}) · Avanzando a Level ${victory.nextLevel}`;
    }

    celebrationBanner.classList.remove('hidden');
    celebrationHideTimeout = window.setTimeout(
      () => {
        celebrationBanner.classList.add('hidden');
      },
      victory.reachedTargetWins ? 3300 : 2150,
    );
  };

  // ==========================================================================
  // Inicializar Motor 60 FPS
  // ==========================================================================

  const engine = new RobotCleanerEngine({
    canvas,
    sound,
    initialLevel: prefs.currentLevel,
    maxLevels: prefs.maxLevels,
    infiniteLevels: prefs.infiniteLevels,
    winTimerEnabled: prefs.winTimerEnabled,
    winTimerDurationSec: prefs.winTimerDurationSec,
    wins: prefs.wins,
    targetWins: prefs.targetWins,
    autoMode: prefs.autoMode,
    onSnapshot: updateHudFromSnapshot,
    onVictory: handleVictory,
  });

  const resizeObserver = new ResizeObserver(() => {
    engine.handleResize();
  });
  resizeObserver.observe(canvas);

  // ==========================================================================
  // Overlay Lateral Derecho Sincronizado (`game:config`)
  // ==========================================================================

  const buildRuleRowElement = (rule: WebGameRuleItem): HTMLDivElement => {
    const isSabotage = rule.actionType === 'SABOTAGE';
    const row = document.createElement('div');
    row.className = `gift-rule-row ${isSabotage ? 'is-sabotage' : 'is-help'}`;

    const visualWrap = document.createElement('div');
    visualWrap.className = 'gift-visual-wrap';

    const fallbackEmoji =
      rule.eventType === 'LIKE_THRESHOLD'
        ? '❤️'
        : rule.eventType === 'FOLLOW'
          ? '➕'
          : rule.eventType === 'SHARE'
            ? '🔁'
            : rule.eventType === 'CHAT_COMMAND'
              ? '💬'
              : ACTION_ICONS[rule.actionKey] ?? '🎁';

    if (rule.eventType === 'GIFT' && rule.giftImageUrl) {
      const img = document.createElement('img');
      img.className = 'gift-thumb';
      img.src = rule.giftImageUrl;
      img.alt = rule.actionShortDetail || rule.actionDisplayName || 'Gift';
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

    if (rule.eventType === 'GIFT' && rule.giftCoinValue !== null && rule.giftCoinValue > 0) {
      const coinPill = document.createElement('span');
      coinPill.className = 'gift-coin-pill';
      coinPill.textContent = `${rule.giftCoinValue}🪙`;
      visualWrap.appendChild(coinPill);
    } else if (rule.eventType !== 'GIFT') {
      const triggerPill = document.createElement('span');
      triggerPill.className = 'gift-trigger-pill';
      if (rule.eventType === 'LIKE_THRESHOLD') {
        triggerPill.textContent = `${rule.threshold ?? 100}❤️`;
      } else if (rule.eventType === 'CHAT_COMMAND') {
        triggerPill.textContent = rule.chatKeyword || '!cmd';
      } else if (rule.eventType === 'FOLLOW') {
        triggerPill.textContent = 'SEGUIR';
      } else if (rule.eventType === 'SHARE') {
        triggerPill.textContent = 'SHARE';
      } else {
        triggerPill.textContent = 'UNIRSE';
      }
      visualWrap.appendChild(triggerPill);
    }

    row.appendChild(visualWrap);

    const info = document.createElement('div');
    info.className = 'gift-rule-info';

    const badge = document.createElement('span');
    badge.className = `gift-action-badge ${isSabotage ? 'sabotage' : 'help'}`;
    badge.textContent = isSabotage ? '🔥 SABOTAJE' : '⚡ AYUDA';

    const effectLine = document.createElement('div');
    effectLine.className = 'gift-rule-effect';
    const cleanDetail = (rule.actionShortDetail || rule.actionDisplayName || rule.actionKey)
      .replace(/^[→\->\s]+/, '')
      .trim();
    effectLine.textContent = cleanDetail;

    info.appendChild(badge);
    info.appendChild(effectLine);
    row.appendChild(info);
    return row;
  };

  const renderGiftsOverlay = (): void => {
    const sabTitle =
      prefs.customSabotageTitle.trim() ||
      latestServerConfig?.sabotageColumnTitle?.trim() ||
      'SABOTAJES';
    const hlpTitle =
      prefs.customHelpTitle.trim() || latestServerConfig?.helpColumnTitle?.trim() || 'AYUDAS';

    overlaySabotageTitle.textContent = sabTitle;
    overlayHelpTitle.textContent = hlpTitle;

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

    const sabotageRules = rules.filter((r) => r.actionType === 'SABOTAGE');
    const helpRules = rules.filter((r) => r.actionType === 'HELP');

    overlaySabotageList.replaceChildren(...sabotageRules.map(buildRuleRowElement));
    overlayHelpList.replaceChildren(...helpRules.map(buildRuleRowElement));

    sabotageGroup.classList.toggle('hidden', sabotageRules.length === 0);
    helpGroup.classList.toggle('hidden', helpRules.length === 0);
    giftsOverlay.classList.remove('hidden');
    workspaceShell.classList.add('has-side-overlay');
    giftAutoScroller.resetPositions();
  };

  // ==========================================================================
  // Alertas Flotantes Animadas de Espectadores de TikTok
  // ==========================================================================

  const showViewerAlert = (event: WebGameEventPayload, blockedByShield: boolean): void => {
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
    const giftPart = event.source.giftName
      ? ` · ${event.source.giftName}${
          event.source.repeatCount && event.source.repeatCount > 1
            ? ` x${event.source.repeatCount}`
            : ''
        }`
      : '';
    userEl.textContent = `@${event.source.tiktokUser}${giftPart}`;

    const actionEl = document.createElement('div');
    actionEl.className = 'alert-action';
    const icon = ACTION_ICONS[event.actionKey] ?? '⚡';
    actionEl.textContent = blockedByShield
      ? '🛡️ ¡Bloqueado por Escudo!'
      : `${icon} ${event.actionDisplayName.replace(/^[^\p{L}\p{N}]+/u, '').trim()}`;

    content.appendChild(userEl);
    content.appendChild(actionEl);
    card.appendChild(content);

    if (event.source.giftImageUrl) {
      const giftImg = document.createElement('img');
      giftImg.className = 'alert-gift-img';
      giftImg.src = event.source.giftImageUrl;
      giftImg.alt = event.source.giftName || 'Gift';
      giftImg.onerror = () => giftImg.remove();
      card.appendChild(giftImg);
    }

    alertsStack.prepend(card);
    while (alertsStack.children.length > 4) {
      alertsStack.lastElementChild?.remove();
    }

    window.setTimeout(() => {
      card.classList.add('leaving');
      window.setTimeout(() => card.remove(), 250);
    }, 3200);
  };

  // ==========================================================================
  // Conexión en Tiempo Real con TikSync Web SDK (`sdks/web-js`)
  // ==========================================================================

  const sdkClient = new TikSyncWebClient({
    gameSlug: 'robot-cleaner',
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
    hideWinCountdownUi();
    panelBackdrop.classList.add('hidden');
    cornerControls.classList.add('hidden');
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
    hideWinCountdownUi();
    panelBackdrop.classList.add('hidden');
    cornerControls.classList.add('hidden');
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

  const actionHandlerMap: Record<string, (ev: WebGameEventPayload) => boolean> = {};
  for (const key of ALL_ROBOT_ACTIONS) {
    actionHandlerMap[key] = (ev: WebGameEventPayload) => {
      if (!isSubscriptionAuthorized || !sdkClient.isSubscriptionActive()) {
        return false;
      }
      const outcome = engine.executeAction(ev.actionKey, ev.params, {
        username: ev.source.tiktokUser,
        avatarUrl: ev.source.avatarUrl,
      });
      if (outcome.interruptedWinCountdown) {
        triggerWinInterruptedFeedback(ev.source.tiktokUser);
      }
      showViewerAlert(ev, outcome.blockedByShield);
      return outcome.executed;
    };
  }
  sdkClient.registerActions(actionHandlerMap);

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

    const serverSab = config.sabotageColumnTitle?.trim() || 'SABOTAJES';
    const serverHelp = config.helpColumnTitle?.trim() || 'AYUDAS';

    const sabChangedOnServer =
      prefs.syncedServerSabotageTitle !== '' && prefs.syncedServerSabotageTitle !== serverSab;
    const helpChangedOnServer =
      prefs.syncedServerHelpTitle !== '' && prefs.syncedServerHelpTitle !== serverHelp;
    const isInitialServerSync =
      prefs.syncedServerSabotageTitle === '' && prefs.syncedServerHelpTitle === '';

    if (
      pendingForceSyncTitles ||
      sabChangedOnServer ||
      (isInitialServerSync && serverSab.toUpperCase() !== 'SABOTAJES')
    ) {
      prefs.customSabotageTitle = '';
      inputSabotageTitle.value = '';
    }
    if (
      pendingForceSyncTitles ||
      helpChangedOnServer ||
      (isInitialServerSync && serverHelp.toUpperCase() !== 'AYUDAS')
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

  const syncStreamerPanelInputs = (): void => {
    inputTargetWins.value = String(prefs.targetWins);
    syncWinTimerControlsUi();
    inputCurrentLevel.value = String(prefs.currentLevel);
    inputMaxLevels.value = String(prefs.maxLevels);
    inputMaxLevels.disabled = prefs.infiniteLevels;
    chkInfiniteLevels.checked = prefs.infiniteLevels;
    chkShowOverlay.checked = prefs.showOverlay;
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

  btnToggleAuto.addEventListener('click', () => {
    sound.unlock();
    prefs.autoMode = !engine.isAutoMode();
    engine.setAutoMode(prefs.autoMode);
    persistPrefs();
    syncCornerButtonsUi();
  });

  btnToggleMute.addEventListener('click', () => {
    prefs.muted = !sound.isMuted();
    if (!prefs.muted) {
      sound.unlock();
    }
    sound.setMuted(prefs.muted);
    persistPrefs();
    syncCornerButtonsUi();
  });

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
    hideWinCountdownUi();
    engine.restartCurrentLevel();
    closePanel();
  });

  btnResetMatch.addEventListener('click', () => {
    hideWinCountdownUi();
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
      btnToggleMute.click();
    } else if (ev.code === 'KeyH') {
      prefs.hideCornerControls = !prefs.hideCornerControls;
      persistPrefs();
      syncCornerButtonsUi();
    }
  });

  syncCornerButtonsUi();
  syncStreamerPanelInputs();
  renderGiftsOverlay();
}

bootstrapRobotCleaner();
