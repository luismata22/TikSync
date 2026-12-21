import type { ActionParams } from '@tiksync/shared';
import { DirtSurface } from './DirtSurface';
import { SoundEngine } from './SoundEngine';
import {
  DEFAULT_WIN_TIMER_DURATION_SEC,
  DEFAULT_WIN_TIMER_ENABLED,
  MAX_WIN_TIMER_DURATION_SEC,
  MIN_WIN_TIMER_DURATION_SEC,
} from './storage';
import type {
  ActiveEffectChip,
  EngineSnapshot,
  FallingProjectile,
  FloatingCanvasText,
  MiniRobotHelper,
  RobotCleanerActionKey,
  VisualParticle,
} from './types';

export const STAGE_WIDTH = 540;
export const STAGE_HEIGHT = 960;

export interface VictoryCallbackPayload {
  completedLevel: number;
  nextLevel: number;
  wins: number;
  targetWins: number;
  reachedTargetWins: boolean;
}

export interface ActionTriggerOutcome {
  executed: boolean;
  blockedByShield: boolean;
  remainingShieldCharges: number;
  interruptedWinCountdown?: boolean;
}

interface FloorTheme {
  tileLight: string;
  tileAlt: string;
  grout: string;
  accentBorder: string;
}

const FLOOR_THEMES: readonly FloorTheme[] = [
  // 1: Supermercado Brillante Moderno
  {
    tileLight: '#e8f1f8',
    tileAlt: '#d8e6f3',
    grout: '#b7cbe0',
    accentBorder: '#38bdf8',
  },
  // 2: Mansión de Mármol Cálido
  {
    tileLight: '#f5efe6',
    tileAlt: '#e7dccb',
    grout: '#cbbba4',
    accentBorder: '#fbbf24',
  },
  // 3: Atrio Esmeralda / Menta
  {
    tileLight: '#e6f7f2',
    tileAlt: '#d1efe6',
    grout: '#a8d5c8',
    accentBorder: '#34d399',
  },
  // 4: Galería Real Violeta / Perla
  {
    tileLight: '#efeaf8',
    tileAlt: '#dfd6f2',
    grout: '#bfb2dc',
    accentBorder: '#c084fc',
  },
];

const SQUAD_COLORS = ['#22d3ee', '#a855f7', '#34d399', '#f472b6', '#fbbf24'];

function readNumParam(params: ActionParams, key: string, fallback: number): number {
  const val = params[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function normalizeAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export class RobotCleanerEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sound: SoundEngine;
  private readonly dirt = new DirtSurface();

  private readonly floorCacheCanvas: HTMLCanvasElement;
  private readonly floorCacheCtx: CanvasRenderingContext2D;

  // Estado configurable de partida / niveles
  private currentLevel = 1;
  private maxLevels = 10;
  private infiniteLevels = false;
  private wins = 0;
  private targetWins = 10;
  private hasCelebratedCurrentGoal = false;
  private autoMode = true;

  // Temporizador de Suspenso (Win Countdown)
  private winTimerEnabled = DEFAULT_WIN_TIMER_ENABLED;
  private winTimerDurationSec = DEFAULT_WIN_TIMER_DURATION_SEC;
  private isCountdownActive = false;
  private winTimerRemainingSec = 0;
  private lastCountdownWholeSecond = -1;

  // Estado del robot principal
  private robotX = STAGE_WIDTH * 0.5;
  private robotY = 540;
  private robotVx = 0;
  private robotVy = 0;
  private robotAngle = -Math.PI * 0.5;
  private brushSpinAngle = 0;
  private readonly baseRadius = 31;

  // Navegación automática y controles manuales
  private autoTarget: { x: number; y: number } | null = null;
  private autoRetargetTimer = 0;
  private readonly pressedKeys = new Set<string>();
  private pointerActive = false;
  private pointerX = STAGE_WIDTH * 0.5;
  private pointerY = 540;

  // Temporizadores de los Efectos Interactivos (en segundos)
  private sockJamTimer = 0;
  private trashRainTimer = 0;
  private trashSpawnAccumulator = 0;
  private shrinkTimer = 0;
  private reverseControlsTimer = 0;
  private turboBoostTimer = 0;
  private mopModeTimer = 0;
  private shieldCharges = 0;

  // Entidades dinámicas en pantalla
  private miniRobots: MiniRobotHelper[] = [];
  private particles: VisualParticle[] = [];
  private projectiles: FallingProjectile[] = [];
  private floatingTexts: FloatingCanvasText[] = [];
  private trailPoints: Array<{ x: number; y: number; radius: number; alpha: number; color: string }> =
    [];

  // Animación y ciclo de victoria
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedSec = 0;
  private cleanPopCooldown = 0;
  private victoryFreezeTimer = 0;
  private pendingNextLevel: number | null = null;

  private readonly onSnapshot?: (snapshot: EngineSnapshot) => void;
  private readonly onVictory?: (payload: VictoryCallbackPayload) => void;

  constructor(options: {
    canvas: HTMLCanvasElement;
    sound: SoundEngine;
    initialLevel: number;
    maxLevels: number;
    infiniteLevels: boolean;
    winTimerEnabled?: boolean;
    winTimerDurationSec?: number;
    wins: number;
    targetWins: number;
    autoMode: boolean;
    onSnapshot?: (snapshot: EngineSnapshot) => void;
    onVictory?: (payload: VictoryCallbackPayload) => void;
  }) {
    this.canvas = options.canvas;
    const context = this.canvas.getContext('2d');
    if (!context) {
      throw new Error('No se pudo obtener CanvasRenderingContext2D para Robot Cleaner 2D.');
    }
    this.ctx = context;
    this.sound = options.sound;

    this.currentLevel = Math.max(1, options.initialLevel);
    this.maxLevels = Math.max(1, options.maxLevels);
    this.infiniteLevels = options.infiniteLevels;
    this.winTimerEnabled = options.winTimerEnabled ?? DEFAULT_WIN_TIMER_ENABLED;
    this.winTimerDurationSec = Math.max(
      MIN_WIN_TIMER_DURATION_SEC,
      Math.min(
        MAX_WIN_TIMER_DURATION_SEC,
        Math.round(options.winTimerDurationSec ?? DEFAULT_WIN_TIMER_DURATION_SEC),
      ),
    );
    this.wins = Math.max(0, options.wins);
    this.targetWins = Math.max(1, options.targetWins);
    this.hasCelebratedCurrentGoal = this.wins >= this.targetWins;
    this.autoMode = options.autoMode;
    this.onSnapshot = options.onSnapshot;
    this.onVictory = options.onVictory;

    this.floorCacheCanvas = document.createElement('canvas');
    this.floorCacheCanvas.width = STAGE_WIDTH * 2;
    this.floorCacheCanvas.height = STAGE_HEIGHT * 2;
    const floorCtx = this.floorCacheCanvas.getContext('2d');
    if (!floorCtx) {
      throw new Error('No se pudo inicializar el caché de baldosas.');
    }
    this.floorCacheCtx = floorCtx;
    this.floorCacheCtx.scale(2, 2);

    this.bindInputEvents();
    this.handleResize();
    this.loadLevel(this.currentLevel, true);
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number): void => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
      this.lastTimestamp = now;
      this.update(dt);
      this.render();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public stop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public handleResize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.max(270, Math.round((rect.width || STAGE_WIDTH) * dpr));
    const targetH = Math.max(480, Math.round((rect.height || STAGE_HEIGHT) * dpr));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
  }

  public setAutoMode(enabled: boolean): void {
    this.autoMode = enabled;
    this.emitSnapshot();
  }

  public isAutoMode(): boolean {
    return this.autoMode;
  }

  public setTargetWins(nextTarget: number): void {
    this.targetWins = Math.max(1, Math.min(100, Math.round(nextTarget)));
    this.hasCelebratedCurrentGoal = this.wins >= this.targetWins;
    this.emitSnapshot();
  }

  public setWinTimerConfig(config: { enabled?: boolean; durationSec?: number }): void {
    if (typeof config.durationSec === 'number' && Number.isFinite(config.durationSec)) {
      this.winTimerDurationSec = Math.max(
        MIN_WIN_TIMER_DURATION_SEC,
        Math.min(MAX_WIN_TIMER_DURATION_SEC, Math.round(config.durationSec)),
      );
      if (this.isCountdownActive && this.winTimerRemainingSec > this.winTimerDurationSec) {
        this.winTimerRemainingSec = this.winTimerDurationSec;
        this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
      }
    }

    if (typeof config.enabled === 'boolean') {
      this.winTimerEnabled = config.enabled;
      // Si el streamer desactiva el temporizador mientras ya corría la cuenta regresiva,
      // otorgar inmediatamente la +1 WIN.
      if (!this.winTimerEnabled && this.isCountdownActive) {
        this.cancelWinCountdown();
        this.triggerLevelVictory();
        return;
      }
    }

    this.emitSnapshot();
  }

  public setLevelConfig(params: {
    currentLevel?: number;
    maxLevels?: number;
    infiniteLevels?: boolean;
    reloadFloor?: boolean;
  }): void {
    if (params.maxLevels !== undefined) {
      this.maxLevels = Math.max(1, Math.min(999, Math.round(params.maxLevels)));
    }
    if (params.infiniteLevels !== undefined) {
      this.infiniteLevels = params.infiniteLevels;
    }
    if (params.currentLevel !== undefined) {
      const clamped = Math.max(1, Math.min(999, Math.round(params.currentLevel)));
      const changed = clamped !== this.currentLevel;
      this.currentLevel = clamped;
      if (changed || params.reloadFloor) {
        this.loadLevel(this.currentLevel, true);
        return;
      }
    } else if (params.reloadFloor) {
      this.loadLevel(this.currentLevel, true);
      return;
    }
    this.emitSnapshot();
  }

  public restartCurrentLevel(): void {
    this.loadLevel(this.currentLevel, true);
  }

  public resetMatchAndWins(startAtLevel = 1): void {
    this.wins = 0;
    this.hasCelebratedCurrentGoal = false;
    this.currentLevel = Math.max(1, Math.round(startAtLevel));
    this.loadLevel(this.currentLevel, true);
  }

  /**
   *Carga un nivel específico generando el piso brillante, las manchas y reseteando efectos temporales.
   */
  public loadLevel(level: number, resetEffects = false): void {
    this.cancelWinCountdown();
    this.currentLevel = Math.max(1, Math.floor(level));
    this.victoryFreezeTimer = 0;
    this.pendingNextLevel = null;

    this.prerenderGlossyTileFloor(this.currentLevel);
    this.dirt.generateForLevel(this.currentLevel);

    this.robotX = this.dirt.arenaLeft + this.dirt.arenaWidth * 0.5;
    this.robotY = this.dirt.arenaTop + this.dirt.arenaHeight * 0.52;
    this.robotVx = 0;
    this.robotVy = 0;
    this.autoTarget = null;
    this.autoRetargetTimer = 0;
    this.trailPoints = [];
    this.projectiles = [];

    if (resetEffects) {
      this.sockJamTimer = 0;
      this.trashRainTimer = 0;
      this.shrinkTimer = 0;
      this.reverseControlsTimer = 0;
      this.turboBoostTimer = 0;
      this.mopModeTimer = 0;
      this.shieldCharges = 0;
      this.miniRobots = [];
    }

    // Limpiar el punto exacto donde aparece el robot
    this.dirt.cleanCircle(this.robotX, this.robotY, this.baseRadius * 1.15, 1);
    this.emitSnapshot();
  }

  /**
   * Despacha cualquiera de las 10 acciones interactivas de Robot Cleaner 2D.
   */
  public executeAction(
    rawActionKey: string,
    params: ActionParams = {},
    viewerInfo?: { username: string; avatarUrl?: string | null },
  ): ActionTriggerOutcome {
    const actionKey = rawActionKey.trim().toUpperCase() as RobotCleanerActionKey;
    const isSabotage =
      actionKey === 'MUD_SPLASH' ||
      actionKey === 'SOCK_JAM' ||
      actionKey === 'TRASH_RAIN' ||
      actionKey === 'SHRINK_ROBOT' ||
      actionKey === 'REVERSE_CONTROLS';

    // Verificar bloqueo por Escudo Burbuja (`SHIELD_BUBBLE`)
    if (isSabotage && this.shieldCharges > 0) {
      this.shieldCharges = Math.max(0, this.shieldCharges - 1);
      this.sound.playShieldDeflect();
      this.spawnShockwave(this.robotX, this.robotY, '#38bdf8', 110);
      this.addFloatingText('🛡️ ¡SABOTAJE BLOQUEADO!', this.robotX, this.robotY - 42, '#7dd3fc');
      this.emitSnapshot();
      return {
        executed: true,
        blockedByShield: true,
        remainingShieldCharges: this.shieldCharges,
      };
    }

    const viewerLabel = viewerInfo?.username ? `@${viewerInfo.username.replace(/^@+/, '')}` : '@chat';

    let interruptedWinCountdown = false;
    if (isSabotage && this.isCountdownActive) {
      this.cancelWinCountdown();
      this.sound.playWinInterrupted();
      interruptedWinCountdown = true;
    }

    switch (actionKey) {
      // ==================== 5 SABOTAJES ====================
      case 'MUD_SPLASH': {
        const count = Math.max(1, Math.min(8, Math.round(readNumParam(params, 'splatCount', 3))));
        const totalDirtAdd = Math.max(200, readNumParam(params, 'dirtAmount', 1_200));
        const dirtPerSplat = totalDirtAdd / count;

        for (let i = 0; i < count; i++) {
          const cleanSpot = this.dirt.findCleanestSpot();
          if (interruptedWinCountdown && i === 0) {
            // Aplicar el primer charco de barro al instante para que DIRT LEFT > 0 de inmediato
            this.dirt.addMudSplat(cleanSpot.x, cleanSpot.y, 44, dirtPerSplat);
            this.sound.playMudSplat();
            this.spawnBurstParticles(cleanSpot.x, cleanSpot.y, '#78350f', 16, 'mud');
            continue;
          }
          this.projectiles.push({
            kind: 'mud',
            startX: STAGE_WIDTH * (0.2 + Math.random() * 0.6),
            startY: 130,
            targetX: cleanSpot.x,
            targetY: cleanSpot.y,
            progress: -i * 0.16,
            duration: 0.52,
            size: 38 + Math.random() * 14,
            dirtValue: dirtPerSplat,
            rotation: Math.random() * Math.PI * 2,
            variant: i,
          });
        }
        this.sound.playGiftChime(false);
        this.addFloatingText('💩 ¡LLUVIA DE BARRO!', this.robotX, this.robotY - 40, '#fca5a5');
        break;
      }

      case 'SOCK_JAM': {
        const duration = Math.max(2, readNumParam(params, 'duration', 6));
        if (interruptedWinCountdown) {
          this.sockJamTimer = Math.max(this.sockJamTimer, duration);
          this.turboBoostTimer = 0;
        }
        this.projectiles.push({
          kind: 'sock',
          startX: this.robotX < STAGE_WIDTH * 0.5 ? STAGE_WIDTH - 30 : 30,
          startY: 160,
          targetX: this.robotX,
          targetY: this.robotY,
          progress: 0,
          duration: 0.42,
          size: 24,
          dirtValue: 0,
          rotation: 0,
          variant: 0,
          effectDurationSec: duration,
        });
        this.sound.playJamAlert();
        break;
      }

      case 'TRASH_RAIN': {
        const duration = Math.max(3, readNumParam(params, 'duration', 8));
        this.trashRainTimer = Math.max(this.trashRainTimer, duration);
        if (interruptedWinCountdown) {
          for (let i = 0; i < 4; i++) {
            const spot = this.dirt.findCleanestSpot();
            this.dirt.addTrashPiece(spot.x, spot.y, 180, i);
            this.spawnBurstParticles(spot.x, spot.y, '#cbd5e1', 8, 'mud');
          }
        }
        this.sound.playGiftChime(false);
        this.addFloatingText('🗑️ ¡LLUVIA DE BASURA!', this.robotX, this.robotY - 40, '#fda4af');
        break;
      }

      case 'SHRINK_ROBOT': {
        const duration = Math.max(3, readNumParam(params, 'duration', 10));
        this.shrinkTimer = Math.max(this.shrinkTimer, duration);
        this.sound.playGiftChime(false);
        this.spawnBurstParticles(this.robotX, this.robotY, '#f43f5e', 18, 'foam');
        this.addFloatingText('🔽 ¡MINI ROBOT 50%!', this.robotX, this.robotY - 38, '#fda4af');
        break;
      }

      case 'REVERSE_CONTROLS': {
        const duration = Math.max(3, readNumParam(params, 'duration', 8));
        this.reverseControlsTimer = Math.max(this.reverseControlsTimer, duration);
        this.sound.playGiftChime(false);
        this.spawnBurstParticles(this.robotX, this.robotY, '#c084fc', 18, 'sparkle');
        this.addFloatingText('💫 ¡GIRO CONFUNDIDO!', this.robotX, this.robotY - 38, '#e9d5ff');
        break;
      }

      // ==================== 5 AYUDAS ====================
      case 'ROBOT_SQUAD': {
        const count = Math.max(1, Math.min(5, Math.round(readNumParam(params, 'count', 3))));
        const duration = Math.max(5, readNumParam(params, 'duration', 15));
        const avatarImg = this.loadOptionalAvatarImage(viewerInfo?.avatarUrl);

        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2;
          const spawnX = Math.max(
            this.dirt.arenaLeft + 26,
            Math.min(this.dirt.arenaRight - 26, this.robotX + Math.cos(ang) * 46),
          );
          const spawnY = Math.max(
            this.dirt.arenaTop + 26,
            Math.min(this.dirt.arenaBottom - 26, this.robotY + Math.sin(ang) * 46),
          );
          this.miniRobots.push({
            id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            x: spawnX,
            y: spawnY,
            vx: Math.cos(ang) * 120,
            vy: Math.sin(ang) * 120,
            angle: ang,
            brushAngle: 0,
            radius: 17,
            color: SQUAD_COLORS[(this.miniRobots.length + i) % SQUAD_COLORS.length]!,
            ownerName: viewerLabel,
            avatarImg,
            remainingSec: duration,
            targetX: spawnX,
            targetY: spawnY,
            retargetTimer: 0,
          });
          this.spawnBurstParticles(spawnX, spawnY, '#22d3ee', 12, 'sparkle');
        }
        // Limitar máximo de mini-robots simultáneos para mantener 60 FPS estables
        if (this.miniRobots.length > 12) {
          this.miniRobots = this.miniRobots.slice(-12);
        }
        this.sound.playGiftChime(true);
        this.addFloatingText(`🤖 SQUAD ${viewerLabel}!`, this.robotX, this.robotY - 44, '#67e8f9');
        break;
      }

      case 'TURBO_BOOST': {
        const duration = Math.max(4, readNumParam(params, 'duration', 12));
        this.turboBoostTimer = Math.max(this.turboBoostTimer, duration);
        // El turbo quema cualquier calcetín atascado al instante
        this.sockJamTimer = 0;
        this.sound.playGiftChime(true);
        this.spawnShockwave(this.robotX, this.robotY, '#f97316', 95);
        this.addFloatingText('🔥 ¡TURBO NEÓN x2!', this.robotX, this.robotY - 42, '#fdba74');
        break;
      }

      case 'MOP_MODE': {
        const duration = Math.max(4, readNumParam(params, 'duration', 12));
        this.mopModeTimer = Math.max(this.mopModeTimer, duration);
        this.sound.playGiftChime(true);
        this.spawnShockwave(this.robotX, this.robotY, '#2dd4bf', 105);
        this.addFloatingText('🧽 ¡MOPA GIGANTE x3!', this.robotX, this.robotY - 42, '#5eead4');
        break;
      }

      case 'CLEAN_BOMB': {
        const cleanAmount = Math.max(400, readNumParam(params, 'cleanAmount', 1_500));
        const targetSpot = this.dirt.findDirtiestSpot() ?? { x: this.robotX, y: this.robotY };
        const removed = Math.round(
          this.dirt.triggerCleanBomb(targetSpot.x, targetSpot.y, cleanAmount),
        );
        this.sound.playFoamExplosion();
        this.spawnShockwave(targetSpot.x, targetSpot.y, '#ecfeff', 155);
        this.spawnShockwave(targetSpot.x, targetSpot.y, '#22d3ee', 125);
        this.spawnBurstParticles(targetSpot.x, targetSpot.y, '#ffffff', 52, 'foam');
        this.spawnBurstParticles(targetSpot.x, targetSpot.y, '#67e8f9', 26, 'sparkle');
        this.addFloatingText(
          `🫧 -${Math.max(removed, Math.min(cleanAmount, removed)).toLocaleString()} DIRT!`,
          targetSpot.x,
          targetSpot.y - 20,
          '#39ff14',
        );
        this.checkVictoryCondition();
        break;
      }

      case 'SHIELD_BUBBLE': {
        const charges = Math.max(1, Math.min(6, Math.round(readNumParam(params, 'charges', 2))));
        this.shieldCharges = Math.min(6, this.shieldCharges + charges);
        this.sound.playShieldDeflect();
        this.spawnShockwave(this.robotX, this.robotY, '#38bdf8', 95);
        this.addFloatingText(
          `🛡️ ESCUDO ACTIVO (x${this.shieldCharges})`,
          this.robotX,
          this.robotY - 42,
          '#7dd3fc',
        );
        break;
      }

      default:
        return {
          executed: false,
          blockedByShield: false,
          remainingShieldCharges: this.shieldCharges,
        };
    }

    // Garantizar que si un sabotaje interrumpió la cuenta regresiva (ej. SOCK_JAM / SHRINK / REVERSE),
    // haya suciedad visible en el piso (> 0) para que el jugador deba volver a limpiar a 0.
    if (interruptedWinCountdown && this.dirt.getDirtLeft() <= 0) {
      const spot = this.dirt.findCleanestSpot();
      this.dirt.addMudSplat(spot.x, spot.y, 44, 900);
      this.spawnBurstParticles(spot.x, spot.y, '#78350f', 16, 'mud');
    }

    this.emitSnapshot();
    return {
      executed: true,
      blockedByShield: false,
      remainingShieldCharges: this.shieldCharges,
      interruptedWinCountdown,
    };
  }

  public getSnapshot(): EngineSnapshot {
    const activeEffects: ActiveEffectChip[] = [];

    if (this.shieldCharges > 0) {
      activeEffects.push({
        key: 'SHIELD_BUBBLE',
        label: `🛡️ Escudo x${this.shieldCharges}`,
        kind: 'help',
        charges: this.shieldCharges,
      });
    }
    if (this.turboBoostTimer > 0) {
      activeEffects.push({
        key: 'TURBO_BOOST',
        label: `🔥 Turbo ${this.turboBoostTimer.toFixed(1)}s`,
        kind: 'help',
        remainingSeconds: this.turboBoostTimer,
      });
    }
    if (this.mopModeTimer > 0) {
      activeEffects.push({
        key: 'MOP_MODE',
        label: `🧽 Mopa x3 ${this.mopModeTimer.toFixed(1)}s`,
        kind: 'help',
        remainingSeconds: this.mopModeTimer,
      });
    }
    if (this.miniRobots.length > 0) {
      const maxRem = Math.max(...this.miniRobots.map((m) => m.remainingSec));
      activeEffects.push({
        key: 'ROBOT_SQUAD',
        label: `🤖 Squad (${this.miniRobots.length}) ${maxRem.toFixed(1)}s`,
        kind: 'help',
        remainingSeconds: maxRem,
      });
    }
    if (this.sockJamTimer > 0) {
      activeEffects.push({
        key: 'SOCK_JAM',
        label: `🧦 ¡CEPILLO ATASCADO! ${this.sockJamTimer.toFixed(1)}s`,
        kind: 'sabotage',
        remainingSeconds: this.sockJamTimer,
      });
    }
    if (this.trashRainTimer > 0) {
      activeEffects.push({
        key: 'TRASH_RAIN',
        label: `🗑️ Basura ${this.trashRainTimer.toFixed(1)}s`,
        kind: 'sabotage',
        remainingSeconds: this.trashRainTimer,
      });
    }
    if (this.shrinkTimer > 0) {
      activeEffects.push({
        key: 'SHRINK_ROBOT',
        label: `🔽 Mini ${this.shrinkTimer.toFixed(1)}s`,
        kind: 'sabotage',
        remainingSeconds: this.shrinkTimer,
      });
    }
    if (this.reverseControlsTimer > 0) {
      activeEffects.push({
        key: 'REVERSE_CONTROLS',
        label: `💫 Confundido ${this.reverseControlsTimer.toFixed(1)}s`,
        kind: 'sabotage',
        remainingSeconds: this.reverseControlsTimer,
      });
    }

    return {
      level: this.currentLevel,
      maxLevels: this.maxLevels,
      infiniteLevels: this.infiniteLevels,
      wins: this.wins,
      targetWins: this.targetWins,
      dirtLeft: this.dirt.getDirtLeft(),
      initialDirt: this.dirt.getInitialDirt(),
      dirtPercent: this.dirt.getDirtPercent(),
      autoMode: this.autoMode,
      winTimerEnabled: this.winTimerEnabled,
      winTimerDurationSec: this.winTimerDurationSec,
      isCountdownActive: this.isCountdownActive,
      winTimerRemainingSec: this.isCountdownActive ? this.winTimerRemainingSec : 0,
      activeEffects,
    };
  }

  // ==========================================================================
  // Bucle de Simulación Física (60 FPS)
  // ==========================================================================

  private update(dt: number): void {
    this.elapsedSec += dt;
    if (this.cleanPopCooldown > 0) {
      this.cleanPopCooldown -= dt;
    }

    // Pausa breve de celebración al completar un piso antes de pasar al siguiente nivel
    if (this.victoryFreezeTimer > 0) {
      this.victoryFreezeTimer -= dt;
      this.updateParticlesAndTexts(dt);
      this.sound.updateVacuumMotor(0, false, false);
      if (this.victoryFreezeTimer <= 0 && this.pendingNextLevel !== null) {
        const nextLvl = this.pendingNextLevel;
        this.pendingNextLevel = null;
        this.loadLevel(nextLvl, false);
      }
      return;
    }

    // 1. Decrementar temporizadores de estados activos
    this.sockJamTimer = Math.max(0, this.sockJamTimer - dt);
    this.shrinkTimer = Math.max(0, this.shrinkTimer - dt);
    this.reverseControlsTimer = Math.max(0, this.reverseControlsTimer - dt);
    this.turboBoostTimer = Math.max(0, this.turboBoostTimer - dt);
    this.mopModeTimer = Math.max(0, this.mopModeTimer - dt);

    if (this.trashRainTimer > 0) {
      this.trashRainTimer = Math.max(0, this.trashRainTimer - dt);
      this.trashSpawnAccumulator += dt;
      while (this.trashSpawnAccumulator >= 0.28) {
        this.trashSpawnAccumulator -= 0.28;
        const tx = this.dirt.arenaLeft + 24 + Math.random() * (this.dirt.arenaWidth - 48);
        const ty = this.dirt.arenaTop + 24 + Math.random() * (this.dirt.arenaHeight - 48);
        this.projectiles.push({
          kind: 'trash',
          startX: tx + (Math.random() - 0.5) * 60,
          startY: 135,
          targetX: tx,
          targetY: ty,
          progress: 0,
          duration: 0.48,
          size: 16,
          dirtValue: 95,
          rotation: Math.random() * Math.PI * 2,
          variant: Math.floor(Math.random() * 9),
        });
      }
    }

    // 2. Actualizar proyectiles en vuelo (barro, calcetín, lluvia de basura)
    this.updateProjectiles(dt);

    // 3. Calcular parámetros efectivos del robot aspiradora
    const isShrunk = this.shrinkTimer > 0;
    const isJammed = this.sockJamTimer > 0;
    const isTurbo = this.turboBoostTimer > 0;
    const isMop = this.mopModeTimer > 0;
    const isReversed = this.reverseControlsTimer > 0;

    const currentRadius = this.baseRadius * (isShrunk ? 0.5 : 1);
    let cleanRadius = (this.baseRadius + 7) * (isShrunk ? 0.5 : 1) * (isTurbo ? 2 : 1);
    if (isJammed) {
      cleanRadius *= 0.65;
    }

    // Velocidad base progresiva por nivel
    const levelBaseSpeed = 192 + Math.min(135, (this.currentLevel - 1) * 11);
    let effectiveMaxSpeed = levelBaseSpeed;
    if (isTurbo) effectiveMaxSpeed *= 2.0;
    if (isJammed) effectiveMaxSpeed *= 0.15; // Velocidad reducida al 15% según especificación

    // 4. Determinar vector de dirección (Teclado > Puntero > Piloto Automático Inteligente)
    const manualVec = this.readManualInputVector();
    let desiredDirX = 0;
    let desiredDirY = 0;
    let hasSteering = false;

    if (manualVec.active) {
      desiredDirX = isReversed ? -manualVec.x : manualVec.x;
      desiredDirY = isReversed ? -manualVec.y : manualVec.y;
      hasSteering = true;
    } else if (this.pointerActive) {
      const dx = this.pointerX - this.robotX;
      const dy = this.pointerY - this.robotY;
      const dist = Math.hypot(dx, dy);
      if (dist > 8) {
        const sign = isReversed ? -1 : 1;
        desiredDirX = (dx / dist) * sign;
        desiredDirY = (dy / dist) * sign;
        hasSteering = true;
      }
    } else if (this.autoMode) {
      this.autoRetargetTimer -= dt;
      const reachedTarget =
        !this.autoTarget ||
        Math.hypot(this.autoTarget.x - this.robotX, this.autoTarget.y - this.robotY) <
          cleanRadius * 0.85;

      if (reachedTarget || this.autoRetargetTimer <= 0) {
        this.autoTarget = this.dirt.findDirtyTargetNear(this.robotX, this.robotY);
        this.autoRetargetTimer = 0.45;
      }

      if (this.autoTarget) {
        let dx = this.autoTarget.x - this.robotX;
        let dy = this.autoTarget.y - this.robotY;
        const dist = Math.hypot(dx, dy) || 1;
        dx /= dist;
        dy /= dist;

        if (isReversed) {
          // Desvío sinusoidal errático cuando está confundido en modo automático
          const wobble = Math.sin(this.elapsedSec * 7.5) * 1.35;
          const cos = Math.cos(wobble);
          const sin = Math.sin(wobble);
          desiredDirX = dx * cos - dy * sin;
          desiredDirY = dx * sin + dy * cos;
        } else {
          desiredDirX = dx;
          desiredDirY = dy;
        }
        hasSteering = true;
      }
    }

    if (hasSteering) {
      const targetVx = desiredDirX * effectiveMaxSpeed;
      const targetVy = desiredDirY * effectiveMaxSpeed;
      const accel = isTurbo ? 12 : 9;
      this.robotVx += (targetVx - this.robotVx) * Math.min(1, accel * dt);
      this.robotVy += (targetVy - this.robotVy) * Math.min(1, accel * dt);

      const targetAngle = Math.atan2(this.robotVy, this.robotVx);
      this.robotAngle += normalizeAngleDiff(targetAngle, this.robotAngle) * Math.min(1, 13 * dt);
    } else {
      this.robotVx *= Math.pow(0.04, dt);
      this.robotVy *= Math.pow(0.04, dt);
    }

    this.robotX += this.robotVx * dt;
    this.robotY += this.robotVy * dt;

    // Colisión suave contra los zócalos/paredes del escenario
    const minX = this.dirt.arenaLeft + currentRadius + 3;
    const maxX = this.dirt.arenaRight - currentRadius - 3;
    const minY = this.dirt.arenaTop + currentRadius + 3;
    const maxY = this.dirt.arenaBottom - currentRadius - 3;

    if (this.robotX < minX) {
      this.robotX = minX;
      this.robotVx = Math.abs(this.robotVx) * 0.5;
    } else if (this.robotX > maxX) {
      this.robotX = maxX;
      this.robotVx = -Math.abs(this.robotVx) * 0.5;
    }
    if (this.robotY < minY) {
      this.robotY = minY;
      this.robotVy = Math.abs(this.robotVy) * 0.5;
    } else if (this.robotY > maxY) {
      this.robotY = maxY;
      this.robotVy = -Math.abs(this.robotVy) * 0.5;
    }

    const currentSpeed = Math.hypot(this.robotVx, this.robotVy);
    const brushSpinSpeed = isJammed ? 1.4 : isTurbo ? 24 : 13;
    this.brushSpinAngle += brushSpinSpeed * dt;
    this.sound.updateVacuumMotor(currentSpeed / 210, isTurbo, isJammed);

    // 5. Limpieza en tiempo real + estela luminosa
    let removedThisFrame = 0;
    if (isMop) {
      const mopHalfWidth = currentRadius * 3.0;
      removedThisFrame += this.dirt.cleanMopBar(
        this.robotX,
        this.robotY,
        this.robotAngle,
        mopHalfWidth,
        currentRadius * 0.85,
      );
    } else {
      removedThisFrame += this.dirt.cleanCircle(
        this.robotX,
        this.robotY,
        cleanRadius,
        isJammed ? 0.45 : 1,
      );
    }

    if (currentSpeed > 18) {
      this.trailPoints.push({
        x: this.robotX,
        y: this.robotY,
        radius: isMop ? currentRadius * 2.5 : cleanRadius * 0.78,
        alpha: isTurbo ? 0.42 : isMop ? 0.34 : 0.24,
        color: isTurbo ? '#fb923c' : isMop ? '#2dd4bf' : '#22d3ee',
      });
      if (this.trailPoints.length > 26) {
        this.trailPoints.shift();
      }

      if (isTurbo && Math.random() < 0.75) {
        this.particles.push({
          x: this.robotX - Math.cos(this.robotAngle) * currentRadius * 0.9 + (Math.random() - 0.5) * 14,
          y: this.robotY - Math.sin(this.robotAngle) * currentRadius * 0.9 + (Math.random() - 0.5) * 14,
          vx: -Math.cos(this.robotAngle) * 55 + (Math.random() - 0.5) * 35,
          vy: -Math.sin(this.robotAngle) * 55 + (Math.random() - 0.5) * 35,
          size: 4 + Math.random() * 5,
          alpha: 0.95,
          life: 0,
          maxLife: 0.34,
          color: Math.random() < 0.5 ? '#f97316' : '#22d3ee',
          kind: 'fire',
        });
      }
    }

    for (let i = this.trailPoints.length - 1; i >= 0; i--) {
      const pt = this.trailPoints[i]!;
      pt.alpha -= dt * 0.62;
      if (pt.alpha <= 0) {
        this.trailPoints.splice(i, 1);
      }
    }

    if (removedThisFrame > 14 && Math.random() < 0.45) {
      this.particles.push({
        x: this.robotX + (Math.random() - 0.5) * cleanRadius * 1.4,
        y: this.robotY + (Math.random() - 0.5) * cleanRadius * 1.4,
        vx: (Math.random() - 0.5) * 24,
        vy: -18 - Math.random() * 25,
        size: 3 + Math.random() * 3.5,
        alpha: 1,
        life: 0,
        maxLife: 0.55,
        color: isMop ? '#5eead4' : '#fef08a',
        kind: 'sparkle',
      });
      if (this.cleanPopCooldown <= 0) {
        this.sound.playCleanPop();
        this.cleanPopCooldown = 0.14;
      }
    }

    // 6. Actualizar escuadrón de Mini-Robots (`ROBOT_SQUAD`)
    this.updateMiniRobots(dt);

    // 7. Actualizar partículas y textos flotantes
    this.updateParticlesAndTexts(dt);

    // 8. Verificar si el piso quedó 100% limpio (`DIRT LEFT === 0`) y gestionar el Temporizador de Suspenso
    if (this.isCountdownActive) {
      if (this.dirt.getDirtLeft() > 0) {
        this.cancelWinCountdown();
      } else {
        this.winTimerRemainingSec = Math.max(0, this.winTimerRemainingSec - dt);
        const wholeSec = Math.ceil(this.winTimerRemainingSec);
        if (wholeSec > 0 && wholeSec !== this.lastCountdownWholeSecond) {
          this.lastCountdownWholeSecond = wholeSec;
          this.sound.playCountdownTick(wholeSec <= 5);
        }
        if (this.winTimerRemainingSec <= 0) {
          this.cancelWinCountdown();
          this.triggerLevelVictory();
          return;
        }
      }
    } else {
      this.checkVictoryCondition();
    }

    this.emitSnapshot();
  }

  private updateMiniRobots(dt: number): void {
    for (let i = this.miniRobots.length - 1; i >= 0; i--) {
      const bot = this.miniRobots[i]!;
      bot.remainingSec -= dt;
      if (bot.remainingSec <= 0) {
        this.spawnBurstParticles(bot.x, bot.y, bot.color, 10, 'sparkle');
        this.miniRobots.splice(i, 1);
        continue;
      }

      bot.retargetTimer -= dt;
      const distToTarget = Math.hypot(bot.targetX - bot.x, bot.targetY - bot.y);
      if (bot.retargetTimer <= 0 || distToTarget < 18) {
        const target = this.dirt.findDirtyTargetNear(bot.x, bot.y);
        if (target) {
          bot.targetX = target.x + (Math.random() - 0.5) * 32;
          bot.targetY = target.y + (Math.random() - 0.5) * 32;
        }
        bot.retargetTimer = 0.5 + Math.random() * 0.35;
      }

      const dx = bot.targetX - bot.x;
      const dy = bot.targetY - bot.y;
      const dist = Math.hypot(dx, dy) || 1;
      const botSpeed = 205;
      bot.vx += ((dx / dist) * botSpeed - bot.vx) * Math.min(1, 8 * dt);
      bot.vy += ((dy / dist) * botSpeed - bot.vy) * Math.min(1, 8 * dt);

      bot.x = Math.max(
        this.dirt.arenaLeft + bot.radius + 4,
        Math.min(this.dirt.arenaRight - bot.radius - 4, bot.x + bot.vx * dt),
      );
      bot.y = Math.max(
        this.dirt.arenaTop + bot.radius + 4,
        Math.min(this.dirt.arenaBottom - bot.radius - 4, bot.y + bot.vy * dt),
      );
      bot.angle = Math.atan2(bot.vy, bot.vx);
      bot.brushAngle += 18 * dt;

      this.dirt.cleanCircle(bot.x, bot.y, bot.radius + 5, 0.92);
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]!;
      if (p.kind === 'sock') {
        // El calcetín persigue en tiempo real la posición del robot
        p.targetX = this.robotX;
        p.targetY = this.robotY;
      }

      p.progress += dt / p.duration;
      p.rotation += dt * 7;

      if (p.progress >= 1) {
        if (p.kind === 'mud') {
          this.dirt.addMudSplat(p.targetX, p.targetY, p.size, p.dirtValue);
          this.sound.playMudSplat();
          this.spawnBurstParticles(p.targetX, p.targetY, '#78350f', 16, 'mud');
        } else if (p.kind === 'trash') {
          this.dirt.addTrashPiece(p.targetX, p.targetY, p.dirtValue, p.variant);
          this.spawnBurstParticles(p.targetX, p.targetY, '#cbd5e1', 6, 'mud');
        } else if (p.kind === 'sock') {
          this.sockJamTimer = Math.max(this.sockJamTimer, p.effectDurationSec ?? 6);
          this.turboBoostTimer = 0;
          this.spawnBurstParticles(this.robotX, this.robotY, '#fb7185', 20, 'sparkle');
          this.addFloatingText('🧦 ¡CEPILLO ATASCADO!', this.robotX, this.robotY - 44, '#fda4af');
        }
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateParticlesAndTexts(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i]!;
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      if (pt.kind === 'shockwave') {
        pt.size += dt * 260;
      } else {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        if (pt.kind === 'confetti') {
          pt.vy += 155 * dt;
          pt.rotation = (pt.rotation ?? 0) + (pt.vRot ?? 5) * dt;
        }
      }
      pt.alpha = Math.max(0, 1 - pt.life / pt.maxLife);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i]!;
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
    }
  }

  private checkVictoryCondition(): void {
    if (this.victoryFreezeTimer > 0 || this.dirt.getDirtLeft() > 0) {
      return;
    }

    if (this.winTimerEnabled) {
      if (!this.isCountdownActive) {
        this.startWinCountdown();
      }
    } else {
      this.triggerLevelVictory();
    }
  }

  private startWinCountdown(): void {
    this.isCountdownActive = true;
    this.winTimerRemainingSec = this.winTimerDurationSec;
    this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
    this.trashRainTimer = 0;
    this.projectiles = [];
    this.sound.playCountdownStart();
    this.emitSnapshot();
  }

  private cancelWinCountdown(): void {
    this.isCountdownActive = false;
    this.winTimerRemainingSec = 0;
    this.lastCountdownWholeSecond = -1;
  }

  private triggerLevelVictory(): void {
    this.cancelWinCountdown();
    this.trashRainTimer = 0;
    this.projectiles = [];

    this.wins += 1;
    const reachedTargetWins = !this.hasCelebratedCurrentGoal && this.wins >= this.targetWins;
    if (this.wins >= this.targetWins) {
      this.hasCelebratedCurrentGoal = true;
    }

    const nextLevel = this.infiniteLevels
      ? this.currentLevel + 1
      : this.currentLevel < this.maxLevels
        ? this.currentLevel + 1
        : 1;

    this.victoryFreezeTimer = reachedTargetWins ? 3.5 : 2.3;
    this.pendingNextLevel = nextLevel;

    this.sound.playVictoryFanfare(reachedTargetWins);
    this.spawnCelebrationConfetti(reachedTargetWins ? 95 : 48);

    this.onVictory?.({
      completedLevel: this.currentLevel,
      nextLevel,
      wins: this.wins,
      targetWins: this.targetWins,
      reachedTargetWins,
    });
    this.emitSnapshot();
  }

  // ==========================================================================
  // Renderizado Estilo 3D con Sombras, Brillos Especulares y Partículas
  // ==========================================================================

  private render(): void {
    const ctx = this.ctx;
    const scaleX = this.canvas.width / STAGE_WIDTH;
    const scaleY = this.canvas.height / STAGE_HEIGHT;

    ctx.save();
    ctx.scale(scaleX, scaleY);

    // 1. Piso base de baldosas brillantes pre-renderizado
    ctx.drawImage(this.floorCacheCanvas, 0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // 2. Reflejo de luz diagonal animado sobre las baldosas limpias
    this.drawAnimatedFloorSheen(ctx);

    // 3. Capa de suciedad en tiempo real (barro, derrames y polvo)
    this.dirt.drawOnto(ctx);

    // 4. Estela luminosa de limpieza del robot
    for (const pt of this.trailPoints) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.alpha);
      const grad = ctx.createRadialGradient(pt.x, pt.y, 2, pt.x, pt.y, pt.radius);
      grad.addColorStop(0, pt.color);
      grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5. Indicador de destino cuando el streamer guía con el ratón / pantalla táctil
    if (this.pointerActive) {
      ctx.save();
      ctx.strokeStyle = 'rgba(57, 255, 20, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(
        this.pointerX,
        this.pointerY,
        11 + Math.sin(this.elapsedSec * 8) * 2.5,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.restore();
    }

    // 6. Dibujar escuadrón de Mini-Robots (`ROBOT_SQUAD`)
    for (const bot of this.miniRobots) {
      this.drawMiniRobot(ctx, bot);
    }

    // 7. Dibujar Robot Aspiradora Principal en estilo 3D
    this.drawMainRobot(ctx);

    // 8. Dibujar proyectiles en arco 3D (barro, calcetín, lluvia de basura)
    this.drawProjectiles(ctx);

    // 9. Dibujar partículas (espuma, chispas, fuego neón, ondas, confeti)
    this.drawParticles(ctx);

    // 10. Textos flotantes de impacto sobre el escenario
    for (const ft of this.floatingTexts) {
      const alpha = Math.max(0, 1 - ft.life / ft.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '900 15px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(5, 8, 18, 0.92)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private prerenderGlossyTileFloor(level: number): void {
    const ctx = this.floorCacheCtx;
    const theme = FLOOR_THEMES[(level - 1) % FLOOR_THEMES.length]!;

    // Marco exterior oscuro / paredes con perspectiva cenital inclinada
    const wallGrad = ctx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
    wallGrad.addColorStop(0, '#0f172a');
    wallGrad.addColorStop(1, '#090d1a');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    const left = this.dirt.arenaLeft;
    const top = this.dirt.arenaTop;
    const w = this.dirt.arenaWidth;
    const h = this.dirt.arenaHeight;

    // Bisel exterior 3D del zócalo
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(left - 8, top - 8, w + 16, h + 16, 16);
    ctx.fill();

    ctx.strokeStyle = theme.accentBorder;
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Baldosas brillantes con biselado interior
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(left, top, w, h, 10);
    ctx.clip();

    const tileSize = 48;
    for (let y = top, row = 0; y < top + h; y += tileSize, row++) {
      for (let x = left, col = 0; x < left + w; x += tileSize, col++) {
        const isAlt = (row + col) % 2 === 1;
        ctx.fillStyle = isAlt ? theme.tileAlt : theme.tileLight;
        ctx.fillRect(x, y, tileSize, tileSize);

        // Brillo superior izquierdo de cada baldosa (efecto 3D cerámico)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
        ctx.fillRect(x + 1, y + 1, tileSize - 2, 3);
        ctx.fillRect(x + 1, y + 1, 3, tileSize - 2);

        // Junta / fraguado de baldosa
        ctx.strokeStyle = theme.grout;
        ctx.lineWidth = 1.1;
        ctx.strokeRect(x, y, tileSize, tileSize);
      }
    }

    // Sombra interior superior e izquierda del zócalo (oclusión ambiental 3D)
    const topShadow = ctx.createLinearGradient(0, top, 0, top + 24);
    topShadow.addColorStop(0, 'rgba(15, 23, 42, 0.36)');
    topShadow.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = topShadow;
    ctx.fillRect(left, top, w, 24);

    const leftShadow = ctx.createLinearGradient(left, 0, left + 18, 0);
    leftShadow.addColorStop(0, 'rgba(15, 23, 42, 0.28)');
    leftShadow.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = leftShadow;
    ctx.fillRect(left, top, 18, h);

    ctx.restore();
  }

  private drawAnimatedFloorSheen(ctx: CanvasRenderingContext2D): void {
    const left = this.dirt.arenaLeft;
    const top = this.dirt.arenaTop;
    const w = this.dirt.arenaWidth;
    const h = this.dirt.arenaHeight;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(left, top, w, h, 10);
    ctx.clip();

    const sweepOffset = ((this.elapsedSec * 90) % (w + h + 260)) - 130;
    const sheenGrad = ctx.createLinearGradient(
      left + sweepOffset - 120,
      top,
      left + sweepOffset + 120,
      top + 240,
    );
    sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sheenGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.34)');
    sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

    ctx.fillStyle = sheenGrad;
    ctx.fillRect(left, top, w, h);
    ctx.restore();
  }

  private drawMainRobot(ctx: CanvasRenderingContext2D): void {
    const isShrunk = this.shrinkTimer > 0;
    const isJammed = this.sockJamTimer > 0;
    const isTurbo = this.turboBoostTimer > 0;
    const isMop = this.mopModeTimer > 0;
    const isReversed = this.reverseControlsTimer > 0;
    const r = this.baseRadius * (isShrunk ? 0.5 : 1);

    ctx.save();
    ctx.translate(this.robotX, this.robotY);

    // 1. Sombra proyectada 3D debajo del chasis
    ctx.fillStyle = 'rgba(4, 9, 20, 0.44)';
    ctx.beginPath();
    ctx.arc(4, 7, r * 1.06, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(this.robotAngle);

    // 2. Accesorio de Modo Mopa Gigante (`MOP_MODE` — 3x de ancho)
    if (isMop) {
      const mopHalf = r * 2.9;
      ctx.save();
      ctx.shadowColor = '#2dd4bf';
      ctx.shadowBlur = 16;
      const mopGrad = ctx.createLinearGradient(0, -mopHalf, 0, mopHalf);
      mopGrad.addColorStop(0, '#0d9488');
      mopGrad.addColorStop(0.5, '#5eead4');
      mopGrad.addColorStop(1, '#0d9488');
      ctx.fillStyle = mopGrad;
      ctx.beginPath();
      ctx.roundRect(-r * 0.72, -mopHalf, r * 0.62, mopHalf * 2, 9);
      ctx.fill();

      ctx.strokeStyle = '#ccfbf1';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // 3. Cepillos laterales delanteros giratorios (izquierdo y derecho)
    const brushOffsets = [
      { bx: r * 0.62, by: -r * 0.64, dir: 1 },
      { bx: r * 0.62, by: r * 0.64, dir: -1 },
    ];
    for (const b of brushOffsets) {
      ctx.save();
      ctx.translate(b.bx, b.by);
      ctx.rotate(this.brushSpinAngle * b.dir);
      ctx.strokeStyle = isJammed ? '#fb7185' : isTurbo ? '#fb923c' : '#22d3ee';
      ctx.lineWidth = Math.max(1.6, r * 0.075);
      ctx.lineCap = 'round';
      const bristleLen = r * 0.56;
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * bristleLen, Math.sin(ang) * bristleLen);
        ctx.stroke();
      }
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Calcetín / cable enredado visible cuando `SOCK_JAM` está activo
    if (isJammed) {
      ctx.save();
      ctx.translate(r * 0.72, r * 0.25);
      ctx.rotate(Math.sin(this.elapsedSec * 22) * 0.2);
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.roundRect(-8, -5, 18, 10, 5);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-3, -5, 4, 10);
      ctx.restore();
    }

    // 4. Cuerpo cilíndrico 3D del Robot Aspiradora
    const bodyGrad = ctx.createRadialGradient(-r * 0.28, -r * 0.28, r * 0.12, 0, 0, r);
    bodyGrad.addColorStop(0, '#334155');
    bodyGrad.addColorStop(0.68, '#1e293b');
    bodyGrad.addColorStop(1, '#090d16');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Parachoques frontal metálico (bumper)
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = Math.max(2, r * 0.11);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.91, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();

    // Anillo LED Neón de estado
    const ledColor = isJammed
      ? Math.floor(this.elapsedSec * 10) % 2 === 0
        ? '#ef4444'
        : '#fca5a5'
      : isTurbo
        ? '#f97316'
        : isMop
          ? '#2dd4bf'
          : isReversed
            ? '#c084fc'
            : '#39ff14';

    ctx.save();
    ctx.shadowColor = ledColor;
    ctx.shadowBlur = 13;
    ctx.strokeStyle = ledColor;
    ctx.lineWidth = Math.max(2.2, r * 0.12);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Torreta láser LIDAR central + brillo especular
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fill();

    // Indicador luminoso frontal de dirección
    ctx.fillStyle = ledColor;
    ctx.beginPath();
    ctx.arc(r * 0.42, 0, Math.max(2, r * 0.11), 0, Math.PI * 2);
    ctx.fill();

    // Brillo de cristal superior
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.24, -r * 0.26, r * 0.32, r * 0.16, -0.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // 5. Burbuja de Escudo Azul (`SHIELD_BUBBLE`)
    if (this.shieldCharges > 0) {
      const shieldR = r * 1.42 + Math.sin(this.elapsedSec * 5) * 2;
      const shieldGrad = ctx.createRadialGradient(0, 0, r * 0.7, 0, 0, shieldR);
      shieldGrad.addColorStop(0, 'rgba(56, 189, 248, 0.04)');
      shieldGrad.addColorStop(0.8, 'rgba(56, 189, 248, 0.22)');
      shieldGrad.addColorStop(1, 'rgba(125, 211, 252, 0.62)');

      ctx.fillStyle = shieldGrad;
      ctx.beginPath();
      ctx.arc(0, 0, shieldR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, shieldR, this.elapsedSec * 1.6, this.elapsedSec * 1.6 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Orbes orbitando que indican las cargas de bloqueo restantes
      for (let c = 0; c < this.shieldCharges; c++) {
        const orbAng = this.elapsedSec * 3 + (c / this.shieldCharges) * Math.PI * 2;
        const ox = Math.cos(orbAng) * shieldR;
        const oy = Math.sin(orbAng) * shieldR;
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(ox, oy, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Estrellas mareadas cuando `REVERSE_CONTROLS` está activo
    if (isReversed) {
      for (let s = 0; s < 3; s++) {
        const ang = this.elapsedSec * 5 + (s / 3) * Math.PI * 2;
        const sx = Math.cos(ang) * (r * 0.95);
        const sy = -r - 10 + Math.sin(ang) * 5;
        ctx.fillStyle = '#e879f9';
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 7. Etiqueta de alerta directa sobre el robot si el cepillo está atascado
    if (isJammed) {
      ctx.font = '900 11px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#090d16';
      ctx.strokeText('¡CEPILLO ATASCADO!', 0, -r - 12);
      ctx.fillStyle = '#fda4af';
      ctx.fillText('¡CEPILLO ATASCADO!', 0, -r - 12);
    }

    ctx.restore();
  }

  private drawMiniRobot(ctx: CanvasRenderingContext2D, bot: MiniRobotHelper): void {
    const r = bot.radius;
    ctx.save();
    ctx.translate(bot.x, bot.y);

    // Sombra
    ctx.fillStyle = 'rgba(4, 9, 20, 0.38)';
    ctx.beginPath();
    ctx.arc(2.5, 4.5, r * 1.04, 0, Math.PI * 2);
    ctx.fill();

    // Cepillos giratorios frontales
    ctx.save();
    ctx.rotate(bot.angle);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(r * 0.62, side * r * 0.58);
      ctx.rotate(bot.brushAngle * side);
      ctx.strokeStyle = bot.color;
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Chasis mini-robot
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = bot.color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Avatar circular del espectador encima del mini-robot (si cargó)
    if (bot.avatarImg && bot.avatarImg.complete && bot.avatarImg.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(bot.avatarImg, -r * 0.52, -r * 0.52, r * 1.04, r * 1.04);
      ctx.restore();
    }

    // Etiqueta con @nombre del espectador
    const label = bot.ownerName.length > 13 ? `${bot.ownerName.slice(0, 12)}…` : bot.ownerName;
    ctx.font = '800 9.5px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(6, 9, 19, 0.92)';
    ctx.strokeText(label, 0, -r - 6);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(label, 0, -r - 6);

    ctx.restore();
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.projectiles) {
      if (p.progress < 0) continue;
      const t = Math.min(1, Math.max(0, p.progress));
      const groundX = p.startX + (p.targetX - p.startX) * t;
      const groundY = p.startY + (p.targetY - p.startY) * t;
      const arcHeight = Math.sin(t * Math.PI) * 85;

      // Sombra en el suelo
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
      ctx.beginPath();
      ctx.arc(groundX, groundY, p.size * 0.45 * (0.5 + t * 0.5), 0, Math.PI * 2);
      ctx.fill();

      // Objeto volando en parábola 3D
      ctx.translate(groundX, groundY - arcHeight);
      ctx.rotate(p.rotation);
      const scale = 0.8 + Math.sin(t * Math.PI) * 0.45;
      ctx.scale(scale, scale);

      if (p.kind === 'mud') {
        ctx.fillStyle = '#5c3417';
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'sock') {
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.roundRect(-12, -6, 24, 12, 6);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-3, -6, 5, 12);
      } else {
        ctx.fillStyle = p.variant % 2 === 0 ? '#f8fafc' : '#fb923c';
        ctx.fillRect(-8, -6, 16, 12);
      }
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const pt of this.particles) {
      ctx.save();
      ctx.globalAlpha = pt.alpha;
      if (pt.kind === 'shockwave') {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pt.kind === 'confetti') {
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rotation ?? 0);
        ctx.fillStyle = pt.color;
        ctx.fillRect(-pt.size * 0.6, -pt.size * 0.35, pt.size * 1.2, pt.size * 0.7);
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // ==========================================================================
  // Utilidades de Partículas, Entrada Manual y Eventos
  // ==========================================================================

  private spawnShockwave(x: number, y: number, color: string, maxRadius: number): void {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 14,
      alpha: 0.95,
      life: 0,
      maxLife: Math.max(0.28, maxRadius / 280),
      color,
      kind: 'shockwave',
    });
  }

  private spawnBurstParticles(
    x: number,
    y: number,
    color: string,
    count: number,
    kind: VisualParticle['kind'],
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 165;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: kind === 'foam' ? 4 + Math.random() * 7 : 2.8 + Math.random() * 4.5,
        alpha: 1,
        life: 0,
        maxLife: 0.42 + Math.random() * 0.38,
        color,
        kind,
      });
    }
  }

  private spawnCelebrationConfetti(count: number): void {
    const palette = ['#39ff14', '#22d3ee', '#e879f9', '#fbbf24', '#fb7185', '#ffffff'];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: 40 + Math.random() * (STAGE_WIDTH - 80),
        y: 160 + Math.random() * 260,
        vx: (Math.random() - 0.5) * 220,
        vy: -140 - Math.random() * 180,
        size: 6 + Math.random() * 5,
        alpha: 1,
        life: 0,
        maxLife: 1.8 + Math.random() * 1.1,
        color: palette[i % palette.length]!,
        kind: 'confetti',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 12,
      });
    }
  }

  private addFloatingText(text: string, x: number, y: number, color: string): void {
    const clampedX = Math.max(85, Math.min(STAGE_WIDTH - 85, x));
    const clampedY = Math.max(175, Math.min(STAGE_HEIGHT - 45, y));
    this.floatingTexts.push({
      text,
      x: clampedX,
      y: clampedY,
      vy: -36,
      life: 0,
      maxLife: 1.35,
      color,
    });
  }

  private loadOptionalAvatarImage(url?: string | null): HTMLImageElement | null {
    if (!url || !url.trim()) return null;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    return img;
  }

  private readManualInputVector(): { x: number; y: number; active: boolean } {
    let x = 0;
    let y = 0;
    if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft')) x -= 1;
    if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) x += 1;
    if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) y -= 1;
    if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) y += 1;

    if (x === 0 && y === 0) {
      return { x: 0, y: 0, active: false };
    }
    const len = Math.hypot(x, y);
    return { x: x / len, y: y / len, active: true };
  }

  private toVirtualCoords(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const rx = rect.width > 0 ? (clientX - rect.left) / rect.width : 0.5;
    const ry = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
    return {
      x: rx * STAGE_WIDTH,
      y: ry * STAGE_HEIGHT,
    };
  }

  private bindInputEvents(): void {
    window.addEventListener('keydown', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (
        ev.code === 'KeyW' ||
        ev.code === 'KeyA' ||
        ev.code === 'KeyS' ||
        ev.code === 'KeyD' ||
        ev.code === 'ArrowUp' ||
        ev.code === 'ArrowDown' ||
        ev.code === 'ArrowLeft' ||
        ev.code === 'ArrowRight'
      ) {
        this.sound.unlock();
        this.pressedKeys.add(ev.code);
      }
    });

    window.addEventListener('keyup', (ev) => {
      this.pressedKeys.delete(ev.code);
    });

    window.addEventListener('blur', () => {
      this.pressedKeys.clear();
      this.pointerActive = false;
    });

    this.canvas.addEventListener('pointerdown', (ev) => {
      this.sound.unlock();
      this.pointerActive = true;
      const pos = this.toVirtualCoords(ev.clientX, ev.clientY);
      this.pointerX = pos.x;
      this.pointerY = pos.y;
      this.canvas.setPointerCapture(ev.pointerId);
    });

    this.canvas.addEventListener('pointermove', (ev) => {
      if (!this.pointerActive) return;
      const pos = this.toVirtualCoords(ev.clientX, ev.clientY);
      this.pointerX = pos.x;
      this.pointerY = pos.y;
    });

    const releasePointer = (): void => {
      this.pointerActive = false;
    };
    this.canvas.addEventListener('pointerup', releasePointer);
    this.canvas.addEventListener('pointercancel', releasePointer);
  }

  private emitSnapshot(): void {
    this.onSnapshot?.(this.getSnapshot());
  }
}
