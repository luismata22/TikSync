import { AvatarCache } from './AvatarCache';
import type { SoundEngine } from './SoundEngine';
import {
  BOARD_PRESETS,
  PLINKO_ACTIONS_META,
  type ActiveEffectView,
  type BoardSizePreset,
  type GoalReachedPayload,
  type LeaderboardEntry,
  type PlinkoActionKey,
  type PlinkoHudSnapshot,
  type SlotKind,
  type SlotSpec,
  type StreamerPreferences,
  type ViewerAttribution,
} from './types';

interface Peg {
  x: number;
  y: number;
  row: number;
  rowRatio: number;
  radius: number;
  glow: number;
  hitColor: string;
}

interface TrailPoint {
  x: number;
  y: number;
}

interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  username: string;
  avatarUrl: string | null;
  accentColor: string;
  isGold: boolean;
  isGiant: boolean;
  pointMultiplier: number;
  age: number;
  trail: TrailPoint[];
  lastPegId: number;
  stuckTime: number;
}

interface PendingBallSpawn {
  delaySec: number;
  viewer: ViewerAttribution;
  isGold: boolean;
  isGiant: boolean;
  pointMultiplier: number;
  xBias?: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  isConfetti: boolean;
  rotation: number;
  rotSpeed: number;
}

interface RingWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  lineWidth: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  subText: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

interface ReverseGravityWave {
  y: number;
  speed: number;
  alpha: number;
}

interface SlotLayoutRect {
  slot: SlotSpec;
  x: number;
  width: number;
  centerX: number;
}

export interface PlinkoEngineCallbacks {
  onHudUpdate: (snapshot: PlinkoHudSnapshot) => void;
  onWinsChanged: (wins: number) => void;
  onGoalReached: (payload: GoalReachedPayload) => void;
  onWinInterrupted?: (username: string) => void;
}

const MAX_ACTIVE_BALLS = 95;
const MAX_PARTICLES = 320;

const SLOT_TEMPLATES: Readonly<
  Record<
    SlotKind,
    {
      label: string;
      subLabel: string;
      emoji: string;
      winsDelta: number;
      isPrize: boolean;
      color: string;
      glowColor: string;
    }
  >
> = {
  WIN_1: {
    label: '+1',
    subLabel: 'WIN',
    emoji: '💎',
    winsDelta: 1,
    isPrize: true,
    color: '#06b6d4',
    glowColor: 'rgba(34, 211, 238, 0.7)',
  },
  WIN_3: {
    label: '+3',
    subLabel: 'WINS',
    emoji: '🔥',
    winsDelta: 3,
    isPrize: true,
    color: '#10b981',
    glowColor: 'rgba(52, 211, 153, 0.75)',
  },
  MULT_X2: {
    label: 'x2',
    subLabel: 'MULT',
    emoji: '⚡',
    winsDelta: 1,
    isPrize: true,
    color: '#8b5cf6',
    glowColor: 'rgba(167, 139, 250, 0.8)',
  },
  RESET_STREAK: {
    label: '-2',
    subLabel: 'RACHA 0',
    emoji: '💀',
    winsDelta: -2,
    isPrize: false,
    color: '#ec4899',
    glowColor: 'rgba(244, 114, 182, 0.78)',
  },
  BOMB_CHAOS: {
    label: '-2',
    subLabel: 'BOMBA',
    emoji: '💣',
    winsDelta: -2,
    isPrize: false,
    color: '#f43f5e',
    glowColor: 'rgba(244, 63, 94, 0.85)',
  },
  JACKPOT: {
    label: '+10',
    subLabel: 'JACKPOT',
    emoji: '👑',
    winsDelta: 10,
    isPrize: true,
    color: '#f59e0b',
    glowColor: 'rgba(250, 204, 21, 0.92)',
  },
};

function buildSlotKindsForCount(count: 7 | 8 | 9): SlotKind[] {
  if (count === 7) {
    return ['MULT_X2', 'BOMB_CHAOS', 'WIN_3', 'JACKPOT', 'WIN_1', 'RESET_STREAK', 'WIN_3'];
  }
  if (count === 8) {
    return [
      'WIN_3',
      'BOMB_CHAOS',
      'WIN_1',
      'JACKPOT',
      'MULT_X2',
      'WIN_1',
      'RESET_STREAK',
      'WIN_3',
    ];
  }
  return [
    'MULT_X2',
    'BOMB_CHAOS',
    'WIN_1',
    'WIN_3',
    'JACKPOT',
    'WIN_3',
    'WIN_1',
    'RESET_STREAK',
    'MULT_X2',
  ];
}

function createSlotSpec(kind: SlotKind, index: number): SlotSpec {
  const tpl = SLOT_TEMPLATES[kind];
  return {
    id: `slot-${index}-${kind}`,
    kind,
    baseKind: kind,
    label: tpl.label,
    subLabel: tpl.subLabel,
    emoji: tpl.emoji,
    winsDelta: tpl.winsDelta,
    isPrize: tpl.isPrize,
    color: tpl.color,
    glowColor: tpl.glowColor,
    widthWeight: 1,
    targetWidthWeight: 1,
    hitFlash: 0,
    shuffleAnimOffset: 0,
    isTempBomb: false,
  };
}

function applyKindToSlot(slot: SlotSpec, kind: SlotKind, isTempBomb: boolean): void {
  const tpl = SLOT_TEMPLATES[kind];
  slot.kind = kind;
  slot.label = tpl.label;
  slot.subLabel = tpl.subLabel;
  slot.emoji = tpl.emoji;
  slot.winsDelta = tpl.winsDelta;
  slot.isPrize = tpl.isPrize;
  slot.color = tpl.color;
  slot.glowColor = tpl.glowColor;
  slot.isTempBomb = isTempBomb;
}

export class PlinkoEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sound: SoundEngine;
  private readonly callbacks: PlinkoEngineCallbacks;
  private readonly avatars = new AvatarCache();

  private prefs: StreamerPreferences;
  private subscriptionLocked = true;

  // Dimensiones CSS del lienzo
  private viewWidth = 540;
  private viewHeight = 960;
  private dpr = 1;

  // Geometría del tablero Plinko
  private boardLeft = 36;
  private boardRight = 504;
  private boardTop = 210;
  private pegTop = 240;
  private pegBottom = 790;
  private slotTop = 816;
  private slotBottom = 908;
  private pegSpacing = 44;
  private baseBallRadius = 12;
  private topRailHalfWidth = 96;

  // Entidades del tablero
  private pegs: Peg[] = [];
  private slots: SlotSpec[] = [];
  private balls: Ball[] = [];
  private pendingSpawns: PendingBallSpawn[] = [];
  private particles: Particle[] = [];
  private rings: RingWave[] = [];
  private popups: FloatingPopup[] = [];
  private gravityWaves: ReverseGravityWave[] = [];

  // Estado de partida y efectos temporales
  private wins: number;
  private roundsWon = 0;
  private roundResetTimer = 0;
  private streak = 0;
  private bestStreak = 0;
  private goalReachedForCycle = false;

  // Temporizador de Suspenso (Win Countdown)
  private isCountdownActive = false;
  private winTimerRemainingSec = 0;
  private lastCountdownWholeSecond = -1;

  private boardX2Remaining = 0;
  private boardX2Total = 20;
  private slotMultRemaining = 0;
  private slotMultTotal = 12;
  private magnetRemaining = 0;
  private magnetTotal = 12;
  private bombSlotsRemaining = 0;
  private bombSlotsTotal = 20;
  private shrinkRemaining = 0;
  private shrinkTotal = 15;

  private shakeIntensity = 0;
  private elapsedTime = 0;
  private lastFrameMs = 0;
  private hudEmitAccum = 0;
  private rafId: number | null = null;
  private nextBallId = 1;

  // Top espectadores de la sesión
  private readonly leaderboard = new Map<string, LeaderboardEntry>();
  private readonly resizeObserver: ResizeObserver;

  constructor(
    canvas: HTMLCanvasElement,
    prefs: StreamerPreferences,
    sound: SoundEngine,
    callbacks: PlinkoEngineCallbacks,
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el contexto 2D de Canvas');
    }
    this.ctx = ctx;
    this.prefs = { ...prefs };
    this.sound = sound;
    this.callbacks = callbacks;
    this.wins = prefs.wins;

    this.rebuildSlots(prefs.boardSize);
    this.handleResize();

    this.resizeObserver = new ResizeObserver(() => {
      this.handleResize();
    });
    this.resizeObserver.observe(this.canvas.parentElement ?? this.canvas);
    window.addEventListener('resize', this.onWindowResize);
  }

  private readonly onWindowResize = (): void => {
    this.handleResize();
  };

  public start(): void {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    this.emitHudSnapshot();
    this.rafId = window.requestAnimationFrame(this.loop);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.onWindowResize);
  }

  public setSubscriptionLocked(locked: boolean): void {
    this.subscriptionLocked = locked;
    if (locked && this.isCountdownActive) {
      this.cancelWinCountdown();
      this.emitHudSnapshot();
    }
  }

  public applyPreferences(next: StreamerPreferences): void {
    const boardChanged = next.boardSize !== this.prefs.boardSize;
    const goalRaised = next.targetWins > this.prefs.targetWins && this.wins < next.targetWins;
    this.prefs = { ...next };

    if (goalRaised) {
      this.goalReachedForCycle = false;
    }

    if (boardChanged) {
      this.bombSlotsRemaining = 0;
      this.shrinkRemaining = 0;
      this.rebuildSlots(next.boardSize);
      this.rebuildGeometry();
    }

    if (this.isCountdownActive) {
      if (this.winTimerRemainingSec > next.winTimerDurationSec) {
        this.winTimerRemainingSec = next.winTimerDurationSec;
        this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
      }
      if (!next.winTimerEnabled) {
        this.cancelWinCountdown();
        this.completeRoundGoal();
        return;
      }
      if (this.wins < next.targetWins) {
        this.cancelWinCountdown();
      }
    }

    this.emitHudSnapshot();
  }

  public resetSession(): void {
    this.cancelWinCountdown();
    this.wins = 0;
    this.roundsWon = 0;
    this.roundResetTimer = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.goalReachedForCycle = false;
    this.balls = [];
    this.pendingSpawns = [];
    this.particles = [];
    this.rings = [];
    this.popups = [];
    this.gravityWaves = [];
    this.boardX2Remaining = 0;
    this.slotMultRemaining = 0;
    this.magnetRemaining = 0;
    this.bombSlotsRemaining = 0;
    this.shrinkRemaining = 0;
    this.leaderboard.clear();
    this.rebuildSlots(this.prefs.boardSize);
    this.callbacks.onWinsChanged(0);
    this.emitHudSnapshot();
  }

  public clearBalls(): void {
    this.balls = [];
    this.pendingSpawns = [];
    this.emitHudSnapshot();
  }

  /**
   * Ejecuta cualquiera de las 10 acciones oficiales de Plinko Caos VS.
   */
  public executeAction(
    actionKey: PlinkoActionKey,
    viewer: ViewerAttribution,
    params: Record<string, unknown> = {},
  ): void {
    if (this.subscriptionLocked) return;

    const wasCountdownActive = this.isCountdownActive;
    const isSabotage = PLINKO_ACTIONS_META[actionKey].category === 'sabotage';

    const cleanViewer: ViewerAttribution = {
      username: viewer.username.replace(/^@+/, '').trim() || 'espectador',
      displayName: viewer.displayName,
      avatarUrl: viewer.avatarUrl ?? null,
    };

    switch (actionKey) {
      case 'DROP_1_BALL': {
        this.queueBalls(cleanViewer, 1, false, false, 1);
        this.sound.playBallDrop(false);
        break;
      }
      case 'DROP_5_BALLS': {
        const count = this.readNumber(params['count'], 5, 2, 12);
        this.queueBalls(cleanViewer, count, false, false, 1);
        this.sound.playBallDrop(true);
        break;
      }
      case 'DROP_20_MEGA_RAIN': {
        const count = this.readNumber(params['count'], 20, 8, 35);
        this.queueBalls(cleanViewer, count, true, false, 1);
        this.sound.playJackpot();
        this.spawnBurst(this.viewWidth * 0.5, this.boardTop, '#facc15', 34, true);
        this.shakeIntensity = Math.max(this.shakeIntensity, 7);
        break;
      }
      case 'GIANT_GOLD_BALL': {
        const mult = this.readNumber(params['multiplier'], 5, 2, 10);
        this.queueBalls(cleanViewer, 1, true, true, mult);
        this.sound.playGiantBallSpawn();
        this.rings.push({
          x: this.viewWidth * 0.5,
          y: this.boardTop + 10,
          radius: 14,
          maxRadius: 110,
          color: '#facc15',
          alpha: 0.95,
          lineWidth: 4,
        });
        this.shakeIntensity = Math.max(this.shakeIntensity, 6);
        break;
      }
      case 'ACTIVATE_X2_BOARD': {
        const dur = this.readNumber(params['duration'], 20, 5, 60);
        this.boardX2Remaining = Math.min(60, this.boardX2Remaining + dur);
        this.boardX2Total = Math.max(dur, this.boardX2Remaining);
        this.sound.playMultiplierPowerup();
        this.spawnBurst(this.viewWidth * 0.5, this.slotTop, '#34d399', 26, false);
        this.addPopup(
          this.viewWidth * 0.5,
          this.slotTop - 24,
          '⚡ TABLERO x2 ⚡',
          `${Math.ceil(this.boardX2Remaining)}s ACTIVADO`,
          '#34d399',
          1.2,
        );
        break;
      }
      case 'MAGNET_JACKPOT': {
        const dur = this.readNumber(params['duration'], 12, 4, 40);
        this.magnetRemaining = Math.min(40, this.magnetRemaining + dur);
        this.magnetTotal = Math.max(dur, this.magnetRemaining);
        this.sound.playMagnetActivate();
        const jpRect = this.findJackpotRect();
        if (jpRect) {
          this.rings.push({
            x: jpRect.centerX,
            y: this.slotTop + 18,
            radius: 16,
            maxRadius: 140,
            color: '#a855f7',
            alpha: 0.9,
            lineWidth: 4,
          });
          this.addPopup(
            jpRect.centerX,
            this.slotTop - 26,
            '🧲 IMÁN JACKPOT',
            `${Math.ceil(this.magnetRemaining)}s`,
            '#c084fc',
            1.15,
          );
        }
        break;
      }
      case 'SHUFFLE_SLOTS': {
        this.triggerShuffleSlots();
        break;
      }
      case 'ADD_BOMB_SLOTS': {
        const count = this.readNumber(params['count'], 3, 1, 5);
        const dur = this.readNumber(params['duration'], 20, 5, 45);
        this.triggerAddBombSlots(count, dur);
        break;
      }
      case 'REVERSE_GRAVITY_PULSE': {
        const impulse = this.readNumber(params['impulse'], 920, 500, 1400);
        this.triggerReverseGravityPulse(impulse);
        break;
      }
      case 'SHRINK_JACKPOT': {
        const dur = this.readNumber(params['duration'], 15, 5, 40);
        this.shrinkRemaining = Math.min(40, this.shrinkRemaining + dur);
        this.shrinkTotal = Math.max(dur, this.shrinkRemaining);
        this.updateSlotWidthTargets();
        this.sound.playShrinkSabotage();
        this.shakeIntensity = Math.max(this.shakeIntensity, 6);
        this.addPopup(
          this.viewWidth * 0.5,
          this.slotTop - 24,
          '🔻 JACKPOT ENCOGIDO',
          `CASTIGOS GIGANTES (${Math.ceil(this.shrinkRemaining)}s)`,
          '#fb7185',
          1.12,
        );
        break;
      }
    }

    if (wasCountdownActive && isSabotage) {
      this.interruptWinCountdown(cleanViewer.username);
    }

    this.emitHudSnapshot();
  }

  /**
   * Lanza 1 bola estándar directamente desde un comentario del chat si autoChatBalls está activo.
   */
  public spawnChatBall(viewer: ViewerAttribution): void {
    if (this.subscriptionLocked || !this.prefs.autoChatBalls) return;
    if (this.balls.length + this.pendingSpawns.length >= MAX_ACTIVE_BALLS) return;
    this.queueBalls(viewer, 1, false, false, 1);
    this.sound.playBallDrop(false);
  }

  private queueBalls(
    viewer: ViewerAttribution,
    count: number,
    isGold: boolean,
    isGiant: boolean,
    pointMultiplier: number,
  ): void {
    const spacingSec = count >= 15 ? 0.042 : count >= 4 ? 0.095 : 0;
    for (let i = 0; i < count; i++) {
      const spreadBias =
        count >= 15
          ? (i / Math.max(1, count - 1) - 0.5) * 1.65 + (Math.random() - 0.5) * 0.25
          : (Math.random() - 0.5) * 1.1;
      this.pendingSpawns.push({
        delaySec: i * spacingSec,
        viewer,
        isGold,
        isGiant,
        pointMultiplier,
        xBias: spreadBias,
      });
    }
  }

  private spawnBallNow(item: PendingBallSpawn): void {
    if (this.balls.length >= MAX_ACTIVE_BALLS) {
      // Evita exceder el límite de rendimiento eliminando la más vieja solo si hace falta
      this.balls.shift();
    }

    const centerX = this.viewWidth * 0.5;
    const dropSpread = Math.min(this.topRailHalfWidth * 0.72, this.pegSpacing * 1.25);
    const xOffset = (item.xBias ?? (Math.random() - 0.5) * 1.2) * dropSpread;
    const spawnX = Math.max(
      centerX - dropSpread,
      Math.min(centerX + dropSpread, centerX + xOffset),
    );
    const spawnY = this.boardTop + (Math.random() - 0.5) * 8;

    const radius = item.isGiant ? this.baseBallRadius * 1.44 : this.baseBallRadius;
    const username = item.viewer.username.replace(/^@+/, '').trim() || 'espectador';
    const accentColor = item.isGold ? '#facc15' : this.avatars.getAccentColor(username);

    // Pre-cargar avatar si existe
    if (item.viewer.avatarUrl) {
      this.avatars.getImage(item.viewer.avatarUrl);
    }

    // Registrar participación del espectador
    const existing = this.leaderboard.get(username.toLowerCase());
    if (existing) {
      existing.ballsDropped += 1;
      if (item.viewer.avatarUrl && !existing.avatarUrl) {
        existing.avatarUrl = item.viewer.avatarUrl;
      }
    } else {
      this.leaderboard.set(username.toLowerCase(), {
        username,
        avatarUrl: item.viewer.avatarUrl ?? null,
        winsContributed: 0,
        ballsDropped: 1,
      });
    }

    this.balls.push({
      id: this.nextBallId++,
      x: spawnX,
      y: spawnY,
      vx: (Math.random() - 0.5) * 52,
      vy: item.isGiant ? 75 : 40 + Math.random() * 25,
      radius,
      username,
      avatarUrl: item.viewer.avatarUrl ?? null,
      accentColor,
      isGold: item.isGold,
      isGiant: item.isGiant,
      pointMultiplier: item.pointMultiplier,
      age: 0,
      trail: [],
      lastPegId: -1,
      stuckTime: 0,
    });
  }

  private triggerShuffleSlots(): void {
    const n = this.slots.length;
    if (n <= 1) return;

    const prevIndices = new Map<SlotSpec, number>();
    this.slots.forEach((s, i) => prevIndices.set(s, i));

    // Fisher-Yates garantizando al menos un cambio visible
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = this.slots[i];
      const swap = this.slots[j];
      if (tmp && swap) {
        this.slots[i] = swap;
        this.slots[j] = tmp;
      }
    }

    const avgSlotW = (this.boardRight - this.boardLeft) / n;
    this.slots.forEach((slot, newIdx) => {
      const oldIdx = prevIndices.get(slot) ?? newIdx;
      slot.shuffleAnimOffset = (oldIdx - newIdx) * avgSlotW;
      slot.hitFlash = 0.85;
    });

    this.sound.playShuffle();
    this.shakeIntensity = Math.max(this.shakeIntensity, 5);
    this.spawnBurst(this.viewWidth * 0.5, this.slotTop + 20, '#f472b6', 24, false);
    this.addPopup(
      this.viewWidth * 0.5,
      this.slotTop - 24,
      '🔀 ¡CASILLAS MEZCLADAS!',
      '¡CUIDADO CON LAS BOMBAS!',
      '#f472b6',
      1.12,
    );
  }

  private triggerAddBombSlots(count: number, durationSec: number): void {
    const candidates = this.slots.filter((s) => s.kind !== 'BOMB_CHAOS' && !s.isTempBomb);
    // Priorizar casillas que no sean Jackpot primero si hay suficientes, para mantener emoción
    const nonJackpot = candidates.filter((s) => s.kind !== 'JACKPOT');
    const pool = [...nonJackpot].sort(() => Math.random() - 0.5);
    if (pool.length < count) {
      const jackpots = candidates.filter((s) => s.kind === 'JACKPOT');
      pool.push(...jackpots);
    }

    const chosen = pool.slice(0, count);
    const rects = this.computeSlotRects();
    for (const slot of chosen) {
      applyKindToSlot(slot, 'BOMB_CHAOS', true);
      slot.hitFlash = 1;
      const rect = rects.find((r) => r.slot === slot);
      if (rect) {
        this.spawnBurst(rect.centerX, this.slotTop + 24, '#f43f5e', 14, false);
      }
    }

    this.bombSlotsRemaining = Math.min(45, Math.max(this.bombSlotsRemaining, durationSec));
    this.bombSlotsTotal = Math.max(durationSec, this.bombSlotsRemaining);
    this.updateSlotWidthTargets();
    this.sound.playBombPenalty();
    this.shakeIntensity = Math.max(this.shakeIntensity, 8);
    this.addPopup(
      this.viewWidth * 0.5,
      this.slotTop - 24,
      `💣 +${chosen.length || count} BOMBAS CAOS`,
      `-2 WINS (${Math.ceil(this.bombSlotsRemaining)}s)`,
      '#f43f5e',
      1.15,
    );
  }

  private restoreBombSlots(): void {
    for (const slot of this.slots) {
      if (slot.isTempBomb) {
        applyKindToSlot(slot, slot.baseKind, false);
        slot.hitFlash = 0.65;
      }
    }
    this.updateSlotWidthTargets();
  }

  private triggerReverseGravityPulse(impulseBase: number): void {
    const scale = this.viewHeight / 960;
    const upwardImpulse = impulseBase * Math.max(0.75, scale);

    this.gravityWaves.push({
      y: this.slotTop + 10,
      speed: 1150 * Math.max(0.8, scale),
      alpha: 1,
    });

    for (const ball of this.balls) {
      ball.vy = -upwardImpulse * (ball.isGiant ? 0.86 : 1.0 + Math.random() * 0.14);
      ball.vx += (Math.random() - 0.5) * 180;
      ball.stuckTime = 0;
      this.spawnBurst(ball.x, ball.y, '#ec4899', 6, false);
    }

    this.sound.playReverseGravity();
    this.shakeIntensity = Math.max(this.shakeIntensity, 9);
    this.addPopup(
      this.viewWidth * 0.5,
      this.pegTop + (this.pegBottom - this.pegTop) * 0.5,
      '🌀 ¡GRAVEDAD INVERSA!',
      this.balls.length > 0 ? `${this.balls.length} BOLAS A LA CIMA` : '¡ONDA DE REBOTE!',
      '#f472b6',
      1.18,
    );
  }

  private updateSlotWidthTargets(): void {
    const shrinkActive = this.shrinkRemaining > 0;
    for (const slot of this.slots) {
      if (!shrinkActive) {
        slot.targetWidthWeight = 1;
      } else if (slot.kind === 'JACKPOT') {
        slot.targetWidthWeight = 0.44;
      } else if (slot.isPrize) {
        slot.targetWidthWeight = 0.64;
      } else {
        slot.targetWidthWeight = 1.92;
      }
    }
  }

  private rebuildSlots(boardSize: BoardSizePreset): void {
    const preset = BOARD_PRESETS[boardSize];
    const kinds = buildSlotKindsForCount(preset.slotCount);
    this.slots = kinds.map((kind, idx) => createSlotSpec(kind, idx));
    this.updateSlotWidthTargets();
  }

  private handleResize(): void {
    const parent = this.canvas.parentElement;
    const width = Math.max(320, parent ? parent.clientWidth : window.innerWidth);
    const height = Math.max(480, parent ? parent.clientHeight : window.innerHeight);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.viewWidth = width;
    this.viewHeight = height;

    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;

    this.rebuildGeometry();
  }

  private rebuildGeometry(): void {
    const preset = BOARD_PRESETS[this.prefs.boardSize];
    const rows = preset.rows;

    // Margen superior reservado para el HUD (Wins, Racha, Top 3, Efectos)
    const hudReserve = Math.max(156, Math.min(208, this.viewHeight * 0.215));
    const bottomReserve = Math.max(22, this.viewHeight * 0.032);
    const sidePad = Math.max(16, this.viewWidth * 0.038);

    this.boardLeft = sidePad;
    this.boardRight = this.viewWidth - sidePad;
    this.boardTop = hudReserve;
    this.slotBottom = this.viewHeight - bottomReserve;
    const slotHeight = Math.max(66, Math.min(92, this.viewHeight * 0.095));
    this.slotTop = this.slotBottom - slotHeight;

    this.pegTop = this.boardTop + 34;
    this.pegBottom = this.slotTop - 26;

    const boardWidth = this.boardRight - this.boardLeft;
    const bottomCols = rows + 2; // Fila 0 tiene 3 clavijas, fila (rows - 1) tiene rows + 2
    const availPegHeight = Math.max(180, this.pegBottom - this.pegTop);

    const horizontalSpacing = (boardWidth - 28) / Math.max(1, bottomCols - 1);
    const verticalSpacing = availPegHeight / Math.max(1, rows - 1);
    this.pegSpacing = Math.min(horizontalSpacing, verticalSpacing * 1.15);

    const pegRadius = Math.max(3.6, Math.min(6.4, this.pegSpacing * 0.112));
    this.baseBallRadius = Math.max(9.5, Math.min(15.5, this.pegSpacing * 0.245));

    const centerX = this.viewWidth * 0.5;
    this.topRailHalfWidth = ((3 - 1) * horizontalSpacing) * 0.5 + horizontalSpacing * 0.92;

    this.pegs = [];
    for (let r = 0; r < rows; r++) {
      const cols = r + 3;
      const rowWidth = (cols - 1) * horizontalSpacing;
      const startX = centerX - rowWidth * 0.5;
      const y = this.pegTop + r * verticalSpacing;
      const rowRatio = rows > 1 ? r / (rows - 1) : 0;

      for (let c = 0; c < cols; c++) {
        this.pegs.push({
          x: startX + c * horizontalSpacing,
          y,
          row: r,
          rowRatio,
          radius: pegRadius,
          glow: 0,
          hitColor: '#22d3ee',
        });
      }
    }
  }

  private computeSlotRects(): SlotLayoutRect[] {
    const totalWeight = this.slots.reduce((acc, s) => acc + Math.max(0.25, s.widthWeight), 0);
    const totalW = this.boardRight - this.boardLeft;
    let cursorX = this.boardLeft;
    const rects: SlotLayoutRect[] = [];

    for (const slot of this.slots) {
      const w = (Math.max(0.25, slot.widthWeight) / Math.max(0.01, totalWeight)) * totalW;
      rects.push({
        slot,
        x: cursorX,
        width: w,
        centerX: cursorX + w * 0.5,
      });
      cursorX += w;
    }
    return rects;
  }

  private findJackpotRect(): SlotLayoutRect | null {
    const rects = this.computeSlotRects();
    return rects.find((r) => r.slot.kind === 'JACKPOT') ?? rects[Math.floor(rects.length / 2)] ?? null;
  }

  private getCurrentMultiplier(): number {
    let mult = 1;
    if (this.boardX2Remaining > 0) mult *= 2;
    if (this.slotMultRemaining > 0) mult *= 2;
    return mult;
  }

  private readonly loop = (nowMs: number): void => {
    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;
    const dt = Math.min(0.033, Math.max(0.001, rawDt));

    this.update(dt);
    this.render();

    this.rafId = window.requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    this.elapsedTime += dt;

    // Decaimiento de screen shake
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 26);
    }

    // Temporizadores de efectos activos
    if (this.boardX2Remaining > 0) {
      this.boardX2Remaining = Math.max(0, this.boardX2Remaining - dt);
    }
    if (this.slotMultRemaining > 0) {
      this.slotMultRemaining = Math.max(0, this.slotMultRemaining - dt);
    }
    if (this.magnetRemaining > 0) {
      this.magnetRemaining = Math.max(0, this.magnetRemaining - dt);
    }
    if (this.bombSlotsRemaining > 0) {
      this.bombSlotsRemaining = Math.max(0, this.bombSlotsRemaining - dt);
      if (this.bombSlotsRemaining === 0) {
        this.restoreBombSlots();
      }
    }
    if (this.shrinkRemaining > 0) {
      this.shrinkRemaining = Math.max(0, this.shrinkRemaining - dt);
      if (this.shrinkRemaining === 0) {
        this.updateSlotWidthTargets();
      }
    }

    // Temporizador de reinicio de ronda tras celebrar o cuenta regresiva de Win
    if (this.roundResetTimer > 0) {
      this.roundResetTimer -= dt;
      if (this.roundResetTimer <= 0) {
        this.wins = 0;
        this.streak = 0;
        this.goalReachedForCycle = false;
        this.callbacks.onWinsChanged(0);
        this.emitHudSnapshot();
      }
    } else if (this.isCountdownActive) {
      if (this.wins < this.prefs.targetWins) {
        this.cancelWinCountdown();
        this.emitHudSnapshot();
      } else {
        this.winTimerRemainingSec = Math.max(0, this.winTimerRemainingSec - dt);
        const wholeSec = Math.ceil(this.winTimerRemainingSec);
        if (wholeSec > 0 && wholeSec !== this.lastCountdownWholeSecond) {
          this.lastCountdownWholeSecond = wholeSec;
          this.sound.playCountdownTick(wholeSec <= 5);
        }
        if (this.winTimerRemainingSec <= 0) {
          this.completeRoundGoal();
        }
      }
    }

    // Cola escalonada de lanzamiento de bolas (ráfagas / lluvia dorada)
    if (this.pendingSpawns.length > 0) {
      for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
        const item = this.pendingSpawns[i];
        if (!item) continue;
        item.delaySec -= dt;
        if (item.delaySec <= 0) {
          this.pendingSpawns.splice(i, 1);
          this.spawnBallNow(item);
        }
      }
    }

    // Interpolar anchos y animaciones de ranuras
    for (const slot of this.slots) {
      slot.widthWeight += (slot.targetWidthWeight - slot.widthWeight) * Math.min(1, dt * 6.5);
      if (slot.hitFlash > 0) slot.hitFlash = Math.max(0, slot.hitFlash - dt * 2.8);
      if (Math.abs(slot.shuffleAnimOffset) > 0.5) {
        slot.shuffleAnimOffset *= Math.pow(0.001, dt);
      } else {
        slot.shuffleAnimOffset = 0;
      }
    }

    // Decaimiento de destello de clavijas
    for (const peg of this.pegs) {
      if (peg.glow > 0) {
        peg.glow = Math.max(0, peg.glow - dt * 3.1);
      }
    }

    // Ondas de gravedad inversa
    for (let i = this.gravityWaves.length - 1; i >= 0; i--) {
      const wave = this.gravityWaves[i];
      if (!wave) continue;
      wave.y -= wave.speed * dt;
      wave.alpha = Math.max(0, wave.alpha - dt * 1.65);
      if (wave.y < this.boardTop - 40 || wave.alpha <= 0) {
        this.gravityWaves.splice(i, 1);
      }
    }

    // Física de bolas con 4 sub-pasos por frame (60 FPS -> 240 Hz precisión de colisión)
    const slotRects = this.computeSlotRects();
    const jackpotRect =
      this.magnetRemaining > 0
        ? slotRects.find((r) => r.slot.kind === 'JACKPOT') ??
          slotRects[Math.floor(slotRects.length / 2)] ??
          null
        : null;

    const subSteps = 4;
    const subDt = dt / subSteps;
    const scale = Math.max(0.72, this.viewHeight / 960);
    const gravity = 980 * scale;

    for (let s = 0; s < subSteps; s++) {
      this.stepBallsPhysics(subDt, gravity, slotRects, jackpotRect);
    }

    // Actualizar estelas y recolectar bolas que cayeron en las ranuras
    const landLineY = this.slotTop + (this.slotBottom - this.slotTop) * 0.48;
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const ball = this.balls[i];
      if (!ball) continue;
      ball.age += dt;

      // Guardar punto de estela
      ball.trail.push({ x: ball.x, y: ball.y });
      const maxTrail = ball.isGold || ball.isGiant ? 11 : 7;
      if (ball.trail.length > maxTrail) {
        ball.trail.shift();
      }

      // Seguridad anti-atasco (si una bola casi no se mueve durante > 0.7s, darle un toque suave)
      const speedSq = ball.vx * ball.vx + ball.vy * ball.vy;
      if (speedSq < 360) {
        ball.stuckTime += dt;
        if (ball.stuckTime > 0.45) {
          ball.vx += (Math.random() < 0.5 ? -1 : 1) * 95;
          ball.vy += 60;
          ball.stuckTime = 0;
        }
      } else {
        ball.stuckTime = 0;
      }

      // Evaluar caída en ranura inferior
      if (ball.y >= landLineY || ball.age > 16) {
        this.resolveBallLanding(ball, slotRects);
        this.balls.splice(i, 1);
      }
    }

    // Actualizar partículas
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (!p) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.rotSpeed * dt;
      p.alpha = 1 - p.life / p.maxLife;
    }

    // Actualizar ondas circulares
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      if (!r) continue;
      r.radius += (r.maxRadius - r.radius) * Math.min(1, dt * 8.5);
      r.alpha -= dt * 2.3;
      if (r.alpha <= 0.02) {
        this.rings.splice(i, 1);
      }
    }

    // Actualizar popups flotantes
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      if (!pop) continue;
      pop.life += dt;
      pop.y += pop.vy * dt;
      pop.vy *= Math.pow(0.18, dt);
      if (pop.life >= pop.maxLife) {
        this.popups.splice(i, 1);
      }
    }

    // Emitir snapshot HUD ~10-12 veces/segundo
    this.hudEmitAccum += dt;
    const emitInterval = this.isCountdownActive ? 0.08 : 0.1;
    if (this.hudEmitAccum >= emitInterval) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }
  }

  private stepBallsPhysics(
    dt: number,
    gravity: number,
    slotRects: SlotLayoutRect[],
    jackpotRect: SlotLayoutRect | null,
  ): void {
    const centerX = this.viewWidth * 0.5;
    const railTopY = this.boardTop;
    const railBottomY = this.slotTop;
    const railSpanY = Math.max(1, railBottomY - railTopY);
    const bottomHalfWidth = (this.boardRight - this.boardLeft) * 0.5;

    for (let i = 0; i < this.balls.length; i++) {
      const ball = this.balls[i];
      if (!ball) continue;

      // Gravedad (la bola gigante cae ligeramente más pesada)
      ball.vy += gravity * (ball.isGiant ? 1.15 : 1.0) * dt;

      // Fuerza magnética hacia la casilla JACKPOT cuando MAGNET_JACKPOT está activo
      if (jackpotRect) {
        const dx = jackpotRect.centerX - ball.x;
        const dy = this.slotTop + 12 - ball.y;
        const dist = Math.hypot(dx, dy) + 1;
        const progressY = Math.max(0.18, Math.min(1, (ball.y - this.boardTop) / railSpanY));
        const pull = (480 + progressY * 760) * (ball.isGiant ? 0.85 : 1.0);
        ball.vx += (dx / dist) * pull * dt;
        if (ball.y > this.pegTop) {
          ball.vy += Math.max(0, (dy / dist) * 160 * dt);
        }
      }

      // Fricción de aire muy suave
      const drag = Math.pow(0.985, dt * 60);
      ball.vx *= drag;
      ball.vy *= drag;

      // Integrar posición
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      // Techo suave (evita que REVERSE_GRAVITY_PULSE saque bolas de la pantalla)
      const ceilingY = this.boardTop - 10;
      if (ball.y - ball.radius < ceilingY) {
        ball.y = ceilingY + ball.radius;
        if (ball.vy < 0) ball.vy = -ball.vy * 0.35;
      }

      // Paredes laterales piramidales luminosas
      const t = Math.max(0, Math.min(1, (ball.y - railTopY) / railSpanY));
      const allowedHalfW =
        this.topRailHalfWidth + (bottomHalfWidth - this.topRailHalfWidth) * Math.pow(t, 0.88);
      const minX = Math.max(this.boardLeft + ball.radius, centerX - allowedHalfW + ball.radius);
      const maxX = Math.min(this.boardRight - ball.radius, centerX + allowedHalfW - ball.radius);

      if (ball.x < minX) {
        ball.x = minX;
        ball.vx = Math.abs(ball.vx) * 0.62 + 32;
      } else if (ball.x > maxX) {
        ball.x = maxX;
        ball.vx = -Math.abs(ball.vx) * 0.62 - 32;
      }

      // Colisión contra las clavijas luminosas
      for (let pIdx = 0; pIdx < this.pegs.length; pIdx++) {
        const peg = this.pegs[pIdx];
        if (!peg) continue;

        const dx = ball.x - peg.x;
        const dy = ball.y - peg.y;
        const minDist = ball.radius + peg.radius;
        const distSq = dx * dx + dy * dy;

        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq) || 0.001;
          let nx = dx / dist;
          let ny = dy / dist;

          // Separar penetración
          const overlap = minDist - dist;
          ball.x += nx * overlap;
          ball.y += ny * overlap;

          // Pequeño desvío lateral si golpea exactamente en la vertical de la clavija
          if (Math.abs(nx) < 0.09) {
            const nudge = Math.random() < 0.5 ? -0.18 : 0.18;
            nx += nudge;
            const norm = Math.hypot(nx, ny) || 1;
            nx /= norm;
            ny /= norm;
          }

          const relVel = ball.vx * nx + ball.vy * ny;
          if (relVel < 0) {
            const restitution = ball.isGiant ? 0.54 : 0.62;
            const j = -(1 + restitution) * relVel;
            ball.vx += j * nx + (Math.random() - 0.5) * 18;
            ball.vy += j * ny;

            // Efecto visual + sonido del impacto
            if (ball.lastPegId !== pIdx || Math.abs(relVel) > 90) {
              ball.lastPegId = pIdx;
              peg.glow = 1;
              peg.hitColor = ball.isGold ? '#facc15' : ball.accentColor;
              this.sound.playPegBounce(peg.rowRatio, ball.isGiant);

              if (this.particles.length < MAX_PARTICLES - 6) {
                this.spawnBurst(
                  peg.x + nx * peg.radius,
                  peg.y + ny * peg.radius,
                  peg.hitColor,
                  ball.isGiant ? 6 : 3,
                  false,
                );
              }

              if (ball.isGiant) {
                this.shakeIntensity = Math.max(this.shakeIntensity, 2.2);
                this.rings.push({
                  x: peg.x,
                  y: peg.y,
                  radius: peg.radius,
                  maxRadius: 28,
                  color: '#facc15',
                  alpha: 0.75,
                  lineWidth: 2,
                });
              }
            }
          }
        }
      }

      // Colisión suave con las puntas de los separadores entre casillas inferiores
      if (ball.y + ball.radius > this.slotTop - 6) {
        for (let rIdx = 1; rIdx < slotRects.length; rIdx++) {
          const dividerX = slotRects[rIdx]?.x;
          if (dividerX === undefined) continue;
          const dx = ball.x - dividerX;
          const dy = ball.y - this.slotTop;
          const minD = ball.radius + 3.5;
          const dSq = dx * dx + dy * dy;
          if (dSq < minD * minD) {
            const d = Math.sqrt(dSq) || 0.001;
            const nx = dx / d;
            const ny = dy / d;
            ball.x += nx * (minD - d);
            ball.y += ny * (minD - d);
            const rv = ball.vx * nx + ball.vy * ny;
            if (rv < 0) {
              ball.vx -= 1.55 * rv * nx;
              ball.vy -= 1.55 * rv * ny;
            }
          }
        }
      }
    }

    // Separación elástica ligera bola-contra-bola para evitar apilamiento total en lluvias
    for (let i = 0; i < this.balls.length; i++) {
      const a = this.balls[i];
      if (!a) continue;
      for (let j = i + 1; j < this.balls.length; j++) {
        const b = this.balls[j];
        if (!b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = (a.radius + b.radius) * 0.94;
        const distSq = dx * dx + dy * dy;
        if (distSq > 0.0001 && distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < 0) {
            const imp = -0.35 * velAlongNormal;
            a.vx -= imp * nx;
            a.vy -= imp * ny;
            b.vx += imp * nx;
            b.vy += imp * ny;
          }
        }
      }
    }
  }

  private resolveBallLanding(ball: Ball, slotRects: SlotLayoutRect[]): void {
    let targetRect = slotRects[slotRects.length - 1];
    for (const rect of slotRects) {
      if (ball.x >= rect.x && ball.x <= rect.x + rect.width) {
        targetRect = rect;
        break;
      }
    }
    if (!targetRect) return;

    const slot = targetRect.slot;
    slot.hitFlash = 1;
    const wasCountdownActive = this.isCountdownActive;
    const hitSabotageSlot = slot.kind === 'BOMB_CHAOS' || slot.kind === 'RESET_STREAK';

    const activeMult = this.getCurrentMultiplier();
    const ballMult = ball.pointMultiplier;
    let deltaWins = 0;

    if (slot.kind === 'JACKPOT') {
      deltaWins = slot.winsDelta * activeMult * ballMult;
      this.wins = Math.max(0, this.wins + deltaWins);
      this.streak += 1;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.sound.playJackpot();
      this.shakeIntensity = Math.max(this.shakeIntensity, ball.isGiant ? 13 : 9);
      this.spawnBurst(targetRect.centerX, this.slotTop + 12, '#facc15', 42, true);
      this.rings.push({
        x: targetRect.centerX,
        y: this.slotTop + 20,
        radius: 14,
        maxRadius: 155,
        color: '#facc15',
        alpha: 1,
        lineWidth: 4.5,
      });
      this.addPopup(
        targetRect.centerX,
        this.slotTop - 16,
        `👑 +${deltaWins} JACKPOT!`,
        `@${ball.username}`,
        '#fde047',
        ball.isGiant ? 1.4 : 1.25,
      );
    } else if (slot.kind === 'MULT_X2') {
      deltaWins = slot.winsDelta * activeMult * ballMult;
      this.wins = Math.max(0, this.wins + deltaWins);
      this.streak += 1;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.slotMultRemaining = Math.min(30, this.slotMultRemaining + 12);
      this.slotMultTotal = Math.max(12, this.slotMultRemaining);
      this.sound.playMultiplierPowerup();
      this.spawnBurst(targetRect.centerX, this.slotTop + 14, '#a855f7', 24, false);
      this.addPopup(
        targetRect.centerX,
        this.slotTop - 14,
        `⚡ x2 MULT (+${deltaWins})`,
        `@${ball.username}`,
        '#c084fc',
        1.1,
      );
    } else if (slot.kind === 'WIN_3' || slot.kind === 'WIN_1') {
      deltaWins = slot.winsDelta * activeMult * ballMult;
      this.wins = Math.max(0, this.wins + deltaWins);
      this.streak += 1;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.sound.playSlotWin(slot.kind === 'WIN_3' || ball.isGiant);
      this.spawnBurst(
        targetRect.centerX,
        this.slotTop + 14,
        slot.color,
        slot.kind === 'WIN_3' || ball.isGiant ? 22 : 12,
        ball.isGiant,
      );
      this.addPopup(
        targetRect.centerX,
        this.slotTop - 12,
        `+${deltaWins} ${deltaWins === 1 ? 'WIN' : 'WINS'}`,
        `@${ball.username}`,
        slot.kind === 'WIN_3' ? '#6ee7b7' : '#67e8f9',
        ball.isGiant ? 1.25 : 1.0,
      );
    } else if (slot.kind === 'RESET_STREAK') {
      deltaWins = slot.winsDelta * activeMult;
      this.wins = Math.max(0, this.wins + deltaWins);
      this.streak = 0;
      this.sound.playBombPenalty();
      this.shakeIntensity = Math.max(this.shakeIntensity, 7);
      this.spawnBurst(targetRect.centerX, this.slotTop + 16, '#ec4899', 24, false);
      this.addPopup(
        targetRect.centerX,
        this.slotTop - 14,
        `💀 ${deltaWins} · RACHA 0`,
        `@${ball.username}`,
        '#f472b6',
        1.08,
      );
    } else {
      // BOMB_CHAOS
      deltaWins = slot.winsDelta * activeMult;
      this.wins = Math.max(0, this.wins + deltaWins);
      this.streak = 0;
      this.sound.playBombPenalty();
      this.shakeIntensity = Math.max(this.shakeIntensity, 8.5);
      this.spawnBurst(targetRect.centerX, this.slotTop + 16, '#f43f5e', 28, false);
      this.rings.push({
        x: targetRect.centerX,
        y: this.slotTop + 20,
        radius: 10,
        maxRadius: 95,
        color: '#f43f5e',
        alpha: 0.95,
        lineWidth: 3.5,
      });
      this.addPopup(
        targetRect.centerX,
        this.slotTop - 14,
        `💣 ${deltaWins} WINS!`,
        `@${ball.username}`,
        '#fb7185',
        1.1,
      );
    }

    // Actualizar tabla Top 3 espectadores
    const key = ball.username.toLowerCase();
    const entry = this.leaderboard.get(key) ?? {
      username: ball.username,
      avatarUrl: ball.avatarUrl,
      winsContributed: 0,
      ballsDropped: 1,
    };
    entry.winsContributed += deltaWins;
    this.leaderboard.set(key, entry);

    this.callbacks.onWinsChanged(this.wins);

    if (wasCountdownActive && hitSabotageSlot) {
      this.interruptWinCountdown(ball.username);
    } else if (
      this.wins >= this.prefs.targetWins &&
      !this.goalReachedForCycle &&
      !this.isCountdownActive &&
      this.roundResetTimer <= 0
    ) {
      this.handleGoalTargetReached();
    } else if (this.wins < this.prefs.targetWins) {
      this.goalReachedForCycle = false;
    }

    this.emitHudSnapshot();
  }

  private handleGoalTargetReached(): void {
    if (this.prefs.winTimerEnabled) {
      this.startWinCountdown();
    } else {
      this.completeRoundGoal();
    }
  }

  private startWinCountdown(): void {
    this.isCountdownActive = true;
    this.winTimerRemainingSec = this.prefs.winTimerDurationSec;
    this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
    this.sound.playCountdownStart();
    this.emitHudSnapshot();
  }

  private cancelWinCountdown(): void {
    this.isCountdownActive = false;
    this.winTimerRemainingSec = 0;
    this.lastCountdownWholeSecond = -1;
  }

  private interruptWinCountdown(username: string): void {
    this.cancelWinCountdown();
    this.goalReachedForCycle = false;
    if (this.wins >= this.prefs.targetWins) {
      this.wins = Math.max(0, this.prefs.targetWins - 1);
      this.callbacks.onWinsChanged(this.wins);
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, 10);
    this.sound.playWinInterrupted();
    this.callbacks.onWinInterrupted?.(username);
  }

  private completeRoundGoal(): void {
    this.cancelWinCountdown();
    this.goalReachedForCycle = true;
    this.roundsWon += 1;
    this.roundResetTimer = 2.8;
    this.sound.playGoalFanfare();
    this.spawnBurst(this.viewWidth * 0.5, this.viewHeight * 0.38, '#facc15', 75, true);
    this.shakeIntensity = Math.max(this.shakeIntensity, 11);
    const top = this.getTopViewers(1)[0] ?? null;
    this.callbacks.onGoalReached({
      wins: this.wins,
      targetWins: this.prefs.targetWins,
      roundsWon: this.roundsWon,
      topViewer: top,
    });
    this.emitHudSnapshot();
  }

  private getTopViewers(limit = 3): LeaderboardEntry[] {
    return Array.from(this.leaderboard.values())
      .filter((e) => e.winsContributed > 0)
      .sort((a, b) => b.winsContributed - a.winsContributed || b.ballsDropped - a.ballsDropped)
      .slice(0, limit);
  }

  private emitHudSnapshot(): void {
    const activeEffects: ActiveEffectView[] = [];
    if (this.boardX2Remaining > 0) {
      activeEffects.push({
        id: 'ACTIVATE_X2_BOARD',
        label: 'Tablero x2',
        emoji: '⚡',
        category: 'help',
        remainingSec: this.boardX2Remaining,
        totalSec: this.boardX2Total,
        color: '#34d399',
      });
    }
    if (this.slotMultRemaining > 0) {
      activeEffects.push({
        id: 'SLOT_MULT_X2',
        label: 'Bono x2',
        emoji: '✨',
        category: 'help',
        remainingSec: this.slotMultRemaining,
        totalSec: this.slotMultTotal,
        color: '#a855f7',
      });
    }
    if (this.magnetRemaining > 0) {
      activeEffects.push({
        id: 'MAGNET_JACKPOT',
        label: 'Imán Jackpot',
        emoji: '🧲',
        category: 'help',
        remainingSec: this.magnetRemaining,
        totalSec: this.magnetTotal,
        color: '#c084fc',
      });
    }
    if (this.bombSlotsRemaining > 0) {
      activeEffects.push({
        id: 'ADD_BOMB_SLOTS',
        label: 'Bombas Caos',
        emoji: '💣',
        category: 'sabotage',
        remainingSec: this.bombSlotsRemaining,
        totalSec: this.bombSlotsTotal,
        color: '#f43f5e',
      });
    }
    if (this.shrinkRemaining > 0) {
      activeEffects.push({
        id: 'SHRINK_JACKPOT',
        label: 'Jackpot Encogido',
        emoji: '🔻',
        category: 'sabotage',
        remainingSec: this.shrinkRemaining,
        totalSec: this.shrinkTotal,
        color: '#fb7185',
      });
    }

    this.callbacks.onHudUpdate({
      wins: this.wins,
      targetWins: this.prefs.targetWins,
      roundsWon: this.roundsWon,
      streak: this.streak,
      bestStreak: this.bestStreak,
      multiplier: this.getCurrentMultiplier(),
      activeBalls: this.balls.length + this.pendingSpawns.length,
      winTimerEnabled: this.prefs.winTimerEnabled,
      winTimerDurationSec: this.prefs.winTimerDurationSec,
      isCountdownActive: this.isCountdownActive,
      winTimerRemainingSec: this.isCountdownActive ? this.winTimerRemainingSec : 0,
      activeEffects,
      topViewers: this.getTopViewers(3),
    });
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    confetti: boolean,
  ): void {
    const confettiColors = ['#22d3ee', '#facc15', '#f472b6', '#34d399', '#a855f7', '#fb923c'];
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const angle = Math.random() * Math.PI * 2;
      const speed = confetti ? 110 + Math.random() * 290 : 60 + Math.random() * 190;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (confetti ? 140 : 40),
        size: confetti ? 4 + Math.random() * 5 : 2 + Math.random() * 3.5,
        color: confetti
          ? confettiColors[i % confettiColors.length] ?? color
          : color,
        alpha: 1,
        life: 0,
        maxLife: confetti ? 0.9 + Math.random() * 0.75 : 0.35 + Math.random() * 0.35,
        gravity: confetti ? 380 : 210,
        isConfetti: confetti,
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 12,
      });
    }
  }

  private addPopup(
    x: number,
    y: number,
    text: string,
    subText: string,
    color: string,
    scale = 1,
  ): void {
    const clampedX = Math.max(76, Math.min(this.viewWidth - 76, x));
    this.popups.push({
      x: clampedX,
      y,
      vy: -78,
      text,
      subText,
      color,
      scale,
      life: 0,
      maxLife: 1.35,
    });
  }

  private readNumber(raw: unknown, fallback: number, min: number, max: number): number {
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return Math.max(min, Math.min(max, Math.round(raw)));
    }
    return fallback;
  }

  // ============================================================================
  // RENDERIZADO NEON ARCADE (60 FPS)
  // ============================================================================

  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Screen shake sutil
    if (this.shakeIntensity > 0.2) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity;
      const sy = (Math.random() - 0.5) * this.shakeIntensity;
      ctx.translate(sx, sy);
    }

    this.renderBackground(ctx);
    this.renderPyramidRails(ctx);

    const slotRects = this.computeSlotRects();
    if (this.magnetRemaining > 0) {
      this.renderMagnetField(ctx, slotRects);
    }

    this.renderReverseGravityWaves(ctx);
    this.renderPegs(ctx);
    this.renderSlots(ctx, slotRects);
    this.renderBalls(ctx);
    this.renderRings(ctx);
    this.renderParticles(ctx);
    this.renderPopups(ctx);

    ctx.restore();
  }

  private renderBackground(ctx: CanvasRenderingContext2D): void {
    const w = this.viewWidth;
    const h = this.viewHeight;

    // Gradiente arcade oscuro profundo
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#070b1d');
    bgGrad.addColorStop(0.45, '#0b1026');
    bgGrad.addColorStop(1, '#050816');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Halo ambiental neón superior e inferior
    const topGlow = ctx.createRadialGradient(w * 0.5, this.boardTop, 10, w * 0.5, this.boardTop, w * 0.65);
    topGlow.addColorStop(
      0,
      this.boardX2Remaining > 0
        ? 'rgba(52, 211, 153, 0.2)'
        : 'rgba(34, 211, 238, 0.16)',
    );
    topGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = topGlow;
    ctx.fillRect(0, 0, w, h);

    const bottomGlow = ctx.createRadialGradient(w * 0.5, this.slotTop, 15, w * 0.5, this.slotTop, w * 0.72);
    bottomGlow.addColorStop(
      0,
      this.bombSlotsRemaining > 0
        ? 'rgba(244, 63, 94, 0.2)'
        : 'rgba(168, 85, 247, 0.18)',
    );
    bottomGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = bottomGlow;
    ctx.fillRect(0, 0, w, h);

    // Cuadrícula synthwave sutil de fondo
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.055)';
    ctx.lineWidth = 1;
    const gridStep = 36;
    for (let gx = (w * 0.5) % gridStep; gx < w; gx += gridStep) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    const scrollOffset = (this.elapsedTime * 14) % gridStep;
    for (let gy = scrollOffset; gy < h; gy += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderPyramidRails(ctx: CanvasRenderingContext2D): void {
    const centerX = this.viewWidth * 0.5;
    const topLeftX = centerX - this.topRailHalfWidth;
    const topRightX = centerX + this.topRailHalfWidth;

    ctx.save();
    // Zona interior translúcida del tablero piramidal
    ctx.beginPath();
    ctx.moveTo(topLeftX, this.boardTop);
    ctx.lineTo(topRightX, this.boardTop);
    ctx.lineTo(this.boardRight, this.slotTop);
    ctx.lineTo(this.boardRight, this.slotBottom);
    ctx.lineTo(this.boardLeft, this.slotBottom);
    ctx.lineTo(this.boardLeft, this.slotTop);
    ctx.closePath();

    const boardFill = ctx.createLinearGradient(0, this.boardTop, 0, this.slotBottom);
    boardFill.addColorStop(0, 'rgba(15, 23, 42, 0.45)');
    boardFill.addColorStop(1, 'rgba(15, 23, 42, 0.72)');
    ctx.fillStyle = boardFill;
    ctx.fill();

    // Rieles laterales luminosos
    const railColor =
      this.boardX2Remaining > 0
        ? '#34d399'
        : this.shrinkRemaining > 0 || this.bombSlotsRemaining > 0
          ? '#f43f5e'
          : '#22d3ee';

    ctx.strokeStyle = railColor;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = railColor;
    ctx.shadowBlur = 14;

    ctx.beginPath();
    ctx.moveTo(topLeftX, this.boardTop);
    ctx.lineTo(this.boardLeft, this.slotTop);
    ctx.lineTo(this.boardLeft, this.slotBottom);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(topRightX, this.boardTop);
    ctx.lineTo(this.boardRight, this.slotTop);
    ctx.lineTo(this.boardRight, this.slotBottom);
    ctx.stroke();

    // Emisor / Portal de caída en la cima
    const pulse = 0.7 + 0.3 * Math.sin(this.elapsedTime * 5);
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.45 + 0.35 * pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(topLeftX + 12, this.boardTop - 2);
    ctx.lineTo(topRightX - 12, this.boardTop - 2);
    ctx.stroke();

    // Flechitas animadas de caída
    ctx.shadowBlur = 0;
    ctx.fillStyle = `rgba(186, 230, 253, ${0.42 + 0.35 * pulse})`;
    ctx.font = '700 11px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▼ ZONA DE CAÍDA ▼', centerX, this.boardTop - 9);
    ctx.restore();
  }

  private renderMagnetField(ctx: CanvasRenderingContext2D, slotRects: SlotLayoutRect[]): void {
    const jp = slotRects.find((r) => r.slot.kind === 'JACKPOT') ?? slotRects[Math.floor(slotRects.length / 2)];
    if (!jp) return;

    ctx.save();
    const cx = jp.centerX;
    const cy = this.slotTop + 16;

    // Ondas concéntricas contrayéndose hacia el JACKPOT
    for (let i = 0; i < 4; i++) {
      const phase = ((this.elapsedTime * 1.4 + i * 0.25) % 1);
      const radius = (1 - phase) * 240 + 18;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, Math.PI, Math.PI * 2);
      ctx.strokeStyle = `rgba(192, 132, 252, ${phase * 0.55})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // Haz vertical dorado-violeta
    const beam = ctx.createLinearGradient(cx, this.pegTop, cx, this.slotTop);
    beam.addColorStop(0, 'rgba(168, 85, 247, 0)');
    beam.addColorStop(0.65, 'rgba(168, 85, 247, 0.14)');
    beam.addColorStop(1, 'rgba(250, 204, 21, 0.32)');
    ctx.fillStyle = beam;
    ctx.fillRect(cx - jp.width * 0.65, this.pegTop, jp.width * 1.3, this.slotTop - this.pegTop);
    ctx.restore();
  }

  private renderReverseGravityWaves(ctx: CanvasRenderingContext2D): void {
    if (this.gravityWaves.length === 0) return;
    ctx.save();
    for (const wave of this.gravityWaves) {
      const grad = ctx.createLinearGradient(0, wave.y - 26, 0, wave.y + 26);
      grad.addColorStop(0, 'rgba(236, 72, 153, 0)');
      grad.addColorStop(0.5, `rgba(236, 72, 153, ${wave.alpha * 0.65})`);
      grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(this.boardLeft, wave.y - 26, this.boardRight - this.boardLeft, 52);

      ctx.strokeStyle = `rgba(244, 114, 182, ${wave.alpha})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(this.boardLeft, wave.y);
      ctx.lineTo(this.boardRight, wave.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderPegs(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const peg of this.pegs) {
      const isLit = peg.glow > 0.02;
      const r = peg.radius + (isLit ? peg.glow * 2.1 : 0);

      if (isLit) {
        ctx.beginPath();
        ctx.arc(peg.x, peg.y, r + 6 * peg.glow, 0, Math.PI * 2);
        ctx.fillStyle = peg.hitColor;
        ctx.globalAlpha = peg.glow * 0.36;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.beginPath();
      ctx.arc(peg.x, peg.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isLit ? '#ffffff' : '#cbd5e1';
      ctx.shadowColor = isLit ? peg.hitColor : 'rgba(56, 189, 248, 0.72)';
      ctx.shadowBlur = isLit ? 16 : 7;
      ctx.fill();

      // Anillo exterior sutil
      ctx.shadowBlur = 0;
      ctx.strokeStyle = isLit ? peg.hitColor : 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderSlots(ctx: CanvasRenderingContext2D, slotRects: SlotLayoutRect[]): void {
    const slotH = this.slotBottom - this.slotTop;
    const activeMult = this.getCurrentMultiplier();
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsedTime * 6);

    ctx.save();
    for (const rect of slotRects) {
      const slot = rect.slot;
      const drawX = rect.x + slot.shuffleAnimOffset + 2;
      const drawW = Math.max(12, rect.width - 4);
      const bounceY = slot.hitFlash * 5;
      const drawY = this.slotTop + bounceY;
      const drawH = slotH - bounceY;

      // Fondo degradado de la casilla
      const grad = ctx.createLinearGradient(drawX, drawY, drawX, drawY + drawH);
      grad.addColorStop(0, this.hexWithAlpha(slot.color, slot.hitFlash > 0.1 ? 0.78 : 0.34));
      grad.addColorStop(1, this.hexWithAlpha(slot.color, 0.78));

      ctx.beginPath();
      this.roundRectPath(ctx, drawX, drawY, drawW, drawH, 9);
      ctx.fillStyle = grad;
      ctx.fill();

      // Borde neón luminoso (más intenso en JACKPOT, Bombas activas o x2)
      ctx.lineWidth = slot.kind === 'JACKPOT' || slot.isTempBomb || slot.hitFlash > 0.2 ? 2.4 : 1.5;
      ctx.strokeStyle =
        slot.hitFlash > 0.25
          ? '#ffffff'
          : slot.kind === 'JACKPOT'
            ? '#fde047'
            : slot.isTempBomb
              ? `rgba(255, 110, 130, ${0.7 + 0.3 * pulse})`
              : slot.color;
      ctx.shadowColor = slot.glowColor;
      ctx.shadowBlur = slot.kind === 'JACKPOT' ? 14 + pulse * 6 : slot.hitFlash > 0.1 ? 16 : 6;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Contenido de texto adaptado al ancho dinámico (para que SHRINK_JACKPOT siga legible)
      const cx = drawX + drawW * 0.5;
      const compactText = drawW < 42;
      const veryCompact = drawW < 28;

      // Emoji superior
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${veryCompact ? 12 : compactText ? 15 : 18}px sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(slot.emoji, cx, drawY + drawH * 0.27);

      // Valor principal (refleja multiplicador x2/x4 en vivo!)
      let mainText = slot.label;
      if (slot.kind !== 'MULT_X2' && activeMult > 1) {
        const scaled = slot.winsDelta * activeMult;
        mainText = scaled > 0 ? `+${scaled}` : `${scaled}`;
      }

      ctx.font = `900 ${veryCompact ? 11 : compactText ? 13 : 16}px "Chakra Petch", sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(2, 6, 23, 0.9)';
      ctx.shadowBlur = 4;
      ctx.fillText(mainText, cx, drawY + drawH * 0.58);

      // Subtítulo de la ranura
      if (!veryCompact) {
        ctx.font = `800 ${compactText ? 7.5 : 9}px "Inter", sans-serif`;
        ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
        ctx.fillText(slot.subLabel, cx, drawY + drawH * 0.82);
      }
      ctx.shadowBlur = 0;
    }

    // Separadores brillantes superiores entre ranuras
    for (let i = 1; i < slotRects.length; i++) {
      const rx = slotRects[i]?.x;
      if (rx === undefined) continue;
      ctx.beginPath();
      ctx.arc(rx, this.slotTop, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#e2e8f0';
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 8;
      ctx.fill();
    }
    ctx.restore();
  }

  private renderBalls(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const ball of this.balls) {
      // Estela luminosa
      if (ball.trail.length > 1) {
        for (let t = 1; t < ball.trail.length; t++) {
          const prev = ball.trail[t - 1];
          const curr = ball.trail[t];
          if (!prev || !curr) continue;
          const ratio = t / ball.trail.length;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.strokeStyle = this.hexWithAlpha(ball.accentColor, ratio * (ball.isGold ? 0.65 : 0.4));
          ctx.lineWidth = ball.radius * 1.15 * ratio;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }

      // Aura exterior
      ctx.save();
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius + (ball.isGiant ? 5 : 2.5), 0, Math.PI * 2);
      ctx.fillStyle = this.hexWithAlpha(ball.accentColor, ball.isGold ? 0.34 : 0.24);
      ctx.fill();

      // Foto de perfil recortada en círculo o monograma neón
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      const avatarImg = this.avatars.getImage(ball.avatarUrl);
      if (avatarImg) {
        ctx.drawImage(
          avatarImg,
          ball.x - ball.radius,
          ball.y - ball.radius,
          ball.radius * 2,
          ball.radius * 2,
        );
      } else {
        const ballGrad = ctx.createRadialGradient(
          ball.x - ball.radius * 0.35,
          ball.y - ball.radius * 0.35,
          1,
          ball.x,
          ball.y,
          ball.radius,
        );
        if (ball.isGold) {
          ballGrad.addColorStop(0, '#fef9c3');
          ballGrad.addColorStop(0.55, '#facc15');
          ballGrad.addColorStop(1, '#b45309');
        } else {
          ballGrad.addColorStop(0, '#ffffff');
          ballGrad.addColorStop(0.45, ball.accentColor);
          ballGrad.addColorStop(1, '#0f172a');
        }
        ctx.fillStyle = ballGrad;
        ctx.fillRect(ball.x - ball.radius, ball.y - ball.radius, ball.radius * 2, ball.radius * 2);

        const initial = ball.username.charAt(0).toUpperCase() || 'T';
        ctx.fillStyle = ball.isGold ? '#422006' : '#020617';
        ctx.font = `900 ${Math.round(ball.radius * 1.1)}px "Chakra Petch", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initial, ball.x, ball.y + 0.5);
      }
      ctx.restore();

      // Borde neón de la bola
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
      ctx.strokeStyle = ball.isGold ? '#fef08a' : '#ffffff';
      ctx.lineWidth = ball.isGiant ? 3 : 2;
      ctx.shadowColor = ball.accentColor;
      ctx.shadowBlur = ball.isGiant ? 16 : 9;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Badge x5 en Bola Gigante Dorada
      if (ball.isGiant) {
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#422006';
        ctx.lineWidth = 2;
        ctx.font = '900 11px "Chakra Petch", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeText(`x${ball.pointMultiplier}`, ball.x, ball.y + ball.radius + 10);
        ctx.fillText(`x${ball.pointMultiplier}`, ball.x, ball.y + ball.radius + 10);
      }

      // Etiqueta flotante con @usuario encima de la bola
      const tag = `@${ball.username.length > 12 ? `${ball.username.slice(0, 11)}…` : ball.username}`;
      ctx.font = '700 9.5px "Inter", sans-serif';
      const textW = ctx.measureText(tag).width;
      const pillW = textW + 10;
      const pillH = 15;
      const pillX = ball.x - pillW * 0.5;
      const pillY = ball.y - ball.radius - pillH - 4;

      ctx.beginPath();
      this.roundRectPath(ctx, pillX, pillY, pillW, pillH, 6);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
      ctx.fill();
      ctx.strokeStyle = this.hexWithAlpha(ball.accentColor, 0.7);
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = ball.isGold ? '#fef08a' : '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, ball.x, pillY + pillH * 0.5 + 0.5);
    }
    ctx.restore();
  }

  private renderRings(ctx: CanvasRenderingContext2D): void {
    if (this.rings.length === 0) return;
    ctx.save();
    for (const r of this.rings) {
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.strokeStyle = this.hexWithAlpha(r.color, Math.max(0, r.alpha));
      ctx.lineWidth = r.lineWidth;
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderParticles(ctx: CanvasRenderingContext2D): void {
    if (this.particles.length === 0) return;
    ctx.save();
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fillStyle = p.color;
      if (p.isConfetti) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillRect(-p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private renderPopups(ctx: CanvasRenderingContext2D): void {
    if (this.popups.length === 0) return;
    ctx.save();
    for (const pop of this.popups) {
      const progress = pop.life / pop.maxLife;
      const alpha = progress < 0.72 ? 1 : Math.max(0, 1 - (progress - 0.72) / 0.28);
      const popScale = pop.scale * (progress < 0.14 ? 0.7 + (progress / 0.14) * 0.35 : 1);

      ctx.save();
      ctx.translate(pop.x, pop.y);
      ctx.scale(popScale, popScale);
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = '900 18px "Chakra Petch", sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.94)';
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);

      if (pop.subText) {
        ctx.font = '700 11px "Inter", sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeText(pop.subText, 0, 16);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(pop.subText, 0, 16);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  private hexWithAlpha(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return `rgba(34, 211, 238, ${alpha})`;
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}
