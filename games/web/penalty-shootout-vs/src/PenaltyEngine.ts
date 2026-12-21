import { AvatarCache } from './AvatarCache';
import { SoundEngine } from './SoundEngine';
import {
  ALL_SHOT_ZONES,
  PENALTY_ACTIONS_META,
  SHOT_ZONES,
  STADIUM_THEMES,
  type ActiveEffectView,
  type LeaderboardEntry,
  type PenaltyActionKey,
  type PenaltyHudSnapshot,
  type ShotZoneId,
  type StadiumThemeSpec,
  type StreamerPreferences,
  type ViewerAttribution,
  type WinCelebrationPayload,
} from './types';

export interface PenaltyEngineCallbacks {
  onHudUpdate: (snapshot: PenaltyHudSnapshot) => void;
  onWinsChanged: (wins: number) => void;
  onWinCelebration: (payload: WinCelebrationPayload) => void;
  onWinInterrupted?: (username: string) => void;
}

interface CrowdMember {
  tier: number;
  nx: number;
  phase: number;
  speed: number;
  colorIdx: number;
  hasFlag: boolean;
  size: number;
}

interface ActiveShot {
  id: number;
  zone: ShotZoneId;
  viewer: ViewerAttribution;
  isFire: boolean;
  progress: number;
  duration: number;
  outcome: 'GOAL' | 'SAVE' | 'WALL' | 'WIND_MISS';
  windSign: number;
  resolved: boolean;
  postTimer: number;
  /** Coordenadas de salida tras impacto (rebote o descanso en red) */
  impactX: number;
  impactY: number;
  postVx: number;
  postVy: number;
  spinAngle: number;
  accentColor: string;
  trail: Array<{ x: number; y: number; r: number; alpha: number }>;
  keeperTargetZone: ShotZoneId;
  cloneTargetZone: ShotZoneId | null;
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
  shape: 'circle' | 'spark' | 'confetti' | 'brick' | 'ice';
  rotation: number;
  vRot: number;
}

interface FloatingCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext?: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface KeeperVisualState {
  nx: number;
  ny: number;
  targetNx: number;
  targetNy: number;
  diveTilt: number;
  targetTilt: number;
  diveTimer: number;
  scale: number;
  stunTimer: number;
  gloveFlash: number;
  afterimages: Array<{ x: number; y: number; tilt: number; scale: number; alpha: number }>;
}

interface PendingShot {
  zone: ShotZoneId;
  viewer: ViewerAttribution;
  isFire: boolean;
  delaySec: number;
}

interface GoalBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  depthX: number;
  depthY: number;
}

interface ViewportMetrics {
  aspect: number;
  isPortrait: boolean;
  isWide: boolean;
  sceneScale: number;
}

interface SkyStar {
  nx: number;
  ny: number;
  r: number;
  phase: number;
}

/**
 * Motor 2.5D de "Penales en Vivo VS" a 60 FPS en HTML5 Canvas.
 * Renderiza el estadio nocturno con reflectores, gradas animadas, portería de 5 zonas,
 * portero con guantes brillantes, física de penales con avatar + @usuario y los 10 efectos.
 */
export class PenaltyEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sound: SoundEngine;
  private readonly callbacks: PenaltyEngineCallbacks;
  private readonly avatars = new AvatarCache();

  private prefs: StreamerPreferences;
  private subscriptionLocked = true;

  private width = 540;
  private height = 960;
  private dpr = 1;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private elapsed = 0;

  // Estado del marcador
  private goals = 0;
  private saves = 0;
  private wins = 0;
  private streak = 0;
  private roundResetTimer = 0;

  // Temporizador de Suspenso (Win Countdown)
  private isCountdownActive = false;
  private winTimerRemainingSec = 0;
  private lastCountdownWholeSecond = -1;

  // Leaderboard de goleadores de la sesión
  private readonly scorerMap = new Map<string, LeaderboardEntry>();

  // Efectos temporales y por cargas
  private tinyTimer = 0;
  private tinyTotal = 15;
  private freezeTimer = 0;
  private freezeTotal = 8;
  private giantTimer = 0;
  private giantTotal = 15;
  private doubleKeeperTimer = 0;
  private doubleKeeperTotal = 15;
  private windTimer = 0;
  private windTotal = 12;
  private windDirection = 1;
  private brickWallCharges = 0;
  private brickWallMax = 3;
  private brickWallHitFlash = 0;

  // Animaciones de estadio / feedback
  private cameraShake = 0;
  private stadiumFlash = 0;
  private stadiumFlashColor = '#34d399';
  private crowdExcitement = 0;
  private netRippleTimer = 0;
  private netRippleNx = 0.5;
  private netRippleNy = 0.5;
  private redCardTimer = 0;
  private redCardUser = '';
  private kickerKickTimer = 0;
  private zoneHighlight: Record<ShotZoneId, { timer: number; color: string }> = {
    1: { timer: 0, color: '#22d3ee' },
    2: { timer: 0, color: '#22d3ee' },
    3: { timer: 0, color: '#22d3ee' },
    4: { timer: 0, color: '#22d3ee' },
    5: { timer: 0, color: '#22d3ee' },
  };

  // Entidades dinámicas
  private readonly crowd: CrowdMember[] = [];
  private readonly stars: SkyStar[] = [];
  private readonly cameraFlashes: Array<{ x: number; y: number; life: number }> = [];
  private readonly shots: ActiveShot[] = [];
  private readonly pendingShots: PendingShot[] = [];
  private readonly particles: Particle[] = [];
  private readonly callouts: FloatingCallout[] = [];
  private readonly windLines: Array<{ x: number; y: number; len: number; speed: number; alpha: number }> = [];

  private lastCrowdWidth = 0;
  private lastCrowdTiers = 0;
  private resizeObserver: ResizeObserver | null = null;

  private shotSeq = 1;
  private hudSyncAccumulator = 0;

  private readonly keeper: KeeperVisualState = {
    nx: 0.5,
    ny: 0.62,
    targetNx: 0.5,
    targetNy: 0.62,
    diveTilt: 0,
    targetTilt: 0,
    diveTimer: 0,
    scale: 1,
    stunTimer: 0,
    gloveFlash: 0,
    afterimages: [],
  };

  private readonly cloneKeeper: KeeperVisualState = {
    nx: 0.78,
    ny: 0.62,
    targetNx: 0.78,
    targetNy: 0.62,
    diveTilt: 0,
    targetTilt: 0,
    diveTimer: 0,
    scale: 0.96,
    stunTimer: 0,
    gloveFlash: 0,
    afterimages: [],
  };

  constructor(
    canvas: HTMLCanvasElement,
    prefs: StreamerPreferences,
    sound: SoundEngine,
    callbacks: PenaltyEngineCallbacks,
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('No se pudo inicializar el contexto 2D del canvas');
    }
    this.ctx = context;
    this.prefs = { ...prefs };
    this.wins = prefs.wins;
    this.sound = sound;
    this.callbacks = callbacks;

    this.initStars();
    this.initWindLines();
    this.resize();
    this.initCrowd();
    window.addEventListener('resize', () => this.resize());
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas.parentElement ?? this.canvas);
    }
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    this.emitHud();
    const tick = (now: number): void => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
      this.lastFrameMs = now;
      this.update(dt);
      this.render();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public setSubscriptionLocked(locked: boolean): void {
    this.subscriptionLocked = locked;
    if (locked && this.isCountdownActive) {
      this.cancelWinCountdown();
      this.emitHud();
    }
  }

  public applyPreferences(next: StreamerPreferences): void {
    this.prefs = { ...next };
    this.wins = next.wins;

    if (this.isCountdownActive) {
      if (this.winTimerRemainingSec > next.winTimerDurationSec) {
        this.winTimerRemainingSec = next.winTimerDurationSec;
        this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
      }
      if (!next.winTimerEnabled) {
        this.cancelWinCountdown();
        this.triggerWinCelebration();
        this.emitHud();
        return;
      }
      if (this.goals < next.goalsPerWin) {
        this.cancelWinCountdown();
      }
    }

    this.emitHud();
  }

  public resetRound(): void {
    this.cancelWinCountdown();
    this.goals = 0;
    this.saves = 0;
    this.streak = 0;
    this.roundResetTimer = 0;
    this.shots.length = 0;
    this.pendingShots.length = 0;
    this.tinyTimer = 0;
    this.freezeTimer = 0;
    this.giantTimer = 0;
    this.doubleKeeperTimer = 0;
    this.windTimer = 0;
    this.brickWallCharges = 0;
    this.redCardTimer = 0;
    this.emitHud();
  }

  public resetAllSession(): void {
    this.wins = 0;
    this.scorerMap.clear();
    this.callbacks.onWinsChanged(0);
    this.resetRound();
  }

  /** Lanza un penal desde el chat a una zona específica (1–5) o aleatoria */
  public shootFromChat(viewer: ViewerAttribution, zone?: ShotZoneId): void {
    if (this.subscriptionLocked) return;
    const chosen = zone ?? this.randomZone();
    this.enqueueShot(chosen, viewer, false, 0);
  }

  /** Ejecuta cualquiera de las 10 acciones oficiales de Penales en Vivo VS */
  public executeAction(
    actionKey: PenaltyActionKey,
    viewer: ViewerAttribution,
    params: Record<string, unknown> = {},
  ): void {
    if (this.subscriptionLocked) return;

    const wasCountdownActive = this.isCountdownActive;
    const isSabotage = PENALTY_ACTIONS_META[actionKey].category === 'sabotage';

    const numParam = (key: string, fallback: number, min: number, max: number): number => {
      const raw = params[key];
      const parsed = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isFinite(parsed)) return fallback;
      return Math.max(min, Math.min(max, parsed));
    };

    const goal = this.getGoalBounds();

    switch (actionKey) {
      case 'SHOT_NORMAL': {
        const count = Math.round(numParam('count', 1, 1, 5));
        for (let i = 0; i < count; i++) {
          this.enqueueShot(this.randomZone(), viewer, false, i * 0.24);
        }
        break;
      }

      case 'FIRE_BALL_SHOT': {
        const corners: readonly ShotZoneId[] = [1, 2, 4, 5];
        const zone = corners[Math.floor(Math.random() * corners.length)] ?? 4;
        this.enqueueShot(zone, viewer, true, 0);
        break;
      }

      case 'TRIPLE_PENALTY_BARRAGE': {
        const count = Math.round(numParam('count', 3, 2, 6));
        const intervalSec = numParam('intervalMs', 280, 140, 600) / 1000;
        const shuffled = [...ALL_SHOT_ZONES].sort(() => Math.random() - 0.5);
        for (let i = 0; i < count; i++) {
          const z = shuffled[i % shuffled.length] ?? this.randomZone();
          this.enqueueShot(z, viewer, false, i * intervalSec);
        }
        break;
      }

      case 'TINY_GOALKEEPER': {
        const duration = numParam('duration', 15, 4, 45);
        this.giantTimer = 0;
        this.tinyTotal = duration;
        this.tinyTimer = Math.max(this.tinyTimer, duration);
        this.sound.playSizeTransform(false);
        this.spawnBurst(
          goal.left + goal.width * this.keeper.nx,
          goal.top + goal.height * 0.65,
          24,
          '#22d3ee',
          'spark',
        );
        this.addCallout(
          goal.left + goal.width * 0.5,
          goal.top + goal.height * 0.28,
          '🐜 MINI PORTERO',
          `@${viewer.username} (${Math.round(duration)}s)`,
          '#22d3ee',
          1.12,
        );
        break;
      }

      case 'FREEZE_GOALKEEPER': {
        const duration = numParam('duration', 8, 3, 30);
        this.freezeTotal = duration;
        this.freezeTimer = Math.max(this.freezeTimer, duration);
        this.sound.playFreeze();
        this.spawnBurst(
          goal.left + goal.width * this.keeper.nx,
          goal.top + goal.height * 0.6,
          34,
          '#7dd3fc',
          'ice',
        );
        this.addCallout(
          goal.left + goal.width * 0.5,
          goal.top + goal.height * 0.28,
          '❄️ PORTERO CONGELADO',
          `@${viewer.username} (${Math.round(duration)}s)`,
          '#7dd3fc',
          1.15,
        );
        break;
      }

      case 'GIANT_GOALKEEPER': {
        const duration = numParam('duration', 15, 4, 45);
        this.tinyTimer = 0;
        this.giantTotal = duration;
        this.giantTimer = Math.max(this.giantTimer, duration);
        this.cameraShake = Math.max(this.cameraShake, 9);
        this.sound.playSizeTransform(true);
        this.spawnBurst(
          goal.left + goal.width * this.keeper.nx,
          goal.top + goal.height * 0.6,
          30,
          '#f43f5e',
          'spark',
        );
        this.addCallout(
          goal.left + goal.width * 0.5,
          goal.top + goal.height * 0.26,
          '🧤 PORTERO GIGANTE',
          `@${viewer.username} (${Math.round(duration)}s)`,
          '#fb7185',
          1.18,
        );
        break;
      }

      case 'BRICK_WALL': {
        const blocks = Math.round(numParam('blocks', 3, 1, 10));
        this.brickWallMax = blocks;
        this.brickWallCharges = blocks;
        this.brickWallHitFlash = 1;
        this.cameraShake = Math.max(this.cameraShake, 8);
        this.sound.playBrickHit(false);
        this.spawnBurst(
          goal.left + goal.width * 0.5,
          goal.bottom - 12,
          26,
          '#f97316',
          'brick',
        );
        this.addCallout(
          goal.left + goal.width * 0.5,
          goal.top + goal.height * 0.28,
          `🧱 MURO DE LADRILLOS`,
          `Bloquea ${blocks} disparos`,
          '#fb923c',
          1.14,
        );
        break;
      }

      case 'DOUBLE_KEEPER': {
        const duration = numParam('duration', 15, 4, 45);
        this.doubleKeeperTotal = duration;
        this.doubleKeeperTimer = Math.max(this.doubleKeeperTimer, duration);
        this.cloneKeeper.nx = this.keeper.nx > 0.5 ? 0.25 : 0.75;
        this.cloneKeeper.ny = 0.62;
        this.sound.playCloneSpawn();
        this.spawnBurst(
          goal.left + goal.width * this.cloneKeeper.nx,
          goal.top + goal.height * 0.62,
          28,
          '#e879f9',
          'spark',
        );
        this.addCallout(
          goal.left + goal.width * 0.5,
          goal.top + goal.height * 0.28,
          '👥 DOBLE PORTERO',
          `@${viewer.username} (${Math.round(duration)}s)`,
          '#e879f9',
          1.14,
        );
        break;
      }

      case 'STRONG_WIND_CURVE': {
        const duration = numParam('duration', 12, 4, 35);
        this.windTotal = duration;
        this.windTimer = Math.max(this.windTimer, duration);
        this.windDirection = Math.random() < 0.5 ? -1 : 1;
        this.sound.playWindGust();
        this.addCallout(
          goal.left + goal.width * 0.5,
          goal.top + goal.height * 0.28,
          '💨 VIENTO HURACANADO',
          `Desvía balones (${Math.round(duration)}s)`,
          '#c4b5fd',
          1.14,
        );
        break;
      }

      case 'REMOVE_GOALS_2': {
        const penalty = Math.round(numParam('penalty', 2, 1, 10));
        const previous = this.goals;
        this.goals = Math.max(0, this.goals - penalty);
        const actualRemoved = previous - this.goals;
        this.streak = 0;
        this.redCardTimer = 1.9;
        this.redCardUser = viewer.username.replace(/^@+/, '') || 'espectador';
        this.cameraShake = Math.max(this.cameraShake, 12);
        this.stadiumFlash = 0.65;
        this.stadiumFlashColor = '#ef4444';
        this.sound.playRedCard();
        this.spawnBurst(this.width * 0.5, this.height * 0.48, 28, '#ef4444', 'spark');
        this.addCallout(
          this.width * 0.5,
          goal.bottom + 42,
          `🟥 TARJETA ROJA -${penalty}`,
          actualRemoved > 0
            ? `@${this.redCardUser} anuló ${actualRemoved} gol${actualRemoved === 1 ? '' : 'es'}`
            : `@${this.redCardUser} sacó tarjeta roja`,
          '#f87171',
          1.22,
        );
        break;
      }
    }

    if (wasCountdownActive && isSabotage) {
      this.cancelWinCountdown();
      if (this.goals >= this.prefs.goalsPerWin) {
        this.goals = Math.max(0, this.prefs.goalsPerWin - 1);
      }
      this.cameraShake = Math.max(this.cameraShake, 12);
      this.stadiumFlash = Math.max(this.stadiumFlash, 0.65);
      this.stadiumFlashColor = '#ef4444';
      this.sound.playWinInterrupted();
      const cleanUser = viewer.username.replace(/^@+/, '') || 'espectador';
      this.callbacks.onWinInterrupted?.(cleanUser);
    }

    this.emitHud();
  }

  private enqueueShot(
    zone: ShotZoneId,
    viewer: ViewerAttribution,
    isFire: boolean,
    delaySec: number,
  ): void {
    // Limitar cola para evitar sobrecarga visual en chats masivos
    if (this.pendingShots.length + this.shots.length >= 16) return;

    if (viewer.avatarUrl) {
      this.avatars.getImage(viewer.avatarUrl);
    }

    if (delaySec <= 0.001) {
      this.launchShot(zone, viewer, isFire);
    } else {
      this.pendingShots.push({ zone, viewer, isFire, delaySec });
    }
  }

  private launchShot(zone: ShotZoneId, viewer: ViewerAttribution, isFire: boolean): void {
    const cleanUser = viewer.username.replace(/^@+/, '') || 'espectador';
    const accentColor = isFire ? '#fb923c' : this.avatars.getAccentColor(cleanUser);

    this.kickerKickTimer = 0.34;
    this.sound.playKick(isFire);
    this.zoneHighlight[zone] = {
      timer: 0.72,
      color: isFire ? '#f97316' : '#facc15',
    };

    // Resolver resultado del tiro según física y efectos activos
    let outcome: ActiveShot['outcome'] = 'GOAL';
    let keeperTargetZone: ShotZoneId = this.pickKeeperDiveZone(zone, isFire);
    let cloneTargetZone: ShotZoneId | null = null;

    if (this.doubleKeeperTimer > 0) {
      cloneTargetZone = this.oppositeZone(keeperTargetZone);
    }

    if (isFire) {
      // Balón en llamas imparable que rompe las manos del portero (+2 Goles)
      outcome = 'GOAL';
      keeperTargetZone = zone; // El portero intenta atajarlo y le rompe las manos
    } else if (this.brickWallCharges > 0) {
      outcome = 'WALL';
    } else if (this.windTimer > 0 && Math.random() < 0.84) {
      outcome = 'WIND_MISS';
    } else if (this.freezeTimer > 0) {
      // Congelado: prácticamente imposible que ataje
      outcome = Math.random() < 0.05 ? 'SAVE' : 'GOAL';
      keeperTargetZone = 3;
    } else {
      let saveProbability = 0.34;
      if (this.tinyTimer > 0) {
        saveProbability = 0.08;
      } else if (this.giantTimer > 0) {
        saveProbability = 0.78;
      } else if (this.doubleKeeperTimer > 0) {
        saveProbability = 0.68;
      }

      if (Math.random() < saveProbability) {
        outcome = 'SAVE';
        if (this.doubleKeeperTimer > 0 && Math.random() < 0.5) {
          cloneTargetZone = zone;
          keeperTargetZone = this.oppositeZone(zone);
        } else {
          keeperTargetZone = zone;
        }
      } else {
        outcome = 'GOAL';
        // El portero se lanza a una zona distinta para que se vea claramente el gol
        if (keeperTargetZone === zone) {
          const others = ALL_SHOT_ZONES.filter((z) => z !== zone);
          keeperTargetZone = others[Math.floor(Math.random() * others.length)] ?? 3;
        }
        if (cloneTargetZone === zone) {
          const others = ALL_SHOT_ZONES.filter((z) => z !== zone && z !== keeperTargetZone);
          cloneTargetZone = others[Math.floor(Math.random() * others.length)] ?? null;
        }
      }
    }

    const shot: ActiveShot = {
      id: this.shotSeq++,
      zone,
      viewer: {
        username: cleanUser,
        displayName: viewer.displayName,
        avatarUrl: viewer.avatarUrl ?? null,
      },
      isFire,
      progress: 0,
      duration: isFire ? 0.44 : 0.56,
      outcome,
      windSign: this.windDirection,
      resolved: false,
      postTimer: 0,
      impactX: 0,
      impactY: 0,
      postVx: 0,
      postVy: 0,
      spinAngle: 0,
      accentColor,
      trail: [],
      keeperTargetZone,
      cloneTargetZone,
    };

    this.shots.push(shot);

    // Activar movimiento del portero justo después del disparo si no está congelado
    if (this.freezeTimer <= 0 && outcome !== 'WALL') {
      this.commandKeeperDive(this.keeper, keeperTargetZone);
      if (this.doubleKeeperTimer > 0 && cloneTargetZone) {
        this.commandKeeperDive(this.cloneKeeper, cloneTargetZone);
      }
    }
  }

  private pickKeeperDiveZone(shotZone: ShotZoneId, isFire: boolean): ShotZoneId {
    if (isFire) return shotZone;
    return ALL_SHOT_ZONES[Math.floor(Math.random() * ALL_SHOT_ZONES.length)] ?? 3;
  }

  private oppositeZone(zone: ShotZoneId): ShotZoneId {
    switch (zone) {
      case 1:
        return 4;
      case 2:
        return 5;
      case 4:
        return 1;
      case 5:
        return 2;
      case 3:
      default:
        return Math.random() < 0.5 ? 2 : 5;
    }
  }

  private commandKeeperDive(k: KeeperVisualState, zone: ShotZoneId): void {
    const spec = SHOT_ZONES[zone];
    k.targetNx = spec.nx;
    k.targetNy = spec.height === 'top' ? 0.36 : spec.height === 'bottom' ? 0.78 : 0.52;
    k.targetTilt =
      spec.side === 'left'
        ? spec.height === 'top'
          ? -0.78
          : -1.12
        : spec.side === 'right'
          ? spec.height === 'top'
            ? 0.78
            : 1.12
          : 0;
    k.diveTimer = 0.76;
    k.gloveFlash = 1;
  }

  private randomZone(): ShotZoneId {
    return ALL_SHOT_ZONES[Math.floor(Math.random() * ALL_SHOT_ZONES.length)] ?? 3;
  }

  private initStars(): void {
    this.stars.length = 0;
    for (let i = 0; i < 64; i++) {
      this.stars.push({
        nx: Math.random(),
        ny: Math.random() * 0.92,
        r: 0.7 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private initCrowd(): void {
    const metrics = this.getViewportMetrics();
    const tiers = metrics.isWide ? 4 : 3;
    const perTier = Math.max(36, Math.min(130, Math.round(this.width / 15)));
    this.lastCrowdWidth = this.width;
    this.lastCrowdTiers = tiers;

    this.crowd.length = 0;
    for (let t = 0; t < tiers; t++) {
      for (let i = 0; i < perTier; i++) {
        this.crowd.push({
          tier: t,
          nx: (i + 0.5 + (Math.random() - 0.5) * 0.45) / perTier,
          phase: Math.random() * Math.PI * 2,
          speed: 3.4 + Math.random() * 2.8,
          colorIdx: Math.floor(Math.random() * 12),
          hasFlag: Math.random() < 0.13,
          size: 4.3 + t * 1.05 + Math.random() * 1.35,
        });
      }
    }
  }

  private initWindLines(): void {
    this.windLines.length = 0;
    for (let i = 0; i < 32; i++) {
      this.windLines.push({
        x: Math.random(),
        y: 0.24 + Math.random() * 0.58,
        len: 46 + Math.random() * 96,
        speed: 0.75 + Math.random() * 1.2,
        alpha: 0.22 + Math.random() * 0.42,
      });
    }
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const nextW = Math.max(320, Math.floor(rect.width || window.innerWidth));
    const nextH = Math.max(320, Math.floor(rect.height || window.innerHeight));
    const nextDpr = Math.min(2, window.devicePixelRatio || 1);

    if (
      nextW === this.width &&
      nextH === this.height &&
      nextDpr === this.dpr &&
      this.canvas.width > 0
    ) {
      return;
    }

    this.width = nextW;
    this.height = nextH;
    this.dpr = nextDpr;

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);

    const metrics = this.getViewportMetrics();
    const targetTiers = metrics.isWide ? 4 : 3;
    if (Math.abs(this.width - this.lastCrowdWidth) > 90 || targetTiers !== this.lastCrowdTiers) {
      this.initCrowd();
    }
  }

  private getViewportMetrics(): ViewportMetrics {
    const aspect = this.width / Math.max(1, this.height);
    const isPortrait = aspect <= 0.88 || this.width < 760;
    const isWide = !isPortrait && aspect >= 1.25;
    const goalW = this.computeGoalWidth(isPortrait);
    const sceneScale = Math.max(0.62, Math.min(1.55, goalW / 460));
    return {
      aspect,
      isPortrait,
      isWide,
      sceneScale,
    };
  }

  private computeGoalWidth(isPortrait: boolean): number {
    if (isPortrait) {
      // Zoom dinámico de cámara en vertical: la portería completa siempre cabe sin recortarse
      return Math.max(220, Math.min(this.width * 0.84, this.height * 0.54));
    }
    // En horizontal 16:9: centrada con margen limpio respecto a las columnas laterales de regalos
    const sideReserve = Math.min(246, Math.max(176, this.width * 0.16)) + 28;
    const safeCenterW = Math.max(260, this.width - sideReserve * 2);
    return Math.max(240, Math.min(safeCenterW * 0.84, this.height * 0.64));
  }

  private getGoalBounds(): GoalBounds {
    const metrics = this.getViewportMetrics();
    const goalW = this.computeGoalWidth(metrics.isPortrait);
    const goalH = goalW * (metrics.isPortrait ? 0.5 : 0.47);
    const left = (this.width - goalW) * 0.5;

    const minTop = metrics.isPortrait ? 142 : 132;
    const preferredTop = this.height * (metrics.isPortrait ? 0.285 : 0.305);
    const maxBottom = this.height * (metrics.isPortrait ? 0.56 : 0.64);
    const clampedTop = Math.min(Math.max(minTop, preferredTop), Math.max(minTop, maxBottom - goalH));

    return {
      left,
      right: left + goalW,
      top: clampedTop,
      bottom: clampedTop + goalH,
      width: goalW,
      height: goalH,
      depthX: goalW * 0.085,
      depthY: goalH * 0.16,
    };
  }

  private getPenaltySpot(): { x: number; y: number } {
    const metrics = this.getViewportMetrics();
    return {
      x: this.width * 0.5,
      y: this.height * (metrics.isPortrait ? 0.785 : 0.855),
    };
  }

  private getBallBaseRadius(goal: GoalBounds): number {
    return Math.max(17, Math.min(32, goal.width * 0.053));
  }

  private getZonePoint(zone: ShotZoneId, goal: GoalBounds): { x: number; y: number } {
    const spec = SHOT_ZONES[zone];
    return {
      x: goal.left + goal.width * spec.nx,
      y: goal.top + goal.height * spec.ny,
    };
  }

  private update(dt: number): void {
    this.elapsed += dt;

    // Temporizadores de efectos activos
    if (this.tinyTimer > 0) this.tinyTimer = Math.max(0, this.tinyTimer - dt);
    if (this.freezeTimer > 0) this.freezeTimer = Math.max(0, this.freezeTimer - dt);
    if (this.giantTimer > 0) this.giantTimer = Math.max(0, this.giantTimer - dt);
    if (this.doubleKeeperTimer > 0) {
      this.doubleKeeperTimer = Math.max(0, this.doubleKeeperTimer - dt);
    }
    if (this.windTimer > 0) this.windTimer = Math.max(0, this.windTimer - dt);
    if (this.brickWallHitFlash > 0) {
      this.brickWallHitFlash = Math.max(0, this.brickWallHitFlash - dt * 3.5);
    }
    if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt * 26);
    if (this.stadiumFlash > 0) this.stadiumFlash = Math.max(0, this.stadiumFlash - dt * 2.2);
    if (this.crowdExcitement > 0) {
      this.crowdExcitement = Math.max(0, this.crowdExcitement - dt * 0.7);
    }
    if (this.netRippleTimer > 0) {
      this.netRippleTimer = Math.max(0, this.netRippleTimer - dt);
    }
    if (this.redCardTimer > 0) this.redCardTimer = Math.max(0, this.redCardTimer - dt);
    if (this.kickerKickTimer > 0) {
      this.kickerKickTimer = Math.max(0, this.kickerKickTimer - dt);
    }

    for (const z of ALL_SHOT_ZONES) {
      if (this.zoneHighlight[z].timer > 0) {
        this.zoneHighlight[z].timer = Math.max(0, this.zoneHighlight[z].timer - dt);
      }
    }

    // Reinicio suave de tanda después de celebrar +1 WIN
    if (this.roundResetTimer > 0) {
      this.roundResetTimer -= dt;
      if (this.roundResetTimer <= 0) {
        this.goals = 0;
        this.saves = 0;
        this.streak = 0;
        this.emitHud();
      }
    } else if (this.isCountdownActive) {
      if (this.goals < this.prefs.goalsPerWin) {
        this.cancelWinCountdown();
        this.emitHud();
      } else {
        this.winTimerRemainingSec = Math.max(0, this.winTimerRemainingSec - dt);
        const wholeSec = Math.ceil(this.winTimerRemainingSec);
        if (wholeSec > 0 && wholeSec !== this.lastCountdownWholeSecond) {
          this.lastCountdownWholeSecond = wholeSec;
          this.sound.playCountdownTick(wholeSec <= 5);
        }
        if (this.winTimerRemainingSec <= 0) {
          this.cancelWinCountdown();
          this.triggerWinCelebration();
          this.emitHud();
        }
      }
    }

    // Despachar disparos pendientes de ráfagas
    for (let i = this.pendingShots.length - 1; i >= 0; i--) {
      const p = this.pendingShots[i]!;
      p.delaySec -= dt;
      if (p.delaySec <= 0) {
        this.pendingShots.splice(i, 1);
        this.launchShot(p.zone, p.viewer, p.isFire);
      }
    }

    // Flashes aleatorios de cámaras en las gradas panorámicas
    const flashWidthFactor = Math.max(1, this.width / 540);
    if (Math.random() < dt * (2.6 + this.crowdExcitement * 7) * flashWidthFactor) {
      const goal = this.getGoalBounds();
      const standsTop = Math.max(82, goal.top - Math.max(96, this.height * 0.145));
      const standsSpan = Math.max(54, goal.bottom - 20 - standsTop);
      this.cameraFlashes.push({
        x: Math.random() * this.width,
        y: standsTop + Math.random() * standsSpan,
        life: 0.22,
      });
    }
    for (let i = this.cameraFlashes.length - 1; i >= 0; i--) {
      this.cameraFlashes[i]!.life -= dt;
      if (this.cameraFlashes[i]!.life <= 0) this.cameraFlashes.splice(i, 1);
    }

    // Actualizar líneas de viento cuando está activo
    if (this.windTimer > 0) {
      for (const wl of this.windLines) {
        wl.x += this.windDirection * wl.speed * dt;
        if (wl.x > 1.2) wl.x = -0.2;
        if (wl.x < -0.2) wl.x = 1.2;
      }
    }

    // Actualizar portero principal y clon
    this.updateKeeper(this.keeper, dt, false);
    if (this.doubleKeeperTimer > 0) {
      this.updateKeeper(this.cloneKeeper, dt, true);
    }

    // Actualizar balones en vuelo
    const goal = this.getGoalBounds();
    const spot = this.getPenaltySpot();
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i]!;
      shot.spinAngle += dt * (shot.isFire ? 26 : 16);

      if (!shot.resolved) {
        shot.progress += dt / shot.duration;
        const pos = this.computeBallPosition(shot, spot, goal);

        // Estela luminosa o llamas
        shot.trail.push({ x: pos.x, y: pos.y, r: pos.radius, alpha: 0.75 });
        if (shot.trail.length > (shot.isFire ? 18 : 11)) {
          shot.trail.shift();
        }
        if (shot.isFire && Math.random() < 0.85) {
          this.particles.push({
            x: pos.x + (Math.random() - 0.5) * pos.radius,
            y: pos.y + (Math.random() - 0.5) * pos.radius,
            vx: (Math.random() - 0.5) * 70,
            vy: -30 - Math.random() * 80,
            size: 3 + Math.random() * 5,
            color: Math.random() < 0.5 ? '#fde047' : '#f97316',
            alpha: 0.95,
            life: 0.24,
            maxLife: 0.24,
            gravity: -40,
            shape: 'circle',
            rotation: 0,
            vRot: 0,
          });
        }

        if (shot.progress >= 1) {
          shot.progress = 1;
          shot.resolved = true;
          shot.impactX = pos.x;
          shot.impactY = pos.y;
          this.resolveShotImpact(shot, goal);
        }
      } else {
        shot.postTimer += dt;
        shot.impactX += shot.postVx * dt;
        shot.impactY += shot.postVy * dt;
        shot.postVy += (shot.outcome === 'GOAL' ? 240 : 480) * dt;
        if (shot.outcome === 'GOAL' && shot.impactY > goal.bottom - 10) {
          shot.impactY = goal.bottom - 10;
          shot.postVy *= -0.35;
          shot.postVx *= 0.72;
        }
        if (shot.postTimer > 0.72) {
          this.shots.splice(i, 1);
        }
      }

      for (const tr of shot.trail) {
        tr.alpha = Math.max(0, tr.alpha - dt * 3.4);
      }
    }

    // Actualizar partículas
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.rotation += p.vRot * dt;
      p.alpha = Math.max(0, p.life / p.maxLife);
    }

    // Actualizar textos flotantes
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i]!;
      c.life -= dt;
      if (c.life <= 0) {
        this.callouts.splice(i, 1);
        continue;
      }
      c.y += c.vy * dt;
      c.vy *= 0.96;
    }

    // Sincronizar HUD (especialmente barras de cuenta regresiva de efectos y Win Countdown)
    this.hudSyncAccumulator += dt;
    const hudSyncInterval = this.isCountdownActive ? 0.08 : 0.14;
    if (this.hudSyncAccumulator >= hudSyncInterval) {
      this.hudSyncAccumulator = 0;
      if (
        this.isCountdownActive ||
        this.tinyTimer > 0 ||
        this.freezeTimer > 0 ||
        this.giantTimer > 0 ||
        this.doubleKeeperTimer > 0 ||
        this.windTimer > 0
      ) {
        this.emitHud();
      }
    }
  }

  private updateKeeper(k: KeeperVisualState, dt: number, isClone: boolean): void {
    const goal = this.getGoalBounds();
    const desiredScale = isClone
      ? 0.94
      : this.giantTimer > 0
        ? 1.72
        : this.tinyTimer > 0
          ? 0.46
          : 1.0;
    k.scale += (desiredScale - k.scale) * Math.min(1, dt * 8);

    if (k.stunTimer > 0) k.stunTimer = Math.max(0, k.stunTimer - dt);
    if (k.gloveFlash > 0) k.gloveFlash = Math.max(0, k.gloveFlash - dt * 2.2);

    if (!isClone && this.freezeTimer > 0) {
      // Congelado en bloque de hielo: no se mueve
      k.afterimages.length = 0;
      return;
    }

    if (k.diveTimer > 0) {
      k.diveTimer = Math.max(0, k.diveTimer - dt);
      const speed = 13;
      k.nx += (k.targetNx - k.nx) * Math.min(1, dt * speed);
      k.ny += (k.targetNy - k.ny) * Math.min(1, dt * speed);
      k.diveTilt += (k.targetTilt - k.diveTilt) * Math.min(1, dt * 14);

      if (Math.abs(k.targetNx - k.nx) > 0.03) {
        k.afterimages.push({
          x: goal.left + goal.width * k.nx,
          y: goal.top + goal.height * k.ny,
          tilt: k.diveTilt,
          scale: k.scale,
          alpha: 0.42,
        });
        if (k.afterimages.length > 5) k.afterimages.shift();
      }
    } else {
      // Regreso suave a posición de espera atlética (balanceo lateral)
      const idleBaseNx = isClone
        ? 1 - this.keeper.nx
        : 0.5 + Math.sin(this.elapsed * 2.4) * 0.09;
      const clampedIdleNx = Math.max(0.18, Math.min(0.82, idleBaseNx));
      const idleNy = 0.65 + Math.abs(Math.sin(this.elapsed * 4.8)) * 0.025;
      k.nx += (clampedIdleNx - k.nx) * Math.min(1, dt * 5.2);
      k.ny += (idleNy - k.ny) * Math.min(1, dt * 5.2);
      k.diveTilt += (0 - k.diveTilt) * Math.min(1, dt * 7);
    }

    for (let i = k.afterimages.length - 1; i >= 0; i--) {
      k.afterimages[i]!.alpha -= dt * 2.2;
      if (k.afterimages[i]!.alpha <= 0) k.afterimages.splice(i, 1);
    }
  }

  private computeBallPosition(
    shot: ActiveShot,
    spot: { x: number; y: number },
    goal: GoalBounds,
  ): { x: number; y: number; radius: number; groundY: number } {
    const t = Math.max(0, Math.min(1, shot.progress));
    const ease = 1 - Math.pow(1 - t, 1.55);
    const target = this.getZonePoint(shot.zone, goal);

    let endX = target.x;
    let endY = target.y;

    if (shot.outcome === 'WALL') {
      // Impacta el muro un poco delante de la portería
      endY = goal.bottom - goal.height * (0.22 + Math.random() * 0.001) - (1 - SHOT_ZONES[shot.zone].ny) * goal.height * 0.25;
    } else if (shot.outcome === 'WIND_MISS') {
      // Curva fuerte fuera de los postes
      endX = shot.windSign > 0 ? goal.right + goal.width * 0.24 : goal.left - goal.width * 0.24;
      endY = target.y - 12;
    }

    // Curva lateral por viento o comba natural
    const curvePower =
      shot.outcome === 'WIND_MISS'
        ? shot.windSign * goal.width * 0.22
        : shot.isFire
          ? 0
          : (SHOT_ZONES[shot.zone].nx - 0.5) * -32;

    const sceneScale = this.getViewportMetrics().sceneScale;
    const x = spot.x + (endX - spot.x) * ease + Math.sin(t * Math.PI) * curvePower;
    const linearY = spot.y + (endY - spot.y) * ease;
    const arcLift = Math.sin(t * Math.PI) * (shot.isFire ? 42 : 68) * Math.max(0.75, Math.min(1.25, sceneScale));
    const y = linearY - arcLift;

    // Escala perspectiva 3D: proporcionada al tamaño real de la portería en 16:9 y 9:16
    const baseR = this.getBallBaseRadius(goal);
    const radius = Math.max(10, baseR * (1 - 0.46 * ease)) * (shot.isFire ? 1.15 : 1);
    const groundY = spot.y + (goal.bottom - spot.y) * ease;

    return { x, y, radius, groundY };
  }

  private resolveShotImpact(shot: ActiveShot, goal: GoalBounds): void {
    const spec = SHOT_ZONES[shot.zone];

    if (shot.outcome === 'GOAL') {
      const points = shot.isFire ? 2 : 1;
      this.goals += points;
      this.streak += 1;
      this.crowdExcitement = 1;
      this.netRippleTimer = 0.85;
      this.netRippleNx = spec.nx;
      this.netRippleNy = spec.ny;
      this.stadiumFlash = shot.isFire ? 0.85 : 0.45;
      this.stadiumFlashColor = shot.isFire ? '#f97316' : '#34d399';
      this.cameraShake = Math.max(this.cameraShake, shot.isFire ? 15 : 7);

      if (shot.isFire) {
        this.keeper.stunTimer = 0.9;
        this.keeper.gloveFlash = 1;
        this.spawnBurst(shot.impactX, shot.impactY, 44, '#f97316', 'spark');
        this.spawnBurst(shot.impactX, shot.impactY, 26, '#fde047', 'circle');
      } else {
        this.spawnBurst(shot.impactX, shot.impactY, 28, '#34d399', 'spark');
        this.spawnBurst(shot.impactX, shot.impactY, 16, '#facc15', 'confetti');
      }

      this.zoneHighlight[shot.zone] = {
        timer: 0.95,
        color: shot.isFire ? '#f97316' : '#34d399',
      };

      shot.postVx = (spec.nx - 0.5) * 45;
      shot.postVy = -20;

      this.sound.playGoal(shot.isFire);
      this.recordScorer(shot.viewer, points);

      this.addCallout(
        shot.impactX,
        shot.impactY - 22,
        shot.isFire ? '🔥 ¡GOLAZO +2!' : '⚽ ¡GOOOOL!',
        `@${shot.viewer.username}`,
        shot.isFire ? '#fb923c' : '#4ade80',
        shot.isFire ? 1.32 : 1.15,
      );

      // ¿Alcanzó la meta de goles para +1 WIN?
      if (this.goals >= this.prefs.goalsPerWin && this.roundResetTimer <= 0 && !this.isCountdownActive) {
        this.handleGoalTargetReached();
      }
    } else if (shot.outcome === 'SAVE') {
      this.saves += 1;
      this.streak = 0;
      this.cameraShake = Math.max(this.cameraShake, 6);
      this.zoneHighlight[shot.zone] = { timer: 0.85, color: '#f43f5e' };

      shot.postVx = (spec.nx < 0.5 ? -1 : 1) * (180 + Math.random() * 120);
      shot.postVy = -190 - Math.random() * 90;

      this.spawnBurst(shot.impactX, shot.impactY, 28, '#38bdf8', 'spark');
      this.spawnBurst(shot.impactX, shot.impactY, 12, '#fde047', 'circle');
      this.sound.playSave();

      this.addCallout(
        shot.impactX,
        shot.impactY - 20,
        '🧤 ¡ATAJADA!',
        `Portero frenó a @${shot.viewer.username}`,
        '#38bdf8',
        1.1,
      );
    } else if (shot.outcome === 'WALL') {
      this.saves += 1;
      this.streak = 0;
      this.brickWallCharges = Math.max(0, this.brickWallCharges - 1);
      this.brickWallHitFlash = 1;
      const shattered = this.brickWallCharges === 0;
      this.cameraShake = Math.max(this.cameraShake, shattered ? 11 : 6);

      shot.postVx = (Math.random() - 0.5) * 240;
      shot.postVy = -160;

      this.spawnBurst(
        shot.impactX,
        Math.min(shot.impactY, goal.bottom - 14),
        shattered ? 42 : 20,
        '#ea580c',
        'brick',
      );
      this.sound.playBrickHit(shattered);

      this.addCallout(
        shot.impactX,
        shot.impactY - 20,
        shattered ? '💥 ¡MURO DESTRUIDO!' : `🧱 ¡BLOQUEADO! (${this.brickWallCharges}/${this.brickWallMax})`,
        `@${shot.viewer.username}`,
        '#fb923c',
        1.1,
      );
    } else {
      // WIND_MISS
      this.saves += 1;
      this.streak = 0;
      shot.postVx = shot.windSign * 260;
      shot.postVy = -70;

      this.spawnBurst(shot.impactX, shot.impactY, 16, '#c4b5fd', 'spark');
      this.sound.playWindGust();

      this.addCallout(
        Math.max(76, Math.min(this.width - 76, shot.impactX)),
        shot.impactY - 18,
        '💨 ¡DESVIADO!',
        `El viento sacó el tiro de @${shot.viewer.username}`,
        '#c4b5fd',
        1.05,
      );
    }

    this.emitHud();
  }

  private handleGoalTargetReached(): void {
    if (this.prefs.winTimerEnabled) {
      this.startWinCountdown();
    } else {
      this.triggerWinCelebration();
    }
  }

  private startWinCountdown(): void {
    this.isCountdownActive = true;
    this.winTimerRemainingSec = this.prefs.winTimerDurationSec;
    this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
    this.sound.playCountdownStart();
    this.emitHud();
  }

  private cancelWinCountdown(): void {
    this.isCountdownActive = false;
    this.winTimerRemainingSec = 0;
    this.lastCountdownWholeSecond = -1;
  }

  private triggerWinCelebration(): void {
    this.cancelWinCountdown();
    this.wins += 1;
    this.crowdExcitement = 1.6;
    this.stadiumFlash = 1;
    this.stadiumFlashColor = '#facc15';
    this.cameraShake = 14;
    this.roundResetTimer = 2.6;

    this.sound.playWinFanfare();
    this.callbacks.onWinsChanged(this.wins);

    // Lluvia masiva de confeti por todo el estadio
    const confettiColors = ['#facc15', '#34d399', '#22d3ee', '#f472b6', '#fb923c', '#ffffff'];
    for (let i = 0; i < 120; i++) {
      this.particles.push({
        x: Math.random() * this.width,
        y: -15 - Math.random() * 140,
        vx: (Math.random() - 0.5) * 180,
        vy: 120 + Math.random() * 240,
        size: 5 + Math.random() * 6,
        color: confettiColors[i % confettiColors.length] ?? '#facc15',
        alpha: 1,
        life: 2.2 + Math.random() * 1.4,
        maxLife: 3.6,
        gravity: 95,
        shape: 'confetti',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 11,
      });
    }

    const topScorers = this.getTopScorers();
    this.callbacks.onWinCelebration({
      wins: this.wins,
      goalsPerWin: this.prefs.goalsPerWin,
      savesThisRound: this.saves,
      mvpScorer: topScorers[0] ?? null,
    });
  }

  private recordScorer(viewer: ViewerAttribution, goalsAdded: number): void {
    const key = viewer.username.toLowerCase();
    const existing = this.scorerMap.get(key);
    if (existing) {
      existing.goalsScored += goalsAdded;
      if (viewer.avatarUrl) existing.avatarUrl = viewer.avatarUrl;
    } else {
      this.scorerMap.set(key, {
        username: viewer.username,
        avatarUrl: viewer.avatarUrl ?? null,
        goalsScored: goalsAdded,
      });
    }
  }

  private getTopScorers(): LeaderboardEntry[] {
    return Array.from(this.scorerMap.values())
      .sort((a, b) => b.goalsScored - a.goalsScored)
      .slice(0, 3);
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    shape: Particle['shape'],
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 75 + Math.random() * 240;
      const maxLife = 0.42 + Math.random() * 0.46;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (shape === 'brick' ? 120 : 40),
        size: shape === 'brick' ? 5 + Math.random() * 5 : 3 + Math.random() * 4.5,
        color,
        alpha: 1,
        life: maxLife,
        maxLife,
        gravity: shape === 'brick' ? 540 : shape === 'ice' ? 280 : 210,
        shape,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
      });
    }
  }

  private addCallout(
    x: number,
    y: number,
    text: string,
    subtext: string | undefined,
    color: string,
    scale = 1,
  ): void {
    this.callouts.push({
      x: Math.max(84, Math.min(this.width - 84, x)),
      y,
      vy: -56,
      text,
      subtext,
      color,
      life: 1.35,
      maxLife: 1.35,
      scale,
    });
    if (this.callouts.length > 7) {
      this.callouts.shift();
    }
  }

  private emitHud(): void {
    const activeEffects: ActiveEffectView[] = [];
    if (this.freezeTimer > 0) {
      activeEffects.push({
        id: 'freeze',
        label: 'CONGELADO',
        emoji: '❄️',
        remainingSec: this.freezeTimer,
        totalSec: this.freezeTotal,
        category: 'help',
        color: '#38bdf8',
      });
    }
    if (this.tinyTimer > 0) {
      activeEffects.push({
        id: 'tiny',
        label: 'MINI PORTERO',
        emoji: '🐜',
        remainingSec: this.tinyTimer,
        totalSec: this.tinyTotal,
        category: 'help',
        color: '#22d3ee',
      });
    }
    if (this.giantTimer > 0) {
      activeEffects.push({
        id: 'giant',
        label: 'GIGANTE',
        emoji: '🧤',
        remainingSec: this.giantTimer,
        totalSec: this.giantTotal,
        category: 'sabotage',
        color: '#f43f5e',
      });
    }
    if (this.brickWallCharges > 0) {
      activeEffects.push({
        id: 'wall',
        label: 'MURO',
        emoji: '🧱',
        remainingSec: this.brickWallCharges,
        totalSec: this.brickWallMax,
        chargesLabel: `${this.brickWallCharges}/${this.brickWallMax}`,
        category: 'sabotage',
        color: '#fb923c',
      });
    }
    if (this.doubleKeeperTimer > 0) {
      activeEffects.push({
        id: 'double',
        label: 'DOBLE PORTERO',
        emoji: '👥',
        remainingSec: this.doubleKeeperTimer,
        totalSec: this.doubleKeeperTotal,
        category: 'sabotage',
        color: '#e879f9',
      });
    }
    if (this.windTimer > 0) {
      activeEffects.push({
        id: 'wind',
        label: 'VIENTO',
        emoji: '💨',
        remainingSec: this.windTimer,
        totalSec: this.windTotal,
        category: 'sabotage',
        color: '#a78bfa',
      });
    }

    this.callbacks.onHudUpdate({
      goals: this.goals,
      goalsPerWin: this.prefs.goalsPerWin,
      saves: this.saves,
      wins: this.wins,
      streak: this.streak,
      winTimerEnabled: this.prefs.winTimerEnabled,
      winTimerDurationSec: this.prefs.winTimerDurationSec,
      isCountdownActive: this.isCountdownActive,
      winTimerRemainingSec: this.isCountdownActive ? this.winTimerRemainingSec : 0,
      activeEffects,
      topScorers: this.getTopScorers(),
    });
  }

  // ============================================================================
  // RENDERIZADO 2.5D DEL ESTADIO NOCTURNO A 60 FPS
  // ============================================================================

  private render(): void {
    const ctx = this.ctx;
    const theme = STADIUM_THEMES[this.prefs.themeId] ?? STADIUM_THEMES.neon_stadium;
    const goal = this.getGoalBounds();
    const spot = this.getPenaltySpot();

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Temblor de cámara en impactos fuertes
    if (this.cameraShake > 0.2) {
      const dx = (Math.random() - 0.5) * this.cameraShake * 1.4;
      const dy = (Math.random() - 0.5) * this.cameraShake * 1.4;
      ctx.translate(dx, dy);
    }

    this.drawNightSkyAndFloodlights(ctx, theme, goal);
    this.drawStadiumStandsAndCrowd(ctx, theme, goal);
    this.drawLedBoards(ctx, theme, goal);
    this.drawPerspectivePitch(ctx, goal, spot);
    this.drawGoalStructureAndNet(ctx, goal);
    this.drawShotZones(ctx, goal);

    // Portero clon (si está activo) + Portero principal
    if (this.doubleKeeperTimer > 0) {
      this.drawGoalkeeper(ctx, this.cloneKeeper, goal, theme, true);
    }
    this.drawGoalkeeper(ctx, this.keeper, goal, theme, false);

    // Muro de ladrillos delante de la portería
    if (this.brickWallCharges > 0) {
      this.drawBrickWall(ctx, goal);
    }

    // Ráfagas visuales de viento lateral
    if (this.windTimer > 0) {
      this.drawWindEffect(ctx, goal);
    }

    // Lanzador estilizado / balón listo en el punto penal
    this.drawPenaltySpotAndKicker(ctx, spot, theme);

    // Balones en vuelo con avatar y @usuario
    for (const shot of this.shots) {
      this.drawActiveShot(ctx, shot, spot, goal);
    }

    // Tarjeta roja del árbitro
    if (this.redCardTimer > 0) {
      this.drawRedCardOverlay(ctx);
    }

    // Partículas y confeti
    this.drawParticles(ctx);

    // Textos flotantes de impacto (¡GOOOOL!, ¡ATAJADA!, ¡BLOQUEADO!)
    this.drawCallouts(ctx);

    // Destello de reflectores al anotar gol o sacar tarjeta roja
    if (this.stadiumFlash > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.stadiumFlash * 0.24;
      ctx.fillStyle = this.stadiumFlashColor;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawNightSkyAndFloodlights(
    ctx: CanvasRenderingContext2D,
    theme: StadiumThemeSpec,
    goal: GoalBounds,
  ): void {
    const metrics = this.getViewportMetrics();
    const s = metrics.sceneScale;
    const horizonY = goal.bottom + 14;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0, '#020617');
    skyGrad.addColorStop(0.5, '#091433');
    skyGrad.addColorStop(1, '#122652');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.width, horizonY);

    // Cielo nocturno panorámico con estrellas sutiles
    const starCeilingY = Math.max(92, goal.top - Math.max(96, this.height * 0.145));
    ctx.save();
    for (const st of this.stars) {
      const twinkle = 0.28 + 0.55 * (0.5 + 0.5 * Math.sin(this.elapsed * 1.9 + st.phase));
      ctx.globalAlpha = twinkle;
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(st.nx * this.width, st.ny * starCeilingY, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Halo nocturno panorámico del estadio
    const auraRadius = Math.max(this.width * 0.62, this.height * 0.72);
    const aura = ctx.createRadialGradient(
      this.width * 0.5,
      goal.top + 18,
      16,
      this.width * 0.5,
      goal.top + 18,
      auraRadius,
    );
    aura.addColorStop(0, `${theme.stadiumGlow}38`);
    aura.addColorStop(0.52, `${theme.stadiumGlowAlt}16`);
    aura.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, this.width, horizonY + 140);

    // Techo / cubierta arqueada del estadio cubriendo todo el ancho panorámico
    const standsTop = Math.max(82, goal.top - Math.max(96, this.height * 0.145));
    const roofRimY = Math.max(46, standsTop - 16 * s);
    ctx.save();
    const roofGrad = ctx.createLinearGradient(0, roofRimY - 26, 0, standsTop + 8);
    roofGrad.addColorStop(0, '#04091a');
    roofGrad.addColorStop(1, '#0b1634');
    ctx.fillStyle = roofGrad;
    ctx.beginPath();
    ctx.moveTo(0, roofRimY + 14);
    ctx.quadraticCurveTo(this.width * 0.5, roofRimY - 22, this.width, roofRimY + 14);
    ctx.lineTo(this.width, standsTop + 6);
    ctx.lineTo(0, standsTop + 6);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = `${theme.stadiumGlow}55`;
    ctx.lineWidth = Math.max(1.5, 2 * s);
    ctx.beginPath();
    ctx.moveTo(0, roofRimY + 14);
    ctx.quadraticCurveTo(this.width * 0.5, roofRimY - 22, this.width, roofRimY + 14);
    ctx.stroke();
    ctx.restore();

    // Torres de reflectores panorámicas (6 en horizontal 16:9, 4 en vertical 9:16)
    const towerYOuter = Math.max(44, standsTop - 36 * s);
    const towerYInner = Math.max(38, standsTop - 48 * s);
    const towers = metrics.isWide
      ? [
          { x: this.width * 0.055, y: towerYOuter + 6, angle: 0.46 },
          { x: this.width * 0.185, y: towerYOuter, angle: 0.31 },
          { x: this.width * 0.33, y: towerYInner, angle: 0.17 },
          { x: this.width * 0.67, y: towerYInner, angle: -0.17 },
          { x: this.width * 0.815, y: towerYOuter, angle: -0.31 },
          { x: this.width * 0.945, y: towerYOuter + 6, angle: -0.46 },
        ]
      : [
          { x: this.width * 0.08, y: towerYOuter, angle: 0.4 },
          { x: this.width * 0.27, y: towerYInner, angle: 0.2 },
          { x: this.width * 0.73, y: towerYInner, angle: -0.2 },
          { x: this.width * 0.92, y: towerYOuter, angle: -0.4 },
        ];

    const panelW = Math.max(30, 38 * Math.min(1.25, s));
    const panelH = Math.max(13, 16 * Math.min(1.25, s));
    const beamSpreadTop = Math.max(14, 18 * Math.min(1.25, s));
    const beamSpreadBot = Math.max(76, 98 * Math.min(1.4, s));

    for (let i = 0; i < towers.length; i++) {
      const tw = towers[i]!;
      const sway = Math.sin(this.elapsed * 0.8 + i * 1.4) * 0.045;
      const partyPulse =
        this.crowdExcitement > 0.2 ? 0.14 + Math.sin(this.elapsed * 16 + i) * 0.08 : 0.1;

      // Poste metálico de la torre
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
      ctx.lineWidth = Math.max(2.4, 3 * Math.min(1.2, s));
      ctx.beginPath();
      ctx.moveTo(tw.x, tw.y + panelH * 0.5);
      ctx.lineTo(tw.x, standsTop + 14);
      ctx.stroke();

      // Haz de luz volumétrico cubriendo el estadio
      ctx.save();
      ctx.translate(tw.x, tw.y);
      ctx.rotate(tw.angle + sway);
      const beamLen = this.height * 0.68;
      const beamGrad = ctx.createLinearGradient(0, 0, 0, beamLen);
      beamGrad.addColorStop(0, `rgba(240, 249, 255, ${partyPulse + 0.18})`);
      beamGrad.addColorStop(0.45, `${theme.stadiumGlow}1a`);
      beamGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(-beamSpreadTop, 0);
      ctx.lineTo(beamSpreadTop, 0);
      ctx.lineTo(beamSpreadBot, beamLen);
      ctx.lineTo(-beamSpreadBot, beamLen);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Panel LED de focos
      ctx.save();
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.52)';
      ctx.lineWidth = 1.4;
      ctx.fillRect(tw.x - panelW * 0.5, tw.y - panelH * 0.5, panelW, panelH);
      ctx.strokeRect(tw.x - panelW * 0.5, tw.y - panelH * 0.5, panelW, panelH);

      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#f8fafc';
      const bulbR = Math.max(2, 2.5 * Math.min(1.2, s));
      for (let col = -1.5; col <= 1.5; col += 1) {
        const lx = tw.x + col * (panelW * 0.22);
        ctx.beginPath();
        ctx.arc(lx, tw.y - panelH * 0.18, bulbR, 0, Math.PI * 2);
        ctx.arc(lx, tw.y + panelH * 0.18, bulbR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawStadiumStandsAndCrowd(
    ctx: CanvasRenderingContext2D,
    theme: StadiumThemeSpec,
    goal: GoalBounds,
  ): void {
    const metrics = this.getViewportMetrics();
    const fanScale = Math.max(0.82, Math.min(1.22, metrics.sceneScale));
    const standsTop = Math.max(82, goal.top - Math.max(96, this.height * 0.145));
    const standsBottom = goal.bottom - 14;
    const standsHeight = Math.max(66, standsBottom - standsTop);
    const tierCount = Math.max(3, this.lastCrowdTiers || 3);

    // Estructura escalonada de gradas panorámicas (de borde a borde 100vw)
    const standGrad = ctx.createLinearGradient(0, standsTop, 0, standsBottom);
    standGrad.addColorStop(0, '#070d22');
    standGrad.addColorStop(0.55, '#0f1c3f');
    standGrad.addColorStop(1, '#16264b');
    ctx.fillStyle = standGrad;
    ctx.fillRect(0, standsTop, this.width, standsHeight);

    // Pasillos verticales sutiles de las tribunas a lo ancho del estadio
    const aisleCount = metrics.isWide ? 10 : 5;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.28)';
    for (let a = 1; a < aisleCount; a++) {
      const ax = (this.width * a) / aisleCount;
      ctx.fillRect(ax - 3, standsTop, 6, standsHeight);
    }

    // Filas arquitectónicas de gradas + baranda intermedia luminosa
    for (let t = 0; t <= tierCount; t++) {
      const y = standsTop + (standsHeight * t) / tierCount;
      ctx.strokeStyle =
        t === Math.floor(tierCount / 2)
          ? `${theme.stadiumGlowAlt}38`
          : 'rgba(148, 163, 184, 0.15)';
      ctx.lineWidth = t === Math.floor(tierCount / 2) ? 2.2 : 1.4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }

    // Público animado saltando y agitando banderas del tema seleccionado
    const exciteBoost = 1 + this.crowdExcitement * 2.2;
    for (const fan of this.crowd) {
      const tierY = standsTop + 14 + (fan.tier / tierCount) * (standsHeight - 22);
      const jump =
        Math.abs(Math.sin(this.elapsed * fan.speed * exciteBoost + fan.phase)) *
        (3.2 + this.crowdExcitement * 7.5);
      const fx = fan.nx * this.width;
      const fy = tierY - jump;
      const fSize = fan.size * fanScale;
      const shirtColor =
        theme.crowdPalette[fan.colorIdx % theme.crowdPalette.length] ?? '#38bdf8';

      // Silueta del espectador
      ctx.fillStyle = shirtColor;
      ctx.globalAlpha = 0.52 + (fan.tier / tierCount) * 0.36;
      ctx.beginPath();
      ctx.arc(fx, fy - fSize * 0.72, fSize * 0.42, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.roundRect(fx - fSize * 0.58, fy - fSize * 0.25, fSize * 1.16, fSize * 1.15, 3);
      ctx.fill();

      // Bandera ondeando del tema
      if (fan.hasFlag) {
        const wave = Math.sin(this.elapsed * 6.5 + fan.phase) * 4;
        const poleTopX = fx + fSize * 0.8 + wave * 0.35;
        const poleTopY = fy - fSize * 2.65;

        ctx.strokeStyle = 'rgba(226, 232, 240, 0.7)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(fx + fSize * 0.5, fy);
        ctx.lineTo(poleTopX, poleTopY);
        ctx.stroke();

        const fw = 14 * fanScale;
        const fh = 9 * fanScale;
        for (let s = 0; s < 3; s++) {
          ctx.fillStyle = theme.flagStripes[s] ?? '#22d3ee';
          ctx.fillRect(poleTopX, poleTopY + (s * fh) / 3, fw, fh / 3 + 0.4);
        }
      }
    }
    ctx.globalAlpha = 1;

    // Flashes fotográficos en las gradas
    for (const fl of this.cameraFlashes) {
      const a = Math.min(1, fl.life / 0.22);
      ctx.save();
      ctx.globalAlpha = a * 0.85;
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(fl.x, fl.y, 2.5 + a * 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawLedBoards(
    ctx: CanvasRenderingContext2D,
    theme: StadiumThemeSpec,
    goal: GoalBounds,
  ): void {
    const s = this.getViewportMetrics().sceneScale;
    const boardH = Math.max(18, Math.min(24, Math.round(20 * s)));
    const boardY = goal.bottom - boardH - 2;

    const ledGrad = ctx.createLinearGradient(0, boardY, this.width, boardY);
    ledGrad.addColorStop(0, '#091128');
    ledGrad.addColorStop(0.25, `${theme.stadiumGlow}66`);
    ledGrad.addColorStop(0.5, '#0f172a');
    ledGrad.addColorStop(0.75, `${theme.stadiumGlowAlt}66`);
    ledGrad.addColorStop(1, '#091128');

    ctx.fillStyle = ledGrad;
    ctx.fillRect(0, boardY, this.width, boardH);

    ctx.strokeStyle = `${theme.stadiumGlow}aa`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, boardY);
    ctx.lineTo(this.width, boardY);
    ctx.stroke();

    // Texto LED deslizante a lo ancho de todo el estadio
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, boardY, this.width, boardH);
    ctx.clip();

    const bannerText =
      '⚽ PENALES EN VIVO VS   •   COMENTA 1-5 PARA PATEAR   •   TIKSYNC LIVE   •   ';
    ctx.font = `800 ${Math.max(10, Math.round(10.5 * Math.min(1.2, s)))}px "Chakra Petch", sans-serif`;
    ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.textBaseline = 'middle';
    const textW = ctx.measureText(bannerText).width;
    const offset = -((this.elapsed * 48) % textW);
    for (let x = offset; x < this.width + textW; x += textW) {
      ctx.fillText(bannerText, x, boardY + boardH * 0.54);
    }
    ctx.restore();
  }

  private drawPerspectivePitch(
    ctx: CanvasRenderingContext2D,
    goal: GoalBounds,
    spot: { x: number; y: number },
  ): void {
    const metrics = this.getViewportMetrics();
    const s = metrics.sceneScale;
    const pitchTop = goal.bottom - 4;
    const pitchH = this.height - pitchTop;
    const cx = this.width * 0.5;

    // Césped base panorámico con degradado nocturno vibrante
    const grassGrad = ctx.createLinearGradient(0, pitchTop, 0, this.height);
    grassGrad.addColorStop(0, '#0a4d2c');
    grassGrad.addColorStop(0.45, '#12703d');
    grassGrad.addColorStop(1, '#0b4a28');
    ctx.fillStyle = grassGrad;
    ctx.fillRect(0, pitchTop, this.width, pitchH);

    // Franjas de corte horizontales en perspectiva (ancho completo 100vw)
    const stripeCount = 9;
    for (let i = 0; i < stripeCount; i++) {
      if (i % 2 === 0) continue;
      const t0 = Math.pow(i / stripeCount, 1.35);
      const t1 = Math.pow((i + 1) / stripeCount, 1.35);
      const y0 = pitchTop + pitchH * t0;
      const y1 = pitchTop + pitchH * t1;
      ctx.fillStyle = 'rgba(52, 211, 153, 0.13)';
      ctx.fillRect(0, y0, this.width, y1 - y0);
    }

    // Franjas verticales convergentes en perspectiva cubriendo TODO el ancho (16:9 / 21:9 / 9:16)
    const topStep = Math.max(46, goal.width * 0.24);
    const botStep = topStep * 1.95;
    const maxStripeIdx = Math.ceil((this.width * 0.65) / topStep) + 2;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.032)';
    for (let idx = -maxStripeIdx; idx <= maxStripeIdx; idx += 2) {
      const topX0 = cx + idx * topStep;
      const topX1 = cx + (idx + 1) * topStep;
      const botX0 = cx + idx * botStep;
      const botX1 = cx + (idx + 1) * botStep;
      ctx.beginPath();
      ctx.moveTo(topX0, pitchTop);
      ctx.lineTo(topX1, pitchTop);
      ctx.lineTo(botX1, this.height);
      ctx.lineTo(botX0, this.height);
      ctx.closePath();
      ctx.fill();
    }

    // Foco de iluminación central sobre el césped y viñeta sutil en esquinas lejanas
    const pitchGlow = ctx.createRadialGradient(
      cx,
      pitchTop + pitchH * 0.45,
      goal.width * 0.25,
      cx,
      pitchTop + pitchH * 0.52,
      Math.max(this.width * 0.62, pitchH * 1.15),
    );
    pitchGlow.addColorStop(0, 'rgba(110, 231, 183, 0.11)');
    pitchGlow.addColorStop(0.55, 'rgba(16, 185, 129, 0.02)');
    pitchGlow.addColorStop(1, 'rgba(2, 6, 23, 0.34)');
    ctx.fillStyle = pitchGlow;
    ctx.fillRect(0, pitchTop, this.width, pitchH);

    // Líneas blancas del campo con proporciones reales ancladas a la portería
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.shadowColor = 'rgba(255, 255, 255, 0.35)';
    ctx.shadowBlur = 4;

    // Línea de fondo / gol de lado a lado
    ctx.lineWidth = Math.max(2.4, 3 * s);
    ctx.beginPath();
    ctx.moveTo(0, goal.bottom);
    ctx.lineTo(this.width, goal.bottom);
    ctx.stroke();

    // Área chica (6 yardas)
    const smallTopHalf = goal.width * 0.66;
    const smallBotHalf = goal.width * 0.88;
    const smallBotY = pitchTop + pitchH * 0.23;
    ctx.lineWidth = Math.max(2.2, 2.6 * s);
    ctx.beginPath();
    ctx.moveTo(cx - smallTopHalf, goal.bottom);
    ctx.lineTo(cx - smallBotHalf, smallBotY);
    ctx.lineTo(cx + smallBotHalf, smallBotY);
    ctx.lineTo(cx + smallTopHalf, goal.bottom);
    ctx.stroke();

    // Área grande (18 yardas) proporcional a la portería
    const bigTopHalf = goal.width * 1.28;
    const bigBotHalf = goal.width * 2.02;
    const bigBotY = Math.min(this.height * 0.96, spot.y + Math.max(44, pitchH * 0.2));
    ctx.lineWidth = Math.max(2.5, 3 * s);
    ctx.beginPath();
    ctx.moveTo(cx - bigTopHalf, goal.bottom);
    ctx.lineTo(cx - bigBotHalf, bigBotY);
    ctx.moveTo(cx + bigTopHalf, goal.bottom);
    ctx.lineTo(cx + bigBotHalf, bigBotY);
    if (metrics.isWide && bigBotY < this.height - 6) {
      ctx.moveTo(cx - bigBotHalf, bigBotY);
      ctx.lineTo(cx + bigBotHalf, bigBotY);
    }
    ctx.stroke();

    // Banderines de esquina visibles en planos panorámicos muy anchos
    if (metrics.isWide) {
      const cornerOffset = goal.width * 2.18;
      for (const side of [-1, 1] as const) {
        const cornerX = cx + side * cornerOffset;
        if (cornerX > 24 && cornerX < this.width - 24) {
          // Arco de córner
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(cornerX, goal.bottom + 2, 16 * s, 6 * s, 0, side < 0 ? 0 : Math.PI * 0.5, side < 0 ? Math.PI * 0.5 : Math.PI);
          ctx.stroke();

          // Asta y banderín
          ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cornerX, goal.bottom);
          ctx.lineTo(cornerX, goal.bottom - 26 * s);
          ctx.stroke();

          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.moveTo(cornerX, goal.bottom - 26 * s);
          ctx.lineTo(cornerX + side * 12 * s, goal.bottom - 22 * s);
          ctx.lineTo(cornerX, goal.bottom - 18 * s);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Punto penal
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(spot.x, spot.y + 8 * s, 11.5 * s, 4.3 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawGoalStructureAndNet(ctx: CanvasRenderingContext2D, goal: GoalBounds): void {
    const backLeft = goal.left + goal.depthX;
    const backRight = goal.right - goal.depthX;
    const backTop = goal.top + goal.depthY;
    const backBottom = goal.bottom - goal.depthY * 0.42;

    // Fondo interno sombreado de la portería
    const innerGrad = ctx.createLinearGradient(0, goal.top, 0, goal.bottom);
    innerGrad.addColorStop(0, 'rgba(3, 7, 18, 0.74)');
    innerGrad.addColorStop(1, 'rgba(6, 78, 59, 0.42)');
    ctx.fillStyle = innerGrad;
    ctx.beginPath();
    ctx.moveTo(goal.left, goal.top);
    ctx.lineTo(goal.right, goal.top);
    ctx.lineTo(goal.right, goal.bottom);
    ctx.lineTo(goal.left, goal.bottom);
    ctx.closePath();
    ctx.fill();

    // Malla 3D animada (se ondula alrededor del impacto cuando hay gol)
    const rippleAmp = this.netRippleTimer > 0 ? Math.sin(this.elapsed * 32) * this.netRippleTimer * 12 : 0;
    const rippleCenterX = backLeft + (backRight - backLeft) * this.netRippleNx;
    const rippleCenterY = backTop + (backBottom - backTop) * this.netRippleNy;

    const displace = (x: number, y: number): { x: number; y: number } => {
      if (Math.abs(rippleAmp) < 0.2) return { x, y };
      const dx = x - rippleCenterX;
      const dy = y - rippleCenterY;
      const dist = Math.hypot(dx, dy);
      const falloff = Math.max(0, 1 - dist / (goal.width * 0.48));
      return {
        x: x + Math.sin(dist * 0.08) * rippleAmp * falloff,
        y: y + rippleAmp * falloff * 0.7,
      };
    };

    ctx.save();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
    ctx.lineWidth = 1.1;

    // Malla trasera vertical
    const cols = 16;
    for (let c = 0; c <= cols; c++) {
      const t = c / cols;
      const x = backLeft + (backRight - backLeft) * t;
      ctx.beginPath();
      for (let step = 0; step <= 6; step++) {
        const y = backTop + ((backBottom - backTop) * step) / 6;
        const p = displace(x, y);
        if (step === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    // Malla trasera horizontal
    const rows = 9;
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const y = backTop + (backBottom - backTop) * t;
      ctx.beginPath();
      for (let step = 0; step <= 10; step++) {
        const x = backLeft + ((backRight - backLeft) * step) / 10;
        const p = displace(x, y);
        if (step === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    // Laterales y techo de la red 3D
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
    for (let i = 1; i <= 5; i++) {
      const f = i / 6;
      // Lateral izquierdo
      const lyFront = goal.top + goal.height * f;
      const lyBack = backTop + (backBottom - backTop) * f;
      ctx.beginPath();
      ctx.moveTo(goal.left, lyFront);
      ctx.lineTo(backLeft, lyBack);
      ctx.stroke();
      // Lateral derecho
      ctx.beginPath();
      ctx.moveTo(goal.right, lyFront);
      ctx.lineTo(backRight, lyBack);
      ctx.stroke();
    }
    for (let i = 1; i <= 9; i++) {
      const f = i / 10;
      ctx.beginPath();
      ctx.moveTo(goal.left + goal.width * f, goal.top);
      ctx.lineTo(backLeft + (backRight - backLeft) * f, backTop);
      ctx.stroke();
    }

    // Soportes traseros de la portería
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(goal.left, goal.top);
    ctx.lineTo(backLeft, backTop);
    ctx.lineTo(backLeft, backBottom);
    ctx.lineTo(goal.left, goal.bottom);
    ctx.moveTo(goal.right, goal.top);
    ctx.lineTo(backRight, backTop);
    ctx.lineTo(backRight, backBottom);
    ctx.lineTo(goal.right, goal.bottom);
    ctx.moveTo(backLeft, backTop);
    ctx.lineTo(backRight, backTop);
    ctx.stroke();

    // Marco frontal 3D (Postes + Larguero) con brillo metálico escalado
    const postWidth = Math.max(6, Math.min(11, 8.5 * this.getViewportMetrics().sceneScale));
    ctx.shadowColor = 'rgba(255, 255, 255, 0.55)';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = postWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(goal.left, goal.bottom);
    ctx.lineTo(goal.left, goal.top);
    ctx.lineTo(goal.right, goal.top);
    ctx.lineTo(goal.right, goal.bottom);
    ctx.stroke();

    // Brillo interior del marco
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(goal.left + 2, goal.bottom);
    ctx.lineTo(goal.left + 2, goal.top + 2);
    ctx.lineTo(goal.right - 2, goal.top + 2);
    ctx.lineTo(goal.right - 2, goal.bottom);
    ctx.stroke();
    ctx.restore();
  }

  private drawShotZones(ctx: CanvasRenderingContext2D, goal: GoalBounds): void {
    const s = Math.max(0.76, Math.min(1.3, this.getViewportMetrics().sceneScale));
    for (const z of ALL_SHOT_ZONES) {
      const hl = this.zoneHighlight[z];
      const isHighlighted = hl.timer > 0;
      if (!this.prefs.showZoneHints && !isHighlighted) continue;

      const pt = this.getZonePoint(z, goal);
      const spec = SHOT_ZONES[z];
      const radius = (isHighlighted ? 21 + Math.sin(this.elapsed * 20) * 2.5 : 16) * s;

      ctx.save();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = isHighlighted ? `${hl.color}44` : 'rgba(15, 23, 42, 0.45)';
      ctx.fill();

      ctx.lineWidth = isHighlighted ? 2.8 : 1.5;
      ctx.strokeStyle = isHighlighted ? hl.color : 'rgba(248, 250, 252, 0.34)';
      if (isHighlighted) {
        ctx.shadowColor = hl.color;
        ctx.shadowBlur = 14;
      }
      ctx.stroke();

      // Número de zona (1..5) para que el chat comente fácilmente
      ctx.shadowBlur = 0;
      ctx.font = `900 ${Math.round((isHighlighted ? 16 : 13) * s)}px "Chakra Petch", sans-serif`;
      ctx.fillStyle = isHighlighted ? '#ffffff' : 'rgba(248, 250, 252, 0.85)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(z), pt.x, pt.y + 0.5);

      // Etiqueta compacta debajo del círculo
      ctx.font = `700 ${Math.max(7.5, Math.round(8.5 * s * 10) / 10)}px "Inter", sans-serif`;
      ctx.fillStyle = isHighlighted ? '#ffffff' : 'rgba(226, 232, 240, 0.65)';
      ctx.fillText(spec.shortLabel, pt.x, pt.y + radius + 9 * s);
      ctx.restore();
    }
  }

  private drawGoalkeeper(
    ctx: CanvasRenderingContext2D,
    k: KeeperVisualState,
    goal: GoalBounds,
    theme: StadiumThemeSpec,
    isClone: boolean,
  ): void {
    const x = goal.left + goal.width * k.nx;
    const y = goal.top + goal.height * k.ny;
    const baseUnit = goal.height * 0.27;
    const scale = k.scale;

    // Estelas / afterimages al lanzarse
    for (const img of k.afterimages) {
      ctx.save();
      ctx.globalAlpha = img.alpha * (isClone ? 0.5 : 0.42);
      this.drawKeeperBody(
        ctx,
        img.x,
        img.y,
        baseUnit * img.scale,
        img.tilt,
        theme,
        isClone,
        false,
        0,
      );
      ctx.restore();
    }

    // Sombra en el césped
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.beginPath();
    ctx.ellipse(x, goal.bottom - 2, baseUnit * 0.72 * scale, 7 * Math.min(1.4, scale), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Aura de Portero Gigante o Clon
    if (!isClone && this.giantTimer > 0) {
      ctx.save();
      const pulse = 0.6 + Math.sin(this.elapsed * 8) * 0.2;
      const gAura = ctx.createRadialGradient(x, y, 8, x, y, baseUnit * 1.9 * scale);
      gAura.addColorStop(0, `rgba(244, 63, 94, ${0.35 * pulse})`);
      gAura.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = gAura;
      ctx.beginPath();
      ctx.arc(x, y, baseUnit * 1.9 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    if (isClone) {
      ctx.globalAlpha = 0.84;
    }
    const shakeX = k.stunTimer > 0 ? Math.sin(this.elapsed * 55) * 6 : 0;
    this.drawKeeperBody(
      ctx,
      x + shakeX,
      y,
      baseUnit * scale,
      k.diveTilt,
      theme,
      isClone,
      !isClone && this.freezeTimer > 0,
      k.gloveFlash,
    );
    ctx.restore();

    // Bloque de hielo cristalino cuando FREEZE_GOALKEEPER está activo
    if (!isClone && this.freezeTimer > 0) {
      ctx.save();
      const boxW = baseUnit * 2.15 * scale;
      const boxH = baseUnit * 2.85 * scale;
      const bx = x - boxW * 0.5;
      const by = y - boxH * 0.56;

      const iceGrad = ctx.createLinearGradient(bx, by, bx + boxW, by + boxH);
      iceGrad.addColorStop(0, 'rgba(186, 230, 253, 0.56)');
      iceGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.36)');
      iceGrad.addColorStop(1, 'rgba(14, 165, 233, 0.58)');
      ctx.fillStyle = iceGrad;
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2.6;
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 12);
      ctx.fill();
      ctx.stroke();

      // Destellos diagonales del hielo
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx + 10, by + 18);
      ctx.lineTo(bx + 26, by + 6);
      ctx.moveTo(bx + boxW - 26, by + boxH - 12);
      ctx.lineTo(bx + boxW - 8, by + boxH - 34);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawKeeperBody(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    unit: number,
    tilt: number,
    theme: StadiumThemeSpec,
    isClone: boolean,
    isFrozen: boolean,
    gloveFlash: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);

    const jersey = isClone ? '#d946ef' : isFrozen ? '#7dd3fc' : theme.keeperJersey;
    const accent = isClone ? '#38bdf8' : theme.keeperAccent;
    const gloveColor = isClone ? '#f0abfc' : isFrozen ? '#bae6fd' : theme.gloveGlow;
    const diving = Math.abs(tilt) > 0.25;
    const armSpread = diving ? 1.48 : 1.15 + Math.sin(this.elapsed * 5) * 0.08;
    const armLift = diving ? -0.95 : -0.35 + Math.sin(this.elapsed * 5) * 0.1;

    // Piernas y tacos
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = Math.max(4, unit * 0.21);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-unit * 0.24, unit * 0.45);
    ctx.lineTo(-unit * 0.36, unit * 1.12);
    ctx.moveTo(unit * 0.24, unit * 0.45);
    ctx.lineTo(unit * 0.36, unit * 1.12);
    ctx.stroke();

    // Tacos / Botas
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(-unit * 0.38, unit * 1.18, unit * 0.17, unit * 0.1, 0, 0, Math.PI * 2);
    ctx.ellipse(unit * 0.38, unit * 1.18, unit * 0.17, unit * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shorts
    ctx.fillStyle = isClone ? '#4a044e' : theme.keeperShorts;
    ctx.beginPath();
    ctx.roundRect(-unit * 0.42, unit * 0.24, unit * 0.84, unit * 0.42, unit * 0.12);
    ctx.fill();

    // Torso / Camiseta
    ctx.fillStyle = jersey;
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1.5, unit * 0.06);
    ctx.beginPath();
    ctx.roundRect(-unit * 0.48, -unit * 0.48, unit * 0.96, unit * 0.82, unit * 0.2);
    ctx.fill();
    ctx.stroke();

    // Número "1" en el pecho
    ctx.fillStyle = accent;
    ctx.font = `900 ${Math.max(10, Math.round(unit * 0.42))}px "Chakra Petch", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isClone ? 'C' : '1', 0, -unit * 0.04);

    // Brazos
    const leftHandX = -unit * armSpread;
    const leftHandY = unit * armLift;
    const rightHandX = unit * armSpread;
    const rightHandY = unit * armLift;

    ctx.strokeStyle = jersey;
    ctx.lineWidth = Math.max(4, unit * 0.24);
    ctx.beginPath();
    ctx.moveTo(-unit * 0.42, -unit * 0.28);
    ctx.lineTo(leftHandX, leftHandY);
    ctx.moveTo(unit * 0.42, -unit * 0.28);
    ctx.lineTo(rightHandX, rightHandY);
    ctx.stroke();

    // Guantes brillantes de portero
    ctx.save();
    ctx.shadowColor = gloveColor;
    ctx.shadowBlur = 14 + gloveFlash * 16;
    ctx.fillStyle = gloveColor;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.4, unit * 0.05);
    const gloveR = unit * 0.26;
    ctx.beginPath();
    ctx.arc(leftHandX, leftHandY, gloveR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rightHandX, rightHandY, gloveR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Cabeza y cabello estilizado
    ctx.fillStyle = isFrozen ? '#bae6fd' : '#fed7aa';
    ctx.beginPath();
    ctx.arc(0, -unit * 0.78, unit * 0.31, 0, Math.PI * 2);
    ctx.fill();

    // Cabello / Cinta deportiva
    ctx.fillStyle = isClone ? '#f0abfc' : '#1e293b';
    ctx.beginPath();
    ctx.arc(0, -unit * 0.84, unit * 0.31, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fill();

    ctx.fillStyle = gloveColor;
    ctx.fillRect(-unit * 0.29, -unit * 0.91, unit * 0.58, unit * 0.09);

    ctx.restore();
  }

  private drawBrickWall(ctx: CanvasRenderingContext2D, goal: GoalBounds): void {
    const wallW = goal.width * 0.94;
    const wallH = goal.height * 0.56;
    const wallX = goal.left + (goal.width - wallW) * 0.5;
    const wallY = goal.bottom - wallH + 6;
    const damageRatio = 1 - this.brickWallCharges / Math.max(1, this.brickWallMax);

    ctx.save();
    // Sombra del muro
    ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
    ctx.fillRect(wallX - 4, goal.bottom + 2, wallW + 8, 9);

    // Base de mortero
    ctx.fillStyle = this.brickWallHitFlash > 0.2 ? '#fed7aa' : '#78350f';
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(wallX, wallY, wallW, wallH, 6);
    ctx.fill();
    ctx.stroke();

    // Ladrillos 3D escalonados
    const rows = 5;
    const cols = 8;
    const rowH = wallH / rows;
    const colW = wallW / cols;

    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 1 ? colW * 0.5 : 0;
      for (let c = -1; c <= cols; c++) {
        const bx = wallX + c * colW + offset;
        const by = wallY + r * rowH;
        const clampedX = Math.max(wallX + 2, bx + 2);
        const clampedRight = Math.min(wallX + wallW - 2, bx + colW - 2);
        if (clampedRight - clampedX < 4) continue;

        ctx.fillStyle = (r + c) % 2 === 0 ? '#c2410c' : '#b45309';
        ctx.fillRect(clampedX, by + 2, clampedRight - clampedX, rowH - 4);

        // Brillo superior del ladrillo
        ctx.fillStyle = 'rgba(255, 237, 213, 0.22)';
        ctx.fillRect(clampedX, by + 2, clampedRight - clampedX, 2.5);
      }
    }

    // Grietas progresivas si ya recibió golpes
    if (damageRatio > 0.05) {
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 2.4;
      const crackCount = Math.ceil(damageRatio * 4);
      for (let i = 0; i < crackCount; i++) {
        const cx = wallX + wallW * (0.24 + i * 0.2);
        const cy = wallY + wallH * 0.35;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 16);
        ctx.lineTo(cx - 8, cy);
        ctx.lineTo(cx + 6, cy + 12);
        ctx.lineTo(cx - 4, cy + 26);
        ctx.stroke();
      }
    }

    // Badge de resistencia restante
    const badgeW = 92;
    const badgeH = 24;
    const badgeX = wallX + wallW * 0.5 - badgeW * 0.5;
    const badgeY = wallY - 13;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.font = '800 12px "Chakra Petch", sans-serif';
    ctx.fillStyle = '#fed7aa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `🧱 MURO ${this.brickWallCharges}/${this.brickWallMax}`,
      wallX + wallW * 0.5,
      badgeY + badgeH * 0.52,
    );
    ctx.restore();
  }

  private drawWindEffect(ctx: CanvasRenderingContext2D, goal: GoalBounds): void {
    ctx.save();
    for (const wl of this.windLines) {
      const px = wl.x * this.width;
      const py = wl.y * this.height;
      const grad = ctx.createLinearGradient(px, py, px + wl.len * this.windDirection, py);
      grad.addColorStop(0, 'rgba(196, 181, 253, 0)');
      grad.addColorStop(0.5, `rgba(196, 181, 253, ${wl.alpha})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(
        px + wl.len * 0.5 * this.windDirection,
        py - 8,
        px + wl.len * this.windDirection,
        py,
      );
      ctx.stroke();
    }

    // Indicador de dirección del viento sobre el césped
    const arrowText = this.windDirection > 0 ? '💨 VIENTO >>>' : '<<< VIENTO 💨';
    ctx.font = '900 13px "Chakra Petch", sans-serif';
    ctx.fillStyle = '#ddd6fe';
    ctx.shadowColor = '#a78bfa';
    ctx.shadowBlur = 10;
    ctx.textAlign = 'center';
    ctx.fillText(arrowText, this.width * 0.5, goal.bottom + 26);
    ctx.restore();
  }

  private drawPenaltySpotAndKicker(
    ctx: CanvasRenderingContext2D,
    spot: { x: number; y: number },
    theme: StadiumThemeSpec,
  ): void {
    const metrics = this.getViewportMetrics();
    const goal = this.getGoalBounds();
    const ks = Math.max(0.72, Math.min(1.28, metrics.sceneScale));
    const readyBallR = Math.max(14, Math.min(24, this.getBallBaseRadius(goal) * 0.78));

    // Anillo pulsante en el punto penal
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 4.2);
    ctx.save();
    ctx.strokeStyle = `${theme.stadiumGlow}${Math.round((0.35 + pulse * 0.45) * 255)
      .toString(16)
      .padStart(2, '0')}`;
    ctx.lineWidth = Math.max(1.8, 2.2 * ks);
    ctx.beginPath();
    ctx.ellipse(
      spot.x,
      spot.y + 8 * ks,
      (28 + pulse * 7) * ks,
      (10 + pulse * 2.5) * ks,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();

    // Balón listo sobre el punto penal (cuando no acaba de salir disparado)
    if (this.kickerKickTimer < 0.14) {
      this.drawSoccerBall(
        ctx,
        spot.x,
        spot.y - 6 * ks,
        readyBallR,
        this.elapsed * 0.6,
        false,
        theme.stadiumGlow,
      );
    }

    // Silueta estilizada del pateador vista desde atrás (esquina inferior izquierda del balón)
    const kickSwing =
      this.kickerKickTimer > 0 ? Math.sin((this.kickerKickTimer / 0.34) * Math.PI) : 0;
    const kx = spot.x - 54 * ks + kickSwing * 26 * ks;
    const ky = spot.y + 18 * ks - kickSwing * 10 * ks;

    ctx.save();
    ctx.translate(kx, ky);
    ctx.scale(ks, ks);
    ctx.rotate(kickSwing * 0.24);

    // Sombra del pateador
    ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, 32, 22, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pierna de apoyo y pierna de disparo
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-7, 2);
    ctx.lineTo(-10, 30);
    ctx.moveTo(7, 2);
    ctx.lineTo(12 + kickSwing * 22, 28 - kickSwing * 18);
    ctx.stroke();

    // Torso (vista de espaldas con camiseta del tema y dorsal #10)
    ctx.fillStyle = theme.kickerJersey;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-18, -32, 36, 38, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '900 15px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('10', 0, -13);

    // Cabeza vista desde atrás
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, -44, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Ayuda discreta de zonas en el césped inferior (sin interferir con controles ni tarjetas)
    const hintFontSize = metrics.isPortrait ? 9.5 : Math.max(11, Math.round(11.5 * ks));
    const hintY = metrics.isPortrait
      ? Math.min(this.height - 54, spot.y + 52 * ks)
      : this.height - 20;
    ctx.font = `700 ${hintFontSize}px "Chakra Petch", sans-serif`;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
    ctx.textAlign = 'center';
    ctx.fillText(
      metrics.isPortrait ? '💬 COMENTA 1–5 PARA PATEAR' : '💬 COMENTA 1, 2, 3, 4 o 5 PARA PATEAR',
      this.width * 0.5,
      hintY,
    );
    ctx.restore();
  }

  private drawActiveShot(
    ctx: CanvasRenderingContext2D,
    shot: ActiveShot,
    spot: { x: number; y: number },
    goal: GoalBounds,
  ): void {
    const resolvedBaseR = Math.max(11, this.getBallBaseRadius(goal) * 0.56);
    const pos = shot.resolved
      ? {
          x: shot.impactX,
          y: shot.impactY,
          radius: shot.isFire ? resolvedBaseR * 1.18 : resolvedBaseR,
          groundY: goal.bottom,
        }
      : this.computeBallPosition(shot, spot, goal);

    // Estela de energía / llamas
    for (let i = 0; i < shot.trail.length; i++) {
      const tr = shot.trail[i]!;
      if (tr.alpha <= 0.02) continue;
      ctx.save();
      ctx.globalAlpha = tr.alpha * (shot.isFire ? 0.65 : 0.35);
      ctx.fillStyle = shot.isFire
        ? i % 2 === 0
          ? '#f97316'
          : '#fde047'
        : shot.accentColor;
      ctx.beginPath();
      ctx.arc(tr.x, tr.y, tr.r * (0.4 + (i / Math.max(1, shot.trail.length)) * 0.55), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Sombra proyectada en el césped
    if (!shot.resolved) {
      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 23, 0.38)';
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.groundY, pos.radius * 0.95, pos.radius * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Balón con avatar del espectador incrustado o sobrepuesto limpiamente
    this.drawSoccerBall(ctx, pos.x, pos.y, pos.radius, shot.spinAngle, shot.isFire, shot.accentColor);

    // Medallón con foto de perfil + @usuario flotando encima del balón
    const fadeOut = shot.resolved ? Math.max(0, 1 - shot.postTimer / 0.72) : 1;
    if (fadeOut > 0.05) {
      this.drawViewerTagOnBall(ctx, pos.x, pos.y, pos.radius, shot.viewer, shot.accentColor, fadeOut);
    }
  }

  private drawSoccerBall(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    spin: number,
    isFire: boolean,
    accent: string,
  ): void {
    ctx.save();
    ctx.translate(x, y);

    if (isFire) {
      ctx.shadowColor = '#f97316';
      ctx.shadowBlur = 24;
      const fireGrad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 2, 0, 0, r * 1.15);
      fireGrad.addColorStop(0, '#fef08a');
      fireGrad.addColorStop(0.5, '#f97316');
      fireGrad.addColorStop(1, '#dc2626');
      ctx.fillStyle = fireGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.shadowColor = accent;
      ctx.shadowBlur = 12;
      const ballGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
      ballGrad.addColorStop(0, '#ffffff');
      ballGrad.addColorStop(0.75, '#e2e8f0');
      ballGrad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = ballGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Paneles pentagonales girando
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.rotate(spin);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Borde brillante
    ctx.shadowBlur = 0;
    ctx.strokeStyle = isFire ? '#fef08a' : accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private drawViewerTagOnBall(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    ballR: number,
    viewer: ViewerAttribution,
    accent: string,
    alpha: number,
  ): void {
    const avatarR = Math.max(10, ballR * 0.62);
    const label = `@${viewer.username.slice(0, 14)}`;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Foto de perfil circular en el centro del balón para visibilidad instantánea
    const img = this.avatars.getImage(viewer.avatarUrl);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, avatarR, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    if (img) {
      ctx.drawImage(img, x - avatarR, y - avatarR, avatarR * 2, avatarR * 2);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x - avatarR, y - avatarR, avatarR * 2, avatarR * 2);
      ctx.fillStyle = accent;
      ctx.font = `900 ${Math.round(avatarR * 1.15)}px "Inter", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((viewer.username[0] ?? 'T').toUpperCase(), x, y + 0.5);
    }
    ctx.restore();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, avatarR, 0, Math.PI * 2);
    ctx.stroke();

    // Etiqueta @usuario encima del balón
    ctx.font = '800 10.5px "Inter", sans-serif';
    const textW = ctx.measureText(label).width;
    const pillW = textW + 12;
    const pillH = 17;
    const pillX = x - pillW * 0.5;
    const pillY = y - ballR - pillH - 4;

    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, pillY + pillH * 0.54);
    ctx.restore();
  }

  private drawRedCardOverlay(ctx: CanvasRenderingContext2D): void {
    const progress = Math.min(1, (1.9 - this.redCardTimer) / 0.25);
    const fade = Math.min(1, this.redCardTimer / 0.45);
    const s = Math.max(0.8, Math.min(1.25, this.getViewportMetrics().sceneScale));
    const scale = (0.7 + progress * 0.3) * s;

    ctx.save();
    ctx.translate(this.width * 0.5, this.height * 0.53);
    ctx.scale(scale, scale);
    ctx.rotate(-0.08 + Math.sin(this.elapsed * 10) * 0.04);
    ctx.globalAlpha = fade;

    ctx.shadowColor = '#ef4444';
    ctx.shadowBlur = 30;
    const cardGrad = ctx.createLinearGradient(-46, -68, 46, 68);
    cardGrad.addColorStop(0, '#ff4d4f');
    cardGrad.addColorStop(1, '#b91c1c');
    ctx.fillStyle = cardGrad;
    ctx.strokeStyle = '#fecaca';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-46, -68, 92, 136, 12);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 28px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('-2', 0, -10);
    ctx.font = '800 12px "Chakra Petch", sans-serif';
    ctx.fillText('GOLES', 0, 18);

    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;

      if (p.shape === 'confetti') {
        ctx.fillRect(-p.size * 0.6, -p.size * 0.32, p.size * 1.2, p.size * 0.64);
      } else if (p.shape === 'brick') {
        ctx.fillRect(-p.size * 0.65, -p.size * 0.42, p.size * 1.3, p.size * 0.84);
        ctx.strokeStyle = '#431407';
        ctx.lineWidth = 1;
        ctx.strokeRect(-p.size * 0.65, -p.size * 0.42, p.size * 1.3, p.size * 0.84);
      } else if (p.shape === 'ice') {
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.lineTo(p.size * 0.75, 0);
        ctx.lineTo(0, p.size);
        ctx.lineTo(-p.size * 0.75, 0);
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === 'spark') {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.58, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawCallouts(ctx: CanvasRenderingContext2D): void {
    const s = Math.max(0.84, Math.min(1.22, this.getViewportMetrics().sceneScale));
    for (const c of this.callouts) {
      const alpha = Math.min(1, c.life / 0.38);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(c.x, c.y);
      ctx.scale(c.scale * s, c.scale * s);

      ctx.font = '900 20px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.94)';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);

      if (c.subtext) {
        ctx.font = '700 11.5px "Inter", sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeText(c.subtext, 0, 18);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(c.subtext, 0, 18);
      }
      ctx.restore();
    }
  }
}
