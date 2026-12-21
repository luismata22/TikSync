import './style.css';
import {
  TikSyncWebClient,
  type TikSyncWebConnectionStatus,
  type WebGameChatPayload,
  type WebGameConfigPayload,
  type WebGameEventPayload,
  type WebGameRuleItem,
} from '@tiksync/web-sdk';
import { hexToRgba } from './CharacterRenderer';
import { GiftListAutoScroller } from './giftAutoScroll';
import { SoundEngine } from './SoundEngine';
import {
  DEFAULT_WIN_TIMER_DURATION_SEC,
  loadPreferences,
  MAX_WIN_TIMER_DURATION_SEC,
  MIN_WIN_TIMER_DURATION_SEC,
  savePreferences,
} from './storage';
import { TerritoryClashEngine } from './TerritoryClashEngine';
import {
  ALL_TERRITORY_ACTIONS,
  COUNTRY_FLAGS,
  type CountryFlagCode,
  type FootballKitStyle,
  type RoundVictoryPayload,
  type TeamSide,
  type TerritoryActionKey,
  type TerritorySnapshot,
  type TerritoryThemeId,
  type ViewerAttribution,
  type WinInterruptedPayload,
} from './types';

function mustGetElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Elemento DOM requerido no encontrado: #${id}`);
  }
  return el as T;
}

const DEMO_VIEWERS: readonly string[] = [
  'camila_live',
  'mateo_vzla',
  'sofia_gamer',
  'diego_cr7',
  'valentina_10',
  'goku_ssj',
  'karen_tiktok',
  'andres_col',
  'luna_neon',
  'carlos_mx',
];

function randomDemoViewer(): ViewerAttribution {
  const username = DEMO_VIEWERS[Math.floor(Math.random() * DEMO_VIEWERS.length)] ?? 'espectador';
  return {
    username,
    displayName: username,
    avatarUrl: null,
  };
}

function bootstrapTerritoryClash(): void {
  const prefs = loadPreferences();
  const sound = new SoundEngine(prefs.muted);

  // Escenario y HUD superior
  const workspaceShell = mustGetElement<HTMLDivElement>('workspace-shell');
  const canvas = mustGetElement<HTMLCanvasElement>('game-canvas');
  const connDot = mustGetElement<HTMLSpanElement>('conn-dot');
  const hudWinsCounter = mustGetElement<HTMLSpanElement>('hud-wins-counter');
  const hudRoundLabel = mustGetElement<HTMLSpanElement>('hud-round-label');

  const hudCardLeft = mustGetElement<HTMLDivElement>('hud-card-left');
  const hudCardRight = mustGetElement<HTMLDivElement>('hud-card-right');
  const hudLeftScore = mustGetElement<HTMLSpanElement>('hud-left-score');
  const hudLeftName = mustGetElement<HTMLSpanElement>('hud-left-name');
  const hudLeftPct = mustGetElement<HTMLSpanElement>('hud-left-pct');
  const hudLeftMult = mustGetElement<HTMLSpanElement>('hud-left-mult');
  const hudLeftDom = mustGetElement<HTMLSpanElement>('hud-left-dom');

  const hudRightScore = mustGetElement<HTMLSpanElement>('hud-right-score');
  const hudRightName = mustGetElement<HTMLSpanElement>('hud-right-name');
  const hudRightPct = mustGetElement<HTMLSpanElement>('hud-right-pct');
  const hudRightMult = mustGetElement<HTMLSpanElement>('hud-right-mult');
  const hudRightDom = mustGetElement<HTMLSpanElement>('hud-right-dom');

  const hudChatHint = mustGetElement<HTMLDivElement>('hud-chat-hint');
  const hudBarLeft = mustGetElement<HTMLDivElement>('hud-bar-left');
  const hudBarRight = mustGetElement<HTMLDivElement>('hud-bar-right');
  const hudBarSpark = mustGetElement<HTMLDivElement>('hud-bar-spark');

  // Columnas laterales externas de regalos
  const giftsLeft = mustGetElement<HTMLElement>('gifts-left');
  const giftsRight = mustGetElement<HTMLElement>('gifts-right');
  const overlayLeftTitle = mustGetElement<HTMLSpanElement>('overlay-left-title');
  const overlayRightTitle = mustGetElement<HTMLSpanElement>('overlay-right-title');
  const overlayLeftList = mustGetElement<HTMLDivElement>('overlay-left-list');
  const overlayRightList = mustGetElement<HTMLDivElement>('overlay-right-list');
  const giftsChatLeftKw = mustGetElement<HTMLElement>('gifts-chat-left-kw');
  const giftsChatRightKw = mustGetElement<HTMLElement>('gifts-chat-right-kw');
  const giftsChatLeftPts = mustGetElement<HTMLSpanElement>('gifts-chat-left-pts');
  const giftsChatRightPts = mustGetElement<HTMLSpanElement>('gifts-chat-right-pts');

  const giftAutoScroller = new GiftListAutoScroller(3400);
  giftAutoScroller.register(overlayLeftList);
  giftAutoScroller.register(overlayRightList);

  // Alertas, Temporizador de Win y celebración
  const alertsStack = mustGetElement<HTMLDivElement>('alerts-stack');
  const winInterruptFlash = mustGetElement<HTMLDivElement>('win-interrupt-flash');
  const winCountdownOverlay = mustGetElement<HTMLDivElement>('win-countdown-overlay');
  const winCountdownBadge = mustGetElement<HTMLDivElement>('win-countdown-badge');
  const winCountdownValue = mustGetElement<HTMLDivElement>('win-countdown-value');
  const winCountdownBar = mustGetElement<HTMLDivElement>('win-countdown-bar');
  const centerAlert = mustGetElement<HTMLDivElement>('center-alert');
  const centerAlertTitle = mustGetElement<HTMLDivElement>('center-alert-title');
  const centerAlertSubtitle = mustGetElement<HTMLDivElement>('center-alert-subtitle');
  const celebrationBanner = mustGetElement<HTMLDivElement>('celebration-banner');
  const celebrationBadge = mustGetElement<HTMLDivElement>('celebration-badge');
  const celebrationTitle = mustGetElement<HTMLHeadingElement>('celebration-title');
  const celebrationSubtitle = mustGetElement<HTMLParagraphElement>('celebration-subtitle');

  // Controles flotantes
  const cornerControls = mustGetElement<HTMLDivElement>('corner-controls');
  const btnOpenPanel = mustGetElement<HTMLButtonElement>('btn-open-panel');
  const btnToggleOverlay = mustGetElement<HTMLButtonElement>('btn-toggle-overlay');
  const overlayIcon = mustGetElement<HTMLSpanElement>('overlay-icon');
  const btnToggleMute = mustGetElement<HTMLButtonElement>('btn-toggle-mute');
  const muteIcon = mustGetElement<HTMLSpanElement>('mute-icon');
  const btnQuickRound = mustGetElement<HTMLButtonElement>('btn-quick-round');

  // Panel de configuración del streamer
  const panelBackdrop = mustGetElement<HTMLDivElement>('streamer-panel-backdrop');
  const btnClosePanel = mustGetElement<HTMLButtonElement>('btn-close-panel');
  const panelConnSummary = mustGetElement<HTMLParagraphElement>('panel-conn-summary');
  const suboptFootball = mustGetElement<HTMLDivElement>('subopt-football');
  const suboptFlags = mustGetElement<HTMLDivElement>('subopt-flags');
  const selectFlagLeft = mustGetElement<HTMLSelectElement>('select-flag-left');
  const selectFlagRight = mustGetElement<HTMLSelectElement>('select-flag-right');

  const inputLeftName = mustGetElement<HTMLInputElement>('input-left-name');
  const inputLeftKeyword = mustGetElement<HTMLInputElement>('input-left-keyword');
  const inputLeftColor = mustGetElement<HTMLInputElement>('input-left-color');
  const inputRightName = mustGetElement<HTMLInputElement>('input-right-name');
  const inputRightKeyword = mustGetElement<HTMLInputElement>('input-right-keyword');
  const inputRightColor = mustGetElement<HTMLInputElement>('input-right-color');

  const inputChatPoints = mustGetElement<HTMLInputElement>('input-chat-points');
  const inputPushGoal = mustGetElement<HTMLInputElement>('input-push-goal');
  const inputTargetWins = mustGetElement<HTMLInputElement>('input-target-wins');
  const btnWinsDec = mustGetElement<HTMLButtonElement>('btn-wins-dec');
  const btnWinsInc = mustGetElement<HTMLButtonElement>('btn-wins-inc');
  const chkShowOverlay = mustGetElement<HTMLInputElement>('chk-show-overlay');
  const chkSoundEnabled = mustGetElement<HTMLInputElement>('chk-sound-enabled');
  const chkWinTimerEnabled = mustGetElement<HTMLInputElement>('chk-win-timer-enabled');
  const btnWinTimerDec = mustGetElement<HTMLButtonElement>('btn-win-timer-dec');
  const btnWinTimerInc = mustGetElement<HTMLButtonElement>('btn-win-timer-inc');
  const inputWinTimerSec = mustGetElement<HTMLInputElement>('input-win-timer-sec');
  const winTimerPresetButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-win-timer-preset]'),
  );

  const simulatorSection = mustGetElement<HTMLElement>('simulator-section');
  const btnSimChatLeft = mustGetElement<HTMLButtonElement>('btn-sim-chat-left');
  const btnSimChatRight = mustGetElement<HTMLButtonElement>('btn-sim-chat-right');
  const simKwLeft = mustGetElement<HTMLSpanElement>('sim-kw-left');
  const simKwRight = mustGetElement<HTMLSpanElement>('sim-kw-right');
  const simPtsLeft = mustGetElement<HTMLSpanElement>('sim-pts-left');
  const simPtsRight = mustGetElement<HTMLSpanElement>('sim-pts-right');
  const simColLabelLeft = mustGetElement<HTMLDivElement>('sim-col-label-left');
  const simColLabelRight = mustGetElement<HTMLDivElement>('sim-col-label-right');

  const btnRestartRound = mustGetElement<HTMLButtonElement>('btn-restart-round');
  const btnResetWins = mustGetElement<HTMLButtonElement>('btn-reset-wins');
  const btnSyncRules = mustGetElement<HTMLButtonElement>('btn-sync-rules');
  const btnCopyObs = mustGetElement<HTMLButtonElement>('btn-copy-obs');

  // Modal de suscripción inactiva
  const unauthorizedOverlay = mustGetElement<HTMLDivElement>('unauthorized-overlay');
  const unauthorizedIcon = mustGetElement<HTMLDivElement>('unauthorized-icon');
  const unauthorizedTitle = mustGetElement<HTMLHeadingElement>('unauthorized-title');
  const unauthorizedMessage = mustGetElement<HTMLParagraphElement>('unauthorized-message');
  const unauthorizedFeedback = mustGetElement<HTMLDivElement>('unauthorized-feedback');
  const btnRecheckSubscription = mustGetElement<HTMLButtonElement>('btn-recheck-subscription');
  const unauthorizedCode = mustGetElement<HTMLDivElement>('unauthorized-code');

  const INACTIVE_SUBSCRIPTION_MESSAGE =
    'Suscripción Inactiva — Activa un plan en apptiksync.com';
  const STILL_INACTIVE_NOTICE =
    'Aún no tienes una suscripción activa que incluya Territory Clash VS en apptiksync.com.';
  const RECHECK_COOLDOWN_SECONDS = 3;

  let isSubscriptionAuthorized = false;
  let isRechecking = false;
  let recheckCooldownSec = 0;
  let recheckCooldownInterval: number | null = null;
  let latestServerConfig: WebGameConfigPayload | null = null;
  let localColumnTitlesOverride = false;
  let lastSyncedSabotageTitle = '';
  let lastSyncedHelpTitle = '';
  let celebrationHideTimeout: number | null = null;
  let centerAlertHideTimeout: number | null = null;
  let interruptFlashHideTimeout: number | null = null;
  let lastDisplayedCountdownSec = -1;
  let lastLeftScore = 0;
  let lastRightScore = 0;

  // Poblar selectores de banderas / países
  for (const country of COUNTRY_FLAGS) {
    const optL = document.createElement('option');
    optL.value = country.code;
    optL.textContent = `${country.emoji} ${country.name}`;
    selectFlagLeft.appendChild(optL);

    const optR = document.createElement('option');
    optR.value = country.code;
    optR.textContent = `${country.emoji} ${country.name}`;
    selectFlagRight.appendChild(optR);
  }

  const persistPrefs = (): void => {
    savePreferences(prefs);
  };

  // ==========================================================================
  // Sincronización de Tema, Etiquetas y HUD
  // ==========================================================================

  const applyThemeAndLabels = (): void => {
    const root = document.documentElement.style;
    root.setProperty('--left-color', prefs.leftColor);
    root.setProperty('--left-glow', hexToRgba(prefs.leftColor, 0.56));
    root.setProperty('--left-soft', hexToRgba(prefs.leftColor, 0.24));
    root.setProperty('--right-color', prefs.rightColor);
    root.setProperty('--right-glow', hexToRgba(prefs.rightColor, 0.56));
    root.setProperty('--right-soft', hexToRgba(prefs.rightColor, 0.24));

    const leftNameUp = prefs.leftName.toUpperCase();
    const rightNameUp = prefs.rightName.toUpperCase();
    const leftKwUp = prefs.leftKeyword.toUpperCase();
    const rightKwUp = prefs.rightKeyword.toUpperCase();

    hudLeftName.textContent = leftNameUp;
    hudRightName.textContent = rightNameUp;
    hudChatHint.textContent = `💬 "${leftKwUp}" / "${rightKwUp}" (+${prefs.chatPoints})`;

    giftsChatLeftKw.textContent = `"${leftKwUp}"`;
    giftsChatRightKw.textContent = `"${rightKwUp}"`;
    giftsChatLeftPts.textContent = `+${prefs.chatPoints} pts`;
    giftsChatRightPts.textContent = `+${prefs.chatPoints} pts`;

    simKwLeft.textContent = leftKwUp;
    simKwRight.textContent = rightKwUp;
    simPtsLeft.textContent = String(prefs.chatPoints);
    simPtsRight.textContent = String(prefs.chatPoints);
    simColLabelLeft.textContent = `Acciones ${leftNameUp}`;
    simColLabelRight.textContent = `Acciones ${rightNameUp}`;

    const serverLeft = latestServerConfig?.sabotageColumnTitle?.trim() ?? '';
    const serverRight = latestServerConfig?.helpColumnTitle?.trim() ?? '';
    const leftHeader =
      !localColumnTitlesOverride &&
      serverLeft.length > 0 &&
      serverLeft.toUpperCase() !== 'SABOTAJES'
        ? serverLeft
        : leftNameUp;
    const rightHeader =
      !localColumnTitlesOverride &&
      serverRight.length > 0 &&
      serverRight.toUpperCase() !== 'AYUDAS'
        ? serverRight
        : rightNameUp;

    overlayLeftTitle.textContent = leftHeader;
    overlayRightTitle.textContent = rightHeader;

    document.querySelectorAll<HTMLButtonElement>('#theme-selector-grid .theme-card').forEach((card) => {
      card.classList.toggle('active', card.dataset['theme'] === prefs.theme);
    });
    suboptFootball.classList.toggle('hidden', prefs.theme !== 'football');
    suboptFlags.classList.toggle('hidden', prefs.theme !== 'flags');

    document.querySelectorAll<HTMLButtonElement>('[data-football-kit]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset['footballKit'] === prefs.footballKit);
    });
  };

  const bumpElement = (el: HTMLElement): void => {
    el.classList.add('bump');
    window.setTimeout(() => el.classList.remove('bump'), 130);
  };

  const hideCountdownOverlays = (): void => {
    winCountdownOverlay.classList.add('hidden');
    winCountdownOverlay.classList.remove('urgent');
    winInterruptFlash.classList.add('hidden');
    centerAlert.classList.add('hidden');
    lastDisplayedCountdownSec = -1;
  };

  const triggerWinInterruptedFeedback = (payload: WinInterruptedPayload): void => {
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
    const cleanUser = `@${payload.interruptorName.trim().replace(/^@+/, '') || 'espectador'}`;
    centerAlert.className = 'center-alert interrupt';
    centerAlertTitle.textContent = '🚨 ¡WIN INTERRUMPIDA!';
    centerAlertSubtitle.textContent = `${cleanUser} frenó a ${payload.interruptedTeamName.toUpperCase()} · ¡Vuelve a dominar el territorio!`;
    void centerAlert.offsetWidth;
    centerAlertHideTimeout = window.setTimeout(() => {
      centerAlert.classList.add('hidden');
    }, 2100);
  };

  const updateHudFromSnapshot = (snap: TerritorySnapshot): void => {
    hudLeftScore.textContent = snap.leftScore.toLocaleString('en-US');
    hudRightScore.textContent = snap.rightScore.toLocaleString('en-US');

    if (snap.leftScore !== lastLeftScore) {
      bumpElement(hudLeftScore);
      lastLeftScore = snap.leftScore;
    }
    if (snap.rightScore !== lastRightScore) {
      bumpElement(hudRightScore);
      lastRightScore = snap.rightScore;
    }

    hudWinsCounter.textContent = `🏆 WINS: ${snap.leftWins} - ${snap.rightWins} / ${snap.targetWins}`;
    hudRoundLabel.textContent = `RONDA ${snap.roundNumber}`;

    hudLeftPct.textContent = `${snap.leftPercent}%`;
    hudRightPct.textContent = `${snap.rightPercent}%`;

    const leftPctCss = `${(snap.leftRatio * 100).toFixed(1)}%`;
    const rightPctCss = `${(snap.rightRatio * 100).toFixed(1)}%`;
    hudBarLeft.style.width = leftPctCss;
    hudBarRight.style.width = rightPctCss;
    hudBarSpark.style.left = leftPctCss;

    if (snap.leftMultiplier > 1) {
      hudLeftMult.textContent = `X${snap.leftMultiplier} ⚡ ${Math.ceil(snap.leftMultiplierRemaining)}s`;
      hudLeftMult.classList.add('active');
    } else {
      hudLeftMult.textContent = 'X1';
      hudLeftMult.classList.remove('active');
    }

    if (snap.rightMultiplier > 1) {
      hudRightMult.textContent = `X${snap.rightMultiplier} ⚡ ${Math.ceil(snap.rightMultiplierRemaining)}s`;
      hudRightMult.classList.add('active');
    } else {
      hudRightMult.textContent = 'X1';
      hudRightMult.classList.remove('active');
    }

    hudCardLeft.classList.toggle('dominating', snap.dominatingTeam === 'left');
    hudCardRight.classList.toggle('dominating', snap.dominatingTeam === 'right');
    hudLeftDom.classList.toggle('hidden', snap.dominatingTeam !== 'left');
    hudRightDom.classList.toggle('hidden', snap.dominatingTeam !== 'right');

    // Temporizador Central de Win (solo visible durante la cuenta regresiva)
    if (!snap.isCountdownActive || snap.isCelebrating || !snap.pendingWinnerSide) {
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
      const winnerLabel = (snap.pendingWinnerName ?? '').toUpperCase();
      winCountdownBadge.textContent = winnerLabel
        ? `⚔️ ¡TERRITORIO DOMINADO! · ${winnerLabel}`
        : '⚔️ ¡TERRITORIO DOMINADO!';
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
  };

  const pushEventAlert = (
    text: string,
    variant: 'left' | 'right' | 'mult' | 'sabotage',
    avatarUrl?: string | null,
  ): void => {
    const pill = document.createElement('div');
    pill.className = `event-alert-pill ${variant}`;

    if (avatarUrl) {
      const img = document.createElement('img');
      img.className = 'event-alert-avatar';
      img.src = avatarUrl;
      img.alt = '';
      img.onerror = () => img.remove();
      pill.appendChild(img);
    }

    const span = document.createElement('span');
    span.textContent = text;
    pill.appendChild(span);

    alertsStack.prepend(pill);
    while (alertsStack.children.length > 3) {
      alertsStack.lastElementChild?.remove();
    }

    window.setTimeout(() => {
      pill.classList.add('fade-out');
      window.setTimeout(() => pill.remove(), 280);
    }, 2400);
  };

  const handleRoundVictory = (victory: RoundVictoryPayload): void => {
    prefs.leftWins = victory.reachedTargetWins ? 0 : victory.leftWins;
    prefs.rightWins = victory.reachedTargetWins ? 0 : victory.rightWins;
    prefs.roundNumber = victory.reachedTargetWins ? 1 : victory.nextRound;
    persistPrefs();

    if (celebrationHideTimeout !== null) {
      window.clearTimeout(celebrationHideTimeout);
    }

    const winnerName = victory.winnerName.toUpperCase();
    if (victory.reachedTargetWins) {
      celebrationBadge.textContent = '👑 ¡CAMPEÓN DEL TERRITORIO!';
      celebrationTitle.textContent = `¡${winnerName} ALCANZA ${victory.targetWins} WINS!`;
      celebrationSubtitle.textContent = `Marcador final: ${victory.leftWins} - ${victory.rightWins} · Iniciando nueva serie...`;
    } else {
      celebrationBadge.textContent = `🏆 ¡TERRITORIO 100% · RONDA ${victory.completedRound}!`;
      celebrationTitle.textContent = `¡${winnerName} GANA +1 WIN!`;
      celebrationSubtitle.textContent = `WINS: ${victory.leftWins} - ${victory.rightWins} / ${victory.targetWins} · Reiniciando frontera al 50%...`;
    }

    celebrationBanner.classList.remove('hidden');
    celebrationHideTimeout = window.setTimeout(() => {
      celebrationBanner.classList.add('hidden');
    }, 3000);
  };

  // ==========================================================================
  // Inicialización del Motor Canvas 60 FPS y Responsive (16:9 / 9:16)
  // ==========================================================================

  const engine = new TerritoryClashEngine({
    canvas,
    sound,
    prefs,
    onSnapshot: updateHudFromSnapshot,
    onRoundVictory: handleRoundVictory,
    onWinInterrupted: triggerWinInterruptedFeedback,
  });

  const syncViewportLayout = (): void => {
    const isPortrait = window.innerHeight > window.innerWidth;
    workspaceShell.classList.toggle('layout-portrait', isPortrait);
    workspaceShell.classList.toggle('layout-landscape', !isPortrait);
    engine.handleResize();
  };

  const resizeObserver = new ResizeObserver(() => syncViewportLayout());
  resizeObserver.observe(workspaceShell);
  window.addEventListener('resize', syncViewportLayout);
  window.addEventListener('orientationchange', syncViewportLayout);

  // ==========================================================================
  // Columnas Laterales Externas de Regalos Sincronizadas (`game:config`)
  // ==========================================================================

  const buildRuleRowElement = (rule: WebGameRuleItem): HTMLDivElement => {
    const isSabotage = rule.actionKey.includes('SHRINK_RIVAL');
    const isMult = rule.actionKey.includes('MULTIPLIER');
    const row = document.createElement('div');
    row.className = `gift-rule-row${isSabotage ? ' is-sabotage' : isMult ? ' is-mult' : ' is-help'}`;

    const visualWrap = document.createElement('div');
    visualWrap.className = 'gift-visual-wrap';

    const fallbackEmoji = isSabotage
      ? '💥'
      : isMult
        ? '⚡'
        : rule.actionKey.includes('MEGA_INVASION')
          ? '🔥'
          : rule.actionKey.includes('PUSH_100')
            ? '✨'
            : rule.eventType === 'LIKE_THRESHOLD'
              ? '❤️'
              : rule.eventType === 'CHAT_COMMAND'
                ? '💬'
                : '👊';

    if (rule.eventType === 'GIFT' && rule.giftImageUrl) {
      const img = document.createElement('img');
      img.className = 'gift-thumb';
      img.src = rule.giftImageUrl;
      img.alt = rule.actionShortDetail || rule.actionDisplayName || 'Regalo';
      img.loading = 'lazy';
      img.onerror = () => {
        const fb = document.createElement('div');
        fb.className = 'gift-thumb-fallback';
        fb.textContent = fallbackEmoji;
        img.replaceWith(fb);
      };
      visualWrap.appendChild(img);
    } else {
      const fb = document.createElement('div');
      fb.className = 'gift-thumb-fallback';
      fb.textContent = fallbackEmoji;
      visualWrap.appendChild(fb);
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
        triggerPill.textContent = rule.chatKeyword || 'CHAT';
      } else {
        triggerPill.textContent = rule.eventType;
      }
      visualWrap.appendChild(triggerPill);
    }

    row.appendChild(visualWrap);

    const info = document.createElement('div');
    info.className = 'gift-rule-info';

    const badge = document.createElement('span');
    badge.className = `gift-action-badge ${isSabotage ? 'sabotage' : isMult ? 'mult' : 'help'}`;
    badge.textContent = isSabotage ? '💥 RIVAL' : isMult ? '⚡ BOOST' : '✨ AYUDA';

    const effectLine = document.createElement('div');
    effectLine.className = 'gift-rule-effect';
    effectLine.textContent = rule.actionShortDetail || rule.actionDisplayName;

    info.appendChild(badge);
    info.appendChild(effectLine);
    row.appendChild(info);
    return row;
  };

  const buildFallbackDemoRows = (side: TeamSide): HTMLDivElement[] => {
    const items: Array<{ icon: string; effect: string; variant: 'help' | 'mult' | 'sabotage' }> = [
      { icon: '👊', effect: '+20', variant: 'help' },
      { icon: '✨', effect: '+100 ⚡', variant: 'help' },
      { icon: '⚡', effect: 'X4 ⚡ 12S', variant: 'mult' },
      { icon: '🔥', effect: '+1,000 🔥', variant: 'help' },
      { icon: '💥', effect: '-300 RIVAL', variant: 'sabotage' },
    ];
    return items.map((item) => {
      const row = document.createElement('div');
      row.className = `gift-rule-row is-${item.variant}`;
      row.dataset['side'] = side;

      const visualWrap = document.createElement('div');
      visualWrap.className = 'gift-visual-wrap';

      const fb = document.createElement('div');
      fb.className = 'gift-thumb-fallback';
      fb.textContent = item.icon;
      visualWrap.appendChild(fb);
      row.appendChild(visualWrap);

      const info = document.createElement('div');
      info.className = 'gift-rule-info';

      const badge = document.createElement('span');
      badge.className = `gift-action-badge ${item.variant}`;
      badge.textContent =
        item.variant === 'sabotage' ? '💥 RIVAL' : item.variant === 'mult' ? '⚡ BOOST' : '✨ AYUDA';

      const eff = document.createElement('div');
      eff.className = 'gift-rule-effect';
      eff.textContent = item.effect;

      info.appendChild(badge);
      info.appendChild(eff);
      row.appendChild(info);
      return row;
    });
  };

  const renderGiftsOverlays = (): void => {
    giftsLeft.classList.toggle('hidden', !prefs.showOverlay);
    giftsRight.classList.toggle('hidden', !prefs.showOverlay);
    overlayIcon.textContent = prefs.showOverlay ? '👁️' : '🙈';

    const rules = latestServerConfig?.rules ?? [];
    if (rules.length === 0) {
      overlayLeftList.replaceChildren(...buildFallbackDemoRows('left'));
      overlayRightList.replaceChildren(...buildFallbackDemoRows('right'));
      giftAutoScroller.resetPositions();
      return;
    }

    const leftRules = rules.filter(
      (r) =>
        r.actionKey.startsWith('LEFT_') ||
        (!r.actionKey.startsWith('RIGHT_') && r.actionType === 'SABOTAGE'),
    );
    const rightRules = rules.filter(
      (r) =>
        r.actionKey.startsWith('RIGHT_') ||
        (!r.actionKey.startsWith('LEFT_') && r.actionType === 'HELP'),
    );

    if (leftRules.length > 0) {
      overlayLeftList.replaceChildren(...leftRules.map(buildRuleRowElement));
    } else {
      const empty = document.createElement('div');
      empty.className = 'gifts-empty';
      empty.textContent = 'Configura regalos Izquierda en TikSync';
      overlayLeftList.replaceChildren(empty);
    }

    if (rightRules.length > 0) {
      overlayRightList.replaceChildren(...rightRules.map(buildRuleRowElement));
    } else {
      const empty = document.createElement('div');
      empty.className = 'gifts-empty';
      empty.textContent = 'Configura regalos Derecha en TikSync';
      overlayRightList.replaceChildren(empty);
    }
    giftAutoScroller.resetPositions();
  };

  // ==========================================================================
  // Control Estricto de Suscripción Activa (`@tiksync/web-sdk`)
  // ==========================================================================

  const sdkClient = new TikSyncWebClient({
    gameSlug: 'territory-clash',
    autoReadBrowserUrl: true,
    scrubUrlSecrets: true,
    autoAckEvents: true,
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
    workspaceShell.classList.add('subscription-locked');
    engine.stop();
    hideCountdownOverlays();
    panelBackdrop.classList.add('hidden');
    simulatorSection.classList.add('hidden');
    cornerControls.classList.add('hidden');
    unauthorizedIcon.textContent = '⏳';
    unauthorizedTitle.textContent = 'Verificando suscripción...';
    unauthorizedMessage.textContent =
      'Validando tu suscripción activa para Territory Clash VS en TikSync...';
    unauthorizedCode.textContent = 'CHECKING_SUBSCRIPTION';
    unauthorizedOverlay.classList.remove('hidden');
    isRechecking = true;
    syncRecheckButtonUi();
  };

  const lockForInactiveSubscription = (code = 'SUBSCRIPTION_REQUIRED'): void => {
    isSubscriptionAuthorized = false;
    latestServerConfig = null;
    workspaceShell.classList.add('subscription-locked');
    engine.stop();
    hideCountdownOverlays();
    panelBackdrop.classList.add('hidden');
    simulatorSection.classList.add('hidden');
    cornerControls.classList.add('hidden');
    unauthorizedIcon.textContent = '🔒';
    unauthorizedTitle.textContent = 'Suscripción Inactiva';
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
    workspaceShell.classList.remove('subscription-locked');
    unauthorizedOverlay.classList.add('hidden');
    simulatorSection.classList.remove('hidden');
    cornerControls.classList.toggle('hidden', prefs.hideCornerControls);
    workspaceShell.classList.toggle('controls-hidden', prefs.hideCornerControls);
    engine.start();
    engine.handleResize();
  };

  const handleIncomingChatPayload = (payload: WebGameChatPayload): void => {
    if (!isSubscriptionAuthorized || !sdkClient.isSubscriptionActive()) return;
    if (!payload || !payload.comment) return;

    engine.handleChatComment(payload.comment, {
      username: payload.tiktokUser || 'espectador',
      displayName: payload.tiktokDisplayName || payload.tiktokUser || 'espectador',
      avatarUrl: payload.avatarUrl ?? null,
    });
  };

  const executeTerritoryAction = (
    actionKey: TerritoryActionKey,
    viewer: ViewerAttribution,
    params: Record<string, unknown> = {},
    giftName?: string,
  ): void => {
    if (!isSubscriptionAuthorized) return;
    engine.triggerAction(actionKey, viewer, params);

    const side: TeamSide = actionKey.startsWith('LEFT_') ? 'left' : 'right';
    const teamName = (side === 'left' ? prefs.leftName : prefs.rightName).toUpperCase();
    const rivalName = (side === 'left' ? prefs.rightName : prefs.leftName).toUpperCase();
    const userLabel = `@${(viewer.displayName || viewer.username).replace(/^@+/, '')}`;
    const giftTag = giftName ? ` (${giftName})` : '';

    if (actionKey.includes('SHRINK_RIVAL')) {
      const dmg = typeof params['damage'] === 'number' ? params['damage'] : 300;
      pushEventAlert(
        `💥 ${userLabel}${giftTag} hizo retroceder a ${rivalName} (-${dmg})`,
        'sabotage',
        viewer.avatarUrl,
      );
      return;
    }

    if (actionKey.includes('MULTIPLIER_X4')) {
      const dur = typeof params['duration'] === 'number' ? params['duration'] : 12;
      pushEventAlert(
        `⚡ ${userLabel}${giftTag} activó MULTIPLICADOR para ${teamName} (${dur}s)`,
        'mult',
        viewer.avatarUrl,
      );
      return;
    }

    if (actionKey.includes('MEGA_INVASION_1000') || actionKey.includes('PUSH_100')) {
      const defPts = actionKey.includes('1000') ? 1000 : 100;
      const pts = typeof params['points'] === 'number' ? params['points'] : defPts;
      pushEventAlert(
        `${userLabel}${giftTag} → +${pts.toLocaleString('en-US')} para ${teamName}`,
        side,
        viewer.avatarUrl,
      );
    }
  };

  const handleSdkEvent = (event: WebGameEventPayload): void => {
    if (!isSubscriptionAuthorized || !sdkClient.isSubscriptionActive()) return;
    const key = event.actionKey.trim().toUpperCase() as TerritoryActionKey;
    if (!ALL_TERRITORY_ACTIONS.includes(key)) return;

    const viewer: ViewerAttribution = {
      username: event.source.tiktokUser || 'espectador',
      displayName: event.source.tiktokDisplayName || event.source.tiktokUser || 'espectador',
      avatarUrl: event.source.avatarUrl ?? null,
    };

    const repeatMultiplier =
      event.source.eventType === 'GIFT' &&
      typeof event.source.repeatCount === 'number' &&
      event.source.repeatCount > 1
        ? event.source.repeatCount
        : 1;

    const scaledParams: Record<string, unknown> = { ...event.params };
    if (repeatMultiplier > 1) {
      if (typeof scaledParams['points'] === 'number') {
        scaledParams['points'] = Math.round(scaledParams['points'] * repeatMultiplier);
      }
      if (typeof scaledParams['damage'] === 'number') {
        scaledParams['damage'] = Math.round(scaledParams['damage'] * repeatMultiplier);
      }
    }

    executeTerritoryAction(key, viewer, scaledParams, event.source.giftName);
  };

  for (const actionKey of ALL_TERRITORY_ACTIONS) {
    sdkClient.registerAction(actionKey, (ev) => {
      if (!isSubscriptionAuthorized) return false;
      handleSdkEvent(ev);
      return true;
    });
  }

  sdkClient.onChat(handleIncomingChatPayload);

  const updateConnectionUi = (status: TikSyncWebConnectionStatus, detail?: string): void => {
    connDot.className = 'conn-dot';
    if (status === 'CONNECTED' && sdkClient.isSubscriptionActive()) {
      connDot.classList.add('connected');
      const info = sdkClient.getConnectedInfo();
      const streamerTag = info?.tiktokUsername
        ? `@${info.tiktokUsername}`
        : info?.username ?? 'TikSync';
      panelConnSummary.textContent = `Conectado en vivo con TikSync (${streamerTag}) · Chat y Regalos activos`;
    } else if (status === 'CONNECTING' || status === 'RECONNECTING') {
      connDot.classList.add('connecting');
      panelConnSummary.textContent =
        status === 'RECONNECTING'
          ? 'Reconectando con TikSync...'
          : 'Verificando suscripción con TikSync...';
    } else if (status === 'UNAUTHORIZED') {
      connDot.classList.add('error');
      panelConnSummary.textContent = detail || INACTIVE_SUBSCRIPTION_MESSAGE;
    } else if (status === 'ERROR') {
      connDot.classList.add('error');
      panelConnSummary.textContent = detail ? `Error de red: ${detail}` : 'Error de conexión.';
    } else {
      connDot.classList.add('disconnected');
      panelConnSummary.textContent = detail || 'Sin conexión activa con TikSync.';
    }
  };

  sdkClient.onStatusChange((status, detail) => {
    updateConnectionUi(status, detail);
    if (status === 'ERROR' && !isSubscriptionAuthorized) {
      lockForInactiveSubscription('CONNECTION_ERROR');
      showOverlayFeedback('No se pudo conectar con el servidor de TikSync. Intenta refrescar.', true);
    }
  });

  sdkClient.onConnected(() => {
    updateConnectionUi('CONNECTED');
  });

  sdkClient.onConfig((config) => {
    if (!config.isAuthorized || !config.hasActiveSubscription) {
      lockForInactiveSubscription('SUBSCRIPTION_REQUIRED');
      return;
    }
    const nextServerSab = config.sabotageColumnTitle?.trim() ?? '';
    const nextServerHelp = config.helpColumnTitle?.trim() ?? '';
    const serverTitlesChanged =
      (lastSyncedSabotageTitle !== '' && lastSyncedSabotageTitle !== nextServerSab) ||
      (lastSyncedHelpTitle !== '' && lastSyncedHelpTitle !== nextServerHelp);
    if (serverTitlesChanged) {
      localColumnTitlesOverride = false;
    }
    lastSyncedSabotageTitle = nextServerSab;
    lastSyncedHelpTitle = nextServerHelp;
    latestServerConfig = config;
    unlockForActiveSubscription();
    applyThemeAndLabels();
    renderGiftsOverlays();
    updateConnectionUi('CONNECTED');
  });

  sdkClient.onSubscriptionInactive((payload) => {
    lockForInactiveSubscription(payload.code || 'SUBSCRIPTION_REQUIRED');
  });

  btnRecheckSubscription.addEventListener('click', () => {
    if (isRechecking || recheckCooldownSec > 0) return;
    isRechecking = true;
    hideOverlayFeedback();
    syncRecheckButtonUi();

    void sdkClient.recheckSubscription(8000).then((result) => {
      isRechecking = false;
      if (result.active) {
        unlockForActiveSubscription();
      } else {
        lockForInactiveSubscription(result.code || 'SUBSCRIPTION_REQUIRED');
        showOverlayFeedback(
          result.code === 'NETWORK_ERROR' || result.code === 'TIMEOUT'
            ? result.message
            : STILL_INACTIVE_NOTICE,
          true,
        );
        startRecheckCooldown();
      }
    });
  });

  // ==========================================================================
  // Sincronización del Panel de Streamer y Eventos de UI
  // ==========================================================================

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

  const syncPanelInputsFromPrefs = (): void => {
    inputLeftName.value = prefs.leftName;
    inputLeftKeyword.value = prefs.leftKeyword;
    inputLeftColor.value = prefs.leftColor;
    inputRightName.value = prefs.rightName;
    inputRightKeyword.value = prefs.rightKeyword;
    inputRightColor.value = prefs.rightColor;
    inputChatPoints.value = String(prefs.chatPoints);
    inputPushGoal.value = String(prefs.pushGoalPoints);
    inputTargetWins.value = String(prefs.targetWins);
    selectFlagLeft.value = prefs.leftFlag;
    selectFlagRight.value = prefs.rightFlag;
    chkShowOverlay.checked = prefs.showOverlay;
    chkSoundEnabled.checked = !prefs.muted;
    muteIcon.textContent = prefs.muted ? '🔇' : '🔊';
    syncWinTimerControlsUi();
  };

  const commitPrefsChange = (): void => {
    persistPrefs();
    applyThemeAndLabels();
    renderGiftsOverlays();
    engine.updatePreferences(prefs);
  };

  // Selector de temas
  document.querySelectorAll<HTMLButtonElement>('#theme-selector-grid .theme-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      const theme = btn.dataset['theme'] as TerritoryThemeId | undefined;
      if (!theme) return;
      prefs.theme = theme;
      commitPrefsChange();
    });
  });

  // Sub-opciones Fútbol
  document.querySelectorAll<HTMLButtonElement>('[data-football-kit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kit = btn.dataset['footballKit'] as FootballKitStyle | undefined;
      if (!kit) return;
      prefs.footballKit = kit;
      commitPrefsChange();
    });
  });

  // Sub-opciones Banderas
  selectFlagLeft.addEventListener('change', () => {
    prefs.leftFlag = selectFlagLeft.value as CountryFlagCode;
    const info = COUNTRY_FLAGS.find((c) => c.code === prefs.leftFlag);
    if (info) {
      prefs.leftName = info.name.toUpperCase().slice(0, 14);
      prefs.leftKeyword = info.code;
      prefs.leftColor = info.primaryColor;
      localColumnTitlesOverride = true;
      syncPanelInputsFromPrefs();
    }
    commitPrefsChange();
  });

  selectFlagRight.addEventListener('change', () => {
    prefs.rightFlag = selectFlagRight.value as CountryFlagCode;
    const info = COUNTRY_FLAGS.find((c) => c.code === prefs.rightFlag);
    if (info) {
      prefs.rightName = info.name.toUpperCase().slice(0, 14);
      prefs.rightKeyword = info.code;
      prefs.rightColor = info.primaryColor;
      localColumnTitlesOverride = true;
      syncPanelInputsFromPrefs();
    }
    commitPrefsChange();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-flag-pair]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pair = btn.dataset['flagPair']?.split(',');
      if (!pair || pair.length !== 2) return;
      const f1 = COUNTRY_FLAGS.find((c) => c.code === pair[0]);
      const f2 = COUNTRY_FLAGS.find((c) => c.code === pair[1]);
      if (!f1 || !f2) return;
      prefs.theme = 'flags';
      prefs.leftFlag = f1.code;
      prefs.rightFlag = f2.code;
      prefs.leftName = f1.name.toUpperCase().slice(0, 14);
      prefs.leftKeyword = f1.code;
      prefs.leftColor = f1.primaryColor;
      prefs.rightName = f2.name.toUpperCase().slice(0, 14);
      prefs.rightKeyword = f2.code;
      prefs.rightColor = f2.primaryColor;
      localColumnTitlesOverride = true;
      syncPanelInputsFromPrefs();
      commitPrefsChange();
    });
  });

  // Duelos rápidos completos
  document.querySelectorAll<HTMLButtonElement>('[data-matchup]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset['matchup'];
      if (id === 'teamg-teamb') {
        prefs.theme = 'gender';
        prefs.leftName = 'TEAM G';
        prefs.leftKeyword = 'GIRLS';
        prefs.leftColor = '#ec4899';
        prefs.rightName = 'TEAM B';
        prefs.rightKeyword = 'BOYS';
        prefs.rightColor = '#2563eb';
      } else if (id === 'girls-boys') {
        prefs.theme = 'gender';
        prefs.leftName = 'GIRLS';
        prefs.leftKeyword = 'GIRLS';
        prefs.leftColor = '#ec4899';
        prefs.rightName = 'BOYS';
        prefs.rightKeyword = 'BOYS';
        prefs.rightColor = '#0ea5e9';
      } else if (id === 'messi-cr7') {
        prefs.theme = 'football';
        prefs.footballKit = 'club';
        prefs.leftName = 'MESSI';
        prefs.leftKeyword = 'MESSI';
        prefs.leftColor = '#1d4ed8';
        prefs.rightName = 'CR7';
        prefs.rightKeyword = 'CR7';
        prefs.rightColor = '#dc2626';
      } else if (id === 've-co') {
        prefs.theme = 'flags';
        prefs.leftFlag = 'VE';
        prefs.rightFlag = 'CO';
        prefs.leftName = 'VENEZUELA';
        prefs.leftKeyword = 'VE';
        prefs.leftColor = '#dc2626';
        prefs.rightName = 'COLOMBIA';
        prefs.rightKeyword = 'CO';
        prefs.rightColor = '#eab308';
      } else if (id === 'saiyan-ninja') {
        prefs.theme = 'anime';
        prefs.leftName = 'SAIYAN';
        prefs.leftKeyword = 'GOKU';
        prefs.leftColor = '#f97316';
        prefs.rightName = 'NINJA';
        prefs.rightKeyword = 'NINJA';
        prefs.rightColor = '#4f46e5';
      } else if (id === '13-22') {
        prefs.theme = 'anime';
        prefs.leftName = 'TEAM 13';
        prefs.leftKeyword = '13';
        prefs.leftColor = '#ef4444';
        prefs.rightName = 'TEAM 22';
        prefs.rightKeyword = '22';
        prefs.rightColor = '#2563eb';
      }
      localColumnTitlesOverride = true;
      syncPanelInputsFromPrefs();
      commitPrefsChange();
    });
  });

  // Inputs de texto y color
  inputLeftName.addEventListener('input', () => {
    const val = inputLeftName.value.trim().slice(0, 18);
    prefs.leftName = val || 'TEAM G';
    localColumnTitlesOverride = true;
    commitPrefsChange();
  });
  inputLeftKeyword.addEventListener('input', () => {
    const val = inputLeftKeyword.value.trim().slice(0, 18);
    prefs.leftKeyword = val || prefs.leftName;
    commitPrefsChange();
  });
  inputLeftColor.addEventListener('input', () => {
    prefs.leftColor = inputLeftColor.value;
    commitPrefsChange();
  });

  inputRightName.addEventListener('input', () => {
    const val = inputRightName.value.trim().slice(0, 18);
    prefs.rightName = val || 'TEAM B';
    localColumnTitlesOverride = true;
    commitPrefsChange();
  });
  inputRightKeyword.addEventListener('input', () => {
    const val = inputRightKeyword.value.trim().slice(0, 18);
    prefs.rightKeyword = val || prefs.rightName;
    commitPrefsChange();
  });
  inputRightColor.addEventListener('input', () => {
    prefs.rightColor = inputRightColor.value;
    commitPrefsChange();
  });

  // Swatches de color
  document.querySelectorAll<HTMLButtonElement>('.swatch-row .swatch-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const side = btn.parentElement?.dataset['side'];
      const col = btn.dataset['color'];
      if (!col) return;
      if (side === 'left') {
        prefs.leftColor = col;
        inputLeftColor.value = col;
      } else if (side === 'right') {
        prefs.rightColor = col;
        inputRightColor.value = col;
      }
      commitPrefsChange();
    });
  });

  // Metas de chat, fuerza de empuje y targetWins
  inputChatPoints.addEventListener('change', () => {
    const n = Number(inputChatPoints.value);
    prefs.chatPoints = Number.isFinite(n) ? Math.max(1, Math.min(500, Math.round(n))) : 4;
    inputChatPoints.value = String(prefs.chatPoints);
    commitPrefsChange();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-chat-pts]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const n = Number(btn.dataset['chatPts']);
      if (!Number.isFinite(n)) return;
      prefs.chatPoints = n;
      inputChatPoints.value = String(n);
      commitPrefsChange();
    });
  });

  inputPushGoal.addEventListener('change', () => {
    const n = Number(inputPushGoal.value);
    prefs.pushGoalPoints = Number.isFinite(n) ? Math.max(100, Math.min(250000, Math.round(n))) : 1000;
    inputPushGoal.value = String(prefs.pushGoalPoints);
    commitPrefsChange();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-goal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const n = Number(btn.dataset['goal']);
      if (!Number.isFinite(n)) return;
      prefs.pushGoalPoints = n;
      inputPushGoal.value = String(n);
      commitPrefsChange();
    });
  });

  const setTargetWins = (next: number): void => {
    prefs.targetWins = Math.max(1, Math.min(50, Math.round(next)));
    inputTargetWins.value = String(prefs.targetWins);
    commitPrefsChange();
  };

  inputTargetWins.addEventListener('change', () => setTargetWins(Number(inputTargetWins.value) || 10));
  btnWinsDec.addEventListener('click', () => setTargetWins(prefs.targetWins - 1));
  btnWinsInc.addEventListener('click', () => setTargetWins(prefs.targetWins + 1));

  // Toggles de overlay y sonido
  const setSoundMuted = (muted: boolean): void => {
    prefs.muted = muted;
    sound.setMuted(muted);
    chkSoundEnabled.checked = !muted;
    muteIcon.textContent = muted ? '🔇' : '🔊';
    persistPrefs();
  };

  chkShowOverlay.addEventListener('change', () => {
    prefs.showOverlay = chkShowOverlay.checked;
    commitPrefsChange();
  });
  chkSoundEnabled.addEventListener('change', () => setSoundMuted(!chkSoundEnabled.checked));

  // Temporizador de Win
  const applyWinTimerEnabled = (enabled: boolean): void => {
    prefs.winTimerEnabled = enabled;
    syncWinTimerControlsUi();
    commitPrefsChange();
  };

  const applyWinTimerDurationSec = (val: number): void => {
    const clamped = Math.max(
      MIN_WIN_TIMER_DURATION_SEC,
      Math.min(MAX_WIN_TIMER_DURATION_SEC, Math.round(val) || DEFAULT_WIN_TIMER_DURATION_SEC),
    );
    prefs.winTimerDurationSec = clamped;
    syncWinTimerControlsUi();
    commitPrefsChange();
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

  btnToggleOverlay.addEventListener('click', () => {
    prefs.showOverlay = !prefs.showOverlay;
    chkShowOverlay.checked = prefs.showOverlay;
    commitPrefsChange();
  });
  btnToggleMute.addEventListener('click', () => {
    sound.unlock();
    setSoundMuted(!prefs.muted);
  });

  // Abrir/cerrar panel
  const openPanel = (): void => {
    if (!isSubscriptionAuthorized) return;
    sound.unlock();
    syncPanelInputsFromPrefs();
    panelBackdrop.classList.remove('hidden');
  };
  const closePanel = (): void => {
    panelBackdrop.classList.add('hidden');
  };

  btnOpenPanel.addEventListener('click', openPanel);
  btnClosePanel.addEventListener('click', closePanel);
  panelBackdrop.addEventListener('click', (e) => {
    if (e.target === panelBackdrop) closePanel();
  });

  // Simulador rápido (bloqueado si no hay suscripción activa)
  btnSimChatLeft.addEventListener('click', () => {
    if (!isSubscriptionAuthorized) return;
    sound.unlock();
    engine.handleChatComment(prefs.leftKeyword, randomDemoViewer());
  });
  btnSimChatRight.addEventListener('click', () => {
    if (!isSubscriptionAuthorized) return;
    sound.unlock();
    engine.handleChatComment(prefs.rightKeyword, randomDemoViewer());
  });

  document.querySelectorAll<HTMLButtonElement>('[data-sim-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!isSubscriptionAuthorized) return;
      sound.unlock();
      const key = btn.dataset['simAction'] as TerritoryActionKey | undefined;
      if (!key) return;
      executeTerritoryAction(key, randomDemoViewer(), {});
    });
  });

  // Reinicios y utilidades OBS
  const resetCurrentRound = (): void => {
    if (!isSubscriptionAuthorized) return;
    hideCountdownOverlays();
    engine.resetRound(true);
  };
  btnQuickRound.addEventListener('click', resetCurrentRound);
  btnRestartRound.addEventListener('click', resetCurrentRound);

  btnResetWins.addEventListener('click', () => {
    if (!isSubscriptionAuthorized) return;
    hideCountdownOverlays();
    prefs.leftWins = 0;
    prefs.rightWins = 0;
    prefs.roundNumber = 1;
    persistPrefs();
    engine.resetRound(false);
  });

  btnSyncRules.addEventListener('click', () => {
    localColumnTitlesOverride = false;
    applyThemeAndLabels();
    sdkClient.requestConfig();
    pushEventAlert('📡 Reglas sincronizadas con TikSync', 'mult');
  });

  btnCopyObs.addEventListener('click', () => {
    const obsUrl = sdkClient.buildObsBrowserSourceUrl();
    if (!obsUrl) {
      pushEventAlert('⚠️ Conecta primero desde el panel TikSync para generar URL OBS', 'sabotage');
      return;
    }
    void navigator.clipboard
      .writeText(obsUrl)
      .then(() => pushEventAlert('📋 URL OBS copiada al portapapeles', 'mult'))
      .catch(() => pushEventAlert('⚠️ No se pudo copiar automáticamente', 'sabotage'));
  });

  // Atajos de teclado (OBS-friendly)
  window.addEventListener('keydown', (ev) => {
    if (!isSubscriptionAuthorized) return;
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    const key = ev.key.toLowerCase();
    if (key === 'p') {
      if (panelBackdrop.classList.contains('hidden')) openPanel();
      else closePanel();
    } else if (key === 'escape') {
      closePanel();
    } else if (key === 'o') {
      prefs.showOverlay = !prefs.showOverlay;
      chkShowOverlay.checked = prefs.showOverlay;
      commitPrefsChange();
    } else if (key === 'm') {
      sound.unlock();
      setSoundMuted(!prefs.muted);
    } else if (key === 'h') {
      prefs.hideCornerControls = !prefs.hideCornerControls;
      cornerControls.classList.toggle('hidden', prefs.hideCornerControls);
      workspaceShell.classList.toggle('controls-hidden', prefs.hideCornerControls);
      persistPrefs();
    } else if (key === '1') {
      sound.unlock();
      engine.handleChatComment(prefs.leftKeyword, randomDemoViewer());
    } else if (key === '2') {
      sound.unlock();
      engine.handleChatComment(prefs.rightKeyword, randomDemoViewer());
    }
  });

  // Desbloquear audio en el primer clic
  window.addEventListener('pointerdown', () => sound.unlock(), { once: true });

  // Inicialización inicial
  syncPanelInputsFromPrefs();
  applyThemeAndLabels();
  renderGiftsOverlays();
  syncViewportLayout();
  setCheckingOverlayState();
  sdkClient.connect();
}

bootstrapTerritoryClash();
