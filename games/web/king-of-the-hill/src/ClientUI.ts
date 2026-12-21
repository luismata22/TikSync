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
  ALL_KING_HILL_ACTIONS,
  KING_HILL_ACTIONS_META,
  resolveKingHillActionKey,
  type ActionAlertPayload,
  type CountryBadge,
  type HallOfFameEntry,
  type KingHillActionKey,
  type KingHillHudSnapshot,
  type StreamerPreferences,
  type WinCelebrationPayload,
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
  onSimulateAction: (actionKey: KingHillActionKey) => void;
  onSimulateFlagChat: () => void;
  onResetRound: () => void;
  onResetHallOfFame: () => void;
  onSyncRules: () => void;
  onCopyObsUrl: () => void;
  onRecheckSubscription: () => Promise<void>;
  onToggleMute: () => void;
}

const MEDALS = ['🥇', '🥈', '🥉', '🏅', '⭐'] as const;

/**
 * ClientUI: Gestiona el HUD superior (Rey actual, cronómetro hacia Win, Salón de la Fama),
 * paneles laterales translúcidos de regalos (imagen 56px-64px, SIN nombre del regalo,
 * acción en GRANDE y NEGRITA), alertas flotantes, Panel Streamer colapsable y pantalla de suscripción.
 */
export class ClientUI {
  private readonly callbacks: ClientUICallbacks;
  private prefs: StreamerPreferences;
  private isAuthorized = false;
  private recheckInFlight = false;
  private celebrationTimeout: number | null = null;
  private centerAlertTimeout: number | null = null;
  private interruptFlashTimeout: number | null = null;
  private lastDisplayedCountdownSec = -1;
  private readonly giftAutoScroller = new GiftListAutoScroller(3400);

  // Shell y HUD superior
  private readonly workspaceShell = mustGetElement<HTMLDivElement>('workspace-shell');
  private readonly connDot = mustGetElement<HTMLSpanElement>('conn-dot');
  private readonly hudKingStatus = mustGetElement<HTMLSpanElement>('hud-king-status');
  private readonly hudTimerPill = mustGetElement<HTMLDivElement>('hud-timer-pill');
  private readonly hudTimerText = mustGetElement<HTMLSpanElement>('hud-timer-text');
  private readonly hudWinsPill = mustGetElement<HTMLDivElement>('hud-wins-pill');
  private readonly hudReignFill = mustGetElement<HTMLDivElement>('hud-reign-fill');
  private readonly hudProgressLabel = mustGetElement<HTMLSpanElement>('hud-progress-label');
  private readonly hofList = mustGetElement<HTMLDivElement>('hof-list');
  private readonly activeEffectsBar = mustGetElement<HTMLDivElement>('active-effects-bar');

  // Overlays translúcidos de regalos
  private readonly giftsLeft = mustGetElement<HTMLElement>('gifts-left');
  private readonly giftsRight = mustGetElement<HTMLElement>('gifts-right');
  private readonly overlayLeftTitle = mustGetElement<HTMLSpanElement>('overlay-left-title');
  private readonly overlayRightTitle = mustGetElement<HTMLSpanElement>('overlay-right-title');
  private readonly overlayLeftList = mustGetElement<HTMLDivElement>('overlay-left-list');
  private readonly overlayRightList = mustGetElement<HTMLDivElement>('overlay-right-list');

  // Alertas, chat, temporizador de win y celebración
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
  private readonly inputSecondsWin = mustGetElement<HTMLInputElement>('input-seconds-win');
  private readonly btnSecDec = mustGetElement<HTMLButtonElement>('btn-sec-dec');
  private readonly btnSecInc = mustGetElement<HTMLButtonElement>('btn-sec-inc');
  private readonly chkWinTimerEnabled = mustGetElement<HTMLInputElement>('chk-win-timer-enabled');
  private readonly inputWinTimerSec = mustGetElement<HTMLInputElement>('input-win-timer-sec');
  private readonly btnWinTimerDec = mustGetElement<HTMLButtonElement>('btn-win-timer-dec');
  private readonly btnWinTimerInc = mustGetElement<HTMLButtonElement>('btn-win-timer-inc');
  private readonly winTimerPresetButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-win-timer-preset]'),
  );
  private readonly chkFlagComments = mustGetElement<HTMLInputElement>('chk-flag-comments');
  private readonly chkChatChallenges = mustGetElement<HTMLInputElement>('chk-chat-challenges');
  private readonly chkShowOverlay = mustGetElement<HTMLInputElement>('chk-show-overlay');
  private readonly chkSoundEnabled = mustGetElement<HTMLInputElement>('chk-sound-enabled');
  private readonly simAttackGrid = mustGetElement<HTMLDivElement>('sim-attack-grid');
  private readonly simDefenseGrid = mustGetElement<HTMLDivElement>('sim-defense-grid');
  private readonly btnSimFlagChat = mustGetElement<HTMLButtonElement>('btn-sim-flag-chat');
  private readonly btnResetRound = mustGetElement<HTMLButtonElement>('btn-reset-round');
  private readonly btnResetHof = mustGetElement<HTMLButtonElement>('btn-reset-hof');
  private readonly btnSyncRules = mustGetElement<HTMLButtonElement>('btn-sync-rules');
  private readonly btnCopyObs = mustGetElement<HTMLButtonElement>('btn-copy-obs');

  // Overlay de suscripción / conexión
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
    this.unauthorizedIcon.textContent = '👑';
    this.unauthorizedTitle.textContent = 'Verificando suscripción...';
    this.unauthorizedMessage.textContent =
      'Conectando con TikSync Live para sincronizar tus regalos y verificar el acceso a Rey de la Colina VS.';
    this.unauthorizedFeedback.textContent = '';
    this.btnRecheckSubscription.disabled = true;
    this.btnRecheckSubscription.textContent = '⏳ Verificando...';
    this.cornerControls.classList.add('hidden');
  }

  public setSubscriptionAuthorized(connectedLabel: string): void {
    this.isAuthorized = true;
    this.recheckInFlight = false;
    this.workspaceShell.classList.remove('subscription-locked');
    this.unauthorizedOverlay.classList.add('hidden');
    this.btnRecheckSubscription.disabled = false;
    this.btnRecheckSubscription.textContent = '🔄 Reintentar';
    this.panelConnSummary.textContent = connectedLabel;
    this.cornerControls.classList.toggle('hidden', this.prefs.hideCornerControls);
  }

  public setSubscriptionBlocked(message: string, title = 'Acceso Restringido'): void {
    this.isAuthorized = false;
    this.recheckInFlight = false;
    this.hideWinCountdownUi();
    this.workspaceShell.classList.add('subscription-locked');
    this.panelBackdrop.classList.add('hidden');
    this.cornerControls.classList.add('hidden');
    this.unauthorizedOverlay.classList.remove('hidden');
    this.unauthorizedIcon.textContent = '🔒';
    this.unauthorizedTitle.textContent = title;
    this.unauthorizedMessage.textContent =
      message ||
      'Activa un plan que incluya Rey de la Colina VS en apptiksync.com para habilitar el juego en vivo.';
    this.btnRecheckSubscription.disabled = false;
    this.btnRecheckSubscription.textContent = '🔄 Reintentar';
  }

  public setConnectionError(message: string, title = 'Error de conexión'): void {
    this.isAuthorized = false;
    this.recheckInFlight = false;
    this.hideWinCountdownUi();
    this.workspaceShell.classList.add('subscription-locked');
    this.panelBackdrop.classList.add('hidden');
    this.cornerControls.classList.add('hidden');
    this.unauthorizedOverlay.classList.remove('hidden');
    this.unauthorizedIcon.textContent = '⚠️';
    this.unauthorizedTitle.textContent = title;
    this.unauthorizedMessage.textContent =
      message ||
      'No se pudo verificar el acceso con TikSync Live. Comprueba tu conexión o vuelve a abrir el juego desde tu panel.';
    this.btnRecheckSubscription.disabled = false;
    this.btnRecheckSubscription.textContent = '🔄 Reintentar';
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

  public updateHud(snapshot: KingHillHudSnapshot): void {
    const goal = Math.max(1, snapshot.secondsToWin);
    this.hudWinsPill.textContent = `🏆 WINS: ${snapshot.totalWinsAwarded}`;

    if (snapshot.king) {
      const k = snapshot.king;
      const pct = Math.max(0, Math.min(100, (k.reignSeconds / goal) * 100));
      const flagPrefix = k.country && this.prefs.flagCommentsEnabled ? `${k.country.flag} ` : '👑 ';
      this.hudKingStatus.textContent = `${flagPrefix}@${k.username}`;

      const clockPrefix = k.isFrozen ? '❄️' : k.isDoubleTime ? '⚡2X' : '⏱️';
      this.hudTimerText.textContent = `${clockPrefix} ${k.reignSeconds.toFixed(1)}s / ${goal}s`;
      this.hudTimerPill.classList.toggle('frozen', k.isFrozen);
      this.hudTimerPill.classList.toggle('double-time', k.isDoubleTime && !k.isFrozen);

      this.hudReignFill.style.width = `${pct.toFixed(1)}%`;
      this.hudReignFill.classList.toggle('frozen', k.isFrozen);
      this.hudReignFill.classList.toggle('double-time', k.isDoubleTime && !k.isFrozen);

      const remaining = Math.max(0, goal - k.reignSeconds);
      this.hudProgressLabel.textContent = k.isFrozen
        ? '❄️ CRONÓMETRO CONGELADO'
        : `${Math.floor(pct)}% · FALTAN ${remaining.toFixed(1)}s PARA +1 WIN`;
    } else {
      this.hudKingStatus.textContent = '👑 Trono Vacío — ¡Reta al podio!';
      this.hudTimerText.textContent = `⏱️ 0.0s / ${goal}s`;
      this.hudTimerPill.classList.remove('frozen', 'double-time');
      this.hudReignFill.style.width = '0%';
      this.hudReignFill.classList.remove('frozen', 'double-time');
      this.hudProgressLabel.textContent = `META: ${goal} SEGUNDOS PARA +1 WIN`;
    }

    // Temporizador Central de Win (oculto mientras el Rey no complete la meta)
    if (!snapshot.isCountdownActive || !snapshot.king) {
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

    this.renderHallOfFame(snapshot.hallOfFame);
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
    this.centerAlertSubtitle.textContent = `${handle} atacó el trono · ¡Defiende la colina!`;
    void this.centerAlert.offsetWidth;
    this.centerAlertTimeout = window.setTimeout(() => {
      this.centerAlert.classList.add('hidden');
      this.centerAlertTimeout = null;
    }, 2100);
  }

  private renderHallOfFame(entries: HallOfFameEntry[]): void {
    this.hofList.innerHTML = '';
    if (entries.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'hof-empty';
      empty.textContent = '¡Reina la meta completa para entrar al Salón de la Fama!';
      this.hofList.appendChild(empty);
      return;
    }

    entries.slice(0, 3).forEach((entry, idx) => {
      const chip = document.createElement('div');
      chip.className = `hof-chip rank-${idx + 1}`;

      const medal = document.createElement('span');
      medal.textContent = MEDALS[idx] ?? '🏆';
      chip.appendChild(medal);

      if (entry.avatarUrl) {
        const img = document.createElement('img');
        img.className = 'hof-chip-avatar';
        img.src = entry.avatarUrl;
        img.alt = entry.username;
        img.loading = 'lazy';
        img.onerror = () => img.remove();
        chip.appendChild(img);
      }

      const name = document.createElement('span');
      name.className = 'hof-chip-user';
      name.textContent =
        entry.country && this.prefs.flagCommentsEnabled
          ? `${entry.country.flag} @${entry.username}`
          : `@${entry.username}`;
      chip.appendChild(name);

      const wins = document.createElement('span');
      wins.className = 'hof-chip-wins';
      wins.textContent = `${entry.wins}W`;
      chip.appendChild(wins);

      this.hofList.appendChild(chip);
    });
  }

  private renderActiveEffects(effects: KingHillHudSnapshot['activeEffects']): void {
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
      textSpan.textContent = eff.chargesLabel
        ? `${eff.emoji} ${eff.label} ${eff.chargesLabel}`
        : `${eff.emoji} ${eff.label} ${Math.ceil(eff.remainingSec)}s`;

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
   * Regla estricta: imagen grande del regalo de TikTok (56px-64px), SIN texto del nombre
   * del regalo, y nombre de la acción en GRANDE y NEGRITA.
   */
  public applySyncedConfig(config: WebGameConfigPayload): void {
    const leftTitle = config.sabotageColumnTitle?.trim() || 'ATAQUES Y CAOS';
    const rightTitle = config.helpColumnTitle?.trim() || 'DEFENSA DEL REY';
    this.overlayLeftTitle.textContent = leftTitle;
    this.overlayRightTitle.textContent = rightTitle;
    this.giftsLeft.setAttribute('aria-label', leftTitle);
    this.giftsRight.setAttribute('aria-label', rightTitle);

    const attackRules: WebGameRuleItem[] = [];
    const defenseRules: WebGameRuleItem[] = [];

    for (const rule of config.rules) {
      const resolved = resolveKingHillActionKey(rule.actionKey);
      const cat = rule.category.toLowerCase();
      const isAttack = resolved
        ? KING_HILL_ACTIONS_META[resolved].category === 'attack'
        : cat.includes('sabot') || cat.includes('ataq') || cat.includes('caos') || rule.actionType === 'SABOTAGE';

      if (isAttack) attackRules.push(rule);
      else defenseRules.push(rule);
    }

    if (attackRules.length === 0 && defenseRules.length === 0) {
      this.renderFallbackGiftColumns();
      return;
    }

    this.renderRuleColumn(this.overlayLeftList, attackRules, 'attack');
    this.renderRuleColumn(this.overlayRightList, defenseRules, 'defense');
    this.giftAutoScroller.resetPositions();
  }

  private renderRuleColumn(
    container: HTMLDivElement,
    rules: WebGameRuleItem[],
    kind: 'attack' | 'defense',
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
      const resolved = resolveKingHillActionKey(rule.actionKey);
      const meta = resolved ? KING_HILL_ACTIONS_META[resolved] : null;
      const fallbackEmoji = meta?.emoji ?? (kind === 'attack' ? '🥊' : '🛡️');

      const card = document.createElement('div');
      card.className = `gift-rule-card ${kind}`;

      // Imagen grande del regalo (56px-64px) SIN texto del nombre del regalo
      const iconWrap = document.createElement('div');
      iconWrap.className = 'gift-icon-wrap';

      if (rule.giftImageUrl) {
        const img = document.createElement('img');
        img.src = rule.giftImageUrl;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.onerror = () => {
          img.remove();
          const fb = document.createElement('span');
          fb.className = 'gift-icon-fallback';
          fb.textContent = fallbackEmoji;
          iconWrap.prepend(fb);
        };
        iconWrap.appendChild(img);
      } else {
        const fb = document.createElement('span');
        fb.className = 'gift-icon-fallback';
        fb.textContent = fallbackEmoji;
        iconWrap.appendChild(fb);
      }

      if (rule.eventType === 'GIFT' && typeof rule.giftCoinValue === 'number' && rule.giftCoinValue > 0) {
        const coins = document.createElement('span');
        coins.className = 'gift-coin-pill';
        coins.textContent = `🪙 ${rule.giftCoinValue}`;
        iconWrap.appendChild(coins);
      } else if (rule.eventType === 'LIKE_THRESHOLD' && rule.threshold) {
        const trig = document.createElement('span');
        trig.className = 'gift-trigger-pill';
        trig.textContent = `❤️ ${rule.threshold}`;
        iconWrap.appendChild(trig);
      } else if (rule.eventType === 'FOLLOW') {
        const trig = document.createElement('span');
        trig.className = 'gift-trigger-pill';
        trig.textContent = '➕ FOLLOW';
        iconWrap.appendChild(trig);
      } else if (rule.eventType === 'SHARE') {
        const trig = document.createElement('span');
        trig.className = 'gift-trigger-pill';
        trig.textContent = '🔁 SHARE';
        iconWrap.appendChild(trig);
      } else if (rule.eventType === 'CHAT_COMMAND' && rule.chatKeyword) {
        const trig = document.createElement('span');
        trig.className = 'gift-trigger-pill';
        trig.textContent = rule.chatKeyword;
        iconWrap.appendChild(trig);
      }

      const info = document.createElement('div');
      info.className = 'gift-rule-info';

      const badge = document.createElement('span');
      badge.className = `gift-action-badge ${kind}`;
      badge.textContent = meta?.badgeText ?? (kind === 'attack' ? 'ATAQUE' : 'DEFENSA');
      info.appendChild(badge);

      // Nombre de la acción en grande y negrita (NUNCA el nombre del regalo)
      const effectEl = document.createElement('div');
      effectEl.className = 'gift-rule-effect';
      effectEl.textContent = meta?.shortLabel ?? rule.actionDisplayName;
      info.appendChild(effectEl);

      card.appendChild(iconWrap);
      card.appendChild(info);
      container.appendChild(card);
    }
  }

  private renderFallbackGiftColumns(): void {
    const attackActions = ALL_KING_HILL_ACTIONS.filter(
      (k) => KING_HILL_ACTIONS_META[k].category === 'attack',
    );
    const defenseActions = ALL_KING_HILL_ACTIONS.filter(
      (k) => KING_HILL_ACTIONS_META[k].category === 'defense',
    );

    const makeDemoRule = (key: KingHillActionKey, idx: number): WebGameRuleItem => {
      const meta = KING_HILL_ACTIONS_META[key];
      return {
        id: `demo-${key}-${idx}`,
        eventType: 'GIFT',
        actionKey: key,
        actionDisplayName: meta.label,
        actionShortDetail: meta.shortLabel,
        actionType: meta.category === 'attack' ? 'SABOTAGE' : 'HELP',
        category: meta.category === 'attack' ? 'Sabotaje' : 'Ayuda',
        tiktokGiftId: null,
        tiktokGiftName: null,
        giftCoinValue: null,
        giftImageUrl: null,
        threshold: null,
        chatKeyword: null,
        params: {},
      };
    };

    this.renderRuleColumn(
      this.overlayLeftList,
      attackActions.map((k, i) => makeDemoRule(k, i)),
      'attack',
    );
    this.renderRuleColumn(
      this.overlayRightList,
      defenseActions.map((k, i) => makeDemoRule(k, i)),
      'defense',
    );
  }

  public pushActionAlert(alert: ActionAlertPayload): void {
    const card = document.createElement('div');
    card.className = `action-alert-card ${alert.category}`;

    if (alert.giftImageUrl || alert.avatarUrl) {
      const img = document.createElement('img');
      img.className = 'alert-avatar';
      img.src = alert.giftImageUrl || alert.avatarUrl || '';
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => {
        img.replaceWith(this.createAlertFallbackIcon(alert.emoji));
      };
      card.appendChild(img);
    } else {
      card.appendChild(this.createAlertFallbackIcon(alert.emoji));
    }

    const copy = document.createElement('div');
    copy.className = 'alert-copy';

    const topLine = document.createElement('div');
    topLine.className = 'alert-top-line';

    const badge = document.createElement('span');
    badge.className = `alert-badge ${alert.category}`;
    badge.textContent = alert.category === 'attack' ? 'ATAQUE' : 'DEFENSA';
    topLine.appendChild(badge);

    const user = document.createElement('span');
    user.className = 'alert-user';
    user.textContent = alert.flag ? `${alert.flag} @${alert.username}` : `@${alert.username}`;
    topLine.appendChild(user);

    const title = document.createElement('div');
    title.className = 'alert-title';
    title.textContent = `${alert.emoji} ${alert.title}`;

    const subtitle = document.createElement('div');
    subtitle.className = 'alert-subtitle';
    subtitle.textContent = alert.subtitle;

    copy.appendChild(topLine);
    copy.appendChild(title);
    copy.appendChild(subtitle);
    card.appendChild(copy);

    this.alertsStack.prepend(card);
    while (this.alertsStack.children.length > 3) {
      this.alertsStack.lastElementChild?.remove();
    }

    window.setTimeout(() => {
      card.classList.add('leaving');
      window.setTimeout(() => card.remove(), 280);
    }, 2800);
  }

  private createAlertFallbackIcon(emoji: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'alert-avatar alert-avatar-fallback';
    el.textContent = emoji;
    return el;
  }

  public pushFlagBubble(username: string, country: CountryBadge, comment: string): void {
    if (!this.prefs.flagCommentsEnabled) return;

    const bubble = document.createElement('div');
    const side = Math.random() < 0.5 ? 'side-left' : 'side-right';
    bubble.className = `chat-bubble ${side}`;
    bubble.style.bottom = `${Math.round(70 + Math.random() * 140)}px`;

    const flag = document.createElement('span');
    flag.className = 'chat-bubble-flag';
    flag.textContent = country.flag;
    bubble.appendChild(flag);

    const body = document.createElement('div');
    body.className = 'chat-bubble-body';

    const u = document.createElement('span');
    u.className = 'chat-bubble-user';
    u.textContent = `@${username} · ${country.name}`;
    body.appendChild(u);

    const m = document.createElement('span');
    m.className = 'chat-bubble-msg';
    m.textContent = comment.slice(0, 48);
    body.appendChild(m);

    bubble.appendChild(body);
    this.chatBubblesLayer.appendChild(bubble);

    while (this.chatBubblesLayer.children.length > 8) {
      this.chatBubblesLayer.firstElementChild?.remove();
    }

    window.setTimeout(() => {
      bubble.classList.add('fade-out');
      window.setTimeout(() => bubble.remove(), 380);
    }, 2900);
  }

  public showWinCelebration(payload: WinCelebrationPayload): void {
    const flagStr =
      payload.country && this.prefs.flagCommentsEnabled ? `${payload.country.flag} ` : '';
    this.showBanner(
      `👑 ¡${payload.secondsToWin}s COMPLETADOS!`,
      `${flagStr}@${payload.username} +1 WIN`,
      `Ahora suma ${payload.totalWinsForUser} WIN${payload.totalWinsForUser > 1 ? 'S' : ''} en el Salón de la Fama`,
      3600,
    );
  }

  public showBanner(badge: string, title: string, subtitle: string, durationMs = 2400): void {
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
    this.inputSecondsWin.value = String(this.prefs.secondsToWin);
    this.chkWinTimerEnabled.checked = this.prefs.winTimerEnabled;
    this.inputWinTimerSec.value = String(this.prefs.winTimerDurationSec);
    const timerDisabled = !this.prefs.winTimerEnabled;
    this.inputWinTimerSec.disabled = timerDisabled;
    this.btnWinTimerDec.disabled = timerDisabled;
    this.btnWinTimerInc.disabled = timerDisabled;
    for (const btn of this.winTimerPresetButtons) {
      const presetVal = Number.parseInt(btn.dataset.winTimerPreset ?? '', 10);
      btn.disabled = timerDisabled;
      btn.classList.toggle('active', !timerDisabled && presetVal === this.prefs.winTimerDurationSec);
    }

    this.chkFlagComments.checked = this.prefs.flagCommentsEnabled;
    this.chkChatChallenges.checked = this.prefs.chatCountryChallenges;
    this.chkShowOverlay.checked = this.prefs.showOverlay;
    this.chkSoundEnabled.checked = !this.prefs.muted;

    this.giftsLeft.classList.toggle('overlay-hidden', !this.prefs.showOverlay);
    this.giftsRight.classList.toggle('overlay-hidden', !this.prefs.showOverlay);
    this.overlayIcon.textContent = this.prefs.showOverlay ? '🎁' : '🙈';
    this.muteIcon.textContent = this.prefs.muted ? '🔇' : '🔊';
  }

  private buildSimulatorButtons(): void {
    this.simAttackGrid.innerHTML = '';
    this.simDefenseGrid.innerHTML = '';

    for (const key of ALL_KING_HILL_ACTIONS) {
      const meta = KING_HILL_ACTIONS_META[key];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sim-action-btn ${meta.category}`;
      btn.title = meta.description;
      btn.textContent = `${meta.emoji} ${meta.label}`;
      btn.addEventListener('click', () => this.callbacks.onSimulateAction(key));

      if (meta.category === 'attack') {
        this.simAttackGrid.appendChild(btn);
      } else {
        this.simDefenseGrid.appendChild(btn);
      }
    }
  }

  private emitPrefsChange(): void {
    this.syncInputsFromPrefs();
    this.callbacks.onPrefsChanged({ ...this.prefs });
  }

  private bindEvents(): void {
    this.btnOpenPanel.addEventListener('click', () => this.togglePanel());
    this.btnClosePanel.addEventListener('click', () => this.closePanel());
    this.panelBackdrop.addEventListener('click', (ev) => {
      if (ev.target === this.panelBackdrop) this.closePanel();
    });

    this.btnToggleOverlay.addEventListener('click', () => {
      this.prefs.showOverlay = !this.prefs.showOverlay;
      this.emitPrefsChange();
    });

    this.btnToggleMute.addEventListener('click', () => {
      this.callbacks.onToggleMute();
    });

    this.btnQuickReset.addEventListener('click', () => {
      this.callbacks.onResetRound();
    });

    // Segundos para ganar una Win
    const setSecondsToWin = (val: number): void => {
      this.prefs.secondsToWin = Math.max(10, Math.min(600, Math.round(val)));
      this.emitPrefsChange();
    };

    this.btnSecDec.addEventListener('click', () => setSecondsToWin(this.prefs.secondsToWin - 5));
    this.btnSecInc.addEventListener('click', () => setSecondsToWin(this.prefs.secondsToWin + 5));
    this.inputSecondsWin.addEventListener('change', () => {
      const parsed = Number.parseInt(this.inputSecondsWin.value, 10);
      if (Number.isFinite(parsed)) setSecondsToWin(parsed);
      else this.syncInputsFromPrefs();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-sec-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number.parseInt(btn.dataset.secPreset ?? '60', 10);
        if (Number.isFinite(val)) setSecondsToWin(val);
      });
    });

    // Temporizador de Suspenso (Win Countdown)
    const setWinTimerDuration = (val: number): void => {
      this.prefs.winTimerDurationSec = Math.max(
        MIN_WIN_TIMER_DURATION_SEC,
        Math.min(MAX_WIN_TIMER_DURATION_SEC, Math.round(val) || DEFAULT_WIN_TIMER_DURATION_SEC),
      );
      this.emitPrefsChange();
    };

    this.chkWinTimerEnabled.addEventListener('change', () => {
      this.prefs.winTimerEnabled = this.chkWinTimerEnabled.checked;
      this.emitPrefsChange();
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
        const val = Number.parseInt(btn.dataset.winTimerPreset ?? '', 10);
        if (Number.isFinite(val) && val > 0) setWinTimerDuration(val);
      });
    }

    // Toggles de banderas, overlays y sonido
    this.chkFlagComments.addEventListener('change', () => {
      this.prefs.flagCommentsEnabled = this.chkFlagComments.checked;
      this.emitPrefsChange();
    });

    this.chkChatChallenges.addEventListener('change', () => {
      this.prefs.chatCountryChallenges = this.chkChatChallenges.checked;
      this.emitPrefsChange();
    });

    this.chkShowOverlay.addEventListener('change', () => {
      this.prefs.showOverlay = this.chkShowOverlay.checked;
      this.emitPrefsChange();
    });

    this.chkSoundEnabled.addEventListener('change', () => {
      const shouldMute = !this.chkSoundEnabled.checked;
      if (shouldMute !== this.prefs.muted) {
        this.callbacks.onToggleMute();
      }
    });

    // Simulador y acciones del pie
    this.btnSimFlagChat.addEventListener('click', () => this.callbacks.onSimulateFlagChat());
    this.btnResetRound.addEventListener('click', () => this.callbacks.onResetRound());
    this.btnResetHof.addEventListener('click', () => this.callbacks.onResetHallOfFame());
    this.btnSyncRules.addEventListener('click', () => this.callbacks.onSyncRules());
    this.btnCopyObs.addEventListener('click', () => this.callbacks.onCopyObsUrl());

    // Botón Reintentar en overlay de verificación / error / suscripción
    this.btnRecheckSubscription.addEventListener('click', () => {
      if (this.recheckInFlight) return;
      this.recheckInFlight = true;
      this.btnRecheckSubscription.disabled = true;
      this.btnRecheckSubscription.textContent = '⏳ Verificando...';
      this.unauthorizedFeedback.textContent = 'Consultando acceso con TikSync Live...';

      void this.callbacks.onRecheckSubscription().finally(() => {
        this.recheckInFlight = false;
        if (!this.isAuthorized) {
          this.btnRecheckSubscription.disabled = false;
          this.btnRecheckSubscription.textContent = '🔄 Reintentar';
        }
      });
    });
  }
}
