import type { SoundEngine } from './SoundEngine';
import type {
  ActiveEffectView,
  LavaClimbActionKey,
  LavaHudSnapshot,
  RunOutcomePayload,
  StreamerPreferences,
  ViewerAttribution,
} from './types';

export interface LavaEngineCallbacks {
  onHudUpdate: (snapshot: LavaHudSnapshot) => void;
  onStatsChanged: (wins: number, bestHeight: number) => void;
  onRunOutcome: (outcome: RunOutcomePayload) => void;
  onModeChanged?: (isAutoMode: boolean) => void;
  onWinInterrupted?: (username: string) => void;
}

type PlatformKind = 'normal' | 'moving' | 'fragile';

interface PlatformNode {
  index: number;
  height: number; // metros
  baseXNorm: number; // posición base dentro del fuste de la torre
  xNorm: number; // posición actual (-0.78 .. +0.78 dentro del fuste)
  prevXNorm: number; // posición en el frame anterior (arrastre de plataformas móviles)
  widthNorm: number; // fracción del ancho de la torre (equivale al semiancho en xNorm)
  kind: PlatformKind;
  moveRange: number; // amplitud de desplazamiento horizontal en xNorm
  moveSpeed: number; // rad/s
  movePhase: number;
  crumbleTimer: number; // >0 cuenta regresiva al pisar plataforma frágil
  brokenTimer: number; // >0 destruida por meteorito o frágil colapsada (regenera después)
  style: 'obsidian' | 'basalt' | 'gold-milestone' | 'moving-tech' | 'fragile-ember';
}

interface Particle {
  x: number; // mundo X relativo al centro (px a escala 1)
  height: number; // metros
  vx: number; // px/s
  vh: number; // m/s
  size: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'spark' | 'smoke' | 'ice' | 'gold' | 'oil' | 'debris' | 'confetti' | 'bubble';
  rotation?: number;
  vRot?: number;
}

interface FloatingCallout {
  text: string;
  subtext?: string;
  height: number;
  xNorm: number;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface FallingAnvil {
  xNorm: number;
  height: number;
  vy: number; // m/s negativa
  impacted: boolean;
  postImpactTimer: number;
  dropMeters: number;
  viewerName: string;
}

interface FallingMeteor {
  delay: number;
  xNorm: number;
  height: number;
  vxNorm: number;
  vy: number;
  impactHeight: number;
  impacted: boolean;
  knockbackMeters: number;
  viewerName: string;
}

interface LavaBubble {
  xFrac: number; // 0..1 del ancho completo de pantalla
  radius: number;
  phase: number;
  speed: number;
}

interface CameraMetrics {
  width: number;
  height: number;
  isPortrait: boolean;
  centerX: number;
  shaftWidth: number;
  pxPerMeter: number;
  climberScreenAnchorY: number;
}

const PLATFORM_STEP_METERS = 5;
const DANGER_THRESHOLD_METERS = 50;
const CLIMBER_HALF_WIDTH_NORM = 0.085;
const SHAFT_X_LIMIT = 0.92;
const MANUAL_GRAVITY = 64; // m/s^2
const MANUAL_JUMP_VY = 29.8; // alcanza ~6.9m (supera cómodamente escalones de 5m)
const MANUAL_DOUBLE_JUMP_VY = 26.8; // ~5.6m extra
const MANUAL_WALL_JUMP_VY = 28.6;
const MANUAL_WALL_JUMP_VX = 1.75;
const MANUAL_WALL_SLIDE_MAX_FALL = -9.5;
const MANUAL_MAX_FALL_SPEED = -48;
const COYOTE_TIME_SEC = 0.12;
const JUMP_BUFFER_SEC = 0.13;
const FRAGILE_CRUMBLE_SEC = 0.58;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function numParam(params: Record<string, unknown>, key: string, fallback: number): number {
  const raw = params[key];
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Motor Canvas 2D a 60 FPS para "Lava Climb TikTok".
 * Ocupa el 100% de la ventana (`100vw x 100vh`) adaptando dinámicamente el encuadre panorámico
 * en horizontal (16:9) y vertical (9:16), con cámara inteligente que sigue al escalador y la lava.
 */
export class LavaClimbEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sound: SoundEngine;
  private readonly callbacks: LavaEngineCallbacks;

  private prefs: StreamerPreferences;
  private subscriptionLocked = true;
  private rafId: number | null = null;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private lastHudPushMs = 0;

  // Dimensiones CSS del viewport 100vw x 100vh
  private viewWidth = 1280;
  private viewHeight = 720;
  private dpr = 1;

  // Estado principal de la partida
  private isAutoMode = false; // Inicia en Modo Manual por defecto
  private hasStartedManualRun = false;
  private climberHeight = 0;
  private climberXNorm = 0;
  private climbPhase = 0; // 0..1 progreso del salto entre plataforma actual y siguiente (modo Auto)
  private currentStepIndex = 0;
  private lavaHeight = -34;
  private cameraCenterHeight = 16;
  private lives = 1;
  private wins = 0;
  private bestHeight = 0;
  private runDurationSec = 0;
  private runResetLockTimer = 0;
  private invincibleTimer = 0;

  // Temporizador de Suspenso (Win Countdown al llegar a la cima)
  private isCountdownActive = false;
  private winTimerRemainingSec = 0;
  private lastCountdownWholeSecond = -1;

  // Entrada manual y física arcade (Modo Manual)
  private inputLeft = false;
  private inputRight = false;
  private jumpHeld = false;
  private jumpBufferTimer = 0;
  private climberVxNorm = 0;
  private climberVy = 0;
  private isGrounded = true;
  private groundedPlatformIndex: number | null = 0;
  private coyoteTimer = 0;
  private airJumpsLeft = 1;
  private wallSlideDir: -1 | 0 | 1 = 0;
  private wallJumpLockTimer = 0;
  private facingDir: -1 | 1 = 1;
  private jumpAnimSquash = 0; // >0 estiramiento al despegar, <0 compresión al aterrizar

  // Desplazamientos suaves por acciones
  private boostMetersPending = 0;
  private jetpackMetersPending = 0;
  private jetpackActive = false;
  private lavaShiftPending = 0; // positivo = erupción sube, negativo = criogénico baja
  private fallMetersPending = 0;

  // Temporizadores y cargas de efectos activos
  private magicEscalatorTimer = 0;
  private magicEscalatorDuration = 15;
  private freezeTimer = 0;
  private freezeDuration = 4;
  private slipperyTimer = 0;
  private slipperyDuration = 12;
  private cryoLavaTimer = 0;
  private heatShieldCharges = 0;
  private squashTimer = 0;
  private cryoBeamTimer = 0;
  private eruptionFlashTimer = 0;

  // Sacudida de cámara y flash
  private shakeIntensity = 0;
  private flashColor: string | null = null;
  private flashAlpha = 0;

  // Mundo procedural
  private platforms = new Map<number, PlatformNode>();
  private particles: Particle[] = [];
  private callouts: FloatingCallout[] = [];
  private anvils: FallingAnvil[] = [];
  private meteors: FallingMeteor[] = [];
  private lavaBubbles: LavaBubble[] = [];

  private readonly onWindowResize = (): void => {
    this.resizeCanvas();
  };

  constructor(
    canvas: HTMLCanvasElement,
    prefs: StreamerPreferences,
    sound: SoundEngine,
    callbacks: LavaEngineCallbacks,
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('No se pudo inicializar el contexto 2D de Canvas');
    }
    this.ctx = context;
    this.prefs = { ...prefs };
    this.sound = sound;
    this.callbacks = callbacks;
    this.wins = prefs.wins;
    this.bestHeight = prefs.bestHeight;
    this.lives = prefs.maxLives;

    this.initLavaBubbles();
    this.resizeCanvas();
    this.resetClimb(false, false);

    window.addEventListener('resize', this.onWindowResize);
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimeMs = performance.now();
    this.pushHudSnapshot();
    const tick = (nowMs: number): void => {
      const rawDt = (nowMs - this.lastTimeMs) / 1000;
      this.lastTimeMs = nowMs;
      const dt = clamp(rawDt, 0.001, 0.05);
      this.update(dt, nowMs);
      this.render();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.onWindowResize);
  }

  public setSubscriptionLocked(locked: boolean): void {
    this.subscriptionLocked = locked;
    if (locked) {
      this.clearManualInput();
      if (this.isCountdownActive) {
        this.cancelWinCountdown();
        this.pushHudSnapshot();
      }
    }
  }

  public isAutoModeEnabled(): boolean {
    return this.isAutoMode;
  }

  public setAutoMode(auto: boolean, announce = true): void {
    if (this.isAutoMode === auto) return;
    this.isAutoMode = auto;
    this.sound.playModeSwitch(auto);

    if (auto) {
      // Transición fluida Manual -> Auto desde la altura actual
      this.hasStartedManualRun = true;
      this.clearManualInput();
      this.climberVxNorm = 0;
      this.climberVy = 0;
      this.isGrounded = false;
      this.groundedPlatformIndex = null;
      this.wallSlideDir = 0;
      this.currentStepIndex = Math.max(0, Math.floor(this.climberHeight / PLATFORM_STEP_METERS));
      this.climbPhase = clamp(
        (this.climberHeight - this.currentStepIndex * PLATFORM_STEP_METERS) / PLATFORM_STEP_METERS,
        0,
        0.95,
      );
      if (announce) {
        this.addCallout('🤖 MODO AUTO', 'ESCALADA AUTOMÁTICA', this.climberHeight + 10, this.climberXNorm, '#c084fc', 1.12);
      }
    } else {
      // Transición fluida Auto -> Manual otorgando control inmediato seguro
      this.currentStepIndex = Math.max(0, Math.floor(this.climberHeight / PLATFORM_STEP_METERS));
      this.climberVxNorm = 0;
      this.climberVy = this.climberHeight > 0.5 ? 11 : 0;
      this.isGrounded = this.climberHeight <= 0.1;
      this.groundedPlatformIndex = this.isGrounded ? 0 : null;
      this.airJumpsLeft = 1;
      this.coyoteTimer = COYOTE_TIME_SEC;
      this.wallSlideDir = 0;
      if (this.climberHeight > 0.5 || this.lavaHeight > -35) {
        this.hasStartedManualRun = true;
      }
      // Garantizar plataforma intacta debajo al tomar el control manual
      const underPlat = this.getOrCreatePlatform(this.currentStepIndex);
      if (underPlat.brokenTimer > 0) {
        underPlat.brokenTimer = 0;
        underPlat.crumbleTimer = 0;
      }
      if (announce) {
        this.addCallout('🎮 MODO MANUAL', 'CONTROLA CON ⬅️➡️ + ESPACIO', this.climberHeight + 10, this.climberXNorm, '#38bdf8', 1.12);
      }
    }

    this.callbacks.onModeChanged?.(this.isAutoMode);
    this.pushHudSnapshot();
  }

  public toggleAutoMode(): boolean {
    this.setAutoMode(!this.isAutoMode, true);
    return this.isAutoMode;
  }

  public setMoveLeft(active: boolean): void {
    this.inputLeft = active;
    if (active && !this.isAutoMode && !this.subscriptionLocked) {
      this.hasStartedManualRun = true;
      this.facingDir = -1;
    }
  }

  public setMoveRight(active: boolean): void {
    this.inputRight = active;
    if (active && !this.isAutoMode && !this.subscriptionLocked) {
      this.hasStartedManualRun = true;
      this.facingDir = 1;
    }
  }

  public pressJump(): void {
    if (this.subscriptionLocked) return;
    this.jumpHeld = true;
    this.jumpBufferTimer = JUMP_BUFFER_SEC;
    if (!this.isAutoMode) {
      this.hasStartedManualRun = true;
    }
  }

  public releaseJump(): void {
    this.jumpHeld = false;
  }

  public clearManualInput(): void {
    this.inputLeft = false;
    this.inputRight = false;
    this.jumpHeld = false;
    this.jumpBufferTimer = 0;
  }

  public applyPreferences(next: StreamerPreferences): void {
    const prevMaxLives = this.prefs.maxLives;
    this.prefs = { ...next };
    this.wins = next.wins;
    this.bestHeight = next.bestHeight;
    if (next.maxLives !== prevMaxLives) {
      this.lives = clamp(this.lives, 1, next.maxLives);
      if (this.climberHeight < 5) {
        this.lives = next.maxLives;
      }
    }

    if (this.isCountdownActive) {
      if (!this.prefs.winTimerEnabled) {
        this.cancelWinCountdown();
        this.handleVictory();
        return;
      }
      if (this.climberHeight < this.prefs.targetHeight) {
        this.cancelWinCountdown();
      } else if (this.winTimerRemainingSec > this.prefs.winTimerDurationSec) {
        this.winTimerRemainingSec = this.prefs.winTimerDurationSec;
        this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
      }
    }

    this.pushHudSnapshot();
  }

  public resetClimb(clearStats = false, emitHud = true): void {
    this.cancelWinCountdown();
    if (clearStats) {
      this.wins = 0;
      this.bestHeight = 0;
      this.callbacks.onStatsChanged(this.wins, this.bestHeight);
    }

    this.climberHeight = 0;
    this.currentStepIndex = 0;
    this.climbPhase = 0;
    this.lavaHeight = -38;
    this.cameraCenterHeight = 14;
    this.lives = this.prefs.maxLives;
    this.runDurationSec = 0;
    this.runResetLockTimer = 0;
    this.invincibleTimer = 0.8;

    this.hasStartedManualRun = this.isAutoMode;
    this.climberVxNorm = 0;
    this.climberVy = 0;
    this.isGrounded = true;
    this.groundedPlatformIndex = 0;
    this.coyoteTimer = 0;
    this.airJumpsLeft = 1;
    this.wallSlideDir = 0;
    this.wallJumpLockTimer = 0;
    this.jumpBufferTimer = 0;
    this.jumpAnimSquash = 0;

    this.boostMetersPending = 0;
    this.jetpackMetersPending = 0;
    this.jetpackActive = false;
    this.lavaShiftPending = 0;
    this.fallMetersPending = 0;

    this.magicEscalatorTimer = 0;
    this.freezeTimer = 0;
    this.slipperyTimer = 0;
    this.cryoLavaTimer = 0;
    this.heatShieldCharges = 0;
    this.squashTimer = 0;
    this.cryoBeamTimer = 0;
    this.eruptionFlashTimer = 0;

    this.anvils = [];
    this.meteors = [];
    this.platforms.clear();

    const firstPlat = this.getOrCreatePlatform(0);
    this.climberXNorm = firstPlat.xNorm;
    if (emitHud) {
      this.pushHudSnapshot();
    }
  }

  /**
   * Ejecuta cualquiera de las 10 acciones oficiales de "Lava Climb TikTok".
   */
  public executeAction(
    actionKey: LavaClimbActionKey,
    viewer: ViewerAttribution,
    params: Record<string, unknown> = {},
  ): void {
    if (this.subscriptionLocked || this.runResetLockTimer > 0) return;

    // Cualquier regalo o acción en vivo inicia inmediatamente la carrera en modo manual
    this.hasStartedManualRun = true;

    const userTag = `@${viewer.username.replace(/^@+/, '') || 'espectador'}`;

    switch (actionKey) {
      case 'CLIMB_BOOST_25M': {
        const meters = numParam(params, 'meters', 25);
        this.boostMetersPending += meters;
        this.freezeTimer = 0; // el impulso libera del hielo
        this.sound.playBoost();
        this.spawnBurst(this.climberXNorm, this.climberHeight, 26, '#22d3ee', 'spark', 180, 26);
        this.spawnBurst(this.climberXNorm, this.climberHeight, 12, '#34d399', 'gold', 130, 18);
        this.addCallout(`⚡ +${Math.round(meters)}m IMPULSO!`, userTag, this.climberHeight + 8, this.climberXNorm, '#22d3ee', 1.15);
        break;
      }

      case 'JETPACK_FLIGHT_100M': {
        const meters = numParam(params, 'meters', 100);
        this.jetpackMetersPending += meters;
        this.jetpackActive = true;
        this.freezeTimer = 0;
        this.squashTimer = 0;
        this.fallMetersPending = 0;
        this.sound.playJetpack();
        this.triggerFlash('rgba(56, 189, 248, 0.25)');
        this.shakeIntensity = Math.max(this.shakeIntensity, 6);
        this.spawnBurst(this.climberXNorm, this.climberHeight, 36, '#38bdf8', 'spark', 220, -24);
        this.addCallout(`🚀 JETPACK +${Math.round(meters)}m!`, `${userTag} · INMUNE`, this.climberHeight + 10, this.climberXNorm, '#38bdf8', 1.3);
        break;
      }

      case 'COOL_DOWN_LAVA': {
        const dropMeters = numParam(params, 'meters', 80);
        this.lavaShiftPending -= dropMeters;
        this.cryoLavaTimer = 5.5;
        this.cryoBeamTimer = 1.35;
        this.sound.playCryoLava();
        this.triggerFlash('rgba(103, 232, 249, 0.28)');
        for (let i = 0; i < 42; i++) {
          this.particles.push({
            x: (Math.random() - 0.5) * this.viewWidth * 0.72,
            height: this.lavaHeight + Math.random() * 14,
            vx: (Math.random() - 0.5) * 140,
            vh: 12 + Math.random() * 26,
            size: 5 + Math.random() * 8,
            life: 0,
            maxLife: 1.0 + Math.random() * 0.7,
            color: Math.random() < 0.5 ? '#67e8f9' : '#e0f2fe',
            kind: 'ice',
          });
        }
        this.addCallout(`🧊 LAVA -${Math.round(dropMeters)}m!`, userTag, Math.max(this.lavaHeight + 12, this.climberHeight - 10), 0, '#67e8f9', 1.25);
        break;
      }

      case 'MAGIC_ESCALATOR': {
        const duration = numParam(params, 'duration', 15);
        this.magicEscalatorDuration = Math.max(this.magicEscalatorDuration, duration);
        this.magicEscalatorTimer = Math.max(this.magicEscalatorTimer, duration);
        this.sound.playMagicEscalator();
        this.triggerFlash('rgba(250, 204, 21, 0.22)');
        this.spawnBurst(this.climberXNorm, this.climberHeight, 30, '#facc15', 'gold', 170, 22);
        this.addCallout(`✨ ESCALERA MÁGICA ${Math.round(duration)}s!`, userTag, this.climberHeight + 9, this.climberXNorm, '#fde047', 1.2);
        break;
      }

      case 'HEAT_SHIELD': {
        const charges = Math.max(1, Math.round(numParam(params, 'charges', 1)));
        this.heatShieldCharges = Math.min(3, this.heatShieldCharges + charges);
        this.sound.playShield(false);
        this.spawnBurst(this.climberXNorm, this.climberHeight, 24, '#34d399', 'spark', 150, 12);
        this.addCallout(`🛡️ ESCUDO TÉRMICO (×${this.heatShieldCharges})`, userTag, this.climberHeight + 8, this.climberXNorm, '#34d399', 1.15);
        break;
      }

      case 'RISE_LAVA_60M': {
        const riseMeters = numParam(params, 'meters', 60);
        if (this.isCountdownActive) {
          this.interruptWinCountdown(viewer.username, 25);
        }
        this.lavaShiftPending += riseMeters;
        this.cryoLavaTimer = 0;
        this.eruptionFlashTimer = 1.1;
        this.shakeIntensity = Math.max(this.shakeIntensity, 16);
        this.sound.playLavaEruption();
        this.triggerFlash('rgba(249, 115, 22, 0.34)');
        for (let i = 0; i < 48; i++) {
          this.particles.push({
            x: (Math.random() - 0.5) * this.viewWidth * 0.85,
            height: this.lavaHeight + Math.random() * 8,
            vx: (Math.random() - 0.5) * 160,
            vh: 25 + Math.random() * 48,
            size: 5 + Math.random() * 9,
            life: 0,
            maxLife: 0.9 + Math.random() * 0.7,
            color: Math.random() < 0.5 ? '#fb923c' : '#fde047',
            kind: 'spark',
          });
        }
        this.addCallout(`🌋 ¡ERUPCIÓN +${Math.round(riseMeters)}m!`, userTag, Math.max(this.lavaHeight + 16, this.climberHeight - 14), 0, '#fb923c', 1.3);
        break;
      }

      case 'DROP_ANVIL': {
        const dropMeters = numParam(params, 'meters', 40);
        if (this.jetpackActive) {
          this.sound.playShield(false);
          this.addCallout('🚀 ¡YUNQUE ESQUIVADO!', 'JETPACK INMUNE', this.climberHeight + 10, this.climberXNorm, '#38bdf8', 1.1);
          break;
        }
        if (this.isCountdownActive) {
          this.interruptWinCountdown(viewer.username, 18);
        }
        this.anvils.push({
          xNorm: this.climberXNorm,
          height: this.climberHeight + 52,
          vy: -118,
          impacted: false,
          postImpactTimer: 0,
          dropMeters,
          viewerName: userTag,
        });
        this.addCallout('🔨 ¡CUIDADO ARRIBA!', userTag, this.climberHeight + 18, this.climberXNorm, '#fb7185', 1.05);
        break;
      }

      case 'FREEZE_CLIMBER': {
        const duration = numParam(params, 'duration', 4);
        if (this.jetpackActive) {
          this.sound.playShield(false);
          this.addCallout('🚀 ¡INMUNE AL HIELO!', 'JETPACK ACTIVO', this.climberHeight + 10, this.climberXNorm, '#38bdf8', 1.1);
          break;
        }
        if (this.isCountdownActive) {
          this.interruptWinCountdown(viewer.username, 25);
        }
        this.freezeDuration = duration;
        this.freezeTimer = Math.max(this.freezeTimer, duration);
        this.sound.playFreeze();
        this.triggerFlash('rgba(165, 243, 252, 0.25)');
        this.shakeIntensity = Math.max(this.shakeIntensity, 7);
        this.spawnBurst(this.climberXNorm, this.climberHeight, 28, '#bae6fd', 'ice', 160, 10);
        this.addCallout(`❄️ ¡CONGELADO ${Math.round(duration)}s!`, userTag, this.climberHeight + 9, this.climberXNorm, '#a5f3fc', 1.2);
        break;
      }

      case 'SLIPPERY_STEPS': {
        const duration = numParam(params, 'duration', 12);
        if (this.isCountdownActive) {
          this.interruptWinCountdown(viewer.username, 25);
        }
        this.slipperyDuration = duration;
        this.slipperyTimer = Math.max(this.slipperyTimer, duration);
        this.sound.playOilSplash();
        this.spawnBurst(this.climberXNorm, this.climberHeight, 26, '#a855f7', 'oil', 150, 8);
        this.addCallout(`🛢️ ¡ESCALONES CON ACEITE ${Math.round(duration)}s!`, userTag, this.climberHeight + 9, this.climberXNorm, '#e879f9', 1.15);
        break;
      }

      case 'METEOR_BARRAGE': {
        const totalDrop = numParam(params, 'meters', 75);
        const count = Math.max(1, Math.round(numParam(params, 'count', 3)));
        if (this.jetpackActive) {
          this.sound.playShield(false);
          this.addCallout('🚀 ¡METEORITOS BLOQUEADOS!', 'JETPACK INMUNE', this.climberHeight + 10, this.climberXNorm, '#38bdf8', 1.15);
          break;
        }
        if (this.isCountdownActive) {
          this.interruptWinCountdown(viewer.username, 18);
        }
        const perMeteorDrop = totalDrop / count;
        for (let i = 0; i < count; i++) {
          const fromLeft = i % 2 === 0;
          const startX = fromLeft ? -1.45 : 1.45;
          const targetX = clamp(this.climberXNorm + (i - 1) * 0.22, -0.7, 0.7);
          const travelTime = 0.48;
          this.meteors.push({
            delay: i * 0.24,
            xNorm: startX,
            height: this.climberHeight + 62 + i * 6,
            vxNorm: (targetX - startX) / travelTime,
            vy: -62 / travelTime,
            impactHeight: this.climberHeight,
            impacted: false,
            knockbackMeters: perMeteorDrop,
            viewerName: userTag,
          });
        }
        this.addCallout(`☄️ ¡LLUVIA DE ${count} METEORITOS!`, userTag, this.climberHeight + 18, 0, '#ef4444', 1.25);
        break;
      }
    }

    this.pushHudSnapshot();
  }

  private resizeCanvas(): void {
    this.viewWidth = Math.max(320, window.innerWidth);
    this.viewHeight = Math.max(320, window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.viewWidth * this.dpr);
    this.canvas.height = Math.floor(this.viewHeight * this.dpr);
    this.canvas.style.width = `${this.viewWidth}px`;
    this.canvas.style.height = `${this.viewHeight}px`;
  }

  private computeCamera(): CameraMetrics {
    const isPortrait = this.viewHeight > this.viewWidth;
    // En 16:9 dejamos un fuste central imponente despejado entre columnas laterales de regalos;
    // en 9:16 centramos la torre manteniendo márgenes limpios para las tarjetas compactas de borde.
    const shaftWidth = isPortrait
      ? clamp(this.viewWidth * 0.5, 190, 340)
      : clamp(this.viewWidth * 0.34, 280, 480);

    // Escala vertical adaptativa: muestra ~76m en 16:9 y ~88m en 9:16
    const visibleMeters = isPortrait ? 88 : 76;
    const pxPerMeter = this.viewHeight / visibleMeters;

    // Ancla vertical donde se sitúa la referencia del escalador (40% desde arriba en 16:9, 43% en 9:16)
    const climberScreenAnchorY = this.viewHeight * (isPortrait ? 0.43 : 0.4);

    return {
      width: this.viewWidth,
      height: this.viewHeight,
      isPortrait,
      centerX: this.viewWidth * 0.5,
      shaftWidth,
      pxPerMeter,
      climberScreenAnchorY,
    };
  }

  private heightToScreenY(height: number, cam: CameraMetrics): number {
    return cam.climberScreenAnchorY + (this.cameraCenterHeight - height) * cam.pxPerMeter;
  }

  private initLavaBubbles(): void {
    this.lavaBubbles = [];
    for (let i = 0; i < 24; i++) {
      this.lavaBubbles.push({
        xFrac: Math.random(),
        radius: 6 + Math.random() * 14,
        phase: Math.random() * Math.PI * 2,
        speed: 1.2 + Math.random() * 1.9,
      });
    }
  }

  private getOrCreatePlatform(index: number): PlatformNode {
    const safeIdx = Math.max(0, index);
    const existing = this.platforms.get(safeIdx);
    if (existing) return existing;

    const height = safeIdx * PLATFORM_STEP_METERS;
    const isMilestone = safeIdx > 0 && height % 100 === 0;
    const widthNorm =
      safeIdx === 0
        ? 0.96
        : isMilestone
          ? 0.9
          : 0.36 + ((safeIdx * 17) % 10) * 0.012;

    const maxCenter = Math.max(0.12, 0.96 - widthNorm);
    // Patrón zig-zag orgánico con determinismo suave dentro del ancho alcanzable
    const wave = Math.sin(safeIdx * 1.37) * 0.56 + Math.cos(safeIdx * 0.61) * 0.14;
    let baseXNorm = safeIdx === 0 || isMilestone ? 0 : clamp(wave, -maxCenter, maxCenter);

    let kind: PlatformKind = 'normal';
    let moveRange = 0;
    let moveSpeed = 0;
    let movePhase = 0;
    let style: PlatformNode['style'] = isMilestone
      ? 'gold-milestone'
      : safeIdx % 2 === 0
        ? 'obsidian'
        : 'basalt';

    if (safeIdx >= 4 && !isMilestone) {
      const hash = ((safeIdx * 2654435761) >>> 0) % 100;
      if (hash < 18) {
        kind = 'moving';
        moveRange = Math.min(0.28, maxCenter * 0.72);
        const safeBaseMax = Math.max(0, maxCenter - moveRange);
        baseXNorm = clamp(baseXNorm, -safeBaseMax, safeBaseMax);
        moveSpeed = 1.15 + ((safeIdx * 13) % 7) * 0.14;
        movePhase = safeIdx * 1.15;
        style = 'moving-tech';
      } else if (hash >= 82 && safeIdx % 2 === 1) {
        kind = 'fragile';
        style = 'fragile-ember';
      }
    }

    const currentX =
      kind === 'moving'
        ? baseXNorm + Math.sin(this.elapsedSec * moveSpeed + movePhase) * moveRange
        : baseXNorm;

    const node: PlatformNode = {
      index: safeIdx,
      height,
      baseXNorm,
      xNorm: currentX,
      prevXNorm: currentX,
      widthNorm,
      kind,
      moveRange,
      moveSpeed,
      movePhase,
      crumbleTimer: 0,
      brokenTimer: 0,
      style,
    };
    this.platforms.set(safeIdx, node);
    return node;
  }

  private ensurePlatformsAround(heightMeters: number): void {
    const centerIdx = Math.max(0, Math.floor(heightMeters / PLATFORM_STEP_METERS));
    const minIdx = Math.max(0, centerIdx - 6);
    const maxIdx = Math.min(
      Math.floor(this.prefs.targetHeight / PLATFORM_STEP_METERS),
      centerIdx + 12,
    );
    for (let i = minIdx; i <= maxIdx; i++) {
      this.getOrCreatePlatform(i);
    }
  }

  private finishVerticalBoostTransition(): void {
    this.currentStepIndex = Math.max(0, Math.floor(this.climberHeight / PLATFORM_STEP_METERS));
    this.climbPhase = (this.climberHeight % PLATFORM_STEP_METERS) / PLATFORM_STEP_METERS;
    if (!this.isAutoMode) {
      this.isGrounded = false;
      this.groundedPlatformIndex = null;
      this.climberVy = 13.5;
      this.airJumpsLeft = 1;
      this.coyoteTimer = COYOTE_TIME_SEC;
      // Asegurar plataforma sólida intacta debajo al finalizar Jetpack/Boost
      const landingPlat = this.getOrCreatePlatform(this.currentStepIndex);
      if (landingPlat.brokenTimer > 0) {
        landingPlat.brokenTimer = 0;
        landingPlat.crumbleTimer = 0;
      }
    }
  }

  private pruneOldPlatforms(): void {
    const minKeep = Math.max(0, Math.floor((this.lavaHeight - 60) / PLATFORM_STEP_METERS));
    for (const key of this.platforms.keys()) {
      if (key < minKeep) {
        this.platforms.delete(key);
      }
    }
  }

  private update(dt: number, nowMs: number): void {
    this.elapsedSec += dt;

    // Decaimiento de efectos visuales siempre activo
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 28);
    }
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.1);
    }
    if (this.cryoBeamTimer > 0) {
      this.cryoBeamTimer = Math.max(0, this.cryoBeamTimer - dt);
    }
    if (this.eruptionFlashTimer > 0) {
      this.eruptionFlashTimer = Math.max(0, this.eruptionFlashTimer - dt);
    }
    if (this.squashTimer > 0) {
      this.squashTimer = Math.max(0, this.squashTimer - dt);
    }
    if (this.invincibleTimer > 0) {
      this.invincibleTimer = Math.max(0, this.invincibleTimer - dt);
    }
    if (Math.abs(this.jumpAnimSquash) > 0.005) {
      this.jumpAnimSquash = lerp(this.jumpAnimSquash, 0, clamp(dt * 14, 0, 1));
    } else {
      this.jumpAnimSquash = 0;
    }

    this.updateParticles(dt);
    this.updateCallouts(dt);

    // Si la suscripción está bloqueada, animamos solo el fondo volcánico y las chispas
    if (this.subscriptionLocked) {
      this.spawnAmbientEmbers(dt, 0.4);
      return;
    }

    if (this.runResetLockTimer > 0) {
      this.runResetLockTimer -= dt;
      this.spawnAmbientEmbers(dt, 0.6);
      if (this.runResetLockTimer <= 0) {
        this.resetClimb(false);
      }
      return;
    }

    // Temporizador de Suspenso en la Cima: sostiene al escalador y pausa la lava hasta 0s o sabotaje
    if (this.isCountdownActive) {
      this.climberHeight = this.prefs.targetHeight;
      this.climberVy = 0;
      this.isGrounded = true;
      this.cameraCenterHeight = lerp(this.cameraCenterHeight, this.climberHeight, clamp(dt * 7.5, 0, 1));
      this.spawnAmbientEmbers(dt, 0.5);

      this.winTimerRemainingSec = Math.max(0, this.winTimerRemainingSec - dt);
      const wholeSec = Math.ceil(this.winTimerRemainingSec);
      if (wholeSec > 0 && wholeSec !== this.lastCountdownWholeSecond) {
        this.lastCountdownWholeSecond = wholeSec;
        this.sound.playCountdownTick(wholeSec <= 5);
      }

      if (this.winTimerRemainingSec <= 0) {
        this.cancelWinCountdown();
        this.handleVictory();
        return;
      }

      if (nowMs - this.lastHudPushMs >= 50) {
        this.lastHudPushMs = nowMs;
        this.pushHudSnapshot();
      }
      return;
    }

    const isRunActive = this.isAutoMode || this.hasStartedManualRun;
    if (isRunActive) {
      this.runDurationSec += dt;
    }

    // Asegurar plataformas generadas alrededor del jugador antes de actualizar físicas
    this.ensurePlatformsAround(this.climberHeight);

    // Actualizar plataformas móviles, frágiles y regeneración de rotas
    for (const plat of this.platforms.values()) {
      plat.prevXNorm = plat.xNorm;
      if (plat.kind === 'moving') {
        plat.xNorm =
          plat.baseXNorm + Math.sin(this.elapsedSec * plat.moveSpeed + plat.movePhase) * plat.moveRange;
      }

      if (plat.brokenTimer > 0) {
        plat.brokenTimer = Math.max(0, plat.brokenTimer - dt);
        if (plat.brokenTimer === 0) {
          plat.crumbleTimer = 0;
        }
      } else if (plat.crumbleTimer > 0) {
        plat.crumbleTimer = Math.max(0, plat.crumbleTimer - dt);
        if (Math.random() < dt * 16) {
          this.spawnBurst(plat.xNorm, plat.height - 0.3, 1, '#f97316', 'debris', 45, -4);
        }
        if (plat.crumbleTimer <= 0) {
          plat.brokenTimer = 4.5;
          this.sound.playPlatformBreak();
          this.spawnBurst(plat.xNorm, plat.height, 10, '#fb923c', 'debris', 130, 8);
          if (this.isGrounded && this.groundedPlatformIndex === plat.index) {
            this.isGrounded = false;
            this.groundedPlatformIndex = null;
            this.coyoteTimer = COYOTE_TIME_SEC;
          }
        }
      }
    }

    // Actualizar temporizadores de efectos activos
    if (this.magicEscalatorTimer > 0) {
      this.magicEscalatorTimer = Math.max(0, this.magicEscalatorTimer - dt);
    }
    if (this.freezeTimer > 0) {
      this.freezeTimer = Math.max(0, this.freezeTimer - dt);
    }
    if (this.slipperyTimer > 0) {
      this.slipperyTimer = Math.max(0, this.slipperyTimer - dt);
    }
    if (this.cryoLavaTimer > 0) {
      this.cryoLavaTimer = Math.max(0, this.cryoLavaTimer - dt);
    }

    // 1. Movimiento del escalador (Prioridad: Jetpack -> Boost -> Caída por impacto -> Manual o Auto)
    if (this.jetpackMetersPending > 0) {
      this.jetpackActive = true;
      this.isGrounded = false;
      this.groundedPlatformIndex = null;
      this.climberVy = 0;
      this.wallSlideDir = 0;
      const climbDelta = Math.min(this.jetpackMetersPending, 48 * dt);
      this.jetpackMetersPending -= climbDelta;
      this.climberHeight += climbDelta;

      if (!this.isAutoMode && (this.inputLeft || this.inputRight)) {
        const steer = (this.inputRight ? 1 : 0) - (this.inputLeft ? 1 : 0);
        this.facingDir = steer > 0 ? 1 : -1;
        this.climberXNorm = clamp(this.climberXNorm + steer * 1.9 * dt, -SHAFT_X_LIMIT, SHAFT_X_LIMIT);
      } else {
        this.climberXNorm = lerp(this.climberXNorm, Math.sin(this.elapsedSec * 7) * 0.16, dt * 8);
      }

      this.currentStepIndex = Math.max(0, Math.floor(this.climberHeight / PLATFORM_STEP_METERS));
      this.climbPhase = (this.climberHeight % PLATFORM_STEP_METERS) / PLATFORM_STEP_METERS;

      // Estela de fuego del jetpack
      for (let i = 0; i < 2; i++) {
        this.particles.push({
          x: this.climberXNorm * this.computeCamera().shaftWidth * 0.5 + (Math.random() - 0.5) * 18,
          height: this.climberHeight - 1.2,
          vx: (Math.random() - 0.5) * 45,
          vh: -22 - Math.random() * 18,
          size: 5 + Math.random() * 6,
          life: 0,
          maxLife: 0.42,
          color: Math.random() < 0.55 ? '#38bdf8' : '#fde047',
          kind: 'spark',
        });
      }

      if (this.jetpackMetersPending <= 0.05) {
        this.jetpackMetersPending = 0;
        this.jetpackActive = false;
        this.finishVerticalBoostTransition();
      }
    } else if (this.boostMetersPending > 0) {
      this.isGrounded = false;
      this.groundedPlatformIndex = null;
      this.climberVy = 0;
      this.wallSlideDir = 0;
      const boostDelta = Math.min(this.boostMetersPending, 45 * dt);
      this.boostMetersPending -= boostDelta;
      this.climberHeight += boostDelta;
      this.currentStepIndex = Math.max(0, Math.floor(this.climberHeight / PLATFORM_STEP_METERS));
      this.climbPhase = (this.climberHeight % PLATFORM_STEP_METERS) / PLATFORM_STEP_METERS;

      if (!this.isAutoMode && (this.inputLeft || this.inputRight)) {
        const steer = (this.inputRight ? 1 : 0) - (this.inputLeft ? 1 : 0);
        this.facingDir = steer > 0 ? 1 : -1;
        this.climberXNorm = clamp(this.climberXNorm + steer * 1.9 * dt, -SHAFT_X_LIMIT, SHAFT_X_LIMIT);
      } else {
        const targetPlat = this.getOrCreatePlatform(this.currentStepIndex);
        this.climberXNorm = lerp(this.climberXNorm, targetPlat.xNorm, dt * 10);
      }

      this.particles.push({
        x: this.climberXNorm * this.computeCamera().shaftWidth * 0.5 + (Math.random() - 0.5) * 20,
        height: this.climberHeight - 0.8,
        vx: (Math.random() - 0.5) * 40,
        vh: -14,
        size: 5 + Math.random() * 4,
        life: 0,
        maxLife: 0.35,
        color: '#22d3ee',
        kind: 'spark',
      });

      if (this.boostMetersPending <= 0.05) {
        this.boostMetersPending = 0;
        this.finishVerticalBoostTransition();
      }
    } else if (this.fallMetersPending > 0) {
      this.isGrounded = false;
      this.groundedPlatformIndex = null;
      this.wallSlideDir = 0;
      const fallDelta = Math.min(this.fallMetersPending, 68 * dt);
      this.fallMetersPending -= fallDelta;
      this.climberHeight = Math.max(0, this.climberHeight - fallDelta);
      this.currentStepIndex = Math.max(0, Math.floor(this.climberHeight / PLATFORM_STEP_METERS));
      this.climbPhase = 0;
      this.climberVy = -8;
      if (this.climberHeight <= 0 || this.fallMetersPending <= 0.05) {
        this.fallMetersPending = 0;
        this.airJumpsLeft = 1;
        if (this.climberHeight <= 0) {
          this.isGrounded = true;
          this.groundedPlatformIndex = 0;
          this.climberVy = 0;
        }
      }
    } else if (this.isAutoMode) {
      this.updateAutoClimber(dt);
    } else {
      this.updateManualClimber(dt);
    }

    // 2. Actualizar proyectiles (Yunques y Meteoritos)
    this.updateAnvils(dt);
    this.updateMeteors(dt);

    // 3. Movimiento de la lava en ascenso + desplazamientos por erupción / criogénico
    let currentLavaSpeed = this.prefs.lavaBaseSpeed;
    if (this.cryoLavaTimer > 0) {
      currentLavaSpeed *= 0.35; // Lava enfriada sube lento mientras se descongela
    } else {
      // Ligero efecto catch-up si quedó demasiado lejos (>130m) para mantener tensión constante
      const gapNow = this.climberHeight - this.lavaHeight;
      if (gapNow > 130) {
        currentLavaSpeed *= 1.32;
      } else if (gapNow > 90) {
        currentLavaSpeed *= 1.12;
      }
    }

    // En modo Manual esperando en 0m antes del primer movimiento/regalo, la lava aguarda lista abajo
    if (isRunActive) {
      this.lavaHeight += currentLavaSpeed * dt;
    }

    if (Math.abs(this.lavaShiftPending) > 0.05) {
      const shiftRate = this.lavaShiftPending > 0 ? 64 : 88;
      const step = Math.sign(this.lavaShiftPending) * Math.min(Math.abs(this.lavaShiftPending), shiftRate * dt);
      this.lavaHeight += step;
      this.lavaShiftPending -= step;
    } else {
      this.lavaShiftPending = 0;
    }

    // Límite inferior razonable para que la lava no desaparezca al infinito
    const minLavaHeight = Math.min(-60, this.climberHeight - 230);
    if (this.lavaHeight < minLavaHeight) {
      this.lavaHeight = minLavaHeight;
      if (this.lavaShiftPending < 0) this.lavaShiftPending = 0;
    }

    // Actualizar récord de altura
    if (this.climberHeight > this.bestHeight) {
      this.bestHeight = Math.floor(this.climberHeight);
    }

    // 4. Comprobar victoria (alcanzar la cima)
    if (this.climberHeight >= this.prefs.targetHeight) {
      this.climberHeight = this.prefs.targetHeight;
      this.handleSummitReached();
      return;
    }

    // 5. Comprobar contacto con la lava
    const lavaGap = this.climberHeight - this.lavaHeight;
    if (lavaGap <= 1.2 && this.invincibleTimer <= 0 && !this.jetpackActive) {
      if (this.heatShieldCharges > 0) {
        // Escudo térmico salva al jugador e impulsa hacia arriba
        this.heatShieldCharges -= 1;
        this.boostMetersPending += 45;
        this.lavaShiftPending -= 18;
        this.invincibleTimer = 1.6;
        this.freezeTimer = 0;
        this.sound.playShield(true);
        this.triggerFlash('rgba(52, 211, 153, 0.42)');
        this.shakeIntensity = Math.max(this.shakeIntensity, 14);
        this.spawnBurst(this.climberXNorm, this.climberHeight, 44, '#34d399', 'spark', 260, 32);
        this.addCallout('🛡️ ¡ESCUDO TÉRMICO SALVÓ!', '+45m IMPULSO DE EMERGENCIA', this.climberHeight + 12, this.climberXNorm, '#34d399', 1.35);
      } else {
        this.handleLavaTouch();
        return;
      }
    }

    // 6. Alerta sonora suave y partículas extra de peligro cuando lava < 50m
    const dangerRatio = clamp(1 - lavaGap / DANGER_THRESHOLD_METERS, 0, 1);
    if (dangerRatio > 0.32) {
      this.sound.playDangerPulse(dangerRatio);
    }
    this.spawnAmbientEmbers(dt, dangerRatio);

    // 7. Seguimiento suave de cámara (mantiene al personaje y lava en encuadre óptimo)
    const desiredCamHeight = this.climberHeight;
    this.cameraCenterHeight = lerp(this.cameraCenterHeight, desiredCamHeight, clamp(dt * 7.5, 0, 1));

    // Limpiar plataformas muy por debajo de la lava
    if (Math.random() < dt * 2) {
      this.pruneOldPlatforms();
    }

    // Emitir snapshot HUD ~20 veces por segundo
    if (nowMs - this.lastHudPushMs >= 50) {
      this.lastHudPushMs = nowMs;
      this.pushHudSnapshot();
    }
  }

  /**
   * Escalada automática (Modo Auto 🤖): el personaje salta y avanza solo por las plataformas.
   */
  private updateAutoClimber(dt: number): void {
    if (this.freezeTimer > 0) return;

    let speed = this.prefs.climberBaseSpeed;
    if (this.magicEscalatorTimer > 0) {
      speed *= 2.15;
    }
    if (this.slipperyTimer > 0) {
      speed *= 0.5;
    }

    if (this.magicEscalatorTimer > 0) {
      // Deslizamiento fluido sobre la escalera dorada central
      this.climberHeight += speed * dt;
      this.climberXNorm = lerp(this.climberXNorm, 0, dt * 8);
      this.currentStepIndex = Math.max(0, Math.floor(this.climberHeight / PLATFORM_STEP_METERS));
      this.climbPhase = (this.climberHeight % PLATFORM_STEP_METERS) / PLATFORM_STEP_METERS;
      if (Math.random() < dt * 24) {
        this.particles.push({
          x: (Math.random() - 0.5) * 44,
          height: this.climberHeight - 0.6,
          vx: (Math.random() - 0.5) * 35,
          vh: -6 - Math.random() * 8,
          size: 3.5 + Math.random() * 3.5,
          life: 0,
          maxLife: 0.5,
          color: '#fde047',
          kind: 'gold',
        });
      }
      return;
    }

    // Salto rítmico de plataforma en plataforma
    const stepsPerSec = speed / PLATFORM_STEP_METERS;
    this.climbPhase += stepsPerSec * dt;

    while (this.climbPhase >= 1) {
      this.climbPhase -= 1;
      this.currentStepIndex += 1;
      this.sound.playStep(this.slipperyTimer > 0);
      if (this.slipperyTimer > 0) {
        const p = this.getOrCreatePlatform(this.currentStepIndex);
        this.spawnBurst(p.xNorm, p.height, 4, '#a855f7', 'oil', 55, 5);
      }
    }

    const fromPlat = this.getOrCreatePlatform(this.currentStepIndex);
    const toPlat = this.getOrCreatePlatform(this.currentStepIndex + 1);
    const hopT = clamp(this.climbPhase, 0, 1);
    const smoothX = hopT * hopT * (3 - 2 * hopT);
    const arcLift = Math.sin(hopT * Math.PI) * 2.1;

    const prevX = this.climberXNorm;
    this.climberXNorm = lerp(fromPlat.xNorm, toPlat.xNorm, smoothX);
    if (Math.abs(this.climberXNorm - prevX) > 0.001) {
      this.facingDir = this.climberXNorm >= prevX ? 1 : -1;
    }
    if (this.slipperyTimer > 0) {
      this.climberXNorm += Math.sin(this.elapsedSec * 18) * 0.045;
    }
    this.climberHeight = lerp(fromPlat.height, toPlat.height, hopT) + arcLift;
  }

  /**
   * Control Manual Arcade (Modo Manual 🎮):
   * - Movimiento horizontal ágil (con inercia resbaladiza bajo SLIPPERY_STEPS)
   * - Colisiones precisas con plataformas normales, móviles, frágiles y rotas
   * - Salto con Coyote Time, Jump Buffering, Doble Salto y Salto en Pared
   */
  private updateManualClimber(dt: number): void {
    if (this.coyoteTimer > 0) {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }
    if (this.wallJumpLockTimer > 0) {
      this.wallJumpLockTimer = Math.max(0, this.wallJumpLockTimer - dt);
    }

    // 1. Verificar soporte de plataforma actual (y arrastre en plataformas móviles)
    if (this.isGrounded && this.groundedPlatformIndex !== null) {
      const plat = this.getOrCreatePlatform(this.groundedPlatformIndex);
      if (plat.brokenTimer > 0) {
        this.isGrounded = false;
        this.groundedPlatformIndex = null;
        this.coyoteTimer = COYOTE_TIME_SEC;
      } else {
        if (plat.kind === 'moving') {
          this.climberXNorm = clamp(
            this.climberXNorm + (plat.xNorm - plat.prevXNorm),
            -SHAFT_X_LIMIT,
            SHAFT_X_LIMIT,
          );
        }

        const platLeft = plat.xNorm - plat.widthNorm;
        const platRight = plat.xNorm + plat.widthNorm;
        if (
          this.climberXNorm + CLIMBER_HALF_WIDTH_NORM < platLeft ||
          this.climberXNorm - CLIMBER_HALF_WIDTH_NORM > platRight
        ) {
          this.isGrounded = false;
          this.groundedPlatformIndex = null;
          this.coyoteTimer = COYOTE_TIME_SEC;
        } else {
          this.climberHeight = plat.height;
          this.climberVy = 0;
          this.airJumpsLeft = 1;
          this.coyoteTimer = COYOTE_TIME_SEC;
          this.wallSlideDir = 0;
          if (plat.kind === 'fragile' && plat.crumbleTimer === 0) {
            plat.crumbleTimer = FRAGILE_CRUMBLE_SEC;
          }
        }
      }
    }

    const isFrozen = this.freezeTimer > 0;
    const moveDir = isFrozen ? 0 : (this.inputRight ? 1 : 0) - (this.inputLeft ? 1 : 0);
    if (isFrozen) {
      this.jumpBufferTimer = 0;
    }

    const speedFactor = clamp(this.prefs.climberBaseSpeed / 9.2, 0.7, 1.85);
    const escalatorBonus = this.magicEscalatorTimer > 0 ? 1.28 : 1;
    const maxVx = 2.05 * speedFactor * escalatorBonus;

    // 2. Movimiento horizontal con fricción realista (o deslizamiento por aceite)
    if (this.wallJumpLockTimer <= 0) {
      let accel: number;
      let friction: number;
      if (this.isGrounded) {
        if (this.slipperyTimer > 0) {
          accel = 6.2;
          friction = 1.45; // Inercia resbaladiza del aceite
        } else {
          accel = 22.0;
          friction = 19.0;
        }
      } else {
        accel = 13.8;
        friction = 2.8;
      }

      if (moveDir !== 0) {
        this.facingDir = moveDir > 0 ? 1 : -1;
        const targetVx = moveDir * maxVx;
        const delta = targetVx - this.climberVxNorm;
        const step = Math.sign(delta) * Math.min(Math.abs(delta), accel * dt);
        this.climberVxNorm += step;

        if (
          this.isGrounded &&
          this.slipperyTimer > 0 &&
          Math.sign(this.climberVxNorm) !== moveDir &&
          Math.random() < dt * 16
        ) {
          this.spawnBurst(this.climberXNorm, this.climberHeight, 2, '#a855f7', 'oil', 55, 5);
        }
      } else if (Math.abs(this.climberVxNorm) > 0.01) {
        const decel = Math.min(Math.abs(this.climberVxNorm), friction * dt);
        this.climberVxNorm -= Math.sign(this.climberVxNorm) * decel;
      } else {
        this.climberVxNorm = 0;
      }
    }

    this.climberXNorm += this.climberVxNorm * dt;

    // 3. Límites del fuste de la torre y detección de deslizamiento en pared (Wall-Slide)
    this.wallSlideDir = 0;
    if (this.climberXNorm <= -SHAFT_X_LIMIT) {
      this.climberXNorm = -SHAFT_X_LIMIT;
      if (this.climberVxNorm < 0) this.climberVxNorm = 0;
      if (!this.isGrounded && this.climberVy < 0 && !isFrozen) {
        this.wallSlideDir = -1;
      }
    } else if (this.climberXNorm >= SHAFT_X_LIMIT) {
      this.climberXNorm = SHAFT_X_LIMIT;
      if (this.climberVxNorm > 0) this.climberVxNorm = 0;
      if (!this.isGrounded && this.climberVy < 0 && !isFrozen) {
        this.wallSlideDir = 1;
      }
    }

    // 4. Interacción con Escalera Mágica en Modo Manual: al entrar al haz dorado central sube impulsado
    if (this.magicEscalatorTimer > 0 && !isFrozen && Math.abs(this.climberXNorm) <= 0.42) {
      let escSpeed = this.prefs.climberBaseSpeed * 2.15;
      if (this.slipperyTimer > 0) escSpeed *= 0.72;
      this.climberHeight += escSpeed * dt;
      this.isGrounded = false;
      this.groundedPlatformIndex = null;
      this.climberVy = 11;
      this.airJumpsLeft = 1;
      this.coyoteTimer = COYOTE_TIME_SEC;
      this.currentStepIndex = Math.max(0, Math.floor(this.climberHeight / PLATFORM_STEP_METERS));

      if (this.jumpBufferTimer > 0) {
        this.climberVy = MANUAL_JUMP_VY * 1.05;
        this.jumpBufferTimer = 0;
        this.jumpAnimSquash = 0.2;
        this.sound.playJump('ground');
      }

      if (Math.random() < dt * 22) {
        this.particles.push({
          x: this.climberXNorm * this.computeCamera().shaftWidth * 0.5 + (Math.random() - 0.5) * 32,
          height: this.climberHeight - 0.6,
          vx: (Math.random() - 0.5) * 35,
          vh: -6 - Math.random() * 8,
          size: 3.5 + Math.random() * 3.5,
          life: 0,
          maxLife: 0.48,
          color: '#fde047',
          kind: 'gold',
        });
      }
      return;
    }

    // 5. Ejecución de Saltos (Suelo/Coyote -> Pared -> Doble Salto)
    if (this.jumpBufferTimer > 0 && !isFrozen) {
      const jumpMult = this.magicEscalatorTimer > 0 ? 1.12 : 1;
      const nearWallDir: -1 | 0 | 1 =
        this.climberXNorm <= -SHAFT_X_LIMIT + 0.065
          ? -1
          : this.climberXNorm >= SHAFT_X_LIMIT - 0.065
            ? 1
            : 0;

      if (this.isGrounded || this.coyoteTimer > 0) {
        this.climberVy = MANUAL_JUMP_VY * jumpMult;
        this.isGrounded = false;
        this.groundedPlatformIndex = null;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.jumpAnimSquash = 0.22;
        this.sound.playJump('ground');
        this.spawnBurst(this.climberXNorm, this.climberHeight, 5, '#cbd5e1', 'spark', 55, 6);
      } else if (nearWallDir !== 0) {
        this.climberVy = MANUAL_WALL_JUMP_VY * jumpMult;
        this.climberVxNorm = -nearWallDir * MANUAL_WALL_JUMP_VX;
        this.facingDir = (-nearWallDir) as -1 | 1;
        this.wallJumpLockTimer = 0.11;
        this.wallSlideDir = 0;
        this.airJumpsLeft = 1;
        this.jumpBufferTimer = 0;
        this.jumpAnimSquash = 0.24;
        this.sound.playJump('wall');
        this.spawnBurst(this.climberXNorm, this.climberHeight + 1.2, 8, '#fb923c', 'spark', 70, 10);
      } else if (this.airJumpsLeft > 0) {
        this.airJumpsLeft -= 1;
        this.climberVy = MANUAL_DOUBLE_JUMP_VY * jumpMult;
        this.jumpBufferTimer = 0;
        this.jumpAnimSquash = 0.24;
        this.sound.playJump('double');
        this.spawnBurst(this.climberXNorm, this.climberHeight, 10, '#38bdf8', 'spark', 85, -4);
      }
    }

    // 6. Gravedad e intersección barrida (swept one-way) con plataformas al caer
    if (!this.isGrounded) {
      const prevHeight = this.climberHeight;
      this.climberVy -= MANUAL_GRAVITY * dt;

      // Suave control de altura variable si se suelta la tecla de salto muy pronto
      if (!this.jumpHeld && this.climberVy > 22) {
        this.climberVy -= MANUAL_GRAVITY * 0.32 * dt;
      }

      if (this.wallSlideDir !== 0 && this.climberVy < MANUAL_WALL_SLIDE_MAX_FALL) {
        this.climberVy = MANUAL_WALL_SLIDE_MAX_FALL;
        if (Math.random() < dt * 16) {
          this.spawnBurst(this.climberXNorm, this.climberHeight + 1.5, 1, '#fb923c', 'spark', 28, 6);
        }
      }

      this.climberVy = Math.max(MANUAL_MAX_FALL_SPEED, this.climberVy);
      const nextHeight = prevHeight + this.climberVy * dt;

      if (this.climberVy <= 0) {
        const topIdx = Math.max(0, Math.floor((prevHeight + 0.5) / PLATFORM_STEP_METERS));
        const botIdx = Math.max(0, Math.floor((nextHeight - 0.5) / PLATFORM_STEP_METERS));

        for (let idx = topIdx; idx >= botIdx; idx--) {
          const plat = this.getOrCreatePlatform(idx);
          if (plat.brokenTimer > 0) continue;

          if (prevHeight >= plat.height - 0.45 && nextHeight <= plat.height + 0.14) {
            const platLeft = plat.xNorm - plat.widthNorm;
            const platRight = plat.xNorm + plat.widthNorm;
            if (
              this.climberXNorm + CLIMBER_HALF_WIDTH_NORM >= platLeft &&
              this.climberXNorm - CLIMBER_HALF_WIDTH_NORM <= platRight
            ) {
              this.climberHeight = plat.height;
              this.climberVy = 0;
              this.isGrounded = true;
              this.groundedPlatformIndex = plat.index;
              this.airJumpsLeft = 1;
              this.coyoteTimer = COYOTE_TIME_SEC;
              this.wallSlideDir = 0;
              this.jumpAnimSquash = -0.18;
              this.sound.playStep(this.slipperyTimer > 0);
              if (this.slipperyTimer > 0) {
                this.spawnBurst(this.climberXNorm, plat.height, 6, '#a855f7', 'oil', 70, 6);
              }
              if (plat.kind === 'fragile' && plat.crumbleTimer === 0) {
                plat.crumbleTimer = FRAGILE_CRUMBLE_SEC;
              }
              break;
            }
          }
        }
      }

      if (!this.isGrounded) {
        this.climberHeight = Math.max(0, nextHeight);
        if (this.climberHeight <= 0) {
          this.climberHeight = 0;
          this.climberVy = 0;
          this.isGrounded = true;
          this.groundedPlatformIndex = 0;
          this.airJumpsLeft = 1;
          this.coyoteTimer = COYOTE_TIME_SEC;
          this.wallSlideDir = 0;
        }
      }
    }

    this.currentStepIndex = Math.max(0, Math.floor(this.climberHeight / PLATFORM_STEP_METERS));
  }

  private updateAnvils(dt: number): void {
    for (let i = this.anvils.length - 1; i >= 0; i--) {
      const anvil = this.anvils[i];
      if (!anvil) continue;

      if (!anvil.impacted) {
        anvil.xNorm = lerp(anvil.xNorm, this.climberXNorm, dt * 8);
        anvil.vy -= 95 * dt;
        anvil.height += anvil.vy * dt;

        if (anvil.height <= this.climberHeight + 2.6) {
          anvil.impacted = true;
          anvil.height = this.climberHeight + 1.5;
          anvil.postImpactTimer = 0.7;

          if (!this.jetpackActive) {
            this.fallMetersPending += anvil.dropMeters;
            this.squashTimer = 1.25;
            this.shakeIntensity = Math.max(this.shakeIntensity, 16);
            this.sound.playAnvilCrash();
            this.triggerFlash('rgba(244, 63, 94, 0.3)');
            this.spawnBurst(this.climberXNorm, this.climberHeight + 1, 32, '#fb7185', 'spark', 220, 18);
            this.spawnBurst(this.climberXNorm, this.climberHeight + 1, 14, '#94a3b8', 'debris', 180, 16);
            this.addCallout(`🔨 ¡APLASTADO -${Math.round(anvil.dropMeters)}m!`, anvil.viewerName, this.climberHeight + 10, this.climberXNorm, '#fb7185', 1.28);
          } else {
            this.sound.playShield(false);
            this.addCallout('🚀 ¡YUNQUE REBOTADO!', 'JETPACK INMUNE', this.climberHeight + 10, this.climberXNorm, '#38bdf8', 1.1);
          }
        }
      } else {
        anvil.postImpactTimer -= dt;
        anvil.height -= 36 * dt;
        if (anvil.postImpactTimer <= 0) {
          this.anvils.splice(i, 1);
        }
      }
    }
  }

  private updateMeteors(dt: number): void {
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      if (!m) continue;

      if (m.delay > 0) {
        m.delay -= dt;
        continue;
      }

      m.xNorm += m.vxNorm * dt;
      m.height += m.vy * dt;

      // Estela de fuego del meteorito
      const cam = this.computeCamera();
      this.particles.push({
        x: m.xNorm * cam.shaftWidth * 0.5 + (Math.random() - 0.5) * 14,
        height: m.height + 1.5,
        vx: -m.vxNorm * 35 + (Math.random() - 0.5) * 40,
        vh: 10 + Math.random() * 14,
        size: 6 + Math.random() * 8,
        life: 0,
        maxLife: 0.45,
        color: Math.random() < 0.5 ? '#f97316' : '#fde047',
        kind: 'spark',
      });

      if (!m.impacted && m.height <= this.climberHeight + 2.5) {
        m.impacted = true;
        this.sound.playMeteorImpact();
        this.shakeIntensity = Math.max(this.shakeIntensity, 15);
        this.triggerFlash('rgba(239, 68, 68, 0.28)');

        // Destruir plataformas cercanas en pedazos
        const centerIdx = Math.floor(this.climberHeight / PLATFORM_STEP_METERS);
        for (let offset = -1; offset <= 2; offset++) {
          const p = this.platforms.get(centerIdx + offset);
          if (p && p.brokenTimer <= 0) {
            p.brokenTimer = 5.5;
            this.spawnBurst(p.xNorm, p.height, 10, '#f97316', 'debris', 210, 22);
          }
        }

        this.spawnBurst(m.xNorm, m.height, 34, '#ef4444', 'spark', 250, 24);
        this.spawnBurst(m.xNorm, m.height, 14, '#475569', 'smoke', 120, 14);

        if (!this.jetpackActive) {
          this.fallMetersPending += m.knockbackMeters;
          this.addCallout(`☄️ -${Math.round(m.knockbackMeters)}m IMPACTO!`, m.viewerName, this.climberHeight + 8, clamp(m.xNorm, -0.5, 0.5), '#ef4444', 1.2);
        }

        this.meteors.splice(i, 1);
      } else if (m.height < this.lavaHeight - 15) {
        this.meteors.splice(i, 1);
      }
    }
  }

  private handleSummitReached(): void {
    this.climberHeight = this.prefs.targetHeight;
    this.boostMetersPending = 0;
    this.jetpackMetersPending = 0;
    this.jetpackActive = false;
    this.fallMetersPending = 0;
    this.anvils = [];
    this.meteors = [];
    this.climberVy = 0;
    this.isGrounded = true;

    if (this.prefs.winTimerEnabled) {
      if (!this.isCountdownActive) {
        this.startWinCountdown();
      }
    } else {
      this.handleVictory();
    }
  }

  private startWinCountdown(): void {
    this.isCountdownActive = true;
    this.winTimerRemainingSec = this.prefs.winTimerDurationSec;
    this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
    this.sound.playCountdownStart();
    this.pushHudSnapshot();
  }

  private cancelWinCountdown(): void {
    this.isCountdownActive = false;
    this.winTimerRemainingSec = 0;
    this.lastCountdownWholeSecond = -1;
  }

  private interruptWinCountdown(interrupterUsername: string, dropBelowSummitMeters: number): void {
    if (!this.isCountdownActive) return;
    this.cancelWinCountdown();
    this.sound.playWinInterrupted();
    this.shakeIntensity = Math.max(this.shakeIntensity, 16);

    const drop = Math.max(12, dropBelowSummitMeters);
    this.climberHeight = Math.max(0, this.prefs.targetHeight - drop);
    this.currentStepIndex = Math.max(0, Math.floor(this.climberHeight / PLATFORM_STEP_METERS));
    this.climbPhase = 0;
    this.boostMetersPending = 0;
    this.jetpackMetersPending = 0;
    this.jetpackActive = false;

    const landingPlat = this.getOrCreatePlatform(this.currentStepIndex);
    landingPlat.brokenTimer = 0;
    landingPlat.crumbleTimer = 0;
    if (!this.isAutoMode) {
      this.climberXNorm = landingPlat.xNorm;
      this.climberHeight = landingPlat.height;
      this.isGrounded = true;
      this.groundedPlatformIndex = landingPlat.index;
      this.climberVy = 0;
      this.airJumpsLeft = 1;
      this.coyoteTimer = COYOTE_TIME_SEC;
    }

    this.callbacks.onWinInterrupted?.(interrupterUsername);
    this.pushHudSnapshot();
  }

  private handleVictory(): void {
    this.cancelWinCountdown();
    this.wins += 1;
    this.bestHeight = Math.max(this.bestHeight, Math.round(this.prefs.targetHeight));
    this.callbacks.onStatsChanged(this.wins, this.bestHeight);
    this.sound.playWinFanfare();
    this.triggerFlash('rgba(250, 204, 21, 0.4)');
    this.shakeIntensity = 10;

    // Lluvia de confeti en la cima
    const colors = ['#facc15', '#22d3ee', '#34d399', '#f472b6', '#ffffff'];
    for (let i = 0; i < 85; i++) {
      this.particles.push({
        x: (Math.random() - 0.5) * this.viewWidth * 0.7,
        height: this.climberHeight + 6 + Math.random() * 20,
        vx: (Math.random() - 0.5) * 260,
        vh: 8 + Math.random() * 34,
        size: 5 + Math.random() * 6,
        life: 0,
        maxLife: 2.2 + Math.random() * 1.1,
        color: colors[i % colors.length] ?? '#facc15',
        kind: 'confetti',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
      });
    }

    this.runResetLockTimer = 3.2;
    this.pushHudSnapshot();
    this.callbacks.onRunOutcome({
      type: 'WIN',
      wins: this.wins,
      heightReached: Math.round(this.prefs.targetHeight),
      targetHeight: this.prefs.targetHeight,
      livesRemaining: this.lives,
      durationSec: Math.round(this.runDurationSec),
    });
  }

  private handleLavaTouch(): void {
    this.sound.playLavaBurn();
    this.shakeIntensity = 18;
    this.triggerFlash('rgba(239, 68, 68, 0.45)');
    this.spawnBurst(this.climberXNorm, this.climberHeight, 50, '#fb923c', 'spark', 280, 34);
    this.spawnBurst(this.climberXNorm, this.climberHeight, 20, '#334155', 'smoke', 120, 20);

    const reached = Math.floor(this.climberHeight);
    this.bestHeight = Math.max(this.bestHeight, reached);
    this.callbacks.onStatsChanged(this.wins, this.bestHeight);

    if (this.lives > 1) {
      this.lives -= 1;
      this.boostMetersPending += 38;
      this.lavaShiftPending -= 22;
      this.invincibleTimer = 2.0;
      this.freezeTimer = 0;
      this.addCallout(`💔 -1 VIDA (QUEDAN ${this.lives})`, '¡SIGUE SUBIENDO!', this.climberHeight + 12, this.climberXNorm, '#fb7185', 1.3);
      this.pushHudSnapshot();
      this.callbacks.onRunOutcome({
        type: 'LIFE_LOST',
        wins: this.wins,
        heightReached: reached,
        targetHeight: this.prefs.targetHeight,
        livesRemaining: this.lives,
        durationSec: Math.round(this.runDurationSec),
      });
      return;
    }

    this.lives = 0;
    this.runResetLockTimer = 2.6;
    this.pushHudSnapshot();
    this.callbacks.onRunOutcome({
      type: 'LAVA_DEATH',
      wins: this.wins,
      heightReached: reached,
      targetHeight: this.prefs.targetHeight,
      livesRemaining: 0,
      durationSec: Math.round(this.runDurationSec),
    });
  }

  private spawnAmbientEmbers(dt: number, dangerRatio: number): void {
    // Chispas y humo volcánico desde la parte inferior
    const rate = 12 + dangerRatio * 34;
    if (Math.random() < dt * rate) {
      this.particles.push({
        x: (Math.random() - 0.5) * this.viewWidth * 0.96,
        height: this.lavaHeight + Math.random() * 8,
        vx: (Math.random() - 0.5) * 45,
        vh: 14 + Math.random() * (18 + dangerRatio * 22),
        size: 2.2 + Math.random() * 4,
        life: 0,
        maxLife: 1.4 + Math.random() * 1.4,
        color: Math.random() < 0.6 ? '#fb923c' : '#fde047',
        kind: 'spark',
      });
    }

    const smokeRate = 3 + dangerRatio * 14;
    if (Math.random() < dt * smokeRate) {
      this.particles.push({
        x: (Math.random() - 0.5) * this.viewWidth * 0.9,
        height: this.lavaHeight + 1,
        vx: (Math.random() - 0.5) * 28,
        vh: 8 + Math.random() * 12,
        size: 16 + Math.random() * 24,
        life: 0,
        maxLife: 1.8 + Math.random() * 1.1,
        color: this.cryoLavaTimer > 0 ? 'rgba(186, 230, 253, 0.35)' : 'rgba(51, 65, 85, 0.42)',
        kind: 'smoke',
      });
    }
  }

  private spawnBurst(
    xNorm: number,
    height: number,
    count: number,
    color: string,
    kind: Particle['kind'],
    spreadPx: number,
    vhBase: number,
  ): void {
    const cam = this.computeCamera();
    const baseX = xNorm * cam.shaftWidth * 0.5;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: baseX + (Math.random() - 0.5) * 22,
        height: height + (Math.random() - 0.5) * 2.5,
        vx: (Math.random() - 0.5) * spreadPx * 2,
        vh: vhBase + (Math.random() - 0.45) * 28,
        size: kind === 'smoke' ? 14 + Math.random() * 18 : 3.5 + Math.random() * 5.5,
        life: 0,
        maxLife: 0.6 + Math.random() * 0.65,
        color,
        kind,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 9,
      });
    }
  }

  private addCallout(
    text: string,
    subtext: string | undefined,
    height: number,
    xNorm: number,
    color: string,
    scale = 1,
  ): void {
    this.callouts.push({
      text,
      subtext,
      height,
      xNorm,
      color,
      life: 0,
      maxLife: 2.1,
      scale,
    });
    if (this.callouts.length > 8) {
      this.callouts.shift();
    }
  }

  private triggerFlash(color: string): void {
    this.flashColor = color;
    this.flashAlpha = 1;
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (!p) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.height += p.vh * dt;
      if (p.kind === 'debris' || p.kind === 'confetti' || p.kind === 'oil') {
        p.vh -= (p.kind === 'confetti' ? 22 : 52) * dt;
      } else if (p.kind === 'smoke') {
        p.size += 12 * dt;
      }
      if (p.rotation !== undefined && p.vRot !== undefined) {
        p.rotation += p.vRot * dt;
      }
    }
    if (this.particles.length > 320) {
      this.particles.splice(0, this.particles.length - 320);
    }
  }

  private updateCallouts(dt: number): void {
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      if (!c) continue;
      c.life += dt;
      c.height += 6.5 * dt;
      if (c.life >= c.maxLife) {
        this.callouts.splice(i, 1);
      }
    }
  }

  private pushHudSnapshot(): void {
    const lavaGap = Math.max(0, this.climberHeight - this.lavaHeight);
    const dangerRatio = clamp(1 - lavaGap / DANGER_THRESHOLD_METERS, 0, 1);

    const activeEffects: ActiveEffectView[] = [];
    if (this.jetpackActive) {
      activeEffects.push({
        id: 'JETPACK_FLIGHT_100M',
        label: 'JETPACK INMUNE',
        emoji: '🚀',
        category: 'help',
        color: '#38bdf8',
        remainingSec: Math.max(0.2, this.jetpackMetersPending / 48),
        totalSec: 2.2,
      });
    }
    if (this.magicEscalatorTimer > 0) {
      activeEffects.push({
        id: 'MAGIC_ESCALATOR',
        label: 'ESCALERA MÁGICA',
        emoji: '✨',
        category: 'help',
        color: '#facc15',
        remainingSec: this.magicEscalatorTimer,
        totalSec: this.magicEscalatorDuration,
      });
    }
    if (this.heatShieldCharges > 0) {
      activeEffects.push({
        id: 'HEAT_SHIELD',
        label: 'ESCUDO TÉRMICO',
        emoji: '🛡️',
        category: 'help',
        color: '#34d399',
        remainingSec: 1,
        totalSec: 1,
        charges: this.heatShieldCharges,
      });
    }
    if (this.cryoLavaTimer > 0) {
      activeEffects.push({
        id: 'COOL_DOWN_LAVA',
        label: 'LAVA ENFRIADA',
        emoji: '🧊',
        category: 'help',
        color: '#67e8f9',
        remainingSec: this.cryoLavaTimer,
        totalSec: 5.5,
      });
    }
    if (this.freezeTimer > 0) {
      activeEffects.push({
        id: 'FREEZE_CLIMBER',
        label: 'CONGELADO',
        emoji: '❄️',
        category: 'sabotage',
        color: '#e879f9',
        remainingSec: this.freezeTimer,
        totalSec: this.freezeDuration,
      });
    }
    if (this.slipperyTimer > 0) {
      activeEffects.push({
        id: 'SLIPPERY_STEPS',
        label: 'ESCALONES ACEITE',
        emoji: '🛢️',
        category: 'sabotage',
        color: '#fb7185',
        remainingSec: this.slipperyTimer,
        totalSec: this.slipperyDuration,
      });
    }

    let effClimberSpeed = this.prefs.climberBaseSpeed;
    if (this.freezeTimer > 0) effClimberSpeed = 0;
    else if (this.jetpackActive) effClimberSpeed = 48;
    else {
      if (this.magicEscalatorTimer > 0) effClimberSpeed *= 2.15;
      if (this.slipperyTimer > 0) effClimberSpeed *= 0.5;
    }

    const effLavaSpeed =
      this.cryoLavaTimer > 0 ? this.prefs.lavaBaseSpeed * 0.35 : this.prefs.lavaBaseSpeed;

    this.callbacks.onHudUpdate({
      climberHeight: Math.floor(this.climberHeight),
      lavaHeight: Math.floor(this.lavaHeight),
      targetHeight: this.prefs.targetHeight,
      lavaGap: Math.round(lavaGap),
      dangerRatio,
      climberSpeed: Number(effClimberSpeed.toFixed(1)),
      lavaSpeed: Number(effLavaSpeed.toFixed(1)),
      wins: this.wins,
      bestHeight: this.bestHeight,
      lives: this.lives,
      maxLives: this.prefs.maxLives,
      heatShieldCharges: this.heatShieldCharges,
      isAutoMode: this.isAutoMode,
      winTimerEnabled: this.prefs.winTimerEnabled,
      winTimerDurationSec: this.prefs.winTimerDurationSec,
      isCountdownActive: this.isCountdownActive,
      winTimerRemainingSec: this.isCountdownActive ? this.winTimerRemainingSec : 0,
      activeEffects,
    });
  }

  // =========================================================================
  // RENDERIZADO PANORÁMICO 100vw x 100vh (60 FPS)
  // =========================================================================

  private render(): void {
    const ctx = this.ctx;
    const cam = this.computeCamera();

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Aplicar sacudida de cámara
    if (this.shakeIntensity > 0.1) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      const sy = (Math.random() - 0.5) * this.shakeIntensity * 1.4;
      ctx.translate(sx, sy);
    }

    const lavaGap = Math.max(0, this.climberHeight - this.lavaHeight);
    const dangerRatio = clamp(1 - lavaGap / DANGER_THRESHOLD_METERS, 0, 1);

    // 1. Fondo volcánico panorámico de borde a borde (100% ancho y alto)
    this.drawVolcanoBackground(ctx, cam, dangerRatio);

    // 2. Paredes laterales de caverna y cascadas de magma en paralelo
    this.drawCavernWallsAndMagmaFalls(ctx, cam);

    // 3. Fuste central de la torre volcánica y marcas de altura
    this.drawTowerShaft(ctx, cam);

    // 4. Meta superior (Templo / Portal dorado de la cima)
    this.drawSummitGoal(ctx, cam);

    // 5. Escalera eléctrica dorada (si MAGIC_ESCALATOR está activo)
    if (this.magicEscalatorTimer > 0) {
      this.drawMagicEscalator(ctx, cam);
    }

    // 6. Plataformas / escalones (con aceite si SLIPPERY_STEPS está activo)
    this.drawPlatforms(ctx, cam);

    // 7. Personaje escalador articulado + jetpack + escudo térmico + hielo
    this.drawClimber(ctx, cam, dangerRatio);

    // 8. Proyectiles: Yunques gigantes y Meteoritos en llamas
    this.drawAnvils(ctx, cam);
    this.drawMeteors(ctx, cam);

    // 9. Chorro criogénico (COOL_DOWN_LAVA)
    if (this.cryoBeamTimer > 0) {
      this.drawCryoBeam(ctx, cam);
    }

    // 10. Partículas (chispas, humo, escombros, confeti, escarcha)
    this.drawParticles(ctx, cam);

    // 11. Océano de lava incandescente burbujeante en ascenso (100vw)
    this.drawRisingLava(ctx, cam, lavaGap);

    // 12. Callouts flotantes en canvas (+25m, YUNQUE, etc.)
    this.drawCallouts(ctx, cam);

    // 12b. Indicación discreta al esperar primer movimiento en Modo Manual
    if (!this.subscriptionLocked && !this.isAutoMode && !this.hasStartedManualRun && this.runResetLockTimer <= 0) {
      this.drawManualStartHint(ctx, cam);
    }

    // 13. Viñeta roja pulsante de peligro cuando lava < 50m + flashes de impacto
    this.drawDangerVignetteAndFlash(ctx, cam, dangerRatio);

    ctx.restore();
  }

  private drawVolcanoBackground(
    ctx: CanvasRenderingContext2D,
    cam: CameraMetrics,
    dangerRatio: number,
  ): void {
    const progress = clamp(this.climberHeight / Math.max(1, this.prefs.targetHeight), 0, 1);

    // El cielo/caverna evoluciona mientras subes más alto hacia el cráter
    const bgGrad = ctx.createLinearGradient(0, 0, 0, cam.height);
    if (progress > 0.78) {
      bgGrad.addColorStop(0, '#0f172a');
      bgGrad.addColorStop(0.45, '#2b102f');
      bgGrad.addColorStop(1, '#5a160c');
    } else {
      bgGrad.addColorStop(0, '#090714');
      bgGrad.addColorStop(0.5, '#1e0b16');
      bgGrad.addColorStop(1, '#451109');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cam.width, cam.height);

    // Resplandor térmico ascendente desde la lava
    const lavaScreenY = this.heightToScreenY(this.lavaHeight, cam);
    const glowY = clamp(lavaScreenY, cam.height * 0.35, cam.height + 160);
    const heatGrad = ctx.createRadialGradient(
      cam.centerX,
      glowY,
      20,
      cam.centerX,
      glowY,
      Math.max(cam.width, cam.height) * 0.78,
    );
    const heatAlpha = 0.28 + dangerRatio * 0.28 + Math.sin(this.elapsedSec * 4) * 0.04;
    heatGrad.addColorStop(
      0,
      this.cryoLavaTimer > 0
        ? `rgba(56, 189, 248, ${heatAlpha.toFixed(2)})`
        : `rgba(249, 115, 22, ${heatAlpha.toFixed(2)})`,
    );
    heatGrad.addColorStop(0.55, 'rgba(185, 28, 28, 0.14)');
    heatGrad.addColorStop(1, 'rgba(9, 7, 20, 0)');
    ctx.fillStyle = heatGrad;
    ctx.fillRect(0, 0, cam.width, cam.height);

    // Siluetas lejanas de crestas volcánicas (parallax lento)
    const parallaxFar = (this.cameraCenterHeight * 4.5) % 420;
    ctx.fillStyle = 'rgba(20, 10, 24, 0.65)';
    for (let layer = -1; layer <= 2; layer++) {
      const baseY = layer * 420 + parallaxFar;
      ctx.beginPath();
      ctx.moveTo(0, baseY + 180);
      ctx.lineTo(cam.width * 0.14, baseY + 40);
      ctx.lineTo(cam.width * 0.28, baseY + 125);
      ctx.lineTo(cam.width * 0.48, baseY + 60);
      ctx.lineTo(cam.width * 0.72, baseY + 120);
      ctx.lineTo(cam.width * 0.86, baseY + 35);
      ctx.lineTo(cam.width, baseY + 150);
      ctx.lineTo(cam.width, baseY + 420);
      ctx.lineTo(0, baseY + 420);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawCavernWallsAndMagmaFalls(ctx: CanvasRenderingContext2D, cam: CameraMetrics): void {
    const shaftLeft = cam.centerX - cam.shaftWidth * 0.5;
    const shaftRight = cam.centerX + cam.shaftWidth * 0.5;
    const sideWidth = Math.max(0, shaftLeft);

    if (sideWidth < 18) return;

    const parallaxMid = (this.cameraCenterHeight * 11) % 320;

    // Cascadas de magma lejanas en los flancos (muy espectaculares en 16:9)
    if (!cam.isPortrait && sideWidth > 120) {
      const fallPositions = [sideWidth * 0.38, cam.width - sideWidth * 0.38];
      for (const fx of fallPositions) {
        const fallW = clamp(sideWidth * 0.14, 18, 42);
        const grad = ctx.createLinearGradient(fx - fallW, 0, fx + fallW, 0);
        grad.addColorStop(0, 'rgba(234, 88, 12, 0)');
        grad.addColorStop(0.3, 'rgba(234, 88, 12, 0.32)');
        grad.addColorStop(0.5, 'rgba(253, 224, 71, 0.58)');
        grad.addColorStop(0.7, 'rgba(234, 88, 12, 0.32)');
        grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(fx - fallW, 0, fallW * 2, cam.height);

        // Vetas de flujo descendente
        ctx.fillStyle = 'rgba(254, 240, 138, 0.42)';
        const streamOffset = (this.elapsedSec * 150 + this.cameraCenterHeight * 10) % 90;
        for (let y = -90 + streamOffset; y < cam.height + 90; y += 90) {
          ctx.fillRect(fx - 3, y, 6, 44);
        }
      }
    }

    // Paredes rocosas dentadas a izquierda y derecha con grietas incandescentes
    const drawRockWall = (side: 'left' | 'right'): void => {
      const edgeW = clamp(sideWidth * (cam.isPortrait ? 0.52 : 0.34), 22, 135);
      ctx.beginPath();
      if (side === 'left') {
        ctx.moveTo(0, 0);
        for (let i = -2; i <= Math.ceil(cam.height / 64) + 2; i++) {
          const y = i * 64 + (parallaxMid % 64);
          const jag = Math.sin(i * 1.9 + (side === 'left' ? 0 : 2)) * (edgeW * 0.28);
          ctx.lineTo(edgeW + jag, y);
        }
        ctx.lineTo(0, cam.height + 80);
        ctx.closePath();
      } else {
        ctx.moveTo(cam.width, 0);
        for (let i = -2; i <= Math.ceil(cam.height / 64) + 2; i++) {
          const y = i * 64 + (parallaxMid % 64);
          const jag = Math.cos(i * 1.7) * (edgeW * 0.28);
          ctx.lineTo(cam.width - edgeW - jag, y);
        }
        ctx.lineTo(cam.width, cam.height + 80);
        ctx.closePath();
      }

      const rockGrad = ctx.createLinearGradient(
        side === 'left' ? 0 : cam.width,
        0,
        side === 'left' ? edgeW * 1.3 : cam.width - edgeW * 1.3,
        0,
      );
      rockGrad.addColorStop(0, '#0c0a14');
      rockGrad.addColorStop(0.75, '#1c1423');
      rockGrad.addColorStop(1, '#3b1518');
      ctx.fillStyle = rockGrad;
      ctx.fill();

      // Borde iluminado por la lava
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.32)';
      ctx.lineWidth = 2;
      ctx.stroke();
    };

    drawRockWall('left');
    drawRockWall('right');

    // Pilares arquitectónicos que enmarcan el fuste de la torre
    const pillarW = clamp(cam.shaftWidth * 0.045, 10, 18);
    ctx.fillStyle = '#181424';
    ctx.fillRect(shaftLeft - pillarW, 0, pillarW, cam.height);
    ctx.fillRect(shaftRight, 0, pillarW, cam.height);

    // Brillo interior en los rieles de la torre
    ctx.fillStyle = this.magicEscalatorTimer > 0 ? 'rgba(250, 204, 21, 0.55)' : 'rgba(251, 146, 60, 0.35)';
    ctx.fillRect(shaftLeft - 2, 0, 2.5, cam.height);
    ctx.fillRect(shaftRight, 0, 2.5, cam.height);
  }

  private drawTowerShaft(ctx: CanvasRenderingContext2D, cam: CameraMetrics): void {
    const shaftLeft = cam.centerX - cam.shaftWidth * 0.5;
    const shaftRight = cam.centerX + cam.shaftWidth * 0.5;

    // Fondo semi-oscuro del interior de la torre para máximo contraste del personaje
    const shaftGrad = ctx.createLinearGradient(shaftLeft, 0, shaftRight, 0);
    shaftGrad.addColorStop(0, 'rgba(12, 10, 22, 0.72)');
    shaftGrad.addColorStop(0.5, 'rgba(22, 16, 36, 0.52)');
    shaftGrad.addColorStop(1, 'rgba(12, 10, 22, 0.72)');
    ctx.fillStyle = shaftGrad;
    ctx.fillRect(shaftLeft, 0, cam.shaftWidth, cam.height);

    // Líneas y marcas de altitud cada 50 metros + grandes banderas cada 100 metros
    const minH = Math.max(0, Math.floor((this.cameraCenterHeight - 80) / 50) * 50);
    const maxH = Math.min(this.prefs.targetHeight, Math.ceil((this.cameraCenterHeight + 80) / 50) * 50);

    for (let h = minH; h <= maxH; h += 50) {
      const y = this.heightToScreenY(h, cam);
      if (y < -40 || y > cam.height + 40) continue;

      const isHundred = h % 100 === 0;
      ctx.strokeStyle = isHundred ? 'rgba(250, 204, 21, 0.28)' : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = isHundred ? 2 : 1;
      ctx.setLineDash(isHundred ? [] : [6, 6]);
      ctx.beginPath();
      ctx.moveTo(shaftLeft + 8, y);
      ctx.lineTo(shaftRight - 8, y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Etiqueta de altura en los pilares laterales
      ctx.font = isHundred ? '800 13px "Chakra Petch", sans-serif' : '700 11px "Inter", sans-serif';
      ctx.fillStyle = isHundred ? '#fde047' : 'rgba(203, 213, 225, 0.62)';
      ctx.textAlign = 'left';
      ctx.fillText(`${h}m`, shaftLeft + 10, y - 5);
      ctx.textAlign = 'right';
      ctx.fillText(`${h}m`, shaftRight - 10, y - 5);
    }
  }

  private drawSummitGoal(ctx: CanvasRenderingContext2D, cam: CameraMetrics): void {
    const summitY = this.heightToScreenY(this.prefs.targetHeight, cam);
    if (summitY > cam.height + 120 || summitY < -200) return;

    const shaftLeft = cam.centerX - cam.shaftWidth * 0.5;
    const pulse = 0.75 + Math.sin(this.elapsedSec * 5) * 0.25;

    // Haz de luz celestial hacia arriba
    const beamGrad = ctx.createLinearGradient(0, summitY - 190, 0, summitY);
    beamGrad.addColorStop(0, 'rgba(250, 204, 21, 0)');
    beamGrad.addColorStop(1, `rgba(250, 204, 21, ${(0.34 * pulse).toFixed(2)})`);
    ctx.fillStyle = beamGrad;
    ctx.fillRect(shaftLeft + 12, summitY - 190, cam.shaftWidth - 24, 190);

    // Plataforma dorada de la cima
    const platGrad = ctx.createLinearGradient(shaftLeft, summitY, shaftLeft + cam.shaftWidth, summitY + 20);
    platGrad.addColorStop(0, '#f59e0b');
    platGrad.addColorStop(0.5, '#fef08a');
    platGrad.addColorStop(1, '#f59e0b');
    ctx.fillStyle = platGrad;
    ctx.fillRect(shaftLeft + 4, summitY, cam.shaftWidth - 8, 18);

    // Arco de meta
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 4;
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 18;
    ctx.strokeRect(cam.centerX - 66, summitY - 58, 132, 58);
    ctx.shadowBlur = 0;

    ctx.font = '800 18px "Chakra Petch", sans-serif';
    ctx.fillStyle = '#fef08a';
    ctx.textAlign = 'center';
    ctx.fillText(`🏆 CIMA ${this.prefs.targetHeight}m`, cam.centerX, summitY - 26);
    ctx.font = '800 12px "Inter", sans-serif';
    ctx.fillStyle = '#34d399';
    ctx.fillText('+1 WIN', cam.centerX, summitY - 10);
  }

  private drawMagicEscalator(ctx: CanvasRenderingContext2D, cam: CameraMetrics): void {
    const railW = Math.min(92, cam.shaftWidth * 0.34);
    const x = cam.centerX - railW * 0.5;

    const grad = ctx.createLinearGradient(x, 0, x + railW, 0);
    grad.addColorStop(0, 'rgba(250, 204, 21, 0.14)');
    grad.addColorStop(0.5, 'rgba(254, 240, 138, 0.36)');
    grad.addColorStop(1, 'rgba(250, 204, 21, 0.14)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, railW, cam.height);

    // Rieles laterales dorados
    ctx.fillStyle = '#facc15';
    ctx.fillRect(x, 0, 4, cam.height);
    ctx.fillRect(x + railW - 4, 0, 4, cam.height);

    // Escalones / flechas animadas subiendo a gran velocidad
    const offset = (this.elapsedSec * 220) % 36;
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 3;
    for (let y = cam.height + 36 - offset; y > -36; y -= 36) {
      ctx.beginPath();
      ctx.moveTo(x + 12, y + 12);
      ctx.lineTo(cam.centerX, y);
      ctx.lineTo(x + railW - 12, y + 12);
      ctx.stroke();
    }
  }

  private drawPlatforms(ctx: CanvasRenderingContext2D, cam: CameraMetrics): void {
    const startIdx = Math.max(0, Math.floor((this.cameraCenterHeight - 70) / PLATFORM_STEP_METERS));
    const endIdx = Math.min(
      Math.floor(this.prefs.targetHeight / PLATFORM_STEP_METERS),
      Math.ceil((this.cameraCenterHeight + 70) / PLATFORM_STEP_METERS),
    );

    const isSlippery = this.slipperyTimer > 0;

    for (let idx = startIdx; idx <= endIdx; idx++) {
      const p = this.getOrCreatePlatform(idx);
      if (p.brokenTimer > 0) continue;

      const py = this.heightToScreenY(p.height, cam);
      if (py < -30 || py > cam.height + 30) continue;

      const pw = p.widthNorm * cam.shaftWidth;
      const crumbleJitterX =
        p.crumbleTimer > 0 ? Math.sin(this.elapsedSec * 55 + idx) * 3.2 : 0;
      const crumbleJitterY =
        p.crumbleTimer > 0 ? Math.cos(this.elapsedSec * 48) * 1.4 : 0;
      const px = cam.centerX + p.xNorm * cam.shaftWidth * 0.5 - pw * 0.5 + crumbleJitterX;
      const drawY = py + crumbleJitterY;
      const ph = p.style === 'gold-milestone' ? 14 : 11;

      // Sombra inferior
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(px + 2, drawY + 4, pw, ph);

      // Cuerpo de plataforma según tipo (normal, dorada, móvil, frágil)
      const grad = ctx.createLinearGradient(px, drawY, px, drawY + ph);
      if (p.style === 'gold-milestone') {
        grad.addColorStop(0, '#fde047');
        grad.addColorStop(1, '#b45309');
      } else if (p.style === 'moving-tech') {
        grad.addColorStop(0, '#38bdf8');
        grad.addColorStop(0.35, '#0369a1');
        grad.addColorStop(1, '#0f172a');
      } else if (p.style === 'fragile-ember') {
        grad.addColorStop(0, p.crumbleTimer > 0 ? '#fb923c' : '#9a3412');
        grad.addColorStop(1, '#431407');
      } else if (p.style === 'obsidian') {
        grad.addColorStop(0, '#475569');
        grad.addColorStop(1, '#1e293b');
      } else {
        grad.addColorStop(0, '#64748b');
        grad.addColorStop(1, '#334155');
      }

      ctx.fillStyle = grad;
      this.roundRect(ctx, px, drawY, pw, ph, 5);
      ctx.fill();

      // Borde superior iluminado o capa de aceite negro/púrpura resbaladizo
      if (isSlippery) {
        ctx.fillStyle = '#3b0764';
        this.roundRect(ctx, px - 1, drawY - 2, pw + 2, 5.5, 3);
        ctx.fill();
        ctx.fillStyle = '#d946ef';
        ctx.fillRect(px + 8, drawY - 1, pw * 0.35, 2);
        // Gotas de aceite cayendo
        const drip = (this.elapsedSec * 28 + idx * 13) % 14;
        ctx.fillStyle = 'rgba(168, 85, 247, 0.78)';
        ctx.beginPath();
        ctx.arc(px + pw * 0.25, drawY + ph + drip, 2.5, 0, Math.PI * 2);
        ctx.arc(px + pw * 0.76, drawY + ph + ((drip + 7) % 14), 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle =
          p.style === 'gold-milestone'
            ? '#fef9c3'
            : p.style === 'moving-tech'
              ? '#bae6fd'
              : p.style === 'fragile-ember'
                ? '#fdba74'
                : 'rgba(248, 250, 252, 0.35)';
        ctx.fillRect(px + 3, drawY, pw - 6, 2.5);
      }

      // Detalles visuales por tipo de plataforma
      if (p.style === 'moving-tech') {
        // Luces laterales y flechas discretas de plataforma móvil
        ctx.fillStyle = '#7dd3fc';
        ctx.fillRect(px + 4, drawY + ph * 0.45, 5, 2.5);
        ctx.fillRect(px + pw - 9, drawY + ph * 0.45, 5, 2.5);
      } else if (p.style === 'fragile-ember') {
        // Grietas incandescentes más notorias (indican plataforma frágil)
        ctx.strokeStyle = p.crumbleTimer > 0 ? '#fef08a' : '#fb923c';
        ctx.lineWidth = p.crumbleTimer > 0 ? 1.8 : 1.3;
        ctx.beginPath();
        ctx.moveTo(px + pw * 0.22, drawY);
        ctx.lineTo(px + pw * 0.3, drawY + ph * 0.65);
        ctx.lineTo(px + pw * 0.38, drawY + ph);
        ctx.moveTo(px + pw * 0.68, drawY);
        ctx.lineTo(px + pw * 0.61, drawY + ph * 0.55);
        ctx.lineTo(px + pw * 0.72, drawY + ph);
        ctx.stroke();
      } else if (p.style !== 'gold-milestone') {
        // Grieta sutil de magma en plataformas de roca volcánica
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px + pw * 0.32, drawY + ph);
        ctx.lineTo(px + pw * 0.4, drawY + ph * 0.45);
        ctx.lineTo(px + pw * 0.48, drawY + ph);
        ctx.stroke();
      }
    }
  }

  private drawClimber(
    ctx: CanvasRenderingContext2D,
    cam: CameraMetrics,
    dangerRatio: number,
  ): void {
    const cx = cam.centerX + this.climberXNorm * cam.shaftWidth * 0.5;
    const feetY = this.heightToScreenY(this.climberHeight, cam);
    const scale = cam.isPortrait ? 0.96 : 1.08;

    ctx.save();
    ctx.translate(cx, feetY);
    ctx.scale(scale, scale);

    // Aplastamiento temporal tras impacto de Yunque
    if (this.squashTimer > 0) {
      const s = 0.45 + (1 - Math.min(1, this.squashTimer)) * 0.55;
      ctx.scale(1.38 - s * 0.38, s);
    } else if (Math.abs(this.jumpAnimSquash) > 0.01) {
      // Squash & stretch elástico arcade al saltar y aterrizar en Modo Manual
      ctx.scale(1 - this.jumpAnimSquash * 0.55, 1 + this.jumpAnimSquash * 0.7);
    }

    // Inclinación ligera según velocidad horizontal o deslizamiento en pared
    if (!this.isAutoMode && this.freezeTimer <= 0) {
      const tilt =
        this.wallSlideDir !== 0
          ? this.wallSlideDir * 0.14
          : clamp(this.climberVxNorm * 0.09, -0.2, 0.2);
      ctx.rotate(tilt);
    }

    // Temblor si está congelado
    if (this.freezeTimer > 0) {
      ctx.translate(Math.sin(this.elapsedSec * 45) * 2.5, 0);
    }

    // Parpadeo de invulnerabilidad breve
    if (this.invincibleTimer > 0 && Math.floor(this.elapsedSec * 18) % 2 === 0) {
      ctx.globalAlpha = 0.65;
    }

    const isMovingManually =
      !this.isAutoMode && (Math.abs(this.climberVxNorm) > 0.12 || !this.isGrounded);
    const hopWave = this.isAutoMode
      ? Math.sin(this.climbPhase * Math.PI)
      : !this.isGrounded
        ? clamp(this.climberVy / 28, -0.4, 1)
        : 0;
    const legSwing =
      this.freezeTimer > 0
        ? 0
        : this.isAutoMode || isMovingManually
          ? Math.sin(this.elapsedSec * (this.isAutoMode ? 16 : 20)) * (this.isGrounded ? 7 : 4.5)
          : 0;
    const armSwing = this.freezeTimer > 0 ? 0 : -legSwing * 0.9;

    // Aura de impulso
    if (this.boostMetersPending > 0 || this.jetpackActive) {
      const auraGrad = ctx.createRadialGradient(0, -24, 6, 0, -24, 42);
      auraGrad.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
      auraGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(0, -24, 42, 0, Math.PI * 2);
      ctx.fill();
    }

    // Jetpack en la espalda cuando está volando
    if (this.jetpackActive) {
      ctx.fillStyle = '#cbd5e1';
      this.roundRect(ctx, -18, -36, 10, 22, 4);
      ctx.fill();
      this.roundRect(ctx, 8, -36, 10, 22, 4);
      ctx.fill();

      // Llamas de cohete
      const flameH = 22 + Math.random() * 16;
      const drawFlame = (fx: number): void => {
        const fg = ctx.createLinearGradient(fx, -14, fx, -14 + flameH);
        fg.addColorStop(0, '#ffffff');
        fg.addColorStop(0.35, '#38bdf8');
        fg.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(fx - 5, -14);
        ctx.lineTo(fx, -14 + flameH);
        ctx.lineTo(fx + 5, -14);
        ctx.closePath();
        ctx.fill();
      };
      drawFlame(-13);
      drawFlame(13);
    }

    // Bufanda / capa ondeando hacia atrás según dirección del personaje
    const scarfWave = Math.sin(this.elapsedSec * 12) * 5;
    const scarfDir = -this.facingDir;
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.quadraticCurveTo(scarfDir * 14 + scarfWave, -22, scarfDir * 20 - scarfWave, -8);
    ctx.stroke();

    // Piernas
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(-5, -16);
    ctx.lineTo(-8 - legSwing * 0.4, -2 - hopWave * 4);
    ctx.moveTo(5, -16);
    ctx.lineTo(8 + legSwing * 0.4, -2 - (1 - hopWave) * 4);
    ctx.stroke();

    // Botas neón
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.arc(-8 - legSwing * 0.4, -2 - hopWave * 4, 4.2, 0, Math.PI * 2);
    ctx.arc(8 + legSwing * 0.4, -2 - (1 - hopWave) * 4, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Torso (chaqueta futurista de escalador)
    const bodyGrad = ctx.createLinearGradient(0, -38, 0, -14);
    bodyGrad.addColorStop(0, '#0ea5e9');
    bodyGrad.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = bodyGrad;
    this.roundRect(ctx, -11, -38, 22, 24, 7);
    ctx.fill();
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Brazos levantados escalando
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(-10, -33);
    ctx.lineTo(-17, -42 + armSwing * 0.5);
    ctx.moveTo(10, -33);
    ctx.lineTo(17, -42 - armSwing * 0.5);
    ctx.stroke();

    // Cabeza + casco visor brillante
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(0, -48, 11.5, 0, Math.PI * 2);
    ctx.fill();

    // Casco de escalador
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, -50, 12.2, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#06b6d4';
    this.roundRect(ctx, -12, -52, 24, 4.5, 2);
    ctx.fill();

    // Ojos expresivos (pánico si la lava está cerca!)
    ctx.fillStyle = '#0f172a';
    const eyeR = dangerRatio > 0.35 ? 2.6 : 2.0;
    ctx.beginPath();
    ctx.arc(-4, -46, eyeR, 0, Math.PI * 2);
    ctx.arc(4, -46, eyeR, 0, Math.PI * 2);
    ctx.fill();

    // Boca (abierta de susto si peligro > 40% o sonriendo normalmente)
    if (dangerRatio > 0.4 || this.squashTimer > 0) {
      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      ctx.arc(0, -40.5, 2.8, 0, Math.PI * 2);
      ctx.fill();
      // Gota de sudor azul
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(14, -52 + Math.sin(this.elapsedSec * 12) * 3, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, -42, 3.2, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }

    // Estrellas mareadas tras el Yunque
    if (this.squashTimer > 0) {
      for (let i = 0; i < 3; i++) {
        const ang = this.elapsedSec * 7 + (i * Math.PI * 2) / 3;
        const sx = Math.cos(ang) * 18;
        const sy = -64 + Math.sin(ang) * 5;
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('★', sx, sy);
      }
    }

    // Bloque de hielo si FREEZE_CLIMBER está activo
    if (this.freezeTimer > 0) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.46)';
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2.5;
      this.roundRect(ctx, -23, -66, 46, 70, 8);
      ctx.fill();
      ctx.stroke();

      // Brillos diagonales del hielo
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-16, -54);
      ctx.lineTo(-4, -36);
      ctx.moveTo(4, -58);
      ctx.lineTo(15, -42);
      ctx.stroke();
    }

    // Burbuja de Escudo Térmico (HEAT_SHIELD)
    if (this.heatShieldCharges > 0) {
      const pulse = 1 + Math.sin(this.elapsedSec * 6) * 0.05;
      ctx.save();
      ctx.scale(pulse, pulse);
      const shieldGrad = ctx.createRadialGradient(0, -32, 16, 0, -32, 42);
      shieldGrad.addColorStop(0, 'rgba(52, 211, 153, 0.05)');
      shieldGrad.addColorStop(0.78, 'rgba(52, 211, 153, 0.25)');
      shieldGrad.addColorStop(1, 'rgba(34, 211, 238, 0.72)');
      ctx.fillStyle = shieldGrad;
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -32, 41, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawAnvils(ctx: CanvasRenderingContext2D, cam: CameraMetrics): void {
    for (const anvil of this.anvils) {
      const ax = cam.centerX + anvil.xNorm * cam.shaftWidth * 0.5;
      const ay = this.heightToScreenY(anvil.height, cam);

      // Línea de advertencia roja antes del impacto
      if (!anvil.impacted) {
        const targetY = this.heightToScreenY(this.climberHeight, cam);
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(ax, ay + 18);
        ctx.lineTo(ax, targetY - 56);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.save();
      ctx.translate(ax, ay);
      if (anvil.impacted) {
        ctx.globalAlpha = clamp(anvil.postImpactTimer / 0.7, 0, 1);
      }

      // Silueta icónica de yunque de hierro
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;

      ctx.beginPath();
      ctx.moveTo(-34, -22);
      ctx.lineTo(36, -22);
      ctx.lineTo(28, -6);
      ctx.lineTo(18, -2);
      ctx.lineTo(24, 14);
      ctx.lineTo(-24, 14);
      ctx.lineTo(-18, -2);
      ctx.lineTo(-28, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '900 11px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('1000T', 0, -8);
      ctx.restore();
    }
  }

  private drawMeteors(ctx: CanvasRenderingContext2D, cam: CameraMetrics): void {
    for (const m of this.meteors) {
      if (m.delay > 0) continue;
      const mx = cam.centerX + m.xNorm * cam.shaftWidth * 0.5;
      const my = this.heightToScreenY(m.height, cam);

      ctx.save();
      ctx.translate(mx, my);

      // Halo ardiente
      const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 36);
      glow.addColorStop(0, '#fef08a');
      glow.addColorStop(0.45, 'rgba(249, 115, 22, 0.85)');
      glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 36, 0, Math.PI * 2);
      ctx.fill();

      // Núcleo rocoso incandescente
      ctx.fillStyle = '#451a03';
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(-4, -3, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawCryoBeam(ctx: CanvasRenderingContext2D, cam: CameraMetrics): void {
    const alpha = clamp(this.cryoBeamTimer / 1.35, 0, 1);
    const beamW = cam.shaftWidth * 0.65;
    const grad = ctx.createLinearGradient(
      cam.centerX - beamW * 0.5,
      0,
      cam.centerX + beamW * 0.5,
      0,
    );
    grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    grad.addColorStop(0.25, `rgba(103, 232, 249, ${(0.42 * alpha).toFixed(2)})`);
    grad.addColorStop(0.5, `rgba(224, 242, 254, ${(0.78 * alpha).toFixed(2)})`);
    grad.addColorStop(0.75, `rgba(103, 232, 249, ${(0.42 * alpha).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');

    ctx.fillStyle = grad;
    ctx.fillRect(cam.centerX - beamW * 0.5, 0, beamW, cam.height);
  }

  private drawParticles(ctx: CanvasRenderingContext2D, cam: CameraMetrics): void {
    for (const p of this.particles) {
      const t = p.life / p.maxLife;
      const alpha = 1 - t;
      const sx = cam.centerX + p.x;
      const sy = this.heightToScreenY(p.height, cam);
      if (sy < -60 || sy > cam.height + 60) continue;

      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.fillStyle = p.color;

      if (p.kind === 'confetti' || p.kind === 'debris') {
        ctx.translate(sx, sy);
        ctx.rotate(p.rotation ?? 0);
        ctx.fillRect(-p.size * 0.5, -p.size * 0.35, p.size, p.size * 0.7);
      } else {
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1, p.size * (p.kind === 'smoke' ? 1 : 1 - t * 0.5)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawRisingLava(
    ctx: CanvasRenderingContext2D,
    cam: CameraMetrics,
    lavaGap: number,
  ): void {
    const lavaY = this.heightToScreenY(this.lavaHeight, cam);
    const isFrozen = this.cryoLavaTimer > 0;

    // Si la lava está por debajo del borde inferior, mostrar resplandor + indicador de distancia en la parte inferior
    if (lavaY > cam.height + 16) {
      const bottomGlow = ctx.createLinearGradient(0, cam.height - 64, 0, cam.height);
      bottomGlow.addColorStop(0, 'rgba(249, 115, 22, 0)');
      bottomGlow.addColorStop(
        1,
        isFrozen ? 'rgba(56, 189, 248, 0.38)' : 'rgba(249, 115, 22, 0.48)',
      );
      ctx.fillStyle = bottomGlow;
      ctx.fillRect(0, cam.height - 64, cam.width, 64);

      // Píldora inferior mostrando exactamente qué tan abajo viene la lava
      const label = isFrozen
        ? `🧊 LAVA CONGELADA A ${Math.round(lavaGap)}m ▼`
        : `🌋 LAVA EN ASCENSO A ${Math.round(lavaGap)}m ▼`;
      ctx.font = '800 13px "Chakra Petch", sans-serif';
      const tw = ctx.measureText(label).width + 26;
      const px = cam.centerX - tw * 0.5;
      const py = cam.height - 42;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.strokeStyle = isFrozen ? '#38bdf8' : '#f97316';
      ctx.lineWidth = 1.5;
      this.roundRect(ctx, px, py, tw, 28, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isFrozen ? '#bae6fd' : '#fed7aa';
      ctx.textAlign = 'center';
      ctx.fillText(label, cam.centerX, py + 18);
      return;
    }

    // Resplandor intenso justo sobre la superficie de lava
    const surfaceGlow = ctx.createLinearGradient(0, lavaY - 90, 0, lavaY + 20);
    surfaceGlow.addColorStop(0, isFrozen ? 'rgba(56, 189, 248, 0)' : 'rgba(249, 115, 22, 0)');
    surfaceGlow.addColorStop(1, isFrozen ? 'rgba(103, 232, 249, 0.45)' : 'rgba(251, 146, 60, 0.55)');
    ctx.fillStyle = surfaceGlow;
    ctx.fillRect(0, lavaY - 90, cam.width, 110);

    // Onda trasera de magma
    ctx.beginPath();
    ctx.moveTo(0, cam.height + 40);
    for (let x = 0; x <= cam.width + 24; x += 24) {
      const wave =
        Math.sin(x * 0.015 + this.elapsedSec * 3.1) * 9 +
        Math.cos(x * 0.032 - this.elapsedSec * 2.2) * 5;
      ctx.lineTo(x, lavaY + wave - 6);
    }
    ctx.lineTo(cam.width, cam.height + 40);
    ctx.closePath();
    ctx.fillStyle = isFrozen ? '#0284c7' : '#c2410c';
    ctx.fill();

    // Masa principal de lava incandescente
    ctx.beginPath();
    ctx.moveTo(0, cam.height + 40);
    for (let x = 0; x <= cam.width + 20; x += 20) {
      const wave =
        Math.sin(x * 0.02 - this.elapsedSec * 4.2) * 8 +
        Math.sin(x * 0.048 + this.elapsedSec * 2.7) * 4;
      ctx.lineTo(x, lavaY + wave);
    }
    ctx.lineTo(cam.width, cam.height + 40);
    ctx.closePath();

    const lavaGrad = ctx.createLinearGradient(0, lavaY - 12, 0, cam.height);
    if (isFrozen) {
      lavaGrad.addColorStop(0, '#bae6fd');
      lavaGrad.addColorStop(0.14, '#38bdf8');
      lavaGrad.addColorStop(0.45, '#0369a1');
      lavaGrad.addColorStop(1, '#082f49');
    } else {
      lavaGrad.addColorStop(0, '#fef08a');
      lavaGrad.addColorStop(0.12, '#f97316');
      lavaGrad.addColorStop(0.45, '#dc2626');
      lavaGrad.addColorStop(1, '#450a0a');
    }
    ctx.fillStyle = lavaGrad;
    ctx.fill();

    // Cresta brillante incandescente en la línea superior
    ctx.strokeStyle = isFrozen ? '#e0f2fe' : '#fef08a';
    ctx.lineWidth = 4;
    ctx.shadowColor = isFrozen ? '#38bdf8' : '#f97316';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    for (let x = 0; x <= cam.width + 20; x += 20) {
      const wave =
        Math.sin(x * 0.02 - this.elapsedSec * 4.2) * 8 +
        Math.sin(x * 0.048 + this.elapsedSec * 2.7) * 4;
      if (x === 0) ctx.moveTo(x, lavaY + wave);
      else ctx.lineTo(x, lavaY + wave);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Burbujas de lava hirviendo en toda la superficie
    for (const b of this.lavaBubbles) {
      const cycle = (this.elapsedSec * b.speed + b.phase) % 2.4;
      if (cycle > 1.35) continue;
      const bx = b.xFrac * cam.width;
      const by = lavaY + 8 + (1 - cycle / 1.35) * 26;
      const r = b.radius * Math.sin((cycle / 1.35) * Math.PI);
      if (r <= 1) continue;

      ctx.fillStyle = isFrozen ? 'rgba(224, 242, 254, 0.72)' : 'rgba(254, 240, 138, 0.78)';
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isFrozen ? '#38bdf8' : '#ea580c';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  private drawCallouts(ctx: CanvasRenderingContext2D, cam: CameraMetrics): void {
    for (const c of this.callouts) {
      const t = c.life / c.maxLife;
      const alpha = t < 0.15 ? t / 0.15 : 1 - Math.max(0, (t - 0.65) / 0.35);
      const sx = cam.centerX + c.xNorm * cam.shaftWidth * 0.45;
      const sy = this.heightToScreenY(c.height, cam);

      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.translate(sx, sy);
      const pop = t < 0.14 ? 0.72 + (t / 0.14) * 0.36 : 1;
      ctx.scale(c.scale * pop, c.scale * pop);

      ctx.font = '900 18px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);

      if (c.subtext) {
        ctx.font = '700 12px "Inter", sans-serif';
        ctx.lineWidth = 3.5;
        ctx.strokeText(c.subtext, 0, 16);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(c.subtext, 0, 16);
      }
      ctx.restore();
    }
  }

  private drawManualStartHint(ctx: CanvasRenderingContext2D, cam: CameraMetrics): void {
    const feetY = this.heightToScreenY(this.climberHeight, cam);
    const bob = Math.sin(this.elapsedSec * 4.2) * 4;
    const hintY = clamp(feetY - 96 + bob, 145, cam.height - 130);
    const mainText = cam.isPortrait
      ? '🎮 MODO MANUAL — ¡SALTA PARA EMPEZAR!'
      : '🎮 MODO MANUAL — ⬅️➡️ / A D Mover · ESPACIO / W Saltar';
    const subText = 'Doble salto y salto en pared activos · Pulsa Tab para 🤖 Auto';

    ctx.save();
    ctx.font = cam.isPortrait
      ? '800 12px "Chakra Petch", sans-serif'
      : '800 13.5px "Chakra Petch", sans-serif';
    const mainW = ctx.measureText(mainText).width;
    ctx.font = '700 10.5px "Inter", sans-serif';
    const subW = ctx.measureText(subText).width;
    const boxW = Math.min(cam.width - 28, Math.max(mainW, subW) + 28);
    const boxH = 44;
    const bx = cam.centerX - boxW * 0.5;
    const by = hintY - boxH * 0.5;

    ctx.fillStyle = 'rgba(12, 10, 24, 0.84)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 1.6;
    this.roundRect(ctx, bx, by, boxW, boxH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = cam.isPortrait
      ? '800 12px "Chakra Petch", sans-serif'
      : '800 13.5px "Chakra Petch", sans-serif';
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText(mainText, cam.centerX, by + 19);

    ctx.font = '700 10.5px "Inter", sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(subText, cam.centerX, by + 35);
    ctx.restore();
  }

  private drawDangerVignetteAndFlash(
    ctx: CanvasRenderingContext2D,
    cam: CameraMetrics,
    dangerRatio: number,
  ): void {
    // Alerta roja pulsante en los bordes cuando la lava está a menos de 50m
    if (dangerRatio > 0.02) {
      const pulse = 0.65 + Math.sin(this.elapsedSec * (6 + dangerRatio * 8)) * 0.35;
      const edgeAlpha = dangerRatio * 0.56 * pulse;
      const vig = ctx.createRadialGradient(
        cam.centerX,
        cam.height * 0.5,
        Math.min(cam.width, cam.height) * 0.25,
        cam.centerX,
        cam.height * 0.5,
        Math.max(cam.width, cam.height) * 0.72,
      );
      vig.addColorStop(0, 'rgba(220, 38, 38, 0)');
      vig.addColorStop(1, `rgba(220, 38, 38, ${edgeAlpha.toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, cam.width, cam.height);
    }

    if (this.flashColor && this.flashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, cam.width, cam.height);
      ctx.restore();
    }
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
}
