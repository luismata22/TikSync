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
  ALL_SUBWAY_ACTIONS,
  resolveSubwayActionKey,
  SUBWAY_ACTIONS_META,
  type ActionAlertPayload,
  type CharacterSkinId,
  type RoundVictoryPayload,
  type RunnerHudSnapshot,
  type StreamerPreferences,
  type SubwayActionKey,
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
  onSimulateAction: (actionKey: SubwayActionKey) => void;
  onSimulateChat: (comment: string) => void;
  onRestartRound: () => void;
  onResetWins: () => void;
  onSyncRules: () => void;
  onCopyObsUrl: () => void;
  onRecheckSubscription: () => Promise<void>;
  onToggleMute: () => void;
}

/**
 * ClientUI: Controla el HUD superior (distancia, WINS, velocidad, barra de progreso),
 * las dos columnas laterales de regalos sincronizados, banners de alerta (SABOTAJE/AYUDA),
 * burbujas flotantes de reacciones del chat, barra de efectos activos y Panel de Streamer.
 */
export class ClientUI {
  private readonly callbacks: ClientUICallbacks;
  private prefs: StreamerPreferences;
  private isAuthorized = false;
  private recheckCooldownTimer: number | null = null;
  private celebrationTimeout: number | null = null;
  private interruptFlashTimeout: number | null = null;
  private interruptAlertTimeout: number | null = null;
  private lastDisplayedCountdownSec = -1;
  private readonly giftAutoScroller = new GiftListAutoScroller(3400);

  // Shell y HUD superior
  private readonly workspaceShell = mustGetElement<HTMLDivElement>('workspace-shell');
  private readonly connDot = mustGetElement<HTMLSpanElement>('conn-dot');
  private readonly hudDistance = mustGetElement<HTMLSpanElement>('hud-distance');
  private readonly hudWins = mustGetElement<HTMLSpanElement>('hud-wins');
  private readonly hudSpeed = mustGetElement<HTMLSpanElement>('hud-speed');
  private readonly hudCoins = mustGetElement<HTMLSpanElement>('hud-coins');
  private readonly hudLives = mustGetElement<HTMLSpanElement>('hud-lives');
  private readonly hudProgressFill = mustGetElement<HTMLDivElement>('hud-progress-fill');
  private readonly hudProgressRunner = mustGetElement<HTMLSpanElement>('hud-progress-runner');

  // Overlays laterales de regalos
  private readonly giftsLeft = mustGetElement<HTMLElement>('gifts-left');
  private readonly giftsRight = mustGetElement<HTMLElement>('gifts-right');
  private readonly overlayLeftTitle = mustGetElement<HTMLSpanElement>('overlay-left-title');
  private readonly overlayRightTitle = mustGetElement<HTMLSpanElement>('overlay-right-title');
  private readonly overlayLeftList = mustGetElement<HTMLDivElement>('overlay-left-list');
  private readonly overlayRightList = mustGetElement<HTMLDivElement>('overlay-right-list');

  // Alertas, chat y barra de efectos activos
  private readonly alertsStack = mustGetElement<HTMLDivElement>('alerts-stack');
  private readonly winInterruptFlash = mustGetElement<HTMLDivElement>('win-interrupt-flash');
  private readonly winCountdownOverlay = mustGetElement<HTMLDivElement>('win-countdown-overlay');
  private readonly winCountdownValue = mustGetElement<HTMLDivElement>('win-countdown-value');
  private readonly winCountdownBar = mustGetElement<HTMLDivElement>('win-countdown-bar');
  private readonly winInterruptAlert = mustGetElement<HTMLDivElement>('win-interrupt-alert');
  private readonly winInterruptTitle = mustGetElement<HTMLDivElement>('win-interrupt-title');
  private readonly winInterruptSubtitle = mustGetElement<HTMLDivElement>('win-interrupt-subtitle');
  private readonly chatBubblesLayer = mustGetElement<HTMLDivElement>('chat-bubbles-layer');
  private readonly activeEffectsBar = mustGetElement<HTMLDivElement>('active-effects-bar');

  // Celebración / Impacto rápido
  private readonly celebrationBanner = mustGetElement<HTMLDivElement>('celebration-banner');
  private readonly celebrationBadge = mustGetElement<HTMLDivElement>('celebration-badge');
  private readonly celebrationTitle = mustGetElement<HTMLHeadingElement>('celebration-title');
  private readonly celebrationSubtitle = mustGetElement<HTMLParagraphElement>('celebration-subtitle');

  // Controles flotantes
  private readonly cornerControls = mustGetElement<HTMLDivElement>('corner-controls');
  private readonly btnOpenPanel = mustGetElement<HTMLButtonElement>('btn-open-panel');
  private readonly btnToggleOverlay = mustGetElement<HTMLButtonElement>('btn-toggle-overlay');
  private readonly overlayIcon = mustGetElement<HTMLSpanElement>('overlay-icon');
  private readonly btnToggleMute = mustGetElement<HTMLButtonElement>('btn-toggle-mute');
  private readonly muteIcon = mustGetElement<HTMLSpanElement>('mute-icon');
  private readonly btnQuickReset = mustGetElement<HTMLButtonElement>('btn-quick-reset');

  // Panel de configuración del streamer
  private readonly panelBackdrop = mustGetElement<HTMLDivElement>('streamer-panel-backdrop');
  private readonly btnClosePanel = mustGetElement<HTMLButtonElement>('btn-close-panel');
  private readonly panelConnSummary = mustGetElement<HTMLParagraphElement>('panel-conn-summary');
  private readonly inputTargetDistance = mustGetElement<HTMLInputElement>('input-target-distance');
  private readonly inputTargetWins = mustGetElement<HTMLInputElement>('input-target-wins');
  private readonly chkWinTimerEnabled = mustGetElement<HTMLInputElement>('chk-win-timer-enabled');
  private readonly btnWinTimerDec = mustGetElement<HTMLButtonElement>('btn-win-timer-dec');
  private readonly btnWinTimerInc = mustGetElement<HTMLButtonElement>('btn-win-timer-inc');
  private readonly inputWinTimerSec = mustGetElement<HTMLInputElement>('input-win-timer-sec');
  private readonly winTimerPresetButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-win-timer-preset]'),
  );
  private readonly inputInitialSpeed = mustGetElement<HTMLInputElement>('input-initial-speed');
  private readonly speedValueLabel = mustGetElement<HTMLSpanElement>('speed-value-label');
  private readonly inputDifficultyRamp = mustGetElement<HTMLInputElement>('input-difficulty-ramp');
  private readonly difficultyValueLabel = mustGetElement<HTMLSpanElement>('difficulty-value-label');
  private readonly chkAutoPilot = mustGetElement<HTMLInputElement>('chk-autopilot');
  private readonly chkShowOverlay = mustGetElement<HTMLInputElement>('chk-show-overlay');
  private readonly chkSoundEnabled = mustGetElement<HTMLInputElement>('chk-sound-enabled');
  private readonly simSabotageGrid = mustGetElement<HTMLDivElement>('sim-sabotage-grid');
  private readonly simHelpGrid = mustGetElement<HTMLDivElement>('sim-help-grid');
  private readonly btnSimChat = mustGetElement<HTMLButtonElement>('btn-sim-chat');
  private readonly btnRestartRound = mustGetElement<HTMLButtonElement>('btn-restart-round');
  private readonly btnResetWins = mustGetElement<HTMLButtonElement>('btn-reset-wins');
  private readonly btnSyncRules = mustGetElement<HTMLButtonElement>('btn-sync-rules');
  private readonly btnCopyObs = mustGetElement<HTMLButtonElement>('btn-copy-obs');

  // Modal de bloqueo por suscripción inactiva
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
    this.syncViewportLayout();
    this.syncInputsFromPrefs();
    this.renderFallbackGiftColumns();

    window.addEventListener('resize', () => this.syncViewportLayout());
  }

  public syncViewportLayout(): void {
    const isPortrait = window.innerHeight > window.innerWidth;
    this.workspaceShell.classList.toggle('layout-portrait', isPortrait);
    this.workspaceShell.classList.toggle('layout-landscape', !isPortrait);
  }

  public setCheckingSubscription(): void {
    this.isAuthorized = false;
    this.hideWinCountdownOverlays();
    this.workspaceShell.classList.add('subscription-locked');
    this.unauthorizedOverlay.classList.remove('hidden');
    this.unauthorizedIcon.textContent = '🚆';
    this.unauthorizedTitle.textContent = 'Verificando suscripción...';
    this.unauthorizedMessage.textContent =
      'Conectando con TikSync Live para sincronizar tus regalos y verificar el acceso a Subway Runner TikTok.';
    this.unauthorizedFeedback.textContent = '';
    this.cornerControls.classList.add('hidden');
  }

  public setSubscriptionAuthorized(connectedLabel: string): void {
    this.isAuthorized = true;
    this.workspaceShell.classList.remove('subscription-locked');
    this.unauthorizedOverlay.classList.add('hidden');
    this.panelConnSummary.textContent = connectedLabel;
    this.cornerControls.classList.toggle('hidden', this.prefs.hideCornerControls);
  }

  public setSubscriptionBlocked(message: string): void {
    this.isAuthorized = false;
    this.hideWinCountdownOverlays();
    this.workspaceShell.classList.add('subscription-locked');
    this.panelBackdrop.classList.add('hidden');
    this.cornerControls.classList.add('hidden');
    this.unauthorizedOverlay.classList.remove('hidden');
    this.unauthorizedIcon.textContent = '🔒';
    this.unauthorizedTitle.textContent = 'Suscripción Inactiva';
    this.unauthorizedMessage.textContent =
      message ||
      'Activa un plan que incluya Subway Runner TikTok en apptiksync.com para habilitar el juego en vivo.';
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

  public updateHud(snapshot: RunnerHudSnapshot): void {
    const pct = Math.max(0, Math.min(100, (snapshot.distance / Math.max(1, snapshot.targetDistance)) * 100));
    this.hudDistance.textContent = `${snapshot.distance.toLocaleString()} / ${snapshot.targetDistance.toLocaleString()} m`;
    this.hudWins.textContent = `🏆 WINS: ${snapshot.wins} / ${snapshot.targetWins}`;
    this.hudSpeed.textContent = `⚡ ${snapshot.speedKmh} km/h`;
    this.hudCoins.textContent = `🪙 ${snapshot.coins.toLocaleString()}`;
    this.hudLives.textContent =
      snapshot.shieldCharges > 0
        ? `🛡️×${snapshot.shieldCharges} 🦊×${snapshot.extraLives}`
        : `🦊×${snapshot.extraLives}`;
    this.hudProgressFill.style.width = `${pct.toFixed(1)}%`;
    this.hudProgressRunner.style.left = `${pct.toFixed(1)}%`;

    if (
      !this.isAuthorized ||
      !snapshot.isCountdownActive ||
      snapshot.distance < snapshot.targetDistance
    ) {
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

  public hideWinCountdownOverlays(): void {
    this.winCountdownOverlay.classList.add('hidden');
    this.winCountdownOverlay.classList.remove('urgent');
    this.winInterruptFlash.classList.add('hidden');
    this.winInterruptAlert.classList.add('hidden');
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

    if (this.interruptAlertTimeout !== null) {
      window.clearTimeout(this.interruptAlertTimeout);
    }
    const cleanHandle = username === 'Obstáculo' ? 'Un obstáculo' : `@${username.replace(/^@+/, '') || 'espectador'}`;
    this.winInterruptTitle.textContent = '🚨 ¡WIN INTERRUMPIDA!';
    this.winInterruptSubtitle.textContent = `${cleanHandle} frenó tu carrera · ¡Vuelve a llegar a la meta!`;
    this.winInterruptAlert.classList.add('hidden');
    void this.winInterruptAlert.offsetWidth;
    this.winInterruptAlert.classList.remove('hidden');
    this.interruptAlertTimeout = window.setTimeout(() => {
      this.winInterruptAlert.classList.add('hidden');
      this.interruptAlertTimeout = null;
    }, 2100);
  }

  private renderActiveEffects(effects: RunnerHudSnapshot['activeEffects']): void {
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
        eff.charges !== undefined && eff.id === 'KURAMA_SAVE_HEAL'
          ? `${eff.emoji} ${eff.label} x${eff.charges}`
          : eff.charges !== undefined
            ? `${eff.emoji} ${eff.label} x${eff.charges} (${Math.ceil(eff.remainingSec)}s)`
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
      const resolvedKey = resolveSubwayActionKey(rule.actionKey);
      const isSabotage =
        cat.includes('sabot') ||
        (resolvedKey ? SUBWAY_ACTIONS_META[resolvedKey].category === 'sabotage' : false);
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
      const resolved = resolveSubwayActionKey(rule.actionKey);
      const fallbackEmoji = resolved
        ? SUBWAY_ACTIONS_META[resolved].emoji
        : kind === 'sabotage'
          ? '💥'
          : '✨';
      const card = document.createElement('div');
      card.className = `gift-rule-card ${kind}`;

      const iconWrap = document.createElement('div');
      iconWrap.className = 'gift-icon-wrap';
      if (rule.eventType === 'GIFT' && rule.giftImageUrl) {
        const img = document.createElement('img');
        img.src = rule.giftImageUrl;
        img.alt = rule.actionShortDetail || rule.actionDisplayName;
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
      effectRow.textContent = rule.actionShortDetail || rule.actionDisplayName;

      info.appendChild(badge);
      info.appendChild(effectRow);
      card.appendChild(iconWrap);
      card.appendChild(info);
      container.appendChild(card);
    }
  }

  private renderFallbackGiftColumns(): void {
    const sabotageDefaults: Array<{ emoji: string; coins: number; effect: string }> = [
      { emoji: '🚆', coins: 1, effect: 'TREN AZUL' },
      { emoji: '💣', coins: 30, effect: 'BOMBA DEIDARA' },
      { emoji: '🦏', coins: 99, effect: 'RINOCERONTE' },
      { emoji: '🌪️', coins: 100, effect: 'TORNADO' },
      { emoji: '💪', coins: 500, effect: 'HULK SMASH' },
      { emoji: '☄️', coins: 1000, effect: 'METEORITO' },
    ];
    const helpDefaults: Array<{ emoji: string; coins: number; effect: string }> = [
      { emoji: '🔥', coins: 1, effect: 'TURBO FUEGO' },
      { emoji: '🧲', coins: 1, effect: 'IMÁN MONEDAS' },
      { emoji: '🛡️', coins: 1, effect: 'ESCUDO GOJO' },
      { emoji: '🚀', coins: 20, effect: 'JETPACK' },
      { emoji: '☁️', coins: 100, effect: 'NUBE SSJ' },
      { emoji: '🦊', coins: 500, effect: 'VIDA KURAMA' },
    ];

    const renderList = (
      container: HTMLDivElement,
      items: Array<{ emoji: string; coins: number; effect: string }>,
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
        coinPill.textContent = `${item.coins}🪙`;
        iconWrap.appendChild(coinPill);

        const info = document.createElement('div');
        info.className = 'gift-rule-info';

        const badge = document.createElement('span');
        badge.className = `gift-action-badge ${kind}`;
        badge.textContent = kind === 'sabotage' ? '🔥 SABOTAJE' : '⚡ AYUDA';

        const effectRow = document.createElement('div');
        effectRow.className = 'gift-rule-effect';
        effectRow.textContent = item.effect;

        info.appendChild(badge);
        info.appendChild(effectRow);
        card.appendChild(iconWrap);
        card.appendChild(info);
        container.appendChild(card);
      }
    };

    renderList(this.overlayLeftList, sabotageDefaults, 'sabotage');
    renderList(this.overlayRightList, helpDefaults, 'help');
    this.giftAutoScroller.resetPositions();
  }

  /**
   * Banner de alerta animado mostrando quién envió el regalo, la acción y si es SABOTAJE o AYUDA.
   */
  public pushActionAlert(alert: ActionAlertPayload): void {
    const card = document.createElement('div');
    card.className = `action-alert-card ${alert.category}`;

    const avatarHtml = alert.viewer.avatarUrl
      ? `<img class="alert-avatar" src="${alert.viewer.avatarUrl}" alt="" />`
      : `<div class="alert-avatar alert-avatar-fallback">${alert.emoji}</div>`;

    const badgeText = alert.category === 'sabotage' ? 'SABOTAJE' : 'AYUDA';
    const giftPart = alert.viewer.giftName ? ` envió ${alert.viewer.giftName}` : ' invocó';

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
    if (userEl) userEl.textContent = `@${alert.viewer.username}${giftPart}`;
    if (titleEl) titleEl.textContent = alert.title;
    if (subEl) subEl.textContent = alert.subtitle;

    this.alertsStack.prepend(card);
    while (this.alertsStack.children.length > 3) {
      this.alertsStack.lastElementChild?.remove();
    }

    window.setTimeout(() => {
      card.classList.add('leaving');
      window.setTimeout(() => card.remove(), 320);
    }, 3400);
  }

  /**
   * Burbuja flotante en los bordes con avatar y comentario del chat en vivo.
   */
  public pushChatReaction(chat: Pick<WebGameChatPayload, 'tiktokUser' | 'avatarUrl' | 'comment'>): void {
    const bubble = document.createElement('div');
    const side = Math.random() < 0.5 ? 'left' : 'right';
    bubble.className = `chat-bubble side-${side}`;
    const topPct = 42 + Math.random() * 34;
    bubble.style.top = `${topPct.toFixed(1)}%`;

    const avatarEl = document.createElement(chat.avatarUrl ? 'img' : 'span');
    avatarEl.className = 'chat-bubble-avatar';
    if (chat.avatarUrl && avatarEl instanceof HTMLImageElement) {
      avatarEl.src = chat.avatarUrl;
      avatarEl.alt = chat.tiktokUser;
    } else {
      avatarEl.textContent = (chat.tiktokUser[0] || '💬').toUpperCase();
    }

    const body = document.createElement('div');
    body.className = 'chat-bubble-body';
    const userSpan = document.createElement('span');
    userSpan.className = 'chat-bubble-user';
    userSpan.textContent = `@${chat.tiktokUser}`;
    const msgSpan = document.createElement('span');
    msgSpan.className = 'chat-bubble-msg';
    msgSpan.textContent = chat.comment.slice(0, 64);

    body.appendChild(userSpan);
    body.appendChild(msgSpan);
    bubble.appendChild(avatarEl);
    bubble.appendChild(body);
    this.chatBubblesLayer.appendChild(bubble);

    while (this.chatBubblesLayer.children.length > 7) {
      this.chatBubblesLayer.firstElementChild?.remove();
    }

    window.setTimeout(() => {
      bubble.classList.add('fade-out');
      window.setTimeout(() => bubble.remove(), 450);
    }, 3600);
  }

  public showQuickBanner(badge: string, title: string, subtitle: string, durationMs = 2600): void {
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

  public showVictoryBanner(payload: RoundVictoryPayload): void {
    if (payload.reachedGoal) {
      this.showQuickBanner(
        '👑 ¡META DE WINS COMPLETADA!',
        `🏆 ${payload.wins} / ${payload.targetWins} WINS`,
        `¡Completaste ${payload.distance.toLocaleString()} m y ${payload.coins.toLocaleString()} monedas!`,
        4200,
      );
    } else {
      this.showQuickBanner(
        '🏁 ¡META ALCANZADA!',
        `+1 WIN (${payload.wins} / ${payload.targetWins})`,
        `Recorriste ${payload.distance.toLocaleString()} m — ¡Siguiente carrera en marcha!`,
        3200,
      );
    }
  }

  public syncInputsFromPrefs(): void {
    this.inputTargetDistance.value = String(this.prefs.targetDistance);
    this.inputTargetWins.value = String(this.prefs.targetWins);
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
    this.inputInitialSpeed.value = String(this.prefs.initialSpeed);
    this.speedValueLabel.textContent = `${Math.round(this.prefs.initialSpeed * 2.4)} km/h`;
    this.inputDifficultyRamp.value = String(this.prefs.difficultyRamp);
    this.difficultyValueLabel.textContent = `x${this.prefs.difficultyRamp.toFixed(1)}`;
    this.chkAutoPilot.checked = this.prefs.autoPilot;
    this.chkShowOverlay.checked = this.prefs.showOverlay;
    this.chkSoundEnabled.checked = !this.prefs.muted;
    this.muteIcon.textContent = this.prefs.muted ? '🔇' : '🔊';
    this.overlayIcon.textContent = this.prefs.showOverlay ? '👁️' : '🙈';

    this.giftsLeft.classList.toggle('overlay-hidden', !this.prefs.showOverlay);
    this.giftsRight.classList.toggle('overlay-hidden', !this.prefs.showOverlay);

    document.querySelectorAll<HTMLButtonElement>('[data-skin-id]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset['skinId'] === this.prefs.characterSkin);
    });
  }

  public updatePrefs(next: StreamerPreferences): void {
    this.prefs = { ...next };
    this.syncInputsFromPrefs();
  }

  public togglePanel(): void {
    if (!this.isAuthorized) return;
    if (this.panelBackdrop.classList.contains('hidden')) {
      this.syncInputsFromPrefs();
      this.panelBackdrop.classList.remove('hidden');
    } else {
      this.panelBackdrop.classList.add('hidden');
    }
  }

  public closePanel(): void {
    this.panelBackdrop.classList.add('hidden');
  }

  public toggleCornerControls(): void {
    this.prefs.hideCornerControls = !this.prefs.hideCornerControls;
    this.cornerControls.classList.toggle('hidden', this.prefs.hideCornerControls);
    this.callbacks.onPrefsChanged({ ...this.prefs });
  }

  private buildSimulatorButtons(): void {
    this.simSabotageGrid.innerHTML = '';
    this.simHelpGrid.innerHTML = '';

    for (const key of ALL_SUBWAY_ACTIONS) {
      const meta = SUBWAY_ACTIONS_META[key];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sim-btn ${meta.category}`;
      btn.textContent = `${meta.emoji} ${meta.shortLabel}`;
      btn.addEventListener('click', () => {
        if (!this.isAuthorized) return;
        this.callbacks.onSimulateAction(key);
      });
      if (meta.category === 'sabotage') {
        this.simSabotageGrid.appendChild(btn);
      } else {
        this.simHelpGrid.appendChild(btn);
      }
    }
  }

  private bindPanelEvents(): void {
    const emitPrefs = (): void => {
      this.syncInputsFromPrefs();
      this.callbacks.onPrefsChanged({ ...this.prefs });
    };

    this.btnOpenPanel.addEventListener('click', () => this.togglePanel());
    this.btnClosePanel.addEventListener('click', () => this.closePanel());
    this.panelBackdrop.addEventListener('click', (ev) => {
      if (ev.target === this.panelBackdrop) this.closePanel();
    });

    this.btnToggleOverlay.addEventListener('click', () => {
      this.prefs.showOverlay = !this.prefs.showOverlay;
      emitPrefs();
    });

    this.btnToggleMute.addEventListener('click', () => {
      this.callbacks.onToggleMute();
    });

    this.btnQuickReset.addEventListener('click', () => {
      if (!this.isAuthorized) return;
      this.callbacks.onRestartRound();
    });

    // Presets y inputs del Panel del Streamer
    this.inputTargetDistance.addEventListener('change', () => {
      const val = Number(this.inputTargetDistance.value);
      this.prefs.targetDistance = Number.isFinite(val)
        ? Math.max(500, Math.min(100000, Math.round(val)))
        : 10000;
      emitPrefs();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-dist-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset['distPreset']);
        if (!Number.isFinite(val)) return;
        this.prefs.targetDistance = val;
        emitPrefs();
      });
    });

    this.inputTargetWins.addEventListener('change', () => {
      const val = Number(this.inputTargetWins.value);
      this.prefs.targetWins = Number.isFinite(val)
        ? Math.max(1, Math.min(200, Math.round(val)))
        : 15;
      emitPrefs();
    });

    const updateWinTimerDuration = (nextVal: number): void => {
      this.prefs.winTimerDurationSec = Math.max(
        MIN_WIN_TIMER_DURATION_SEC,
        Math.min(MAX_WIN_TIMER_DURATION_SEC, Math.round(nextVal) || DEFAULT_WIN_TIMER_DURATION_SEC),
      );
      emitPrefs();
    };

    this.chkWinTimerEnabled.addEventListener('change', () => {
      this.prefs.winTimerEnabled = this.chkWinTimerEnabled.checked;
      emitPrefs();
    });

    this.btnWinTimerDec.addEventListener('click', () =>
      updateWinTimerDuration(this.prefs.winTimerDurationSec - 1),
    );
    this.btnWinTimerInc.addEventListener('click', () =>
      updateWinTimerDuration(this.prefs.winTimerDurationSec + 1),
    );
    this.inputWinTimerSec.addEventListener('change', () => {
      const parsed = Number.parseInt(this.inputWinTimerSec.value, 10);
      if (Number.isFinite(parsed)) updateWinTimerDuration(parsed);
      else this.syncInputsFromPrefs();
    });

    for (const btn of this.winTimerPresetButtons) {
      btn.addEventListener('click', () => {
        const val = Number.parseInt(btn.dataset['winTimerPreset'] ?? '', 10);
        if (Number.isFinite(val)) updateWinTimerDuration(val);
      });
    }

    this.inputInitialSpeed.addEventListener('input', () => {
      const val = Number(this.inputInitialSpeed.value);
      if (Number.isFinite(val)) {
        this.prefs.initialSpeed = Math.max(16, Math.min(55, Math.round(val)));
        emitPrefs();
      }
    });

    this.inputDifficultyRamp.addEventListener('input', () => {
      const val = Number(this.inputDifficultyRamp.value);
      if (Number.isFinite(val)) {
        this.prefs.difficultyRamp = Number(Math.max(0, Math.min(3, val)).toFixed(1));
        emitPrefs();
      }
    });

    document.querySelectorAll<HTMLButtonElement>('[data-skin-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const skin = btn.dataset['skinId'] as CharacterSkinId | undefined;
        if (!skin) return;
        this.prefs.characterSkin = skin;
        emitPrefs();
      });
    });

    this.chkAutoPilot.addEventListener('change', () => {
      this.prefs.autoPilot = this.chkAutoPilot.checked;
      emitPrefs();
    });

    this.chkShowOverlay.addEventListener('change', () => {
      this.prefs.showOverlay = this.chkShowOverlay.checked;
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
        '¡Cuidado con el tren azul! 🚆',
        'jajajajaja casi te da 😂',
        '+100m vamos crack 🔥',
        'Tiren meteoritooo ☄️',
        'Escudo de Gojo GOATED 🛡️',
        '¡Saltaaaa! 😱',
      ];
      const pick = samples[Math.floor(Math.random() * samples.length)] ?? '¡Vamos!';
      this.callbacks.onSimulateChat(pick);
    });

    this.btnRestartRound.addEventListener('click', () => {
      if (!this.isAuthorized) return;
      this.callbacks.onRestartRound();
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

    // Botón Verificar Suscripción / Refrescar con cooldown anti-spam de 3 segundos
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
}
