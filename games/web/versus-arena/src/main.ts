import './style.css';
import {
  TikSyncWebClient,
  type TikSyncWebConnectionStatus,
  type WebGameChatPayload,
  type WebGameConfigPayload,
  type WebGameEventPayload,
  type WebGameRuleItem,
} from '@tiksync/web-sdk';
import { GiftListAutoScroller } from './giftAutoScroll';
import { SoundEngine } from './SoundEngine';
import {
  DEFAULT_WIN_TIMER_DURATION_SEC,
  loadPreferences,
  MAX_WIN_TIMER_DURATION_SEC,
  MIN_WIN_TIMER_DURATION_SEC,
  savePreferences,
} from './storage';
import {
  COUNTRY_FLAGS,
  type AnimeStyle,
  type ArenaEngineSnapshot,
  type ArenaThemeId,
  type CountryFlagCode,
  type FootballKitStyle,
  type RoundVictoryPayload,
  type TeamId,
  type VersusArenaActionKey,
  type ViewerAttribution,
  type WinInterruptedPayload,
} from './types';
import { VersusArenaEngine } from './VersusArenaEngine';

function mustGetElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Elemento DOM requerido no encontrado: #${id}`);
  }
  return el as T;
}

const ALL_VERSUS_ACTIONS: readonly VersusArenaActionKey[] = [
  'TEAM1_PUSH_20',
  'TEAM1_PUSH_100',
  'TEAM1_MEGA_PUSH_500',
  'TEAM1_ULTIMATE_2000',
  'TEAM1_SABOTAGE_OPPONENT_300',
  'TEAM2_PUSH_20',
  'TEAM2_PUSH_100',
  'TEAM2_MEGA_PUSH_500',
  'TEAM2_ULTIMATE_2000',
  'TEAM2_SABOTAGE_OPPONENT_300',
];

const DEMO_VIEWERS: readonly string[] = [
  'leo_10_live',
  'cr7_siuu_pro',
  'valentina_vzla',
  'mateo_col',
  'sofia_gamer',
  'goku_ssj_blue',
  'karen_live',
  'diego_mx',
  'luna_neon',
  'marcos_arg',
];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const parsed = Number.parseInt(clean.length === 6 ? clean : 'ffffff', 16);
  const r = (parsed >> 16) & 255;
  const g = (parsed >> 8) & 255;
  const b = parsed & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatCompactGoal(points: number): string {
  if (points >= 1000 && points % 1000 === 0) {
    return `${points / 1000}K`;
  }
  return points.toLocaleString('en-US');
}

function randomDemoViewer(): ViewerAttribution {
  const username = DEMO_VIEWERS[Math.floor(Math.random() * DEMO_VIEWERS.length)] ?? 'espectador';
  return {
    username,
    displayName: username,
    avatarUrl: null,
  };
}

function bootstrapVersusArena(): void {
  const prefs = loadPreferences();
  const sound = new SoundEngine(prefs.muted);

  // Elementos principales de escenario y HUD
  const workspaceShell = mustGetElement<HTMLDivElement>('workspace-shell');
  const canvas = mustGetElement<HTMLCanvasElement>('game-canvas');
  const connDot = mustGetElement<HTMLSpanElement>('conn-dot');

  const hudWinsSummary = mustGetElement<HTMLSpanElement>('hud-wins-summary');
  const hudRoundLabel = mustGetElement<HTMLSpanElement>('hud-round-label');
  const hudTargetWinsLabel = mustGetElement<HTMLSpanElement>('hud-target-wins-label');
  const hudCrown1 = mustGetElement<HTMLSpanElement>('hud-crown-1');
  const hudCrown2 = mustGetElement<HTMLSpanElement>('hud-crown-2');
  const hudTeam1Label = mustGetElement<HTMLSpanElement>('hud-team1-label');
  const hudTeam2Label = mustGetElement<HTMLSpanElement>('hud-team2-label');
  const hudTeam1Score = mustGetElement<HTMLDivElement>('hud-team1-score');
  const hudTeam2Score = mustGetElement<HTMLDivElement>('hud-team2-score');
  const hudChatHint = mustGetElement<HTMLDivElement>('hud-chat-hint');

  const hudGoalLeft = mustGetElement<HTMLSpanElement>('hud-goal-left');
  const hudGoalRight = mustGetElement<HTMLSpanElement>('hud-goal-right');
  const hudPushStatus = mustGetElement<HTMLSpanElement>('hud-push-status');
  const hudTugFillLeft = mustGetElement<HTMLDivElement>('hud-tug-fill-left');
  const hudTugFillRight = mustGetElement<HTMLDivElement>('hud-tug-fill-right');
  const hudTugKnob = mustGetElement<HTMLDivElement>('hud-tug-knob');

  // Columnas laterales externas de regalos
  const giftsLeft = mustGetElement<HTMLElement>('gifts-left');
  const giftsRight = mustGetElement<HTMLElement>('gifts-right');
  const overlayTeam1Title = mustGetElement<HTMLSpanElement>('overlay-team1-title');
  const overlayTeam2Title = mustGetElement<HTMLSpanElement>('overlay-team2-title');
  const overlayTeam1List = mustGetElement<HTMLDivElement>('overlay-team1-list');
  const overlayTeam2List = mustGetElement<HTMLDivElement>('overlay-team2-list');
  const giftsChatTeam1Kw = mustGetElement<HTMLElement>('gifts-chat-team1-kw');
  const giftsChatTeam2Kw = mustGetElement<HTMLElement>('gifts-chat-team2-kw');
  const giftsChatTeam1Pts = mustGetElement<HTMLSpanElement>('gifts-chat-team1-pts');
  const giftsChatTeam2Pts = mustGetElement<HTMLSpanElement>('gifts-chat-team2-pts');

  const giftAutoScroller = new GiftListAutoScroller(3400);
  giftAutoScroller.register(overlayTeam1List);
  giftAutoScroller.register(overlayTeam2List);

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
  const suboptAnime = mustGetElement<HTMLDivElement>('subopt-anime');
  const selectFlag1 = mustGetElement<HTMLSelectElement>('select-flag-1');
  const selectFlag2 = mustGetElement<HTMLSelectElement>('select-flag-2');

  const inputTeam1Label = mustGetElement<HTMLInputElement>('input-team1-label');
  const inputTeam1Color = mustGetElement<HTMLInputElement>('input-team1-color');
  const inputTeam2Label = mustGetElement<HTMLInputElement>('input-team2-label');
  const inputTeam2Color = mustGetElement<HTMLInputElement>('input-team2-color');
  const inputChatPoints = mustGetElement<HTMLInputElement>('input-chat-points');
  const inputRoundGoal = mustGetElement<HTMLInputElement>('input-round-goal');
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
  const btnSimChat1 = mustGetElement<HTMLButtonElement>('btn-sim-chat-1');
  const btnSimChat2 = mustGetElement<HTMLButtonElement>('btn-sim-chat-2');
  const simKw1 = mustGetElement<HTMLSpanElement>('sim-kw-1');
  const simKw2 = mustGetElement<HTMLSpanElement>('sim-kw-2');
  const simPts1 = mustGetElement<HTMLSpanElement>('sim-pts-1');
  const simPts2 = mustGetElement<HTMLSpanElement>('sim-pts-2');
  const simColLabel1 = mustGetElement<HTMLDivElement>('sim-col-label-1');
  const simColLabel2 = mustGetElement<HTMLDivElement>('sim-col-label-2');

  const btnRestartRound = mustGetElement<HTMLButtonElement>('btn-restart-round');
  const btnResetWins = mustGetElement<HTMLButtonElement>('btn-reset-wins');
  const btnSyncRules = mustGetElement<HTMLButtonElement>('btn-sync-rules');
  const btnCopyObs = mustGetElement<HTMLButtonElement>('btn-copy-obs');

  // Overlay de bloqueo por suscripción inactiva
  const unauthorizedOverlay = mustGetElement<HTMLDivElement>('unauthorized-overlay');
  const unauthorizedIcon = mustGetElement<HTMLDivElement>('unauthorized-icon');
  const unauthorizedTitle = mustGetElement<HTMLHeadingElement>('unauthorized-title');
  const unauthorizedMessage = mustGetElement<HTMLParagraphElement>('unauthorized-message');
  const unauthorizedFeedback = mustGetElement<HTMLDivElement>('unauthorized-feedback');
  const btnRecheckSubscription = mustGetElement<HTMLButtonElement>('btn-recheck-subscription');
  const unauthorizedCode = mustGetElement<HTMLDivElement>('unauthorized-code');

  const INACTIVE_SUBSCRIPTION_MESSAGE =
    'Suscripción Inactiva - Activa un plan que incluya Versus Arena en apptiksync.com';
  const STILL_INACTIVE_NOTICE =
    'Aún no tienes una suscripción activa que incluya Versus Arena en apptiksync.com.';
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
  let lastTeam1Score = 0;
  let lastTeam2Score = 0;

  // Poblar selectores de banderas
  for (const country of COUNTRY_FLAGS) {
    const opt1 = document.createElement('option');
    opt1.value = country.code;
    opt1.textContent = `${country.emoji} ${country.name}`;
    selectFlag1.appendChild(opt1);

    const opt2 = document.createElement('option');
    opt2.value = country.code;
    opt2.textContent = `${country.emoji} ${country.name}`;
    selectFlag2.appendChild(opt2);
  }

  const persistPrefs = (): void => {
    savePreferences(prefs);
  };

  // ==========================================================================
  // Sincronización de Tema, Etiquetas y HUD
  // ==========================================================================

  const applyThemeAndLabels = (): void => {
    const root = document.documentElement.style;
    root.setProperty('--team1-color', prefs.team1Color);
    root.setProperty('--team1-glow', hexToRgba(prefs.team1Color, 0.58));
    root.setProperty('--team1-soft', hexToRgba(prefs.team1Color, 0.22));
    root.setProperty('--team2-color', prefs.team2Color);
    root.setProperty('--team2-glow', hexToRgba(prefs.team2Color, 0.58));
    root.setProperty('--team2-soft', hexToRgba(prefs.team2Color, 0.22));

    const l1 = prefs.team1Label.toUpperCase();
    const l2 = prefs.team2Label.toUpperCase();
    const goalWord = prefs.theme === 'football' ? 'GOL' : 'WIN';

    hudTeam1Label.textContent = l1;
    hudTeam2Label.textContent = l2;
    hudGoalLeft.textContent = `◀ ${goalWord} ${l1}`;
    hudGoalRight.textContent = `${l2} ${goalWord} ▶`;
    hudChatHint.textContent = `💬 Escribe "${l1}" o "${l2}" (+${prefs.chatPoints})`;
    hudTargetWinsLabel.textContent = `META: ${prefs.targetWins} WINS`;

    giftsChatTeam1Kw.textContent = `"${l1}"`;
    giftsChatTeam2Kw.textContent = `"${l2}"`;
    giftsChatTeam1Pts.textContent = `+${prefs.chatPoints} pts`;
    giftsChatTeam2Pts.textContent = `+${prefs.chatPoints} pts`;

    simKw1.textContent = l1;
    simKw2.textContent = l2;
    simPts1.textContent = String(prefs.chatPoints);
    simPts2.textContent = String(prefs.chatPoints);
    simColLabel1.textContent = `Acciones ${l1}`;
    simColLabel2.textContent = `Acciones ${l2}`;

    const serverT1 = latestServerConfig?.sabotageColumnTitle?.trim() ?? '';
    const serverT2 = latestServerConfig?.helpColumnTitle?.trim() ?? '';
    const t1Header =
      !localColumnTitlesOverride &&
      serverT1.length > 0 &&
      serverT1.toUpperCase() !== 'SABOTAJES'
        ? serverT1
        : l1;
    const t2Header =
      !localColumnTitlesOverride &&
      serverT2.length > 0 &&
      serverT2.toUpperCase() !== 'AYUDAS'
        ? serverT2
        : l2;

    overlayTeam1Title.textContent = t1Header;
    overlayTeam2Title.textContent = t2Header;

    // Sincronizar tarjetas de tema y sub-opciones en el panel
    document.querySelectorAll<HTMLButtonElement>('#theme-selector-grid .theme-card').forEach((card) => {
      card.classList.toggle('active', card.dataset['theme'] === prefs.theme);
    });
    suboptFootball.classList.toggle('hidden', prefs.theme !== 'football');
    suboptFlags.classList.toggle('hidden', prefs.theme !== 'flags');
    suboptAnime.classList.toggle('hidden', prefs.theme !== 'anime');

    document.querySelectorAll<HTMLButtonElement>('[data-football-kit]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset['footballKit'] === prefs.footballKit);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-anime-style]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset['animeStyle'] === prefs.animeStyle);
    });
  };

  const bumpElement = (el: HTMLElement): void => {
    el.classList.add('bump');
    window.setTimeout(() => {
      el.classList.remove('bump');
    }, 140);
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
    centerAlertSubtitle.textContent = `${cleanUser} frenó a ${payload.interruptedLabel.toUpperCase()} · ¡Empuja de nuevo hasta la meta!`;
    void centerAlert.offsetWidth;
    centerAlertHideTimeout = window.setTimeout(() => {
      centerAlert.classList.add('hidden');
    }, 2100);
  };

  const updateHudFromSnapshot = (snap: ArenaEngineSnapshot): void => {
    hudTeam1Score.textContent = snap.team1Score.toLocaleString('en-US');
    hudTeam2Score.textContent = snap.team2Score.toLocaleString('en-US');

    if (snap.team1Score !== lastTeam1Score) {
      bumpElement(hudTeam1Score);
      lastTeam1Score = snap.team1Score;
    }
    if (snap.team2Score !== lastTeam2Score) {
      bumpElement(hudTeam2Score);
      lastTeam2Score = snap.team2Score;
    }

    hudWinsSummary.textContent = `🏆 WINS: ${snap.team1Wins} - ${snap.team2Wins}`;
    hudRoundLabel.textContent = `RONDA ${snap.roundNumber}`;
    hudTargetWinsLabel.textContent = `META: ${snap.targetWins} WINS`;

    hudCrown1.classList.toggle('leading', snap.leader === 1);
    hudCrown2.classList.toggle('leading', snap.leader === 2);

    // Barra dinámica de empuje: -1 = 0% (Meta Izq Equipo 1), 0 = 50% (Centro), +1 = 100% (Meta Der Equipo 2)
    const pctPos = 50 + snap.ballNormalized * 50;
    const clampedPos = Math.max(0, Math.min(100, pctPos));
    hudTugKnob.style.left = `${clampedPos.toFixed(1)}%`;

    if (snap.ballNormalized < 0) {
      hudTugFillLeft.style.width = `${(Math.abs(snap.ballNormalized) * 50).toFixed(1)}%`;
      hudTugFillRight.style.width = '0%';
      hudPushStatus.textContent = `${prefs.team1Label.toUpperCase()} +${Math.abs(snap.netAdvantage).toLocaleString('en-US')} / ${formatCompactGoal(snap.roundGoalPoints)}`;
    } else if (snap.ballNormalized > 0) {
      hudTugFillRight.style.width = `${(Math.abs(snap.ballNormalized) * 50).toFixed(1)}%`;
      hudTugFillLeft.style.width = '0%';
      hudPushStatus.textContent = `${prefs.team2Label.toUpperCase()} +${Math.abs(snap.netAdvantage).toLocaleString('en-US')} / ${formatCompactGoal(snap.roundGoalPoints)}`;
    } else {
      hudTugFillLeft.style.width = '0%';
      hudTugFillRight.style.width = '0%';
      hudPushStatus.textContent = `EMPATE · META EMPUJE: ${formatCompactGoal(snap.roundGoalPoints)}`;
    }

    // Temporizador Central de Win (oculto hasta alcanzar el extremo de empuje)
    if (!snap.isCountdownActive || snap.isCelebrating || snap.pendingWinner === null) {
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
      const winnerLabel = (snap.pendingWinnerLabel ?? '').toUpperCase();
      winCountdownBadge.textContent = winnerLabel
        ? `🥊 ¡VICTORIA INMINENTE! · ${winnerLabel}`
        : '🥊 ¡VICTORIA INMINENTE!';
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
    variant: 'team1' | 'team2' | 'sabotage',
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
      window.setTimeout(() => pill.remove(), 300);
    }, 2400);
  };

  const handleRoundVictory = (victory: RoundVictoryPayload): void => {
    prefs.team1Wins = victory.team1Wins;
    prefs.team2Wins = victory.team2Wins;
    prefs.roundNumber = victory.nextRound;
    persistPrefs();

    if (celebrationHideTimeout !== null) {
      window.clearTimeout(celebrationHideTimeout);
    }

    const winnerName = victory.winnerLabel.toUpperCase();
    const scoreWord = prefs.theme === 'football' ? '¡GOLAZO!' : '¡WIN ANOTADO!';
    if (victory.reachedTargetWins) {
      celebrationBadge.textContent = '👑 ¡CAMPEÓN DE LA ARENA!';
      celebrationTitle.textContent = `¡${winnerName} CONQUISTA LA META!`;
      celebrationSubtitle.textContent = `WINS: ${victory.team1Wins} - ${victory.team2Wins} (Meta ${victory.targetWins}) · ¡Nueva ronda en camino!`;
    } else {
      celebrationBadge.textContent = `🏆 ${scoreWord} · RONDA ${victory.completedRound}`;
      celebrationTitle.textContent = `¡${winnerName} GANA +1 WIN!`;
      celebrationSubtitle.textContent = `WINS: ${victory.team1Wins} - ${victory.team2Wins} · Preparando Ronda ${victory.nextRound}...`;
    }

    celebrationBanner.classList.remove('hidden');
    celebrationHideTimeout = window.setTimeout(() => {
      celebrationBanner.classList.add('hidden');
    }, 3100);
  };

  // ==========================================================================
  // Inicialización del Motor Canvas 2.5D y Adaptación Responsive (16:9 / 9:16)
  // ==========================================================================

  const engine = new VersusArenaEngine({
    canvas,
    sound,
    prefs,
    onSnapshot: updateHudFromSnapshot,
    onRoundVictory: handleRoundVictory,
    onWinInterrupted: triggerWinInterruptedFeedback,
  });

  const syncViewportLayout = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const isPortrait = h > w;
    workspaceShell.classList.toggle('layout-portrait', isPortrait);
    workspaceShell.classList.toggle('layout-landscape', !isPortrait);
    engine.handleResize();
  };

  const resizeObserver = new ResizeObserver(() => {
    syncViewportLayout();
  });
  resizeObserver.observe(workspaceShell);
  window.addEventListener('resize', syncViewportLayout);
  window.addEventListener('orientationchange', syncViewportLayout);

  // ==========================================================================
  // Columnas Laterales Externas de Regalos Sincronizadas (`game:config`)
  // ==========================================================================

  const buildRuleRowElement = (rule: WebGameRuleItem): HTMLDivElement => {
    const isSabotage = rule.actionKey.includes('SABOTAGE_OPPONENT');
    const row = document.createElement('div');
    row.className = `gift-rule-row ${isSabotage ? 'is-sabotage' : 'is-help'}`;

    const visualWrap = document.createElement('div');
    visualWrap.className = 'gift-visual-wrap';

    const fallbackEmoji = isSabotage
      ? '💥'
      : rule.actionKey.includes('ULTIMATE_2000')
        ? '🔥'
        : rule.actionKey.includes('MEGA_PUSH_500')
          ? '👑'
          : rule.actionKey.includes('PUSH_100')
            ? '⚡'
            : rule.eventType === 'LIKE_THRESHOLD'
              ? '❤️'
              : rule.eventType === 'CHAT_COMMAND'
                ? '💬'
                : '✨';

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
    badge.className = `gift-action-badge ${isSabotage ? 'sabotage' : 'help'}`;
    badge.textContent = isSabotage ? '💥 RIVAL' : '⚡ AYUDA';

    const effectLine = document.createElement('div');
    effectLine.className = 'gift-rule-effect';
    effectLine.textContent = rule.actionShortDetail || rule.actionDisplayName;

    info.appendChild(badge);
    info.appendChild(effectLine);
    row.appendChild(info);
    return row;
  };

  const buildFallbackDemoRows = (team: TeamId): HTMLDivElement[] => {
    const items: Array<{ icon: string; effect: string; sabotage?: boolean }> = [
      { icon: '✨', effect: '+20' },
      { icon: '⚡', effect: '+100 ⚡' },
      { icon: '👑', effect: '+500 👑' },
      { icon: '🔥', effect: '+2,000 💥' },
      { icon: '💥', effect: '-300 RIVAL', sabotage: true },
    ];
    return items.map((item) => {
      const row = document.createElement('div');
      row.className = `gift-rule-row ${item.sabotage ? 'is-sabotage' : 'is-help'}`;
      row.dataset['team'] = String(team);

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
      badge.className = `gift-action-badge ${item.sabotage ? 'sabotage' : 'help'}`;
      badge.textContent = item.sabotage ? '💥 RIVAL' : '⚡ AYUDA';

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
      overlayTeam1List.replaceChildren(...buildFallbackDemoRows(1));
      overlayTeam2List.replaceChildren(...buildFallbackDemoRows(2));
      giftAutoScroller.resetPositions();
      return;
    }

    const team1Rules = rules.filter(
      (r) =>
        r.actionKey.startsWith('TEAM1_') ||
        (!r.actionKey.startsWith('TEAM2_') && r.actionType === 'SABOTAGE'),
    );
    const team2Rules = rules.filter(
      (r) =>
        r.actionKey.startsWith('TEAM2_') ||
        (!r.actionKey.startsWith('TEAM1_') && r.actionType === 'HELP'),
    );

    if (team1Rules.length > 0) {
      overlayTeam1List.replaceChildren(...team1Rules.map(buildRuleRowElement));
    } else {
      const empty = document.createElement('div');
      empty.className = 'gifts-empty';
      empty.textContent = 'Configura regalos del Equipo 1 en TikSync';
      overlayTeam1List.replaceChildren(empty);
    }

    if (team2Rules.length > 0) {
      overlayTeam2List.replaceChildren(...team2Rules.map(buildRuleRowElement));
    } else {
      const empty = document.createElement('div');
      empty.className = 'gifts-empty';
      empty.textContent = 'Configura regalos del Equipo 2 en TikSync';
      overlayTeam2List.replaceChildren(empty);
    }
    giftAutoScroller.resetPositions();
  };

  // ==========================================================================
  // Control Estricto de Suscripción Activa (`@tiksync/web-sdk`)
  // ==========================================================================

  const sdkClient = new TikSyncWebClient({
    gameSlug: 'versus-arena',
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
      'Validando tu suscripción activa para Versus Arena en TikSync...';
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

  const executeArenaAction = (
    actionKey: VersusArenaActionKey,
    viewer: ViewerAttribution,
    params: Record<string, unknown> = {},
    giftName?: string,
  ): void => {
    if (!isSubscriptionAuthorized) return;
    engine.triggerAction(actionKey, viewer, params);

    const isSabotage = actionKey.includes('SABOTAGE_OPPONENT');
    const team: TeamId = actionKey.startsWith('TEAM1_') ? 1 : 2;
    const teamName = (team === 1 ? prefs.team1Label : prefs.team2Label).toUpperCase();
    const userLabel = `@${(viewer.displayName || viewer.username).replace(/^@+/, '')}`;

    if (isSabotage) {
      const dmg = typeof params['damage'] === 'number' ? params['damage'] : 300;
      const rivalName = (team === 1 ? prefs.team2Label : prefs.team1Label).toUpperCase();
      pushEventAlert(
        `🎉 ${userLabel} saboteó a ${rivalName} (-${dmg})`,
        'sabotage',
        viewer.avatarUrl,
      );
      return;
    }

    if (
      actionKey.includes('ULTIMATE_2000') ||
      actionKey.includes('MEGA_PUSH_500') ||
      actionKey.includes('PUSH_100')
    ) {
      const defaultPts = actionKey.includes('2000') ? 2000 : actionKey.includes('500') ? 500 : 100;
      const pts = typeof params['points'] === 'number' ? params['points'] : defaultPts;
      const giftTag = giftName ? ` (${giftName})` : '';
      pushEventAlert(
        `${userLabel}${giftTag} → +${pts.toLocaleString('en-US')} para ${teamName}`,
        team === 1 ? 'team1' : 'team2',
        viewer.avatarUrl,
      );
    }
  };

  const handleSdkEvent = (event: WebGameEventPayload): void => {
    if (!isSubscriptionAuthorized || !sdkClient.isSubscriptionActive()) return;
    const key = event.actionKey.trim().toUpperCase() as VersusArenaActionKey;
    if (!ALL_VERSUS_ACTIONS.includes(key)) return;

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

    executeArenaAction(key, viewer, scaledParams, event.source.giftName);
  };

  for (const actionKey of ALL_VERSUS_ACTIONS) {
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
      const streamerTag = info?.tiktokUsername ? `@${info.tiktokUsername}` : info?.username ?? 'TikSync';
      panelConnSummary.textContent = `Conectado en vivo con TikSync (${streamerTag}) · Chat y Regalos activos`;
    } else if (status === 'CONNECTING' || status === 'RECONNECTING') {
      connDot.classList.add('connecting');
      panelConnSummary.textContent =
        status === 'RECONNECTING' ? 'Reconectando con TikSync...' : 'Verificando suscripción con TikSync...';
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
    updateConnectionUi('CONNECTED');
    applyThemeAndLabels();
    renderGiftsOverlays();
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

  // Estado inicial bloqueado hasta confirmar suscripción activa
  if (sdkClient.hasCredentials()) {
    setCheckingOverlayState();
    sdkClient.connect();
  } else {
    lockForInactiveSubscription('MISSING_CREDENTIALS');
  }

  // ==========================================================================
  // Controles UI y Panel de Configuración del Streamer (En Tiempo Real)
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

  const syncPanelInputs = (): void => {
    inputTeam1Label.value = prefs.team1Label;
    inputTeam1Color.value = prefs.team1Color;
    inputTeam2Label.value = prefs.team2Label;
    inputTeam2Color.value = prefs.team2Color;
    selectFlag1.value = prefs.team1Flag;
    selectFlag2.value = prefs.team2Flag;
    inputChatPoints.value = String(prefs.chatPoints);
    inputRoundGoal.value = String(prefs.roundGoalPoints);
    inputTargetWins.value = String(prefs.targetWins);
    chkShowOverlay.checked = prefs.showOverlay;
    chkSoundEnabled.checked = !prefs.muted;
    muteIcon.textContent = prefs.muted ? '🔇' : '🔊';
    syncWinTimerControlsUi();
    cornerControls.classList.toggle('hidden', !isSubscriptionAuthorized || prefs.hideCornerControls);
    simulatorSection.classList.toggle('hidden', !isSubscriptionAuthorized);
  };

  const openPanel = (): void => {
    if (!isSubscriptionAuthorized) return;
    sound.unlock();
    syncPanelInputs();
    panelBackdrop.classList.remove('hidden');
  };

  const closePanel = (): void => {
    panelBackdrop.classList.add('hidden');
  };

  const commitPreferences = (): void => {
    persistPrefs();
    applyThemeAndLabels();
    renderGiftsOverlays();
    engine.updatePreferences(prefs);
  };

  btnOpenPanel.addEventListener('click', openPanel);
  btnClosePanel.addEventListener('click', closePanel);
  panelBackdrop.addEventListener('click', (ev) => {
    if (ev.target === panelBackdrop) closePanel();
  });

  btnToggleOverlay.addEventListener('click', () => {
    if (!isSubscriptionAuthorized) return;
    prefs.showOverlay = !prefs.showOverlay;
    chkShowOverlay.checked = prefs.showOverlay;
    commitPreferences();
  });

  btnToggleMute.addEventListener('click', () => {
    if (!isSubscriptionAuthorized) return;
    prefs.muted = !sound.isMuted();
    if (!prefs.muted) sound.unlock();
    sound.setMuted(prefs.muted);
    chkSoundEnabled.checked = !prefs.muted;
    muteIcon.textContent = prefs.muted ? '🔇' : '🔊';
    persistPrefs();
  });

  btnQuickRound.addEventListener('click', () => {
    if (!isSubscriptionAuthorized) return;
    sound.unlock();
    hideCountdownOverlays();
    engine.restartRound();
  });

  // Cambio instantáneo de temas y personajes
  document.querySelectorAll<HTMLButtonElement>('#theme-selector-grid .theme-card').forEach((card) => {
    card.addEventListener('click', () => {
      const nextTheme = card.dataset['theme'] as ArenaThemeId | undefined;
      if (!nextTheme) return;
      prefs.theme = nextTheme;
      commitPreferences();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-football-kit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kit = btn.dataset['footballKit'] as FootballKitStyle | undefined;
      if (!kit) return;
      prefs.footballKit = kit;
      commitPreferences();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-anime-style]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const style = btn.dataset['animeStyle'] as AnimeStyle | undefined;
      if (!style) return;
      prefs.animeStyle = style;
      if (style === 'saiyan') {
        prefs.team1Label = 'GOKU';
        prefs.team2Label = 'VEGETA';
        prefs.team1Color = '#f97316';
        prefs.team2Color = '#2563eb';
      } else {
        prefs.team1Label = 'NINJA ROJO';
        prefs.team2Label = 'NINJA AZUL';
        prefs.team1Color = '#ef4444';
        prefs.team2Color = '#1e90ff';
      }
      localColumnTitlesOverride = true;
      syncPanelInputs();
      commitPreferences();
    });
  });

  selectFlag1.addEventListener('change', () => {
    const code = selectFlag1.value as CountryFlagCode;
    prefs.team1Flag = code;
    const meta = COUNTRY_FLAGS.find((c) => c.code === code);
    if (meta) {
      prefs.team1Label = meta.shortName;
      inputTeam1Label.value = prefs.team1Label;
      localColumnTitlesOverride = true;
    }
    commitPreferences();
  });

  selectFlag2.addEventListener('change', () => {
    const code = selectFlag2.value as CountryFlagCode;
    prefs.team2Flag = code;
    const meta = COUNTRY_FLAGS.find((c) => c.code === code);
    if (meta) {
      prefs.team2Label = meta.shortName;
      inputTeam2Label.value = prefs.team2Label;
      localColumnTitlesOverride = true;
    }
    commitPreferences();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-flag-pair]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pair = btn.dataset['flagPair']?.split(',') as [CountryFlagCode, CountryFlagCode] | undefined;
      if (!pair || pair.length !== 2) return;
      prefs.theme = 'flags';
      prefs.team1Flag = pair[0];
      prefs.team2Flag = pair[1];
      const m1 = COUNTRY_FLAGS.find((c) => c.code === pair[0]);
      const m2 = COUNTRY_FLAGS.find((c) => c.code === pair[1]);
      if (m1) {
        prefs.team1Label = m1.shortName;
        prefs.team1Color = m1.accentColor;
      }
      if (m2) {
        prefs.team2Label = m2.shortName;
        prefs.team2Color = m2.accentColor;
      }
      localColumnTitlesOverride = true;
      syncPanelInputs();
      commitPreferences();
    });
  });

  // Duelos rápidos 1-clic
  document.querySelectorAll<HTMLButtonElement>('[data-matchup]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const matchup = btn.dataset['matchup'];
      if (matchup === 'messi-cr7') {
        prefs.theme = 'football';
        prefs.team1Label = 'MESSI';
        prefs.team2Label = 'CR7';
        prefs.team1Color = '#38bdf8';
        prefs.team2Color = '#ef4444';
      } else if (matchup === 'girls-boys') {
        prefs.theme = 'gender';
        prefs.team1Label = 'GIRLS';
        prefs.team2Label = 'BOYS';
        prefs.team1Color = '#ff2e93';
        prefs.team2Color = '#1e90ff';
      } else if (matchup === 've-co') {
        prefs.theme = 'flags';
        prefs.team1Flag = 'VE';
        prefs.team2Flag = 'CO';
        prefs.team1Label = 'VENEZUELA';
        prefs.team2Label = 'COLOMBIA';
        prefs.team1Color = '#ef4444';
        prefs.team2Color = '#facc15';
      } else if (matchup === 'goku-vegeta') {
        prefs.theme = 'anime';
        prefs.animeStyle = 'saiyan';
        prefs.team1Label = 'GOKU';
        prefs.team2Label = 'VEGETA';
        prefs.team1Color = '#f97316';
        prefs.team2Color = '#2563eb';
      } else if (matchup === '13-22') {
        prefs.theme = 'gender';
        prefs.team1Label = '13';
        prefs.team2Label = '22';
        prefs.team1Color = '#ff2e5b';
        prefs.team2Color = '#1e90ff';
      }
      localColumnTitlesOverride = true;
      syncPanelInputs();
      commitPreferences();
    });
  });

  // Edición en tiempo real de textos y colores
  inputTeam1Label.addEventListener('input', () => {
    const val = inputTeam1Label.value.trim().slice(0, 18);
    if (val.length > 0) {
      prefs.team1Label = val;
      localColumnTitlesOverride = true;
      commitPreferences();
    }
  });

  inputTeam2Label.addEventListener('input', () => {
    const val = inputTeam2Label.value.trim().slice(0, 18);
    if (val.length > 0) {
      prefs.team2Label = val;
      localColumnTitlesOverride = true;
      commitPreferences();
    }
  });

  inputTeam1Color.addEventListener('input', () => {
    prefs.team1Color = inputTeam1Color.value;
    commitPreferences();
  });

  inputTeam2Color.addEventListener('input', () => {
    prefs.team2Color = inputTeam2Color.value;
    commitPreferences();
  });

  document.querySelectorAll<HTMLButtonElement>('.swatch-row .swatch-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const color = btn.dataset['color'];
      const team = btn.parentElement?.dataset['team'];
      if (!color) return;
      if (team === '1') {
        prefs.team1Color = color;
        inputTeam1Color.value = color;
      } else if (team === '2') {
        prefs.team2Color = color;
        inputTeam2Color.value = color;
      }
      commitPreferences();
    });
  });

  // Metas y reglas
  inputChatPoints.addEventListener('change', () => {
    const parsed = Number.parseInt(inputChatPoints.value, 10);
    prefs.chatPoints = Math.max(1, Math.min(500, Number.isFinite(parsed) ? parsed : 4));
    inputChatPoints.value = String(prefs.chatPoints);
    commitPreferences();
  });

  const applyRoundGoal = (val: number): void => {
    prefs.roundGoalPoints = Math.max(100, Math.min(500000, Math.round(val) || 5000));
    inputRoundGoal.value = String(prefs.roundGoalPoints);
    commitPreferences();
  };

  inputRoundGoal.addEventListener('change', () => {
    applyRoundGoal(Number.parseInt(inputRoundGoal.value, 10));
  });

  document.querySelectorAll<HTMLButtonElement>('.preset-chip[data-goal]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const goal = Number.parseInt(chip.dataset['goal'] ?? '5000', 10);
      applyRoundGoal(goal);
    });
  });

  const applyTargetWins = (val: number): void => {
    prefs.targetWins = Math.max(1, Math.min(50, Math.round(val) || 10));
    inputTargetWins.value = String(prefs.targetWins);
    commitPreferences();
  };

  btnWinsDec.addEventListener('click', () => applyTargetWins(prefs.targetWins - 1));
  btnWinsInc.addEventListener('click', () => applyTargetWins(prefs.targetWins + 1));
  inputTargetWins.addEventListener('change', () => {
    applyTargetWins(Number.parseInt(inputTargetWins.value, 10));
  });

  chkShowOverlay.addEventListener('change', () => {
    prefs.showOverlay = chkShowOverlay.checked;
    commitPreferences();
  });

  chkSoundEnabled.addEventListener('change', () => {
    prefs.muted = !chkSoundEnabled.checked;
    if (!prefs.muted) sound.unlock();
    sound.setMuted(prefs.muted);
    muteIcon.textContent = prefs.muted ? '🔇' : '🔊';
    persistPrefs();
  });

  // Temporizador de Win
  const applyWinTimerEnabled = (enabled: boolean): void => {
    prefs.winTimerEnabled = enabled;
    syncWinTimerControlsUi();
    commitPreferences();
  };

  const applyWinTimerDurationSec = (val: number): void => {
    const clamped = Math.max(
      MIN_WIN_TIMER_DURATION_SEC,
      Math.min(MAX_WIN_TIMER_DURATION_SEC, Math.round(val) || DEFAULT_WIN_TIMER_DURATION_SEC),
    );
    prefs.winTimerDurationSec = clamped;
    syncWinTimerControlsUi();
    commitPreferences();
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

  // Simulador rápido (bloqueado si no hay suscripción)
  btnSimChat1.addEventListener('click', () => {
    if (!isSubscriptionAuthorized) return;
    sound.unlock();
    engine.handleChatComment(prefs.team1Label, randomDemoViewer());
  });

  btnSimChat2.addEventListener('click', () => {
    if (!isSubscriptionAuthorized) return;
    sound.unlock();
    engine.handleChatComment(prefs.team2Label, randomDemoViewer());
  });

  document.querySelectorAll<HTMLButtonElement>('[data-sim-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!isSubscriptionAuthorized) return;
      sound.unlock();
      const rawKey = btn.dataset['simAction'] as VersusArenaActionKey | undefined;
      if (!rawKey || !ALL_VERSUS_ACTIONS.includes(rawKey)) return;
      executeArenaAction(rawKey, randomDemoViewer());
    });
  });

  // Controles de partida y OBS
  btnRestartRound.addEventListener('click', () => {
    if (!isSubscriptionAuthorized) return;
    sound.unlock();
    hideCountdownOverlays();
    engine.restartRound();
    closePanel();
  });

  btnResetWins.addEventListener('click', () => {
    if (!isSubscriptionAuthorized) return;
    sound.unlock();
    hideCountdownOverlays();
    prefs.team1Wins = 0;
    prefs.team2Wins = 0;
    prefs.roundNumber = 1;
    persistPrefs();
    engine.resetMatchAndWins();
    closePanel();
  });

  btnSyncRules.addEventListener('click', () => {
    if (!isSubscriptionAuthorized) return;
    localColumnTitlesOverride = false;
    applyThemeAndLabels();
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
    if (!isSubscriptionAuthorized) return;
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

  // Atajos de teclado (totalmente desactivados sin suscripción válida)
  window.addEventListener('keydown', (ev) => {
    if (!isSubscriptionAuthorized) return;
    const target = ev.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
      if (ev.key === 'Escape') closePanel();
      return;
    }

    if (ev.key === 'Escape') {
      closePanel();
    } else if (ev.code === 'KeyP') {
      if (panelBackdrop.classList.contains('hidden')) openPanel();
      else closePanel();
    } else if (ev.code === 'KeyO') {
      btnToggleOverlay.click();
    } else if (ev.code === 'KeyM') {
      btnToggleMute.click();
    } else if (ev.code === 'KeyH') {
      prefs.hideCornerControls = !prefs.hideCornerControls;
      persistPrefs();
      cornerControls.classList.toggle('hidden', prefs.hideCornerControls);
      workspaceShell.classList.toggle('controls-hidden', prefs.hideCornerControls);
    } else if (ev.key === '1') {
      sound.unlock();
      engine.handleChatComment(prefs.team1Label, randomDemoViewer());
    } else if (ev.key === '2') {
      sound.unlock();
      engine.handleChatComment(prefs.team2Label, randomDemoViewer());
    }
  });

  window.addEventListener(
    'pointerdown',
    () => {
      sound.unlock();
    },
    { once: true },
  );

  // Arranque inicial (bloqueado hasta validar suscripción)
  applyThemeAndLabels();
  syncPanelInputs();
  syncViewportLayout();
  renderGiftsOverlays();
}

bootstrapVersusArena();
