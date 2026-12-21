import type {
  TikSyncWebConnectionStatus,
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
  ALL_PLINKO_ACTIONS,
  PLINKO_ACTIONS_META,
  resolvePlinkoActionKey,
  type ActionAlertPayload,
  type BoardSizePreset,
  type GoalReachedPayload,
  type LeaderboardEntry,
  type PlinkoActionKey,
  type PlinkoHudSnapshot,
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
  onSimulateAction: (actionKey: PlinkoActionKey) => void;
  onSimulateChat: () => void;
  onClearBalls: () => void;
  onResetSession: () => void;
  onSyncRules: () => void;
  onCopyObsUrl: () => void;
  onRecheckSubscription: () => Promise<void>;
  onToggleMute: () => void;
}

const MEDALS = ['🥇', '🥈', '🥉'] as const;

/**
 * ClientUI: Gestiona el HUD superior (WINS/Meta, racha, multiplicador, Top 3 espectadores,
 * efectos activos), los paneles laterales translúcidos de regalos (imagen 56-64px, sin nombre
 * del regalo, acción en grande y negrita), alertas flotantes y Panel Streamer colapsable.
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

  // Shell y HUD
  private readonly workspaceShell = mustGetElement<HTMLDivElement>('workspace-shell');
  private readonly connDot = mustGetElement<HTMLSpanElement>('conn-dot');
  private readonly hudWinsText = mustGetElement<HTMLSpanElement>('hud-wins-text');
  private readonly hudProgressFill = mustGetElement<HTMLDivElement>('hud-progress-fill');
  private readonly hudStreakChip = mustGetElement<HTMLDivElement>('hud-streak-chip');
  private readonly hudMultChip = mustGetElement<HTMLDivElement>('hud-mult-chip');
  private readonly top3List = mustGetElement<HTMLDivElement>('top3-list');
  private readonly activeEffectsBar = mustGetElement<HTMLDivElement>('active-effects-bar');

  // Paneles laterales translúcidos de regalos
  private readonly giftsLeft = mustGetElement<HTMLElement>('gifts-left');
  private readonly giftsRight = mustGetElement<HTMLElement>('gifts-right');
  private readonly overlayLeftTitle = mustGetElement<HTMLSpanElement>('overlay-left-title');
  private readonly overlayRightTitle = mustGetElement<HTMLSpanElement>('overlay-right-title');
  private readonly overlayLeftList = mustGetElement<HTMLDivElement>('overlay-left-list');
  private readonly overlayRightList = mustGetElement<HTMLDivElement>('overlay-right-list');

  // Alertas y celebración
  private readonly alertsStack = mustGetElement<HTMLElement>('alerts-stack');
  private readonly winInterruptFlash = mustGetElement<HTMLDivElement>('win-interrupt-flash');
  private readonly winCountdownOverlay = mustGetElement<HTMLDivElement>('win-countdown-overlay');
  private readonly winCountdownValue = mustGetElement<HTMLDivElement>('win-countdown-value');
  private readonly winCountdownBar = mustGetElement<HTMLDivElement>('win-countdown-bar');
  private readonly winInterruptAlert = mustGetElement<HTMLDivElement>('win-interrupt-alert');
  private readonly winInterruptTitle = mustGetElement<HTMLDivElement>('win-interrupt-title');
  private readonly winInterruptSubtitle = mustGetElement<HTMLDivElement>('win-interrupt-subtitle');
  private readonly celebrationBanner = mustGetElement<HTMLDivElement>('celebration-banner');
  private readonly celebrationBadge = mustGetElement<HTMLDivElement>('celebration-badge');
  private readonly celebrationTitle = mustGetElement<HTMLHeadingElement>('celebration-title');
  private readonly celebrationSubtitle = mustGetElement<HTMLParagraphElement>('celebration-subtitle');

  // Controles de esquina
  private readonly cornerControls = mustGetElement<HTMLDivElement>('corner-controls');
  private readonly btnOpenPanel = mustGetElement<HTMLButtonElement>('btn-open-panel');
  private readonly btnToggleOverlay = mustGetElement<HTMLButtonElement>('btn-toggle-overlay');
  private readonly overlayIcon = mustGetElement<HTMLSpanElement>('overlay-icon');
  private readonly btnToggleMute = mustGetElement<HTMLButtonElement>('btn-toggle-mute');
  private readonly muteIcon = mustGetElement<HTMLSpanElement>('mute-icon');

  // Panel Streamer colapsable
  private readonly panelBackdrop = mustGetElement<HTMLDivElement>('streamer-panel-backdrop');
  private readonly btnClosePanel = mustGetElement<HTMLButtonElement>('btn-close-panel');
  private readonly panelConnSummary = mustGetElement<HTMLParagraphElement>('panel-conn-summary');
  private readonly inputTargetWins = mustGetElement<HTMLInputElement>('input-target-wins');
  private readonly btnWinsDec = mustGetElement<HTMLButtonElement>('btn-wins-dec');
  private readonly btnWinsInc = mustGetElement<HTMLButtonElement>('btn-wins-inc');
  private readonly chkWinTimerEnabled = mustGetElement<HTMLInputElement>('chk-win-timer-enabled');
  private readonly btnWinTimerDec = mustGetElement<HTMLButtonElement>('btn-win-timer-dec');
  private readonly btnWinTimerInc = mustGetElement<HTMLButtonElement>('btn-win-timer-inc');
  private readonly inputWinTimerSec = mustGetElement<HTMLInputElement>('input-win-timer-sec');
  private readonly winTimerPresetButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-win-timer-preset]'),
  );
  private readonly chkAutoChatBalls = mustGetElement<HTMLInputElement>('chk-auto-chat-balls');
  private readonly chkShowOverlay = mustGetElement<HTMLInputElement>('chk-show-overlay');
  private readonly chkSoundEnabled = mustGetElement<HTMLInputElement>('chk-sound-enabled');
  private readonly simHelpGrid = mustGetElement<HTMLDivElement>('sim-help-grid');
  private readonly simSabotageGrid = mustGetElement<HTMLDivElement>('sim-sabotage-grid');
  private readonly btnSimChat = mustGetElement<HTMLButtonElement>('btn-sim-chat');
  private readonly btnClearBalls = mustGetElement<HTMLButtonElement>('btn-clear-balls');
  private readonly btnResetSession = mustGetElement<HTMLButtonElement>('btn-reset-session');
  private readonly btnSyncRules = mustGetElement<HTMLButtonElement>('btn-sync-rules');
  private readonly btnCopyObs = mustGetElement<HTMLButtonElement>('btn-copy-obs');

  // Overlay de suscripción
  private readonly unauthorizedOverlay = mustGetElement<HTMLDivElement>('unauthorized-overlay');
  private readonly unauthorizedIcon = mustGetElement<HTMLDivElement>('unauthorized-icon');
  private readonly unauthorizedTitle = mustGetElement<HTMLHeadingElement>('unauthorized-title');
  private readonly unauthorizedMessage = mustGetElement<HTMLParagraphElement>('unauthorized-message');
  private readonly unauthorizedFeedback = mustGetElement<HTMLDivElement>('unauthorized-feedback');
  private readonly btnRecheckSubscription = mustGetElement<HTMLButtonElement>(
    'btn-recheck-subscription',
  );

  constructor(prefs: StreamerPreferences, callbacks: ClientUICallbacks) {
    this.prefs = { ...prefs };
    this.callbacks = callbacks;

    this.giftAutoScroller.register(this.overlayLeftList);
    this.giftAutoScroller.register(this.overlayRightList);

    this.buildSimulatorButtons();
    this.bindEvents();
    this.syncViewportLayout();
    this.syncInputsFromPrefs();
    this.renderFallbackGiftColumns();

    window.addEventListener('resize', () => this.syncViewportLayout());
  }

  public syncViewportLayout(): void {
    const ratio = window.innerWidth / Math.max(1, window.innerHeight);
    const isPortrait = ratio <= 0.85;
    this.workspaceShell.classList.toggle('layout-portrait', isPortrait);
    this.workspaceShell.classList.toggle('layout-landscape', !isPortrait);
  }

  public setCheckingSubscription(): void {
    this.isAuthorized = false;
    this.hideWinCountdownOverlays();
    this.workspaceShell.classList.add('subscription-locked');
    this.unauthorizedOverlay.classList.remove('hidden');
    this.unauthorizedIcon.textContent = '🎰';
    this.unauthorizedTitle.textContent = 'Verificando suscripción...';
    this.unauthorizedMessage.textContent =
      'Conectando con TikSync Live para sincronizar tus regalos y verificar el acceso a Plinko Caos VS.';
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
      'Activa un plan que incluya Plinko Caos VS en apptiksync.com para habilitar el juego en vivo.';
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

  public updateHud(snapshot: PlinkoHudSnapshot): void {
    const pct = Math.max(0, Math.min(100, (snapshot.wins / Math.max(1, snapshot.targetWins)) * 100));
    this.hudWinsText.textContent = `🏆 WINS: ${snapshot.wins} / ${snapshot.targetWins}`;
    this.hudProgressFill.style.width = `${pct.toFixed(1)}%`;

    this.hudStreakChip.textContent = `🔥 RACHA: ${snapshot.streak}`;
    this.hudStreakChip.classList.toggle('hot', snapshot.streak >= 5);

    this.hudMultChip.textContent = `⚡ x${snapshot.multiplier}`;
    this.hudMultChip.classList.toggle('boosted', snapshot.multiplier > 1);

    if (!this.isAuthorized || !snapshot.isCountdownActive || snapshot.wins < snapshot.targetWins) {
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

    this.renderTop3(snapshot.topViewers);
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
    const cleanHandle = `@${username.replace(/^@+/, '') || 'espectador'}`;
    this.winInterruptTitle.textContent = '🚨 ¡WIN INTERRUMPIDA!';
    this.winInterruptSubtitle.textContent = `${cleanHandle} saboteó el tablero · ¡Recupera la meta!`;
    this.winInterruptAlert.classList.add('hidden');
    void this.winInterruptAlert.offsetWidth;
    this.winInterruptAlert.classList.remove('hidden');
    this.interruptAlertTimeout = window.setTimeout(() => {
      this.winInterruptAlert.classList.add('hidden');
      this.interruptAlertTimeout = null;
    }, 2100);
  }

  private renderTop3(entries: LeaderboardEntry[]): void {
    this.top3List.innerHTML = '';
    if (entries.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'top3-empty';
      empty.textContent = '¡Comenta o envía regalos para entrar al Top 3!';
      this.top3List.appendChild(empty);
      return;
    }

    entries.slice(0, 3).forEach((entry, idx) => {
      const chip = document.createElement('div');
      chip.className = `top3-item rank-${idx + 1}`;

      const medal = document.createElement('span');
      medal.className = 'top3-medal';
      medal.textContent = MEDALS[idx] ?? '⭐';
      chip.appendChild(medal);

      if (entry.avatarUrl) {
        const img = document.createElement('img');
        img.className = 'top3-avatar';
        img.src = entry.avatarUrl;
        img.alt = entry.username;
        img.loading = 'lazy';
        img.onerror = () => img.remove();
        chip.appendChild(img);
      }

      const name = document.createElement('span');
      name.className = 'top3-user';
      name.textContent = `@${entry.username}`;
      chip.appendChild(name);

      const score = document.createElement('span');
      score.className = 'top3-score';
      score.textContent = `+${entry.winsContributed}`;
      chip.appendChild(score);

      this.top3List.appendChild(chip);
    });
  }

  private renderActiveEffects(effects: PlinkoHudSnapshot['activeEffects']): void {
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

      const textSpan = document.createElement('span');
      textSpan.className = 'effect-pill-text';
      textSpan.textContent = `${eff.emoji} ${eff.label} ${Math.ceil(eff.remainingSec)}s`;

      const track = document.createElement('div');
      track.className = 'effect-pill-track';
      const fill = document.createElement('div');
      fill.className = 'effect-pill-fill';
      fill.style.width = `${pct.toFixed(0)}%`;
      fill.style.background = eff.color;
      track.appendChild(fill);

      pill.appendChild(textSpan);
      pill.appendChild(track);
      this.activeEffectsBar.appendChild(pill);
    }
  }

  /**
   * Sincroniza los paneles laterales translúcidos de regalos desde `game:config`.
   * Regla estricta: imagen grande (56px–64px), SIN nombre del regalo, nombre de la acción en grande y negrita.
   */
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
      const resolved = resolvePlinkoActionKey(rule.actionKey);
      const isSabotage =
        cat.includes('sabot') ||
        rule.actionType === 'SABOTAGE' ||
        (resolved ? PLINKO_ACTIONS_META[resolved].category === 'sabotage' : false);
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
      const resolved = resolvePlinkoActionKey(rule.actionKey);
      const fallbackEmoji = resolved
        ? PLINKO_ACTIONS_META[resolved].emoji
        : kind === 'sabotage'
          ? '💣'
          : '⚡';

      const card = document.createElement('div');
      card.className = `gift-rule-card ${kind}`;

      const iconWrap = document.createElement('div');
      iconWrap.className = 'gift-icon-wrap';

      if (rule.eventType === 'GIFT' && rule.giftImageUrl) {
        const img = document.createElement('img');
        img.src = rule.giftImageUrl;
        img.alt = '';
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

      if (
        rule.eventType === 'GIFT' &&
        typeof rule.giftCoinValue === 'number' &&
        rule.giftCoinValue > 0
      ) {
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

      // Únicamente el nombre de la acción en grande y negrita (SIN texto del nombre del regalo)
      const actionTitle = document.createElement('div');
      actionTitle.className = `gift-action-name ${kind}`;
      actionTitle.textContent = resolved
        ? PLINKO_ACTIONS_META[resolved].shortLabel
        : this.cleanActionLabel(rule.actionShortDetail || rule.actionDisplayName);

      card.appendChild(iconWrap);
      card.appendChild(actionTitle);
      container.appendChild(card);
    }
  }

  private renderFallbackGiftColumns(): void {
    this.overlayLeftList.innerHTML = '';
    this.overlayRightList.innerHTML = '';

    for (const key of ALL_PLINKO_ACTIONS) {
      const meta = PLINKO_ACTIONS_META[key];
      const target = meta.category === 'sabotage' ? this.overlayLeftList : this.overlayRightList;

      const card = document.createElement('div');
      card.className = `gift-rule-card ${meta.category}`;

      const iconWrap = document.createElement('div');
      iconWrap.className = 'gift-icon-wrap';
      const emoji = document.createElement('span');
      emoji.className = 'gift-icon-fallback';
      emoji.textContent = meta.emoji;
      iconWrap.appendChild(emoji);

      const actionTitle = document.createElement('div');
      actionTitle.className = `gift-action-name ${meta.category}`;
      actionTitle.textContent = meta.shortLabel;

      card.appendChild(iconWrap);
      card.appendChild(actionTitle);
      target.appendChild(card);
    }
  }

  private cleanActionLabel(raw: string): string {
    return raw.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '').trim() || raw;
  }

  public pushActionAlert(alert: ActionAlertPayload): void {
    const toast = document.createElement('div');
    toast.className = `alert-toast ${alert.category}`;

    if (alert.giftImageUrl) {
      const img = document.createElement('img');
      img.className = 'alert-gift-img';
      img.src = alert.giftImageUrl;
      img.alt = '';
      img.onerror = () => img.remove();
      toast.appendChild(img);
    } else {
      const icon = document.createElement('span');
      icon.className = 'alert-emoji';
      icon.textContent = alert.emoji;
      toast.appendChild(icon);
    }

    const body = document.createElement('div');
    body.className = 'alert-body';

    const title = document.createElement('div');
    title.className = 'alert-title';
    title.textContent = alert.title;

    const sub = document.createElement('div');
    sub.className = 'alert-subtitle';
    sub.textContent = `@${alert.username} · ${alert.subtitle}`;

    body.appendChild(title);
    body.appendChild(sub);
    toast.appendChild(body);

    this.alertsStack.prepend(toast);
    while (this.alertsStack.children.length > 3) {
      this.alertsStack.lastElementChild?.remove();
    }

    window.setTimeout(() => {
      toast.classList.add('fading');
      window.setTimeout(() => toast.remove(), 260);
    }, 2800);
  }

  public showGoalCelebration(payload: GoalReachedPayload): void {
    const topLabel = payload.topViewer
      ? `MVP: @${payload.topViewer.username} (+${payload.topViewer.winsContributed} Wins) · Nueva ronda...`
      : '¡El chat rompió el tablero Plinko! Iniciando nueva ronda...';
    this.showBanner(
      `👑 ¡META COMPLETADA! (+1 WIN · RONDA #${payload.roundsWon})`,
      `${payload.wins} / ${payload.targetWins} WINS`,
      topLabel,
      3200,
    );
  }

  public showBanner(badge: string, title: string, subtitle: string, durationMs = 2200): void {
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

  public updatePrefs(next: StreamerPreferences): void {
    this.prefs = { ...next };
    this.syncInputsFromPrefs();
  }

  public togglePanel(): void {
    if (!this.isAuthorized) return;
    this.panelBackdrop.classList.toggle('hidden');
  }

  public closePanel(): void {
    this.panelBackdrop.classList.add('hidden');
  }

  public toggleCornerControls(): void {
    if (!this.isAuthorized) return;
    this.prefs.hideCornerControls = !this.prefs.hideCornerControls;
    this.cornerControls.classList.toggle('hidden', this.prefs.hideCornerControls);
    this.callbacks.onPrefsChanged({ ...this.prefs });
  }

  private syncInputsFromPrefs(): void {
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
    this.chkAutoChatBalls.checked = this.prefs.autoChatBalls;
    this.chkShowOverlay.checked = this.prefs.showOverlay;
    this.chkSoundEnabled.checked = !this.prefs.muted;
    this.muteIcon.textContent = this.prefs.muted ? '🔇' : '🔊';
    this.overlayIcon.textContent = this.prefs.showOverlay ? '🎁' : '🚫';

    this.giftsLeft.classList.toggle('overlay-hidden', !this.prefs.showOverlay);
    this.giftsRight.classList.toggle('overlay-hidden', !this.prefs.showOverlay);

    document.querySelectorAll<HTMLButtonElement>('[data-board-size]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset['boardSize'] === this.prefs.boardSize);
    });
  }

  private buildSimulatorButtons(): void {
    this.simHelpGrid.innerHTML = '';
    this.simSabotageGrid.innerHTML = '';

    for (const key of ALL_PLINKO_ACTIONS) {
      const meta = PLINKO_ACTIONS_META[key];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sim-btn ${meta.category}`;
      btn.innerHTML = `<span class="sim-emoji">${meta.emoji}</span><span class="sim-label"></span>`;
      const lbl = btn.querySelector('.sim-label');
      if (lbl) lbl.textContent = meta.label;
      btn.addEventListener('click', () => {
        this.callbacks.onSimulateAction(key);
      });

      if (meta.category === 'help') {
        this.simHelpGrid.appendChild(btn);
      } else {
        this.simSabotageGrid.appendChild(btn);
      }
    }
  }

  private bindEvents(): void {
    this.btnOpenPanel.addEventListener('click', () => this.togglePanel());
    this.btnClosePanel.addEventListener('click', () => this.closePanel());
    this.panelBackdrop.addEventListener('click', (ev) => {
      if (ev.target === this.panelBackdrop) {
        this.closePanel();
      }
    });

    this.btnToggleOverlay.addEventListener('click', () => {
      this.prefs.showOverlay = !this.prefs.showOverlay;
      this.syncInputsFromPrefs();
      this.callbacks.onPrefsChanged({ ...this.prefs });
    });

    this.btnToggleMute.addEventListener('click', () => {
      this.callbacks.onToggleMute();
    });

    const updateTargetWins = (nextVal: number): void => {
      const clamped = Math.max(1, Math.min(500, Math.round(nextVal)));
      this.prefs.targetWins = clamped;
      this.syncInputsFromPrefs();
      this.callbacks.onPrefsChanged({ ...this.prefs });
    };

    this.btnWinsDec.addEventListener('click', () => updateTargetWins(this.prefs.targetWins - 5));
    this.btnWinsInc.addEventListener('click', () => updateTargetWins(this.prefs.targetWins + 5));
    this.inputTargetWins.addEventListener('change', () => {
      const parsed = Number.parseInt(this.inputTargetWins.value, 10);
      if (Number.isFinite(parsed)) updateTargetWins(parsed);
      else this.syncInputsFromPrefs();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-wins-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number.parseInt(btn.dataset['winsPreset'] ?? '25', 10);
        if (Number.isFinite(val)) updateTargetWins(val);
      });
    });

    const updateWinTimerDuration = (nextVal: number): void => {
      const clamped = Math.max(
        MIN_WIN_TIMER_DURATION_SEC,
        Math.min(MAX_WIN_TIMER_DURATION_SEC, Math.round(nextVal) || DEFAULT_WIN_TIMER_DURATION_SEC),
      );
      this.prefs.winTimerDurationSec = clamped;
      this.syncInputsFromPrefs();
      this.callbacks.onPrefsChanged({ ...this.prefs });
    };

    this.chkWinTimerEnabled.addEventListener('change', () => {
      this.prefs.winTimerEnabled = this.chkWinTimerEnabled.checked;
      this.syncInputsFromPrefs();
      this.callbacks.onPrefsChanged({ ...this.prefs });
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

    document.querySelectorAll<HTMLButtonElement>('[data-board-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const size = btn.dataset['boardSize'] as BoardSizePreset | undefined;
        if (size === 'compact' || size === 'standard' || size === 'mega') {
          this.prefs.boardSize = size;
          this.syncInputsFromPrefs();
          this.callbacks.onPrefsChanged({ ...this.prefs });
        }
      });
    });

    this.chkAutoChatBalls.addEventListener('change', () => {
      this.prefs.autoChatBalls = this.chkAutoChatBalls.checked;
      this.callbacks.onPrefsChanged({ ...this.prefs });
    });

    this.chkShowOverlay.addEventListener('change', () => {
      this.prefs.showOverlay = this.chkShowOverlay.checked;
      this.syncInputsFromPrefs();
      this.callbacks.onPrefsChanged({ ...this.prefs });
    });

    this.chkSoundEnabled.addEventListener('change', () => {
      const shouldMute = !this.chkSoundEnabled.checked;
      if (shouldMute !== this.prefs.muted) {
        this.callbacks.onToggleMute();
      }
    });

    this.btnSimChat.addEventListener('click', () => this.callbacks.onSimulateChat());
    this.btnClearBalls.addEventListener('click', () => this.callbacks.onClearBalls());
    this.btnResetSession.addEventListener('click', () => this.callbacks.onResetSession());
    this.btnSyncRules.addEventListener('click', () => this.callbacks.onSyncRules());
    this.btnCopyObs.addEventListener('click', () => this.callbacks.onCopyObsUrl());

    // Recheck de suscripción con cooldown anti-spam de 3 segundos
    this.btnRecheckSubscription.addEventListener('click', () => {
      if (this.recheckCooldownTimer !== null) return;
      this.btnRecheckSubscription.disabled = true;
      this.unauthorizedFeedback.textContent = 'Verificando estado de suscripción...';

      void this.callbacks.onRecheckSubscription().finally(() => {
        this.recheckCooldownTimer = window.setTimeout(() => {
          this.recheckCooldownTimer = null;
          this.btnRecheckSubscription.disabled = false;
        }, 3000);
      });
    });
  }
}
