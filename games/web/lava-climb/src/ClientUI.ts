import type {
  TikSyncWebConnectionStatus,
  WebGameChatPayload,
  WebGameConfigPayload,
  WebGameRuleItem,
} from '@tiksync/web-sdk';
import { GiftListAutoScroller } from './giftAutoScroll';
import {
  DEFAULT_WIN_TIMER_DURATION_SEC,
  MAX_WIN_TIMER_DURATION_SEC,
  MIN_WIN_TIMER_DURATION_SEC,
} from './storage';
import {
  ALL_LAVA_CLIMB_ACTIONS,
  LAVA_CLIMB_ACTIONS_META,
  resolveLavaClimbActionKey,
  type ActionAlertPayload,
  type LavaClimbActionKey,
  type LavaHudSnapshot,
  type RunOutcomePayload,
  type StreamerPreferences,
} from './types';

function mustGetElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Elemento DOM requerido no encontrado: #${id}`);
  }
  return el as T;
}

export interface ClientUICallbacks {
  onPrefsChanged: (next: StreamerPreferences) => void;
  onSimulateAction: (actionKey: LavaClimbActionKey) => void;
  onSimulateChat: (comment: string) => void;
  onResetClimb: () => void;
  onResetWins: () => void;
  onSyncRules: () => void;
  onCopyObsUrl: () => void;
  onRecheckSubscription: () => Promise<void>;
  onToggleMute: () => void;
  onToggleAutoMode: () => void;
  onSetAutoMode: (isAuto: boolean) => void;
  onTouchLeftChange: (active: boolean) => void;
  onTouchRightChange: (active: boolean) => void;
  onTouchJumpPress: () => void;
  onTouchJumpRelease: () => void;
  onPanelVisibilityChanged?: (open: boolean) => void;
}

/**
 * Controlador de interfaz HUD, Overlays de Regalos Responsive (16:9 y 9:16)
 * y Panel Streamer colapsable para "Lava Climb TikTok".
 */
export class ClientUI {
  private readonly callbacks: ClientUICallbacks;
  private prefs: StreamerPreferences;
  private isAuthorized = false;
  private isAutoMode = false;
  private recheckCooldownTimer: number | null = null;
  private celebrationTimeout: number | null = null;
  private centerAlertTimeout: number | null = null;
  private interruptFlashTimeout: number | null = null;
  private lastDisplayedCountdownSec = -1;
  private readonly giftAutoScroller = new GiftListAutoScroller(3400);

  // Shell y HUD superior
  private readonly workspaceShell = mustGetElement<HTMLDivElement>('workspace-shell');
  private readonly connDot = mustGetElement<HTMLSpanElement>('conn-dot');
  private readonly hudAltitude = mustGetElement<HTMLSpanElement>('hud-altitude');
  private readonly btnToggleMode = mustGetElement<HTMLButtonElement>('btn-toggle-mode');
  private readonly hudModeLabel = mustGetElement<HTMLSpanElement>('hud-mode-label');
  private readonly hudWins = mustGetElement<HTMLDivElement>('hud-wins');
  private readonly hudClimberFill = mustGetElement<HTMLDivElement>('hud-climber-fill');
  private readonly hudLavaFill = mustGetElement<HTMLDivElement>('hud-lava-fill');
  private readonly hudClimberMarker = mustGetElement<HTMLSpanElement>('hud-climber-marker');
  private readonly hudLavaMarker = mustGetElement<HTMLSpanElement>('hud-lava-marker');
  private readonly hudLavaGap = mustGetElement<HTMLSpanElement>('hud-lava-gap');
  private readonly hudBestHeight = mustGetElement<HTMLSpanElement>('hud-best-height');
  private readonly hudLivesChip = mustGetElement<HTMLSpanElement>('hud-lives-chip');
  private readonly dangerAlertPill = mustGetElement<HTMLDivElement>('danger-alert-pill');
  private readonly dangerMetersVal = mustGetElement<HTMLSpanElement>('danger-meters-val');
  private readonly activeEffectsBar = mustGetElement<HTMLDivElement>('active-effects-bar');

  // Overlays laterales de regalos
  private readonly giftsLeft = mustGetElement<HTMLElement>('gifts-left');
  private readonly giftsRight = mustGetElement<HTMLElement>('gifts-right');
  private readonly overlayLeftTitle = mustGetElement<HTMLSpanElement>('overlay-left-title');
  private readonly overlayRightTitle = mustGetElement<HTMLSpanElement>('overlay-right-title');
  private readonly overlayLeftList = mustGetElement<HTMLDivElement>('overlay-left-list');
  private readonly overlayRightList = mustGetElement<HTMLDivElement>('overlay-right-list');

  // Alertas, chat, temporizador de win y banner central
  private readonly alertsStack = mustGetElement<HTMLElement>('alerts-stack');
  private readonly chatBubblesLayer = mustGetElement<HTMLDivElement>('chat-bubbles-layer');
  private readonly winInterruptFlash = mustGetElement<HTMLDivElement>('win-interrupt-flash');
  private readonly winCountdownOverlay = mustGetElement<HTMLDivElement>('win-countdown-overlay');
  private readonly winCountdownValue = mustGetElement<HTMLDivElement>('win-countdown-value');
  private readonly winCountdownBar = mustGetElement<HTMLDivElement>('win-countdown-bar');
  private readonly centerAlert = mustGetElement<HTMLDivElement>('center-alert');
  private readonly centerAlertTitle = mustGetElement<HTMLDivElement>('center-alert-title');
  private readonly centerAlertSubtitle = mustGetElement<HTMLDivElement>('center-alert-subtitle');
  private readonly celebrationBanner = mustGetElement<HTMLDivElement>('celebration-banner');
  private readonly celebrationBadge = mustGetElement<HTMLDivElement>('celebration-badge');
  private readonly celebrationTitle = mustGetElement<HTMLHeadingElement>('celebration-title');
  private readonly celebrationSubtitle = mustGetElement<HTMLParagraphElement>('celebration-subtitle');

  // Controles táctiles discretos
  private readonly touchControls = mustGetElement<HTMLDivElement>('touch-controls');
  private readonly btnTouchLeft = mustGetElement<HTMLButtonElement>('btn-touch-left');
  private readonly btnTouchRight = mustGetElement<HTMLButtonElement>('btn-touch-right');
  private readonly btnTouchJump = mustGetElement<HTMLButtonElement>('btn-touch-jump');

  // Controles de esquina
  private readonly cornerControls = mustGetElement<HTMLDivElement>('corner-controls');
  private readonly btnOpenPanel = mustGetElement<HTMLButtonElement>('btn-open-panel');
  private readonly btnToggleOverlay = mustGetElement<HTMLButtonElement>('btn-toggle-overlay');
  private readonly overlayIcon = mustGetElement<HTMLSpanElement>('overlay-icon');
  private readonly btnToggleMute = mustGetElement<HTMLButtonElement>('btn-toggle-mute');
  private readonly muteIcon = mustGetElement<HTMLSpanElement>('mute-icon');
  private readonly btnQuickReset = mustGetElement<HTMLButtonElement>('btn-quick-reset');

  // Panel Streamer
  private readonly panelBackdrop = mustGetElement<HTMLDivElement>('streamer-panel-backdrop');
  private readonly btnClosePanel = mustGetElement<HTMLButtonElement>('btn-close-panel');
  private readonly panelConnSummary = mustGetElement<HTMLParagraphElement>('panel-conn-summary');
  private readonly inputTargetHeight = mustGetElement<HTMLInputElement>('input-target-height');
  private readonly inputMaxLives = mustGetElement<HTMLInputElement>('input-max-lives');
  private readonly chkWinTimerEnabled = mustGetElement<HTMLInputElement>('chk-win-timer-enabled');
  private readonly inputWinTimerSec = mustGetElement<HTMLInputElement>('input-win-timer-sec');
  private readonly btnWinTimerDec = mustGetElement<HTMLButtonElement>('btn-win-timer-dec');
  private readonly btnWinTimerInc = mustGetElement<HTMLButtonElement>('btn-win-timer-inc');
  private readonly winTimerPresetButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-win-timer-preset]'),
  );
  private readonly inputLavaSpeed = mustGetElement<HTMLInputElement>('input-lava-speed');
  private readonly lavaSpeedLabel = mustGetElement<HTMLElement>('lava-speed-label');
  private readonly inputClimberSpeed = mustGetElement<HTMLInputElement>('input-climber-speed');
  private readonly climberSpeedLabel = mustGetElement<HTMLElement>('climber-speed-label');
  private readonly chkAutoMode = mustGetElement<HTMLInputElement>('chk-auto-mode');
  private readonly chkShowTouch = mustGetElement<HTMLInputElement>('chk-show-touch');
  private readonly chkShowOverlay = mustGetElement<HTMLInputElement>('chk-show-overlay');
  private readonly chkShowChat = mustGetElement<HTMLInputElement>('chk-show-chat');
  private readonly chkSoundEnabled = mustGetElement<HTMLInputElement>('chk-sound-enabled');
  private readonly simHelpGrid = mustGetElement<HTMLDivElement>('sim-help-grid');
  private readonly simSabotageGrid = mustGetElement<HTMLDivElement>('sim-sabotage-grid');
  private readonly btnSimChat = mustGetElement<HTMLButtonElement>('btn-sim-chat');
  private readonly btnResetClimb = mustGetElement<HTMLButtonElement>('btn-reset-climb');
  private readonly btnResetWins = mustGetElement<HTMLButtonElement>('btn-reset-wins');
  private readonly btnSyncRules = mustGetElement<HTMLButtonElement>('btn-sync-rules');
  private readonly btnCopyObs = mustGetElement<HTMLButtonElement>('btn-copy-obs');

  // Bloqueo de suscripción
  private readonly unauthorizedOverlay = mustGetElement<HTMLDivElement>('unauthorized-overlay');
  private readonly unauthorizedIcon = mustGetElement<HTMLDivElement>('unauthorized-icon');
  private readonly unauthorizedTitle = mustGetElement<HTMLHeadingElement>('unauthorized-title');
  private readonly unauthorizedMessage = mustGetElement<HTMLParagraphElement>('unauthorized-message');
  private readonly unauthorizedFeedback = mustGetElement<HTMLDivElement>('unauthorized-feedback');
  private readonly btnRecheckSubscription = mustGetElement<HTMLButtonElement>('btn-recheck-subscription');

  constructor(prefs: StreamerPreferences, callbacks: ClientUICallbacks) {
    this.prefs = { ...prefs };
    this.callbacks = callbacks;

    this.giftAutoScroller.register(this.overlayLeftList);
    this.giftAutoScroller.register(this.overlayRightList);

    this.buildSimulatorButtons();
    this.bindPanelEvents();
    this.bindTouchControls();
    this.syncViewportLayout();
    this.syncInputsFromPrefs();
    this.setAutoModeState(false);
    this.renderFallbackGiftColumns();

    window.addEventListener('resize', () => this.syncViewportLayout());
  }

  public syncViewportLayout(): void {
    const isPortrait = window.innerHeight > window.innerWidth;
    this.workspaceShell.classList.toggle('layout-portrait', isPortrait);
    this.workspaceShell.classList.toggle('layout-landscape', !isPortrait);
  }

  public isSubscriptionAuthorized(): boolean {
    return this.isAuthorized;
  }

  public setCheckingSubscription(): void {
    this.isAuthorized = false;
    this.hideWinCountdownUi();
    this.workspaceShell.classList.add('subscription-locked');
    this.unauthorizedOverlay.classList.remove('hidden');
    this.unauthorizedIcon.textContent = '🌋';
    this.unauthorizedTitle.textContent = 'Verificando suscripción...';
    this.unauthorizedMessage.textContent =
      'Conectando con TikSync Live para sincronizar tus regalos y verificar el acceso a Lava Climb TikTok.';
    this.unauthorizedFeedback.textContent = '';
    this.cornerControls.classList.add('hidden');
    this.syncTouchControlsVisibility();
  }

  public setSubscriptionAuthorized(connectedLabel: string): void {
    this.isAuthorized = true;
    this.workspaceShell.classList.remove('subscription-locked');
    this.unauthorizedOverlay.classList.add('hidden');
    this.panelConnSummary.textContent = connectedLabel;
    this.cornerControls.classList.toggle('hidden', this.prefs.hideCornerControls);
    this.syncTouchControlsVisibility();
  }

  public setSubscriptionBlocked(message: string): void {
    this.isAuthorized = false;
    this.hideWinCountdownUi();
    this.workspaceShell.classList.add('subscription-locked');
    this.panelBackdrop.classList.add('hidden');
    this.cornerControls.classList.add('hidden');
    this.syncTouchControlsVisibility();
    this.unauthorizedOverlay.classList.remove('hidden');
    this.unauthorizedIcon.textContent = '🔒';
    this.unauthorizedTitle.textContent = 'Suscripción Inactiva';
    this.unauthorizedMessage.textContent =
      message ||
      'Activa un plan que incluya Lava Climb TikTok en apptiksync.com para habilitar el juego en vivo.';
  }

  public setConnectionError(message: string): void {
    this.isAuthorized = false;
    this.hideWinCountdownUi();
    this.workspaceShell.classList.add('subscription-locked');
    this.panelBackdrop.classList.add('hidden');
    this.cornerControls.classList.add('hidden');
    this.syncTouchControlsVisibility();
    this.unauthorizedOverlay.classList.remove('hidden');
    this.unauthorizedIcon.textContent = '⚠️';
    this.unauthorizedTitle.textContent = 'Error de conexión';
    this.unauthorizedMessage.textContent =
      message ||
      'No se pudo conectar con TikSync Live para verificar tu suscripción. Comprueba tu conexión e intenta de nuevo.';
  }

  public setRecheckFeedback(text: string): void {
    this.unauthorizedFeedback.textContent = text;
  }

  public updateConnectionStatus(status: TikSyncWebConnectionStatus, detail?: string): void {
    this.connDot.className = 'conn-dot';
    if (status === 'CONNECTED') {
      this.connDot.classList.add('connected');
      this.connDot.title = 'Conectado a TikSync Live';
    } else if (status === 'CONNECTING' || status === 'RECONNECTING') {
      this.connDot.classList.add('connecting');
      this.connDot.title = detail ? `Conectando: ${detail}` : 'Conectando...';
    } else {
      this.connDot.classList.add('disconnected');
      this.connDot.title = detail || 'Desconectado';
    }
  }

  public updateHud(snapshot: LavaHudSnapshot): void {
    const target = Math.max(1, snapshot.targetHeight);
    const climberPct = Math.max(0, Math.min(100, (snapshot.climberHeight / target) * 100));
    const lavaPct = Math.max(0, Math.min(100, (Math.max(0, snapshot.lavaHeight) / target) * 100));

    this.hudAltitude.textContent = `🧗 ${snapshot.climberHeight.toLocaleString()} / ${target.toLocaleString()} m`;
    this.hudWins.textContent = `🏆 WINS: ${snapshot.wins}`;
    this.hudClimberFill.style.width = `${climberPct.toFixed(1)}%`;
    this.hudClimberMarker.style.left = `${climberPct.toFixed(1)}%`;
    this.hudLavaFill.style.width = `${lavaPct.toFixed(1)}%`;
    this.hudLavaMarker.style.left = `${lavaPct.toFixed(1)}%`;

    this.hudBestHeight.textContent = `⭐ RÉCORD: ${snapshot.bestHeight.toLocaleString()} m`;

    const shieldSuffix = snapshot.heatShieldCharges > 0 ? ` · 🛡️×${snapshot.heatShieldCharges}` : '';
    this.hudLivesChip.textContent = `❤️ ${snapshot.lives}/${snapshot.maxLives}${shieldSuffix}`;

    const isDanger = snapshot.lavaGap < 50;
    this.hudLavaGap.textContent = `🌋 LAVA: ${snapshot.lavaGap} m`;
    this.hudLavaGap.className = `hud-mini-chip ${isDanger ? 'lava-danger' : 'lava-safe'}`;

    if (isDanger) {
      this.dangerMetersVal.textContent = String(snapshot.lavaGap);
      this.dangerAlertPill.classList.remove('hidden');
    } else {
      this.dangerAlertPill.classList.add('hidden');
    }

    if (snapshot.isAutoMode !== this.isAutoMode) {
      this.setAutoModeState(snapshot.isAutoMode);
    }

    // Temporizador Central de Win (oculto mientras no se alcanza la cima)
    if (!snapshot.isCountdownActive) {
      if (!this.winCountdownOverlay.classList.contains('hidden')) {
        this.winCountdownOverlay.classList.add('hidden');
      }
      this.winCountdownOverlay.classList.remove('urgent');
      this.lastDisplayedCountdownSec = -1;
    } else {
      const secDisplay = Math.max(0, Math.ceil(snapshot.winTimerRemainingSec));
      const barPct =
        snapshot.winTimerDurationSec > 0
          ? Math.max(
              0,
              Math.min(100, (snapshot.winTimerRemainingSec / snapshot.winTimerDurationSec) * 100),
            )
          : 0;
      this.winCountdownOverlay.classList.remove('hidden');
      this.winCountdownOverlay.classList.toggle('urgent', secDisplay <= 5);
      this.winCountdownBar.style.width = `${barPct.toFixed(1)}%`;

      if (secDisplay !== this.lastDisplayedCountdownSec) {
        this.lastDisplayedCountdownSec = secDisplay;
        this.winCountdownValue.textContent = `${secDisplay}s`;
        this.winCountdownValue.classList.remove('tick-pulse');
        void this.winCountdownValue.offsetWidth;
        this.winCountdownValue.classList.add('tick-pulse');
      }
    }

    this.renderActiveEffects(snapshot.activeEffects);
  }

  public hideWinCountdownUi(): void {
    this.winCountdownOverlay.classList.add('hidden');
    this.winCountdownOverlay.classList.remove('urgent');
    this.winInterruptFlash.classList.add('hidden');
    this.centerAlert.classList.add('hidden');
    this.lastDisplayedCountdownSec = -1;
  }

  public triggerWinInterrupted(username: string): void {
    this.winCountdownOverlay.classList.add('hidden');
    this.winCountdownOverlay.classList.remove('urgent');
    this.lastDisplayedCountdownSec = -1;

    if (this.interruptFlashTimeout !== null) {
      window.clearTimeout(this.interruptFlashTimeout);
    }
    this.winInterruptFlash.classList.add('hidden');
    void this.winInterruptFlash.offsetWidth;
    this.winInterruptFlash.classList.remove('hidden');
    this.interruptFlashTimeout = window.setTimeout(() => {
      this.winInterruptFlash.classList.add('hidden');
      this.interruptFlashTimeout = null;
    }, 700);

    if (this.centerAlertTimeout !== null) {
      window.clearTimeout(this.centerAlertTimeout);
    }
    const handle = `@${username.trim().replace(/^@+/, '') || 'espectador'}`;
    this.centerAlert.className = 'center-alert interrupt';
    this.centerAlertTitle.textContent = '🚨 ¡WIN INTERRUMPIDA!';
    this.centerAlertSubtitle.textContent = `${handle} envió un sabotaje · ¡Vuelve a escalar a la cima!`;
    void this.centerAlert.offsetWidth;
    this.centerAlertTimeout = window.setTimeout(() => {
      this.centerAlert.classList.add('hidden');
      this.centerAlertTimeout = null;
    }, 2100);
  }

  public setAutoModeState(isAuto: boolean): void {
    this.isAutoMode = isAuto;
    this.hudModeLabel.textContent = isAuto ? '🤖 Auto' : '🎮 Manual';
    this.btnToggleMode.classList.toggle('mode-auto', isAuto);
    this.btnToggleMode.classList.toggle('mode-manual', !isAuto);
    this.btnToggleMode.setAttribute('aria-pressed', String(isAuto));
    this.btnToggleMode.title = isAuto
      ? 'Modo Automático activo — Pulsa para cambiar a 🎮 Manual (Tecla Tab)'
      : 'Modo Manual activo — Pulsa para cambiar a 🤖 Auto (Tecla Tab)';
    this.chkAutoMode.checked = isAuto;
    this.syncTouchControlsVisibility();
  }

  private syncTouchControlsVisibility(): void {
    const shouldShow =
      this.isAuthorized && !this.isAutoMode && this.prefs.showTouchControls;
    this.touchControls.classList.toggle('hidden', !shouldShow);
  }

  private renderActiveEffects(effects: LavaHudSnapshot['activeEffects']): void {
    this.activeEffectsBar.innerHTML = '';
    if (effects.length === 0) {
      this.activeEffectsBar.classList.add('empty');
      return;
    }
    this.activeEffectsBar.classList.remove('empty');

    for (const eff of effects) {
      const pct = Math.max(0, Math.min(100, (eff.remainingSec / Math.max(0.1, eff.totalSec)) * 100));
      const pill = document.createElement('div');
      pill.className = `effect-pill ${eff.category}`;
      pill.style.borderColor = eff.color;

      const labelText =
        eff.charges !== undefined
          ? `${eff.emoji} ${eff.label} ×${eff.charges}`
          : `${eff.emoji} ${eff.label} ${Math.ceil(eff.remainingSec)}s`;

      pill.innerHTML = `
        <span class="effect-pill-text"></span>
        <div class="effect-pill-track"><div class="effect-pill-fill" style="width:${pct.toFixed(0)}%;background:${eff.color}"></div></div>
      `;
      const textEl = pill.querySelector('.effect-pill-text');
      if (textEl) textEl.textContent = labelText;
      this.activeEffectsBar.appendChild(pill);
    }
  }

  public applySyncedConfig(config: WebGameConfigPayload): void {
    const leftTitle = config.sabotageColumnTitle?.trim() || 'SABOTAJES';
    const rightTitle = config.helpColumnTitle?.trim() || 'AYUDAS';
    this.overlayLeftTitle.textContent = leftTitle;
    this.overlayRightTitle.textContent = rightTitle;
    this.giftsLeft.setAttribute('aria-label', leftTitle);
    this.giftsRight.setAttribute('aria-label', rightTitle);

    const sabotageRules: WebGameRuleItem[] = [];
    const helpRules: WebGameRuleItem[] = [];

    for (const rule of config.rules) {
      const cat = rule.category.toLowerCase();
      const resolvedKey = resolveLavaClimbActionKey(rule.actionKey);
      const isSabotage =
        cat.includes('sabot') ||
        (resolvedKey ? LAVA_CLIMB_ACTIONS_META[resolvedKey].category === 'sabotage' : false);
      if (isSabotage) sabotageRules.push(rule);
      else helpRules.push(rule);
    }

    if (sabotageRules.length === 0 && helpRules.length === 0) {
      this.renderFallbackGiftColumns();
      return;
    }

    this.renderRuleColumn(this.overlayLeftList, sabotageRules, 'sabotage');
    this.renderRuleColumn(this.overlayRightList, helpRules, 'help');
    this.giftAutoScroller.resetPositions();
  }

  /**
   * Renderiza tarjetas de regalos SIN texto del nombre del regalo:
   * - Imagen grande del regalo de TikTok (56px-64px)
   * - Nombre de la acción en grande y negrita (verde/cian Ayudas, rojo/magenta Sabotajes)
   */
  private renderRuleColumn(
    container: HTMLDivElement,
    rules: WebGameRuleItem[],
    kind: 'sabotage' | 'help',
  ): void {
    container.innerHTML = '';
    if (rules.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'gift-empty-hint';
      empty.textContent = 'Configura regalos en TikSync';
      container.appendChild(empty);
      return;
    }

    for (const rule of rules) {
      const resolved = resolveLavaClimbActionKey(rule.actionKey);
      const meta = resolved ? LAVA_CLIMB_ACTIONS_META[resolved] : null;
      const fallbackEmoji = meta ? meta.emoji : kind === 'sabotage' ? '🌋' : '⚡';
      const actionTitle = meta?.shortLabel || rule.actionShortDetail || rule.actionDisplayName;

      const card = document.createElement('div');
      card.className = `gift-rule-card ${kind}`;

      const iconWrap = document.createElement('div');
      iconWrap.className = 'gift-icon-wrap';

      if (rule.eventType === 'GIFT' && rule.giftImageUrl) {
        const img = document.createElement('img');
        img.src = rule.giftImageUrl;
        img.alt = actionTitle;
        img.loading = 'lazy';
        img.onerror = () => {
          const fallback = document.createElement('span');
          fallback.className = 'gift-icon-fallback';
          fallback.textContent = fallbackEmoji;
          img.replaceWith(fallback);
        };
        iconWrap.appendChild(img);
      } else {
        const fallback = document.createElement('span');
        fallback.className = 'gift-icon-fallback';
        fallback.textContent =
          rule.eventType === 'LIKE_THRESHOLD'
            ? '❤️'
            : rule.eventType === 'CHAT_COMMAND'
              ? '💬'
              : fallbackEmoji;
        iconWrap.appendChild(fallback);
      }

      if (rule.eventType === 'GIFT' && typeof rule.giftCoinValue === 'number' && rule.giftCoinValue > 0) {
        const coinPill = document.createElement('span');
        coinPill.className = 'gift-coin-pill';
        coinPill.textContent = `${rule.giftCoinValue}🪙`;
        iconWrap.appendChild(coinPill);
      } else if (rule.eventType !== 'GIFT') {
        const triggerPill = document.createElement('span');
        triggerPill.className = 'gift-trigger-pill';
        triggerPill.textContent = rule.chatKeyword
          ? rule.chatKeyword
          : rule.threshold
            ? `${rule.threshold}❤️`
            : rule.eventType;
        iconWrap.appendChild(triggerPill);
      }

      const info = document.createElement('div');
      info.className = 'gift-rule-info';

      const badge = document.createElement('span');
      badge.className = `gift-action-badge ${kind}`;
      badge.textContent = kind === 'sabotage' ? '🔥 SABOTAJE' : '⚡ AYUDA';

      const effectRow = document.createElement('div');
      effectRow.className = 'gift-rule-effect';
      effectRow.textContent = actionTitle;

      info.appendChild(badge);
      info.appendChild(effectRow);
      card.appendChild(iconWrap);
      card.appendChild(info);
      container.appendChild(card);
    }
  }

  private renderFallbackGiftColumns(): void {
    const sabotageActions = ALL_LAVA_CLIMB_ACTIONS.map((k) => LAVA_CLIMB_ACTIONS_META[k]).filter(
      (m) => m.category === 'sabotage',
    );
    const helpActions = ALL_LAVA_CLIMB_ACTIONS.map((k) => LAVA_CLIMB_ACTIONS_META[k]).filter(
      (m) => m.category === 'help',
    );

    const renderFallback = (
      container: HTMLDivElement,
      items: typeof sabotageActions,
      kind: 'sabotage' | 'help',
    ): void => {
      container.innerHTML = '';
      for (const item of items) {
        const card = document.createElement('div');
        card.className = `gift-rule-card ${kind}`;

        const iconWrap = document.createElement('div');
        iconWrap.className = 'gift-icon-wrap';

        const fallback = document.createElement('span');
        fallback.className = 'gift-icon-fallback';
        fallback.textContent = item.emoji;
        iconWrap.appendChild(fallback);

        const coinPill = document.createElement('span');
        coinPill.className = 'gift-coin-pill';
        coinPill.textContent = `${item.defaultCoins}🪙`;
        iconWrap.appendChild(coinPill);

        const info = document.createElement('div');
        info.className = 'gift-rule-info';

        const badge = document.createElement('span');
        badge.className = `gift-action-badge ${kind}`;
        badge.textContent = kind === 'sabotage' ? '🔥 SABOTAJE' : '⚡ AYUDA';

        const effectRow = document.createElement('div');
        effectRow.className = 'gift-rule-effect';
        effectRow.textContent = item.shortLabel;

        info.appendChild(badge);
        info.appendChild(effectRow);
        card.appendChild(iconWrap);
        card.appendChild(info);
        container.appendChild(card);
      }
    };

    renderFallback(this.overlayLeftList, sabotageActions, 'sabotage');
    renderFallback(this.overlayRightList, helpActions, 'help');
    this.giftAutoScroller.resetPositions();
  }

  public pushActionAlert(alert: ActionAlertPayload): void {
    const card = document.createElement('div');
    card.className = `action-alert-card ${alert.category}`;

    const mediaSrc = alert.giftImageUrl || alert.avatarUrl;
    const avatarHtml = mediaSrc
      ? `<img class="alert-avatar" src="${mediaSrc}" alt="" />`
      : `<div class="alert-avatar alert-avatar-fallback">${alert.emoji}</div>`;

    const badgeText = alert.category === 'sabotage' ? 'SABOTAJE' : 'AYUDA';

    card.innerHTML = `
      ${avatarHtml}
      <div class="alert-copy">
        <div class="alert-top-line">
          <span class="alert-badge ${alert.category}">${badgeText}</span>
          <span class="alert-user"></span>
        </div>
        <div class="alert-title"></div>
        <div class="alert-subtitle"></div>
      </div>
    `;

    const userEl = card.querySelector('.alert-user');
    const titleEl = card.querySelector('.alert-title');
    const subEl = card.querySelector('.alert-subtitle');
    if (userEl) userEl.textContent = `@${alert.username}`;
    if (titleEl) titleEl.textContent = `${alert.emoji} ${alert.title}`;
    if (subEl) subEl.textContent = alert.subtitle;

    this.alertsStack.prepend(card);
    while (this.alertsStack.children.length > 3) {
      this.alertsStack.lastElementChild?.remove();
    }

    window.setTimeout(() => {
      card.classList.add('leaving');
      window.setTimeout(() => card.remove(), 280);
    }, 3200);
  }

  public pushChatReaction(
    chat: Pick<WebGameChatPayload, 'tiktokUser' | 'avatarUrl' | 'comment'>,
  ): void {
    if (!this.prefs.showChatBubbles) return;

    const bubble = document.createElement('div');
    const side = Math.random() < 0.5 ? 'left' : 'right';
    bubble.className = `chat-bubble side-${side}`;
    bubble.style.top = `${(56 + Math.random() * 24).toFixed(1)}%`;

    const avatarEl = document.createElement(chat.avatarUrl ? 'img' : 'span');
    avatarEl.className = 'chat-bubble-avatar';
    if (chat.avatarUrl && avatarEl instanceof HTMLImageElement) {
      avatarEl.src = chat.avatarUrl;
      avatarEl.alt = chat.tiktokUser;
    } else {
      avatarEl.textContent = (chat.tiktokUser[0] || '🔥').toUpperCase();
    }

    const body = document.createElement('div');
    body.className = 'chat-bubble-body';
    const userSpan = document.createElement('span');
    userSpan.className = 'chat-bubble-user';
    userSpan.textContent = `@${chat.tiktokUser}`;
    const msgSpan = document.createElement('span');
    msgSpan.className = 'chat-bubble-msg';
    msgSpan.textContent = chat.comment.slice(0, 60);

    body.appendChild(userSpan);
    body.appendChild(msgSpan);
    bubble.appendChild(avatarEl);
    bubble.appendChild(body);
    this.chatBubblesLayer.appendChild(bubble);

    while (this.chatBubblesLayer.children.length > 6) {
      this.chatBubblesLayer.firstElementChild?.remove();
    }

    window.setTimeout(() => {
      bubble.classList.add('fade-out');
      window.setTimeout(() => bubble.remove(), 400);
    }, 3200);
  }

  public showBanner(
    badge: string,
    title: string,
    subtitle: string,
    durationMs = 2400,
    isDanger = false,
  ): void {
    this.celebrationBanner.classList.toggle('danger', isDanger);
    this.celebrationBadge.textContent = badge;
    this.celebrationTitle.textContent = title;
    this.celebrationSubtitle.textContent = subtitle;
    this.celebrationBanner.classList.remove('hidden');

    if (this.celebrationTimeout !== null) {
      window.clearTimeout(this.celebrationTimeout);
    }
    this.celebrationTimeout = window.setTimeout(() => {
      this.celebrationBanner.classList.add('hidden');
      this.celebrationTimeout = null;
    }, durationMs);
  }

  public showRunOutcome(outcome: RunOutcomePayload): void {
    if (outcome.type === 'WIN') {
      this.showBanner(
        '🏆 ¡CIMA ALCANZADA!',
        `+1 WIN (Total: ${outcome.wins})`,
        `Conquistaste ${outcome.targetHeight.toLocaleString()} m en ${outcome.durationSec}s — ¡Nueva escalada!`,
        3100,
        false,
      );
    } else if (outcome.type === 'LAVA_DEATH') {
      this.showBanner(
        '🌋 ¡ALCANZADO POR LA LAVA!',
        `CAÍDA EN ${outcome.heightReached.toLocaleString()} m`,
        'Reiniciando desde 0 metros... ¡Envía ayudas para subir!',
        2500,
        true,
      );
    } else {
      this.showBanner(
        '🔥 ¡TOCASTE LA LAVA!',
        `❤️ QUEDAN ${outcome.livesRemaining} VIDAS`,
        'Impulso de emergencia activado — ¡Sigue escalando!',
        1800,
        true,
      );
    }
  }

  public syncInputsFromPrefs(): void {
    this.inputTargetHeight.value = String(this.prefs.targetHeight);
    this.inputMaxLives.value = String(this.prefs.maxLives);
    this.chkWinTimerEnabled.checked = this.prefs.winTimerEnabled;
    this.inputWinTimerSec.value = String(this.prefs.winTimerDurationSec);
    const timerDisabled = !this.prefs.winTimerEnabled;
    this.inputWinTimerSec.disabled = timerDisabled;
    this.btnWinTimerDec.disabled = timerDisabled;
    this.btnWinTimerInc.disabled = timerDisabled;
    for (const btn of this.winTimerPresetButtons) {
      const presetVal = Number.parseInt(btn.dataset['winTimerPreset'] ?? '', 10);
      btn.disabled = timerDisabled;
      btn.classList.toggle('active', !timerDisabled && presetVal === this.prefs.winTimerDurationSec);
    }
    this.inputLavaSpeed.value = String(this.prefs.lavaBaseSpeed);
    this.lavaSpeedLabel.textContent = `${this.prefs.lavaBaseSpeed.toFixed(1)} m/s`;
    this.inputClimberSpeed.value = String(this.prefs.climberBaseSpeed);
    this.climberSpeedLabel.textContent = `${this.prefs.climberBaseSpeed.toFixed(1)} m/s`;
    this.chkAutoMode.checked = this.isAutoMode;
    this.chkShowTouch.checked = this.prefs.showTouchControls;
    this.chkShowOverlay.checked = this.prefs.showOverlay;
    this.chkShowChat.checked = this.prefs.showChatBubbles;
    this.chkSoundEnabled.checked = !this.prefs.muted;
    this.muteIcon.textContent = this.prefs.muted ? '🔇' : '🔊';
    this.overlayIcon.textContent = this.prefs.showOverlay ? '🎁' : '🙈';

    this.giftsLeft.classList.toggle('overlay-hidden', !this.prefs.showOverlay);
    this.giftsRight.classList.toggle('overlay-hidden', !this.prefs.showOverlay);
    this.syncTouchControlsVisibility();
  }

  public updatePrefs(next: StreamerPreferences): void {
    this.prefs = { ...next };
    this.syncInputsFromPrefs();
  }

  public isPanelOpen(): boolean {
    return !this.panelBackdrop.classList.contains('hidden');
  }

  public togglePanel(): void {
    if (!this.isAuthorized) return;
    if (this.panelBackdrop.classList.contains('hidden')) {
      this.syncInputsFromPrefs();
      this.panelBackdrop.classList.remove('hidden');
      this.callbacks.onPanelVisibilityChanged?.(true);
    } else {
      this.panelBackdrop.classList.add('hidden');
      this.callbacks.onPanelVisibilityChanged?.(false);
    }
  }

  public closePanel(): void {
    if (!this.panelBackdrop.classList.contains('hidden')) {
      this.panelBackdrop.classList.add('hidden');
      this.callbacks.onPanelVisibilityChanged?.(false);
    }
  }

  public toggleCornerControls(): void {
    this.prefs.hideCornerControls = !this.prefs.hideCornerControls;
    this.cornerControls.classList.toggle('hidden', this.prefs.hideCornerControls);
    this.callbacks.onPrefsChanged({ ...this.prefs });
  }

  private buildSimulatorButtons(): void {
    this.simHelpGrid.innerHTML = '';
    this.simSabotageGrid.innerHTML = '';

    for (const key of ALL_LAVA_CLIMB_ACTIONS) {
      const meta = LAVA_CLIMB_ACTIONS_META[key];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sim-btn ${meta.category}`;
      btn.textContent = `${meta.emoji} ${meta.label}`;
      btn.addEventListener('click', () => {
        if (!this.isAuthorized) return;
        this.callbacks.onSimulateAction(key);
      });

      if (meta.category === 'help') {
        this.simHelpGrid.appendChild(btn);
      } else {
        this.simSabotageGrid.appendChild(btn);
      }
    }
  }

  private bindPanelEvents(): void {
    const emitPrefs = (): void => {
      this.syncInputsFromPrefs();
      this.callbacks.onPrefsChanged({ ...this.prefs });
    };

    this.btnToggleMode.addEventListener('click', () => {
      if (!this.isAuthorized) return;
      this.btnToggleMode.blur();
      this.callbacks.onToggleAutoMode();
    });

    this.btnOpenPanel.addEventListener('click', () => {
      this.btnOpenPanel.blur();
      this.togglePanel();
    });
    this.btnClosePanel.addEventListener('click', () => this.closePanel());
    this.panelBackdrop.addEventListener('click', (ev) => {
      if (ev.target === this.panelBackdrop) this.closePanel();
    });

    this.btnToggleOverlay.addEventListener('click', () => {
      this.btnToggleOverlay.blur();
      this.prefs.showOverlay = !this.prefs.showOverlay;
      emitPrefs();
    });

    this.btnToggleMute.addEventListener('click', () => {
      this.btnToggleMute.blur();
      this.callbacks.onToggleMute();
    });

    this.btnQuickReset.addEventListener('click', () => {
      this.btnQuickReset.blur();
      if (!this.isAuthorized) return;
      this.callbacks.onResetClimb();
    });

    this.inputTargetHeight.addEventListener('change', () => {
      const val = Number(this.inputTargetHeight.value);
      this.prefs.targetHeight = Number.isFinite(val)
        ? Math.max(200, Math.min(10000, Math.round(val)))
        : 1000;
      emitPrefs();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-height-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset['heightPreset']);
        if (!Number.isFinite(val)) return;
        this.prefs.targetHeight = val;
        emitPrefs();
      });
    });

    this.inputMaxLives.addEventListener('change', () => {
      const val = Number(this.inputMaxLives.value);
      this.prefs.maxLives = Number.isFinite(val) ? Math.max(1, Math.min(5, Math.round(val))) : 1;
      emitPrefs();
    });

    // Temporizador de Suspenso (Win Countdown)
    const setWinTimerDuration = (val: number): void => {
      this.prefs.winTimerDurationSec = Math.max(
        MIN_WIN_TIMER_DURATION_SEC,
        Math.min(MAX_WIN_TIMER_DURATION_SEC, Math.round(val) || DEFAULT_WIN_TIMER_DURATION_SEC),
      );
      emitPrefs();
    };

    this.chkWinTimerEnabled.addEventListener('change', () => {
      this.prefs.winTimerEnabled = this.chkWinTimerEnabled.checked;
      emitPrefs();
    });

    this.btnWinTimerDec.addEventListener('click', () =>
      setWinTimerDuration(this.prefs.winTimerDurationSec - 1),
    );
    this.btnWinTimerInc.addEventListener('click', () =>
      setWinTimerDuration(this.prefs.winTimerDurationSec + 1),
    );
    this.inputWinTimerSec.addEventListener('change', () => {
      const parsed = Number.parseInt(this.inputWinTimerSec.value, 10);
      if (Number.isFinite(parsed)) setWinTimerDuration(parsed);
      else this.syncInputsFromPrefs();
    });

    for (const btn of this.winTimerPresetButtons) {
      btn.addEventListener('click', () => {
        const val = Number.parseInt(btn.dataset['winTimerPreset'] ?? '', 10);
        if (Number.isFinite(val) && val > 0) setWinTimerDuration(val);
      });
    }

    this.inputLavaSpeed.addEventListener('input', () => {
      const val = Number(this.inputLavaSpeed.value);
      if (Number.isFinite(val)) {
        this.prefs.lavaBaseSpeed = Number(Math.max(2, Math.min(20, val)).toFixed(1));
        emitPrefs();
      }
    });

    this.inputClimberSpeed.addEventListener('input', () => {
      const val = Number(this.inputClimberSpeed.value);
      if (Number.isFinite(val)) {
        this.prefs.climberBaseSpeed = Number(Math.max(4, Math.min(22, val)).toFixed(1));
        emitPrefs();
      }
    });

    this.chkAutoMode.addEventListener('change', () => {
      if (!this.isAuthorized) return;
      this.callbacks.onSetAutoMode(this.chkAutoMode.checked);
    });

    this.chkShowTouch.addEventListener('change', () => {
      this.prefs.showTouchControls = this.chkShowTouch.checked;
      emitPrefs();
    });

    this.chkShowOverlay.addEventListener('change', () => {
      this.prefs.showOverlay = this.chkShowOverlay.checked;
      emitPrefs();
    });

    this.chkShowChat.addEventListener('change', () => {
      this.prefs.showChatBubbles = this.chkShowChat.checked;
      emitPrefs();
    });

    this.chkSoundEnabled.addEventListener('change', () => {
      if (this.chkSoundEnabled.checked === this.prefs.muted) {
        this.callbacks.onToggleMute();
      }
    });

    this.btnSimChat.addEventListener('click', () => {
      if (!this.isAuthorized) return;
      const samples = [
        '¡SUBEEEE QUE TE QUEMAS! 🌋',
        'Tiren jetpack rápido 🚀',
        'jajajaj el yunque le cayó encima 😂',
        '¡Congelen la lavaaa! 🧊',
        'Vamos por el +1 WIN 🔥',
      ];
      const pick = samples[Math.floor(Math.random() * samples.length)] ?? '¡Vamos!';
      this.callbacks.onSimulateChat(pick);
    });

    this.btnResetClimb.addEventListener('click', () => {
      if (!this.isAuthorized) return;
      this.callbacks.onResetClimb();
    });

    this.btnResetWins.addEventListener('click', () => {
      if (!this.isAuthorized) return;
      this.callbacks.onResetWins();
    });

    this.btnSyncRules.addEventListener('click', () => {
      this.callbacks.onSyncRules();
    });

    this.btnCopyObs.addEventListener('click', () => {
      this.callbacks.onCopyObsUrl();
    });

    // Cooldown anti-spam de 3 segundos en el botón de verificación de suscripción
    this.btnRecheckSubscription.addEventListener('click', () => {
      if (this.btnRecheckSubscription.disabled) return;
      this.btnRecheckSubscription.disabled = true;
      this.unauthorizedFeedback.textContent = 'Consultando suscripción en TikSync...';

      void this.callbacks.onRecheckSubscription().finally(() => {
        let remaining = 3;
        this.btnRecheckSubscription.textContent = `Espera ${remaining}s...`;
        if (this.recheckCooldownTimer !== null) {
          window.clearInterval(this.recheckCooldownTimer);
        }
        this.recheckCooldownTimer = window.setInterval(() => {
          remaining -= 1;
          if (remaining <= 0) {
            if (this.recheckCooldownTimer !== null) {
              window.clearInterval(this.recheckCooldownTimer);
              this.recheckCooldownTimer = null;
            }
            this.btnRecheckSubscription.disabled = false;
            this.btnRecheckSubscription.textContent = '🔄 Verificar Suscripción / Refrescar';
          } else {
            this.btnRecheckSubscription.textContent = `Espera ${remaining}s...`;
          }
        }, 1000);
      });
    });
  }

  private bindTouchControls(): void {
    const bindHoldButton = (
      btn: HTMLButtonElement,
      onChange: (active: boolean) => void,
    ): void => {
      const activePointers = new Set<number>();

      const release = (pointerId: number): void => {
        if (!activePointers.delete(pointerId)) return;
        if (activePointers.size === 0) {
          btn.classList.remove('pressed');
          onChange(false);
        }
      };

      btn.addEventListener('pointerdown', (ev) => {
        if (!this.isAuthorized || this.isAutoMode) return;
        ev.preventDefault();
        try {
          btn.setPointerCapture(ev.pointerId);
        } catch {
          // Algunos navegadores no permiten captura sintética
        }
        const wasEmpty = activePointers.size === 0;
        activePointers.add(ev.pointerId);
        if (wasEmpty) {
          btn.classList.add('pressed');
          onChange(true);
        }
      });

      btn.addEventListener('pointerup', (ev) => release(ev.pointerId));
      btn.addEventListener('pointercancel', (ev) => release(ev.pointerId));
      btn.addEventListener('lostpointercapture', (ev) => release(ev.pointerId));
      btn.addEventListener('contextmenu', (ev) => ev.preventDefault());
    };

    bindHoldButton(this.btnTouchLeft, (active) => this.callbacks.onTouchLeftChange(active));
    bindHoldButton(this.btnTouchRight, (active) => this.callbacks.onTouchRightChange(active));
    bindHoldButton(this.btnTouchJump, (active) => {
      if (active) {
        this.callbacks.onTouchJumpPress();
      } else {
        this.callbacks.onTouchJumpRelease();
      }
    });
  }
}
