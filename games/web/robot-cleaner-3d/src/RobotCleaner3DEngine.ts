import * as THREE from 'three';
import type { ActionParams } from '@tiksync/web-sdk';
import { DirtSurface3D, type DirtStyle } from './DirtSurface3D';
import {
  createFallingTrashMesh,
  createHeroRobotRig,
  createMiniRobotRig,
  type HeroRobotRig,
  type MiniRobotRig,
} from './RobotModels';
import {
  createDustTornadoRig,
  createGarbageBagMesh,
  createGarbageTruckRig,
  createMischievousPetRig,
  createMouseRig,
  createMudBucketRig,
  createOilSpillRig,
  type DustTornadoRig,
  type GarbageTruckRig,
  type MischievousPetRig,
  type MouseRig,
  type MudBucketRig,
  type OilSpillRig,
} from './SabotageModels3D';
import type { SoundEngine } from './SoundEngine';
import {
  AISLE_CENTERS_X,
  buildSupermarketScene,
  CORRIDOR_CENTERS_Z,
  HALF_D,
  HALF_W,
  type SupermarketBuildResult,
} from './SupermarketScene';
import {
  DEFAULT_BASE_DIRT_CAPACITY,
  DEFAULT_WIN_TIMER_DURATION_SEC,
  DEFAULT_WIN_TIMER_ENABLED,
  MAX_BASE_DIRT_CAPACITY,
  MAX_WIN_TIMER_DURATION_SEC,
  MIN_BASE_DIRT_CAPACITY,
  MIN_WIN_TIMER_DURATION_SEC,
} from './storage';
import { formatCompactAmount, resolveActionAmount } from './scoreUtils';
import type {
  ActionExecutionOutcome,
  ActiveEffectBadge,
  AisleObstacle,
  EngineSnapshot,
  VictoryCallbackPayload,
  ViewerContext,
} from './types';

export interface RobotCleaner3DEngineOptions {
  canvas: HTMLCanvasElement;
  sound: SoundEngine;
  initialLevel: number;
  maxLevels: number;
  infiniteLevels: boolean;
  baseDirtCapacity?: number;
  winTimerEnabled?: boolean;
  winTimerDurationSec?: number;
  wins: number;
  targetWins: number;
  autoMode: boolean;
  onSnapshot: (snapshot: EngineSnapshot) => void;
  onVictory: (payload: VictoryCallbackPayload) => void;
}

interface ActiveMiniRobot {
  rig: MiniRobotRig;
  x: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  retargetTimer: number;
  remainingSec: number;
}

interface FallingTrashItem {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rotVx: number;
  rotVz: number;
  bounced: boolean;
  lifeSec: number;
  splatRadius?: number;
  splatStyle?: DirtStyle;
}

interface Particle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface FoamShockwave {
  mesh: THREE.Mesh;
  age: number;
  duration: number;
  maxRadius: number;
}

interface ActiveMouse {
  rig: MouseRig;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  zigPhase: number;
  zigFreq: number;
  targetX: number;
  targetZ: number;
  retargetTimer: number;
  trailTimer: number;
  remainingSec: number;
  escaping: boolean;
  escapeTimer: number;
}

type CardinalSide = 'north' | 'south' | 'east' | 'west';

interface PlayablePointOptions {
  obstacleMargin?: number;
  edgeMarginX?: number;
  edgeMarginZNorth?: number;
  edgeMarginZSouth?: number;
  avoidPoints?: ReadonlyArray<{ x: number; z: number }>;
  minDistance?: number;
  preferCleanest?: boolean;
  candidates?: number;
}

interface ActiveGarbageTruck {
  rig: GarbageTruckRig;
  side: CardinalSide;
  dirX: -1 | 0 | 1;
  dirZ: -1 | 0 | 1;
  x: number;
  z: number;
  stopX: number;
  stopZ: number;
  phase: 'entering' | 'lifting' | 'dumping' | 'lowering' | 'exiting';
  phaseTimer: number;
  driveDropCooldown: number;
  dumpBurstsLeft: number;
  dumpCooldown: number;
  wheelAngle: number;
}

interface ActiveMudBucket {
  rig: MudBucketRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rollAxisX: number;
  rollAxisZ: number;
  landed: boolean;
  paintStyle: DirtStyle;
  paintHex: number;
  trailTimer: number;
  lifeSec: number;
}

interface SecondaryOilPuddle {
  x: number;
  z: number;
  maxRadius: number;
  currentRadius: number;
  aspect: number;
  delayAfterImpact: number;
  dirtPainted: boolean;
  cleanedAway: boolean;
  puddleMesh: THREE.Mesh;
  sheenRing: THREE.Mesh;
}

interface ActiveOilSpill {
  rig: OilSpillRig;
  x: number;
  z: number;
  maxRadius: number;
  currentRadius: number;
  aspect: number;
  age: number;
  impactAge: number;
  duration: number;
  drumFallY: number;
  drumTipped: boolean;
  dirtPainted: boolean;
  mainCleanedAway: boolean;
  secondaryPuddles: SecondaryOilPuddle[];
}

interface ActiveMischievousPet {
  rig: MischievousPetRig;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  waypoints: Array<{ x: number; z: number }>;
  waypointIdx: number;
  pawTimer: number;
  pawSide: 1 | -1;
  knockTimer: number;
  leanAngle: number;
}

interface ActiveDustTornado {
  rig: DustTornadoRig;
  x: number;
  z: number;
  age: number;
  duration: number;
  centerOffsetX: number;
  centerOffsetZ: number;
  phase: number;
  scatterTimer: number;
}

const MAX_ACTIVE_TRUCKS = 3;
const MAX_ACTIVE_OIL_SPILLS = 4;
const MAX_FALLING_TRASH = 42;
const MAX_ACTIVE_MUD_BUCKETS = 14;
const MAX_ACTIVE_PETS = 3;
const MAX_ACTIVE_TORNADOES = 3;

const TRUCK_HORIZONTAL_LANES_Z = [-20.0, -5.0, 5.0, 18.0] as const;
const TRUCK_VERTICAL_LANES_X = AISLE_CENTERS_X;
const FALLING_TRASH_GRAVITY = 14.5;

const SABOTAGE_ACTIONS = new Set([
  'MUD_SPLASH',
  'SOCK_JAM',
  'TRASH_RAIN',
  'SHRINK_ROBOT',
  'CONFUSE_PATH',
  'REVERSE_CONTROLS',
  'MOUSE_INVASION',
  'GARBAGE_TRUCK',
  'MUD_BUCKETS',
  'OIL_SPILL',
  'MISCHIEVOUS_PET',
  'DUST_TORNADO',
]);

function readNumberParam(params: ActionParams, key: string, fallback: number): number {
  const val = params[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Motor 3D a 60 FPS de "Robot Cleaner 3D" construido con Three.js:
 * - Escenario 3D ampliado (~3x área original) con 5 pasillos, plaza central, sofás, alfombras, plantas y cajas
 * - Limpieza dinámica sobre textura 3D sincronizada con el contador `SUCIEDAD RESTANTE`
 * - Cámara dinámica adaptada a 16:9 y 9:16 con encuadre amplio para eventos 3D
 * - IA inteligente por pasillos + Control Manual (WASD/Flechas/Ratón/Táctil)
 * - 16 acciones interactivas de TikTok Live (11 Sabotajes 3D + 5 Ayudas)
 */
export class RobotCleaner3DEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly sound: SoundEngine;
  private readonly onSnapshot: (snapshot: EngineSnapshot) => void;
  private readonly onVictory: (payload: VictoryCallbackPayload) => void;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly supermarket: SupermarketBuildResult;
  private readonly dirtSurface: DirtSurface3D;
  private readonly heroRig: HeroRobotRig;

  private readonly particleSphereGeo = new THREE.SphereGeometry(0.12, 7, 7);
  private readonly particleBoxGeo = new THREE.BoxGeometry(0.18, 0.18, 0.04);

  private readonly particles: Particle3D[] = [];
  private readonly miniRobots: ActiveMiniRobot[] = [];
  private readonly fallingTrash: FallingTrashItem[] = [];
  private readonly foamWaves: FoamShockwave[] = [];

  // Entidades activas de los 6 nuevos sabotajes 3D
  private readonly activeMice: ActiveMouse[] = [];
  private readonly activeTrucks: ActiveGarbageTruck[] = [];
  private readonly activeMudBuckets: ActiveMudBucket[] = [];
  private readonly activeOilSpills: ActiveOilSpill[] = [];
  private readonly activePets: ActiveMischievousPet[] = [];
  private readonly activeTornadoes: ActiveDustTornado[] = [];
  private readonly recentTruckDropPoints: Array<{ x: number; z: number }> = [];
  private readonly recentOilSpillPoints: Array<{ x: number; z: number }> = [];
  private lastTruckSide: CardinalSide | null = null;
  private nextPetVariant: 'dog' | 'cat' = 'dog';

  // Estado de partida / niveles / Victorias / Puntaje exacto de Suciedad Restante
  private level: number;
  private maxLevels: number;
  private infiniteLevels: boolean;
  private baseDirtCapacity: number;
  private dirtInitial: number;
  private dirtRemaining: number;
  private readonly visualDirtCapacity = 25_000;
  private wins: number;
  private targetWins: number;
  private autoMode: boolean;

  // Temporizador Central de Win (oculto y detenido mientras SUCIDAD RESTANTE > 0)
  private winTimerEnabled: boolean;
  private winTimerDurationSec: number;
  private isCountdownActive = false;
  private winTimerRemainingSec = 0;
  private lastCountdownWholeSecond = -1;

  // Estado físico y navegación del robot principal
  private robotX = 0;
  private robotZ = 5.5;
  private robotYaw = 0;
  private currentSpeed = 0;
  private currentScale = 1;

  // Patinazo por derrame de aceite (`OIL_SPILL`)
  private oilSlipRemaining = 0;
  private oilSlipCooldown = 0;
  private oilSlipVelX = 0;
  private oilSlipVelZ = 0;

  // Navegación inteligente en Modo Automático
  private aiGoalX = 0;
  private aiGoalZ = -5;
  private aiRetargetTimer = 0;
  private stuckCheckTimer = 0;
  private lastStuckX = 0;
  private lastStuckZ = 5.5;

  // Control manual (teclado y puntero en el piso 3D)
  private readonly pressedKeys = new Set<string>();
  private pointerActive = false;
  private pointerWorldTarget: THREE.Vector3 | null = null;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  // Temporizadores de estados / efectos activos
  private jamRemaining = 0;
  private shrinkRemaining = 0;
  private confuseRemaining = 0;
  private trashRainRemaining = 0;
  private trashSpawnCooldown = 0;
  private turboRemaining = 0;
  private mopRemaining = 0;
  private shieldCharges = 0;

  // Cámara, encuadre dinámico de eventos, temblor y bucle 60 FPS
  private readonly cameraTargetPos = new THREE.Vector3();
  private readonly cameraLookTarget = new THREE.Vector3();
  private readonly cameraLookDesired = new THREE.Vector3();
  private viewportAspect = 16 / 9;
  private eventZoomFactor = 0;
  private shakeIntensity = 0;
  private elapsedTime = 0;
  private cleanPopCooldown = 0;
  private sparkleSpawnAcc = 0;
  private snapshotTimer = 0;
  private victoryCooldown = 0;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private running = false;

  private readonly boundKeyDown: (ev: KeyboardEvent) => void;
  private readonly boundKeyUp: (ev: KeyboardEvent) => void;
  private readonly boundPointerDown: (ev: PointerEvent) => void;
  private readonly boundPointerMove: (ev: PointerEvent) => void;
  private readonly boundPointerUp: () => void;

  constructor(options: RobotCleaner3DEngineOptions) {
    this.canvas = options.canvas;
    this.sound = options.sound;
    this.onSnapshot = options.onSnapshot;
    this.onVictory = options.onVictory;

    this.level = Math.max(1, options.initialLevel);
    this.maxLevels = Math.max(1, options.maxLevels);
    this.infiniteLevels = options.infiniteLevels;
    this.baseDirtCapacity = Math.max(
      MIN_BASE_DIRT_CAPACITY,
      Math.min(MAX_BASE_DIRT_CAPACITY, Math.round(options.baseDirtCapacity ?? DEFAULT_BASE_DIRT_CAPACITY)),
    );
    this.dirtInitial = this.baseDirtCapacity;
    this.dirtRemaining = this.baseDirtCapacity;
    this.wins = Math.max(0, options.wins);
    this.targetWins = Math.max(1, options.targetWins);
    this.autoMode = options.autoMode;
    this.winTimerEnabled = options.winTimerEnabled ?? DEFAULT_WIN_TIMER_ENABLED;
    this.winTimerDurationSec = Math.max(
      MIN_WIN_TIMER_DURATION_SEC,
      Math.min(
        MAX_WIN_TIMER_DURATION_SEC,
        Math.round(options.winTimerDurationSec ?? DEFAULT_WIN_TIMER_DURATION_SEC),
      ),
    );

    // 1. Renderer WebGL optimizado para 60 FPS
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    // 2. Escena y Cámara 3D arcade adaptable al mapa ampliado
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f172a);
    this.scene.fog = new THREE.Fog(0xdbeafe, 50, 120);

    const initialRect = this.canvas.getBoundingClientRect();
    const initialW = Math.max(1, initialRect.width || window.innerWidth || 1280);
    const initialH = Math.max(1, initialRect.height || window.innerHeight || 720);
    this.viewportAspect = initialW / initialH;
    const initialProfile = this.getCameraProfile(this.viewportAspect);

    this.camera = new THREE.PerspectiveCamera(initialProfile.fov, this.viewportAspect, 0.25, 200);
    this.camera.position.set(0, initialProfile.camY, 5.5 + initialProfile.camZOffset);
    this.cameraLookTarget.set(0, initialProfile.lookY, 5.5 + initialProfile.lookZOffset);

    // 3. Iluminación luminosa amplia cubriendo los 42 × 50
    const hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0x94a3b8, 1.08);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
    sunLight.position.set(14, 28, 16);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 4;
    sunLight.shadow.camera.far = 78;
    sunLight.shadow.camera.left = -26;
    sunLight.shadow.camera.right = 26;
    sunLight.shadow.camera.top = 30;
    sunLight.shadow.camera.bottom = -30;
    sunLight.shadow.bias = -0.0005;
    this.scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0x7dd3fc, 0.48);
    fillLight.position.set(-16, 14, -20);
    this.scene.add(fillLight);

    // 4. Construir escenario ampliado, suciedad dinámica y robot principal 3D
    this.supermarket = buildSupermarketScene();
    this.scene.add(this.supermarket.group);

    this.dirtSurface = new DirtSurface3D(this.supermarket.obstacles, this.visualDirtCapacity);
    this.scene.add(this.dirtSurface.mesh);

    this.heroRig = createHeroRobotRig();
    this.scene.add(this.heroRig.root);

    // 5. Inicializar piso del nivel actual
    this.loadLevelFloor(this.level);

    // 6. Controles de teclado y ratón/táctil
    this.boundKeyDown = (ev) => this.handleKeyDown(ev);
    this.boundKeyUp = (ev) => this.handleKeyUp(ev);
    this.boundPointerDown = (ev) => this.handlePointerDown(ev);
    this.boundPointerMove = (ev) => this.handlePointerMove(ev);
    this.boundPointerUp = () => {
      this.pointerActive = false;
      this.pointerWorldTarget = null;
    };

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);

    this.handleResize();
    this.emitSnapshot();
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrameMs = performance.now();
    const tick = (now: number): void => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
      this.lastFrameMs = now;
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public handleResize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width || window.innerWidth));
    const height = Math.max(1, Math.floor(rect.height || window.innerHeight));
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.viewportAspect = width / height;
    this.camera.aspect = this.viewportAspect;
    this.camera.updateProjectionMatrix();
  }

  public isAutoMode(): boolean {
    return this.autoMode;
  }

  public setAutoMode(enabled: boolean): void {
    this.autoMode = enabled;
    this.emitSnapshot();
  }

  public setTargetWins(nextTargetWins: number): void {
    this.targetWins = Math.max(1, Math.min(100, Math.round(nextTargetWins)));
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
      // Si el streamer desactiva el temporizador mientras el reloj ya estaba corriendo (suciedad === 0),
      // otorgar inmediatamente la +1 WIN como antes.
      if (!this.winTimerEnabled && this.isCountdownActive) {
        this.cancelWinCountdown();
        this.triggerLevelVictory();
        return;
      }
    }

    this.emitSnapshot();
  }

  public setBaseDirtCapacity(nextCapacity: number, reloadFloor = true): void {
    this.cancelWinCountdown();
    this.baseDirtCapacity = Math.max(
      MIN_BASE_DIRT_CAPACITY,
      Math.min(MAX_BASE_DIRT_CAPACITY, Math.round(nextCapacity)),
    );
    this.dirtInitial = this.baseDirtCapacity;
    this.dirtRemaining = this.baseDirtCapacity;
    if (reloadFloor) {
      this.loadLevelFloor(this.level);
    } else if (this.dirtRemaining > 0 && this.dirtSurface.getDirtyCellCount() <= 0) {
      this.dirtSurface.populateForLevel(this.level, this.visualDirtCapacity);
    }
    this.emitSnapshot();
  }

  /**
   * Sincroniza la variación numérica (`+amount` sabotaje o `-amount` ayuda) con la suciedad
   * visible del suelo 3D:
   * - Sabotajes (`+amount`): regeneran manchas y piezas de basura (re-ensuciando zonas limpias)
   *   para que nunca existan puntos en el marcador sin suciedad visible en el piso.
   * - Ayudas (`-amount`): eliminan al instante el porcentaje equivalente de manchas en el piso
   *   y disparan inmediatamente la `+1 WIN` si el contador llega a `0`.
   */
  private applyActionScoreAndVisualSync(
    scoreDelta: number,
    options?: {
      styles?: readonly DirtStyle[];
      focusX?: number;
      focusZ?: number;
      spawnTrashPieces?: boolean;
      preferNearRobot?: boolean;
      alreadyAddedGridDirt?: number;
    },
  ): boolean {
    if (!Number.isFinite(scoreDelta) || scoreDelta === 0) return false;
    if (this.victoryCooldown > 0) return false;

    if (scoreDelta > 0) {
      if (this.isCountdownActive) {
        this.cancelWinCountdown();
        this.sound.playWinInterrupted();
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
      }

      const dirtBefore = this.dirtRemaining;
      this.dirtRemaining = Math.max(0, dirtBefore + scoreDelta);

      const baselineFullDirt = Math.max(1000, this.dirtSurface.getBaselineFullDirt());
      const fractionOfInitial = scoreDelta / Math.max(1, this.dirtInitial);
      const relativeJump = scoreDelta / Math.max(1, dirtBefore + scoreDelta);
      const roomFraction = Math.min(0.92, Math.max(fractionOfInitial, relativeJump * 0.42));

      const desiredGridDirt = baselineFullDirt * roomFraction;
      const alreadyAdded = Math.max(0, options?.alreadyAddedGridDirt ?? 0);
      const remainingTarget = Math.max(0, desiredGridDirt - alreadyAdded);

      const mustPaint =
        remainingTarget > 0 || alreadyAdded <= 0 || this.dirtSurface.getDirtyCellCount() <= 0;

      if (mustPaint) {
        const minSplats =
          alreadyAdded > 0 && remainingTarget <= 0
            ? 1
            : Math.max(3, Math.min(18, Math.round(roomFraction * 28)));
        const maxSplats = Math.max(minSplats, Math.min(220, Math.round(roomFraction * 240)));

        const regen = this.dirtSurface.regenerateDirtInCleanAreas({
          targetGridDirt: remainingTarget,
          minSplats,
          maxSplats,
          styles: options?.styles,
          nearPoint: options?.preferNearRobot ? { x: this.robotX, z: this.robotZ } : null,
        });

        const burstLimit = Math.min(4, regen.spots.length);
        for (let i = 0; i < burstLimit; i++) {
          const spot = regen.spots[i]!;
          this.spawnBurstParticles(spot.x, 0.3, spot.z, 6, 0x78350f, 3.2);
        }

        if (options?.spawnTrashPieces !== false && regen.spots.length > 0) {
          const trashCount = Math.max(2, Math.min(8, Math.round(roomFraction * 10) + 1));
          this.spawnSabotageTrashPieces(regen.spots, trashCount, options?.styles);
        }
      }

      return false;
    }

    // Acción directa de limpieza (`-amount` de la columna Héroes)
    const cleanAmount = Math.abs(scoreDelta);
    const dirtBefore = this.dirtRemaining;
    this.dirtRemaining = Math.max(0, dirtBefore - cleanAmount);

    if (this.dirtRemaining <= 0) {
      this.dirtRemaining = 0;
      this.dirtSurface.clearAllImmediately();
      this.handleAllDirtCleaned();
      return true;
    }

    if (dirtBefore > 0) {
      const cleanFraction = Math.min(0.995, cleanAmount / dirtBefore);
      const focusX = options?.focusX ?? this.robotX;
      const focusZ = options?.focusZ ?? this.robotZ;
      const cleaned = this.dirtSurface.cleanFractionOfDirt(cleanFraction, focusX, focusZ, true);

      const sparkleLimit = Math.min(10, cleaned.cleanedSpots.length);
      for (let i = 0; i < sparkleLimit; i++) {
        const spot = cleaned.cleanedSpots[i]!;
        const color = i % 2 === 0 ? 0x22d3ee : 0x39ff14;
        this.spawnBurstParticles(spot.x, 0.25, spot.z, 6, color, 3.4);
      }
    }

    return false;
  }

  /**
   * Lanza piezas físicas de basura sobre las zonas recién re-ensuciadas por un sabotaje.
   */
  private spawnSabotageTrashPieces(
    spots: ReadonlyArray<{ x: number; z: number }>,
    count: number,
    styles?: readonly DirtStyle[],
  ): void {
    const fallbackStyles: readonly DirtStyle[] =
      styles && styles.length > 0 ? styles : ['mud', 'crumbs', 'cola', 'orange'];

    for (let i = 0; i < count; i++) {
      const target = spots[i % spots.length]!;
      const mesh = i % 3 === 0 ? createGarbageBagMesh() : createFallingTrashMesh();
      const startY = 3.2 + Math.random() * 2.6 + i * 0.25;
      mesh.position.set(
        this.clampWorldX(target.x + (Math.random() - 0.5) * 1.4, 0.5),
        startY,
        this.clampWorldZ(target.z + (Math.random() - 0.5) * 1.4, 0.5),
      );
      this.scene.add(mesh);

      this.pushFallingTrash({
        mesh,
        vx: (Math.random() - 0.5) * 2.2,
        vy: -1.5 - Math.random() * 1.8,
        vz: (Math.random() - 0.5) * 2.2,
        rotVx: (Math.random() - 0.5) * 10,
        rotVz: (Math.random() - 0.5) * 10,
        bounced: false,
        lifeSec: 1.8 + Math.random() * 0.5,
        splatRadius: 0.85 + Math.random() * 0.35,
        splatStyle: fallbackStyles[i % fallbackStyles.length],
      });
    }
  }

  /**
   * Limpia físicamente el piso bajo un robot y descuenta `SUCIDAD RESTANTE` dinámicamente
   * en proporción exacta a la suciedad visible restante (`puntosPorUnidad = dirtRemaining / totalBefore`).
   * Al limpiar la última celda sucia visible, `dirtRemaining` llega exactamente a `0`.
   */
  private cleanWithDynamicScore(
    worldX: number,
    worldZ: number,
    radius: number,
    isMop: boolean,
  ): number {
    if (this.victoryCooldown > 0 || this.dirtRemaining <= 0) {
      return 0;
    }

    const totalBefore = this.dirtSurface.getTotalGridDirt();
    const cellsBefore = this.dirtSurface.getDirtyCellCount();
    if (totalBefore <= 0 || cellsBefore <= 0) {
      this.dirtRemaining = 0;
      return 0;
    }

    const result = this.dirtSurface.cleanAt(worldX, worldZ, radius, isMop);
    if (result.removedGridDirt > 0) {
      if (result.remainingDirtyCells <= 0 || result.remainingGridDirt <= 0) {
        this.dirtRemaining = 0;
      } else {
        const pointsPerUnit = this.dirtRemaining / totalBefore;
        const scoreRemoved = result.removedGridDirt * pointsPerUnit;
        this.dirtRemaining = Math.max(0, this.dirtRemaining - scoreRemoved);
      }
    }

    return result.removedGridDirt;
  }

  public setLevelConfig(config: {
    currentLevel?: number;
    maxLevels?: number;
    infiniteLevels?: boolean;
    reloadFloor?: boolean;
  }): void {
    if (typeof config.infiniteLevels === 'boolean') {
      this.infiniteLevels = config.infiniteLevels;
    }
    if (typeof config.maxLevels === 'number') {
      this.maxLevels = Math.max(1, Math.min(999, Math.round(config.maxLevels)));
    }
    if (typeof config.currentLevel === 'number') {
      const cap = this.infiniteLevels ? 999 : this.maxLevels;
      this.level = Math.max(1, Math.min(cap, Math.round(config.currentLevel)));
    }
    if (config.reloadFloor) {
      this.loadLevelFloor(this.level);
    }
    this.emitSnapshot();
  }

  public restartCurrentLevel(): void {
    this.loadLevelFloor(this.level);
    this.emitSnapshot();
  }

  public resetMatchAndWins(startLevel = 1): void {
    this.wins = 0;
    this.level = Math.max(1, startLevel);
    this.loadLevelFloor(this.level);
    this.emitSnapshot();
  }

  // ============================================================================
  // EJECUCIÓN DE LAS 16 ACCIONES INTERACTIVAS DE TIKTOK LIVE
  // ============================================================================

  public executeAction(
    rawActionKey: string,
    params: ActionParams,
    viewer: ViewerContext,
    actionTypeOverride?: 'SABOTAGE' | 'HELP',
  ): ActionExecutionOutcome {
    const key = rawActionKey.trim().toUpperCase();
    const isSabotage = actionTypeOverride
      ? actionTypeOverride === 'SABOTAGE'
      : SABOTAGE_ACTIONS.has(key);
    const exactAmount = resolveActionAmount(key, params);
    const scoreDelta = isSabotage ? exactAmount : -exactAmount;

    // 1. Si es sabotaje y el robot tiene escudo activo -> bloquearlo!
    if (isSabotage && this.shieldCharges > 0) {
      this.shieldCharges = Math.max(0, this.shieldCharges - 1);
      this.sound.playShieldDeflect();
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
      this.spawnBurstParticles(this.robotX, 0.7, this.robotZ, 18, 0x38bdf8, 4.5);
      this.emitSnapshot();
      return {
        executed: true,
        blockedByShield: true,
        scoreDelta: 0,
        amount: exactAmount,
        centerAlert: {
          title: '🛡️ ¡SABOTAJE BLOQUEADO!',
          subtitle:
            this.shieldCharges > 0
              ? `Escudo Activo restante: ${this.shieldCharges}`
              : '¡Última carga del Escudo consumida!',
          variant: 'shield',
        },
      };
    }

    // Si acaba de ganar la ronda y llega una nueva acción durante el cooldown de celebración,
    // iniciar el nuevo piso de inmediato para aplicar la regla de forma sincronizada.
    if (this.victoryCooldown > 0) {
      this.victoryCooldown = 0;
      this.loadLevelFloor(this.level);
    }

    const wasCountdownActive = this.isCountdownActive;
    const outcome = this.executeActionInternal(
      key,
      isSabotage,
      exactAmount,
      scoreDelta,
      params,
      viewer,
    );

    if (
      outcome.executed &&
      !outcome.blockedByShield &&
      wasCountdownActive &&
      !this.isCountdownActive
    ) {
      outcome.interruptedWinCountdown = true;
    }

    return outcome;
  }

  private executeActionInternal(
    key: string,
    isSabotage: boolean,
    exactAmount: number,
    scoreDelta: number,
    params: ActionParams,
    viewer: ViewerContext,
  ): ActionExecutionOutcome {
    switch (key) {
      // ---------------------- 5 SABOTAJES CLÁSICOS ----------------------
      case 'MUD_SPLASH': {
        const splatCount = Math.max(
          3,
          Math.min(12, Math.round(readNumberParam(params, 'splatCount', 6))),
        );
        const styles: DirtStyle[] = ['mud', 'mud', 'cola', 'orange', 'berry'];
        const gridBefore = this.dirtSurface.getTotalGridDirt();
        for (let i = 0; i < splatCount; i++) {
          const target =
            i === 0
              ? {
                  x: this.clampWorldX(this.robotX + (Math.random() - 0.5) * 5.0),
                  z: this.clampWorldZ(this.robotZ + (Math.random() - 0.5) * 5.0),
                }
              : this.dirtSurface.getRandomWalkablePoint();
          const style = styles[i % styles.length]!;
          this.dirtSurface.addMudSplat(target.x, target.z, 1.5 + Math.random() * 0.65, style);
          this.spawnBurstParticles(target.x, 0.35, target.z, 12, 0x78350f, 3.8);
        }
        const alreadyAddedGridDirt = Math.max(0, this.dirtSurface.getTotalGridDirt() - gridBefore);
        this.applyActionScoreAndVisualSync(scoreDelta, {
          styles,
          alreadyAddedGridDirt,
          spawnTrashPieces: true,
        });
        this.sound.playMudSplat();
        this.sound.playGiftChime(false);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.32);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: '💩 ¡SALPICADURA DE BARRO!',
            subtitle: `@${viewer.username} ensució los pasillos`,
            variant: 'sabotage',
          },
        };
      }

      case 'SOCK_JAM': {
        const dur = Math.max(2, Math.min(20, readNumberParam(params, 'duration', 6)));
        this.jamRemaining = Math.max(this.jamRemaining, dur);
        this.applyActionScoreAndVisualSync(scoreDelta, {
          styles: ['mud', 'crumbs', 'cola'],
          preferNearRobot: true,
          spawnTrashPieces: true,
        });
        this.sound.playJamAlert();
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.48);
        this.spawnBurstParticles(this.robotX, 0.4, this.robotZ, 16, 0xef4444, 4.2);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: '🧦 ¡CALCETÍN! ¡CEPILLO ATASCADO!',
            subtitle: `Cepillo atascado ${Math.round(dur)}s (Velocidad al 15%)`,
            variant: 'sabotage',
          },
        };
      }

      case 'TRASH_RAIN': {
        const dur = Math.max(3, Math.min(25, readNumberParam(params, 'duration', 8)));
        this.trashRainRemaining = Math.max(this.trashRainRemaining, dur);
        this.trashSpawnCooldown = 0;
        this.applyActionScoreAndVisualSync(scoreDelta, {
          styles: ['mud', 'lime', 'orange', 'berry', 'cola'],
          spawnTrashPieces: true,
        });
        this.sound.playGiftChime(false);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.3);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: '🗑️ ¡LLUVIA DE PRODUCTOS!',
            subtitle: `Cajas y latas cayendo de las góndolas (${Math.round(dur)}s)`,
            variant: 'sabotage',
          },
        };
      }

      case 'SHRINK_ROBOT': {
        const dur = Math.max(3, Math.min(25, readNumberParam(params, 'duration', 10)));
        this.shrinkRemaining = Math.max(this.shrinkRemaining, dur);
        this.applyActionScoreAndVisualSync(scoreDelta, {
          styles: ['mud', 'berry', 'crumbs'],
          preferNearRobot: true,
          spawnTrashPieces: true,
        });
        this.sound.playGiftChime(false);
        this.spawnBurstParticles(this.robotX, 0.4, this.robotZ, 14, 0xf43f5e, 3.6);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: '🔽 ¡MINI ROBOT 50%!',
            subtitle: `Radio de limpieza reducido por ${Math.round(dur)}s`,
            variant: 'sabotage',
          },
        };
      }

      case 'CONFUSE_PATH':
      case 'REVERSE_CONTROLS': {
        const dur = Math.max(3, Math.min(20, readNumberParam(params, 'duration', 8)));
        this.confuseRemaining = Math.max(this.confuseRemaining, dur);
        this.applyActionScoreAndVisualSync(scoreDelta, {
          styles: ['paint_magenta', 'mud', 'orange'],
          preferNearRobot: true,
          spawnTrashPieces: true,
        });
        this.sound.playConfuseWarble();
        this.spawnBurstParticles(this.robotX, 0.8, this.robotZ, 16, 0xe879f9, 3.8);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: '💫 ¡RUTA CONFUNDIDA!',
            subtitle: `Navegación alterada por ${Math.round(dur)}s`,
            variant: 'sabotage',
          },
        };
      }

      // ---------------------- 6 NUEVOS SABOTAJES 3D ----------------------
      case 'MOUSE_INVASION': {
        const count = Math.max(5, Math.min(8, Math.round(readNumberParam(params, 'count', 6))));
        const dur = Math.max(4, Math.min(18, readNumberParam(params, 'duration', 7.5)));
        this.spawnMouseInvasion(count, dur);
        this.applyActionScoreAndVisualSync(scoreDelta, {
          styles: ['crumbs', 'mud'],
          spawnTrashPieces: true,
        });
        this.sound.playMouseSqueaks();
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: '🐭 ¡INVASIÓN DE RATONES!',
            subtitle: `${count} ratones corriendo y dejando migajas por todo el mapa`,
            variant: 'sabotage',
          },
        };
      }

      case 'GARBAGE_TRUCK': {
        this.spawnGarbageTruck();
        this.applyActionScoreAndVisualSync(scoreDelta, {
          styles: ['mud', 'paint_dark', 'cola', 'crumbs'],
          spawnTrashPieces: true,
        });
        this.sound.playTruckHorn();
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.35);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: '🚛 ¡CAMIÓN DE BASURA!',
            subtitle: `@${viewer.username} trae una descarga masiva de basura`,
            variant: 'sabotage',
          },
        };
      }

      case 'MUD_BUCKETS': {
        const count = Math.max(4, Math.min(10, Math.round(readNumberParam(params, 'count', 6))));
        this.spawnMudBuckets(count);
        this.applyActionScoreAndVisualSync(scoreDelta, {
          styles: ['mud', 'paint_dark', 'paint_magenta', 'paint_cyan', 'orange'],
          spawnTrashPieces: false,
        });
        this.sound.playGiftChime(false);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.3);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: '🪣 ¡LLUVIA DE BOTES DE PINTURA!',
            subtitle: `${count} botes rodando y derramando lodo por los pasillos`,
            variant: 'sabotage',
          },
        };
      }

      case 'OIL_SPILL': {
        const dur = Math.max(8, Math.min(30, readNumberParam(params, 'duration', 16)));
        this.spawnOilSpill(dur);
        this.applyActionScoreAndVisualSync(scoreDelta, {
          styles: ['oil', 'paint_dark'],
          spawnTrashPieces: false,
        });
        this.sound.playOilSpill();
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.38);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: '🛢️ ¡DERRAME GIGANTE RESBALADIZO!',
            subtitle: '¡Cuidado! El robot patina al cruzar los charcos de aceite',
            variant: 'sabotage',
          },
        };
      }

      case 'MISCHIEVOUS_PET': {
        const variant = this.spawnMischievousPet();
        this.applyActionScoreAndVisualSync(scoreDelta, {
          styles: ['mud', 'crumbs'],
          spawnTrashPieces: true,
        });
        this.sound.playPetZoom(variant === 'cat');
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: variant === 'cat' ? '🐱 ¡GATO TRAVIESO SUELTO!' : '🐶 ¡PERRO TRAVIESO SUELTO!',
            subtitle: 'Derrapando, tumbando cajas y dejando huellas de barro',
            variant: 'sabotage',
          },
        };
      }

      case 'DUST_TORNADO': {
        const dur = Math.max(4, Math.min(18, readNumberParam(params, 'duration', 8.5)));
        this.spawnDustTornado(dur);
        this.applyActionScoreAndVisualSync(scoreDelta, {
          styles: ['mud', 'crumbs', 'cola', 'paint_dark'],
          spawnTrashPieces: true,
        });
        this.sound.playTornadoWhoosh();
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.42);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: '🌪️ ¡TORBELLINO DE BASURA!',
            subtitle: `Esparciendo basura y empujando al robot (${Math.round(dur)}s)`,
            variant: 'sabotage',
          },
        };
      }

      // ---------------------- 5 AYUDAS ----------------------
      case 'ROBOT_SQUAD': {
        const count = Math.max(1, Math.min(6, Math.round(readNumberParam(params, 'count', 3))));
        const dur = Math.max(5, Math.min(35, readNumberParam(params, 'duration', 15)));
        this.spawnMiniRobotSquad(count, dur, viewer);
        this.applyActionScoreAndVisualSync(scoreDelta);
        this.sound.playGiftChime(true);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: `🤖 ¡ESCUADRÓN DE ${count} MINI-ROBOTS!`,
            subtitle: `@${viewer.username} desplegó refuerzos (${Math.round(dur)}s)`,
            variant: 'help',
          },
        };
      }

      case 'TURBO_BOOST': {
        const dur = Math.max(3, Math.min(30, readNumberParam(params, 'duration', 12)));
        this.turboRemaining = Math.max(this.turboRemaining, dur);
        this.applyActionScoreAndVisualSync(scoreDelta);
        this.sound.playTurboIgnite();
        this.spawnBurstParticles(this.robotX, 0.4, this.robotZ, 20, 0xf97316, 5.2);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: '🔥 ¡TURBO NEÓN x2!',
            subtitle: `Velocidad y limpieza potenciadas (${Math.round(dur)}s)`,
            variant: 'help',
          },
        };
      }

      case 'MOP_MODE': {
        const dur = Math.max(3, Math.min(30, readNumberParam(params, 'duration', 12)));
        this.mopRemaining = Math.max(this.mopRemaining, dur);
        this.applyActionScoreAndVisualSync(scoreDelta);
        this.sound.playGiftChime(true);
        this.spawnBurstParticles(this.robotX, 0.35, this.robotZ, 20, 0x22d3ee, 4.4);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: '🧽 ¡MODO MOPA 3D x3!',
            subtitle: `Mopa gigante reluciente por ${Math.round(dur)}s`,
            variant: 'help',
          },
        };
      }

      case 'CLEAN_BOMB': {
        const aisleCenterX = this.findNearestAisleX(this.robotX);
        this.spawnFoamExplosion(aisleCenterX, this.robotZ);
        this.applyActionScoreAndVisualSync(scoreDelta, {
          focusX: aisleCenterX,
          focusZ: this.robotZ,
        });
        this.sound.playFoamExplosion();
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.42);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: '🫧 ¡BOMBA DE ESPUMA!',
            subtitle: `¡Zona despejada al instante (-${formatCompactAmount(exactAmount)})!`,
            variant: 'help',
          },
        };
      }

      case 'SHIELD_BUBBLE': {
        const charges = Math.max(1, Math.min(5, Math.round(readNumberParam(params, 'charges', 2))));
        this.shieldCharges = Math.min(5, Math.max(this.shieldCharges + charges, charges));
        this.applyActionScoreAndVisualSync(scoreDelta);
        this.sound.playShieldActivate();
        this.spawnBurstParticles(this.robotX, 0.55, this.robotZ, 18, 0x38bdf8, 4.0);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          scoreDelta,
          amount: exactAmount,
          centerAlert: {
            title: `🛡️ ¡ESCUDO ACTIVO x${this.shieldCharges}!`,
            subtitle: `Bloquea los próximos ${this.shieldCharges} sabotajes`,
            variant: 'help',
          },
        };
      }

      default: {
        if (exactAmount > 0 && params['amount'] !== undefined) {
          this.applyActionScoreAndVisualSync(scoreDelta, {
            preferNearRobot: scoreDelta > 0,
            spawnTrashPieces: scoreDelta > 0,
          });
          this.sound.playGiftChime(!isSabotage);
          this.emitSnapshot();
          return {
            executed: true,
            blockedByShield: false,
            scoreDelta,
            amount: exactAmount,
          };
        }
        return { executed: false, blockedByShield: false, scoreDelta: 0, amount: 0 };
      }
    }
  }

  // ============================================================================
  // CARGA DE NIVEL Y LIMPIEZA DE ENTIDADES
  // ============================================================================

  private loadLevelFloor(levelNum: number): void {
    this.cancelWinCountdown();
    this.dirtSurface.populateForLevel(levelNum, this.visualDirtCapacity);
    this.dirtInitial = this.baseDirtCapacity;
    this.dirtRemaining = this.dirtInitial;
    this.victoryCooldown = 0;

    // Colocar el robot en la plaza central mirando hacia los pasillos del fondo
    this.robotX = 0;
    this.robotZ = 5.5;
    this.robotYaw = 0;
    this.currentSpeed = 0;
    this.oilSlipRemaining = 0;
    this.oilSlipCooldown = 0;
    this.aiRetargetTimer = 0;
    this.lastStuckX = this.robotX;
    this.lastStuckZ = this.robotZ;

    this.clearFallingTrash();
    this.clearActiveSabotageEntities();
    this.updateHeroTransform(0.016);
    this.snapCameraImmediate();
  }

  private snapCameraImmediate(): void {
    const profile = this.getCameraProfile(this.viewportAspect);
    const camX = THREE.MathUtils.clamp(
      this.robotX * profile.camXFollow,
      -profile.camXClamp,
      profile.camXClamp,
    );
    const camZ = THREE.MathUtils.clamp(
      this.robotZ + profile.camZOffset,
      profile.camZMin,
      profile.camZMax,
    );
    const lookX = THREE.MathUtils.clamp(
      this.robotX * profile.lookXFollow,
      -profile.lookXClamp,
      profile.lookXClamp,
    );
    const lookZ = this.robotZ + profile.lookZOffset;

    this.camera.fov = profile.fov + (this.turboRemaining > 0 ? profile.turboFovDelta : 0);
    this.camera.updateProjectionMatrix();
    this.camera.position.set(
      camX,
      profile.camY + (this.turboRemaining > 0 ? profile.turboCamYDelta : 0),
      camZ,
    );
    this.cameraLookTarget.set(lookX, profile.lookY, lookZ);
    this.camera.lookAt(this.cameraLookTarget);
  }

  // ============================================================================
  // BUCLE PRINCIPAL A 60 FPS
  // ============================================================================

  private update(dt: number): void {
    this.elapsedTime += dt;

    // 1. Decrementar temporizadores de efectos
    if (this.jamRemaining > 0) this.jamRemaining = Math.max(0, this.jamRemaining - dt);
    if (this.shrinkRemaining > 0) this.shrinkRemaining = Math.max(0, this.shrinkRemaining - dt);
    if (this.confuseRemaining > 0) this.confuseRemaining = Math.max(0, this.confuseRemaining - dt);
    if (this.turboRemaining > 0) this.turboRemaining = Math.max(0, this.turboRemaining - dt);
    if (this.mopRemaining > 0) this.mopRemaining = Math.max(0, this.mopRemaining - dt);
    if (this.cleanPopCooldown > 0) this.cleanPopCooldown = Math.max(0, this.cleanPopCooldown - dt);
    if (this.oilSlipRemaining > 0) this.oilSlipRemaining = Math.max(0, this.oilSlipRemaining - dt);
    if (this.oilSlipCooldown > 0) this.oilSlipCooldown = Math.max(0, this.oilSlipCooldown - dt);

    // 2. Lluvia de basura/productos desde las estanterías (`TRASH_RAIN`)
    if (this.trashRainRemaining > 0 && this.victoryCooldown <= 0) {
      this.trashRainRemaining = Math.max(0, this.trashRainRemaining - dt);
      this.trashSpawnCooldown -= dt;
      if (this.trashSpawnCooldown <= 0) {
        this.spawnFallingShelfTrash();
        this.trashSpawnCooldown = 0.24;
      }
    }

    // 3. Mover y limpiar con el Robot Principal
    this.updateHeroMovement(dt);
    this.updateHeroTransform(dt);

    // 4. Actualizar Mini-Robots autónomos (`ROBOT_SQUAD`)
    this.updateMiniRobots(dt);

    // 5. Actualizar los 6 nuevos sabotajes 3D animados
    this.updateMice(dt);
    this.updateGarbageTrucks(dt);
    this.updateMudBuckets(dt);
    this.updateOilSpills(dt);
    this.updateMischievousPets(dt);
    this.updateDustTornadoes(dt);

    // 6. Actualizar física de productos cayendo, ondas de espuma y partículas 3D
    this.updateFallingTrash(dt);
    this.updateFoamWaves(dt);
    this.updateParticles(dt);

    // 7. Subir textura de suciedad si cambió este frame
    this.dirtSurface.flushTextureIfDirty();

    // 8. Actualizar sonido del motor de aspiradora
    this.sound.updateVacuumMotor(
      this.currentSpeed / 7.4,
      this.turboRemaining > 0,
      this.jamRemaining > 0,
      this.mopRemaining > 0,
    );

    // 9. Actualizar cámara 3D en tercera persona adaptada al mapa ampliado
    this.updateFollowCamera(dt);

    // 10. Comprobar victoria de nivel y Temporizador Central de Win (`SUCIDAD RESTANTE === 0`)
    if (this.victoryCooldown > 0) {
      this.victoryCooldown -= dt;
      if (this.victoryCooldown <= 0) {
        this.loadLevelFloor(this.level);
        this.emitSnapshot();
      }
    } else if (this.isCountdownActive) {
      if (this.dirtRemaining > 0) {
        this.cancelWinCountdown();
        this.emitSnapshot();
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
        }
      }
    } else {
      if (this.dirtRemaining > 0 && this.dirtSurface.getDirtyCellCount() <= 0) {
        this.dirtRemaining = 0;
      }
      if (this.dirtRemaining <= 0) {
        this.handleAllDirtCleaned();
      }
    }

    // 11. Publicar snapshot periódico para el HUD (~15 Hz)
    this.snapshotTimer += dt;
    if (this.snapshotTimer >= 0.065) {
      this.snapshotTimer = 0;
      this.emitSnapshot();
    }
  }

  private updateHeroMovement(dt: number): void {
    const isJammed = this.jamRemaining > 0;
    const isTurbo = this.turboRemaining > 0;
    const isMop = this.mopRemaining > 0;
    const isShrunk = this.shrinkRemaining > 0;
    const isConfused = this.confuseRemaining > 0;
    const isSlipping = this.oilSlipRemaining > 0;

    // Velocidad base escalada para el mapa 3x más grande
    let maxSpeed = 7.4;
    if (isTurbo) maxSpeed *= 2.0;
    if (isJammed) maxSpeed *= 0.15;

    const targetScale = isShrunk ? 0.5 : 1.0;
    this.currentScale += (targetScale - this.currentScale) * Math.min(1, dt * 9);
    const collisionRadius = 0.82 * this.currentScale;

    let cleanRadius = 1.45 * this.currentScale;
    if (isTurbo) cleanRadius *= 1.32;
    if (isMop) cleanRadius *= 2.45;

    if (isSlipping) {
      // Patinazo incontrolado sobre aceite: gira sobre sí mismo y desliza con fricción baja
      this.robotYaw = normalizeAngle(this.robotYaw + dt * 7.8);
      this.oilSlipVelX *= Math.max(0.2, 1 - dt * 1.15);
      this.oilSlipVelZ *= Math.max(0.2, 1 - dt * 1.15);
      this.currentSpeed = Math.hypot(this.oilSlipVelX, this.oilSlipVelZ);

      const resolved = this.resolveCollisions(
        this.robotX + this.oilSlipVelX * dt,
        this.robotZ + this.oilSlipVelZ * dt,
        collisionRadius,
      );
      this.robotX = resolved.x;
      this.robotZ = resolved.z;

      if (Math.random() < 0.45) {
        this.spawnSparkleParticle(
          this.robotX + (Math.random() - 0.5) * 0.9,
          0.14,
          this.robotZ + (Math.random() - 0.5) * 0.9,
          0x38bdf8,
        );
      }
    } else {
      const manualVec = this.readManualInputVector();
      let desiredDirX = 0;
      let desiredDirZ = 0;
      let hasDirection = false;

      if (manualVec) {
        desiredDirX = isConfused ? -manualVec.x : manualVec.x;
        desiredDirZ = isConfused ? -manualVec.z : manualVec.z;
        hasDirection = true;
      } else if (this.autoMode) {
        this.aiRetargetTimer -= dt;
        const distToGoal = Math.hypot(this.aiGoalX - this.robotX, this.aiGoalZ - this.robotZ);

        if (this.aiRetargetTimer <= 0 || distToGoal < 0.85) {
          const nextDirty = this.dirtSurface.findNearestDirtyPoint(this.robotX, this.robotZ);
          if (nextDirty) {
            this.aiGoalX = nextDirty.x;
            this.aiGoalZ = nextDirty.z;
          } else {
            const rnd = this.dirtSurface.getRandomWalkablePoint();
            this.aiGoalX = rnd.x;
            this.aiGoalZ = rnd.z;
          }
          this.aiRetargetTimer = 0.7;
        }

        this.stuckCheckTimer += dt;
        if (this.stuckCheckTimer >= 1.2) {
          const moved = Math.hypot(this.robotX - this.lastStuckX, this.robotZ - this.lastStuckZ);
          if (moved < 0.3 && !isJammed) {
            const fallback = this.dirtSurface.getRandomWalkablePoint();
            this.aiGoalX = fallback.x;
            this.aiGoalZ = fallback.z;
          }
          this.lastStuckX = this.robotX;
          this.lastStuckZ = this.robotZ;
          this.stuckCheckTimer = 0;
        }

        const steerTarget = this.computeAisleWaypoint(
          this.robotX,
          this.robotZ,
          this.aiGoalX,
          this.aiGoalZ,
        );
        let dx = steerTarget.x - this.robotX;
        let dz = steerTarget.z - this.robotZ;
        const len = Math.hypot(dx, dz);
        if (len > 0.05) {
          dx /= len;
          dz /= len;
          if (isConfused) {
            const drift =
              Math.sin(this.elapsedTime * 6.5) * 1.35 + Math.cos(this.elapsedTime * 3.1) * 0.6;
            const cosD = Math.cos(drift);
            const sinD = Math.sin(drift);
            const rx = dx * cosD - dz * sinD;
            const rz = dx * sinD + dz * cosD;
            dx = rx;
            dz = rz;
          }
          desiredDirX = dx;
          desiredDirZ = dz;
          hasDirection = true;
        }
      }

      if (hasDirection) {
        const targetYaw = Math.atan2(-desiredDirX, -desiredDirZ);
        const diff = normalizeAngle(targetYaw - this.robotYaw);
        const turnRate = isJammed ? 2.5 : isTurbo ? 11.5 : 8.2;
        this.robotYaw = normalizeAngle(this.robotYaw + diff * Math.min(1, dt * turnRate));

        this.currentSpeed += (maxSpeed - this.currentSpeed) * Math.min(1, dt * 8);
        const moveX = -Math.sin(this.robotYaw) * this.currentSpeed * dt;
        const moveZ = -Math.cos(this.robotYaw) * this.currentSpeed * dt;

        const resolved = this.resolveCollisions(
          this.robotX + moveX,
          this.robotZ + moveZ,
          collisionRadius,
        );
        this.robotX = resolved.x;
        this.robotZ = resolved.z;
      } else {
        this.currentSpeed *= Math.max(0, 1 - dt * 10);
      }
    }

    // Limpiar el piso bajo el robot con ritmo sincronizado a las celdas sucias restantes
    const cleanedGrid = this.cleanWithDynamicScore(this.robotX, this.robotZ, cleanRadius, isMop);
    if (cleanedGrid > 0.4) {
      if (this.cleanPopCooldown <= 0 && cleanedGrid > 3.5) {
        this.sound.playCleanPop();
        this.cleanPopCooldown = 0.22;
      }
      this.sparkleSpawnAcc += dt * (isMop ? 32 : isTurbo ? 28 : 16);
      while (this.sparkleSpawnAcc >= 1) {
        this.sparkleSpawnAcc -= 1;
        const color = isTurbo ? 0xf97316 : isMop ? 0x22d3ee : 0x39ff14;
        this.spawnSparkleParticle(
          this.robotX + (Math.random() - 0.5) * cleanRadius * 1.1,
          0.16,
          this.robotZ + (Math.random() - 0.5) * cleanRadius * 1.1,
          color,
        );
      }
    } else if (isTurbo && Math.random() < 0.45) {
      const backX = this.robotX + Math.sin(this.robotYaw) * 0.9;
      const backZ = this.robotZ + Math.cos(this.robotYaw) * 0.9;
      this.spawnSparkleParticle(
        backX + (Math.random() - 0.5) * 0.35,
        0.22,
        backZ + (Math.random() - 0.5) * 0.35,
        Math.random() > 0.5 ? 0xf97316 : 0xe879f9,
      );
    }
  }

  private updateHeroTransform(dt: number): void {
    const isJammed = this.jamRemaining > 0;
    const isTurbo = this.turboRemaining > 0;
    const isMop = this.mopRemaining > 0;
    const isConfused = this.confuseRemaining > 0;
    const isSlipping = this.oilSlipRemaining > 0;
    const hasShield = this.shieldCharges > 0;

    this.heroRig.root.position.set(this.robotX, 0, this.robotZ);
    this.heroRig.root.rotation.y = this.robotYaw;
    this.heroRig.bodyGroup.scale.setScalar(this.currentScale);

    if (isJammed) {
      this.heroRig.bodyGroup.position.x = Math.sin(this.elapsedTime * 55) * 0.045;
      this.heroRig.bodyGroup.rotation.z = Math.sin(this.elapsedTime * 42) * 0.08;
    } else if (isSlipping) {
      this.heroRig.bodyGroup.position.x = 0;
      this.heroRig.bodyGroup.rotation.z = Math.sin(this.elapsedTime * 24) * 0.14;
    } else {
      this.heroRig.bodyGroup.position.x = 0;
      this.heroRig.bodyGroup.rotation.z = 0;
    }

    this.heroRig.lidarSpinner.rotation.y += dt * (isTurbo ? 14 : 7);
    const brushSpin = isJammed ? Math.sin(this.elapsedTime * 22) * 0.35 : dt * (isTurbo ? 24 : 13);
    this.heroRig.leftBrush.rotation.y += brushSpin;
    this.heroRig.rightBrush.rotation.y -= brushSpin;

    if (isJammed) {
      const blink = Math.sin(this.elapsedTime * 18) > 0;
      this.heroRig.statusRingMat.color.setHex(blink ? 0xef4444 : 0x7f1d1d);
      this.heroRig.statusRingMat.emissive.setHex(blink ? 0xef4444 : 0x450a0a);
    } else if (isSlipping) {
      this.heroRig.statusRingMat.color.setHex(0x818cf8);
      this.heroRig.statusRingMat.emissive.setHex(0x6366f1);
    } else if (isTurbo) {
      this.heroRig.statusRingMat.color.setHex(0xf97316);
      this.heroRig.statusRingMat.emissive.setHex(0xf97316);
    } else if (isMop) {
      this.heroRig.statusRingMat.color.setHex(0x22d3ee);
      this.heroRig.statusRingMat.emissive.setHex(0x06b6d4);
    } else if (isConfused) {
      this.heroRig.statusRingMat.color.setHex(0xe879f9);
      this.heroRig.statusRingMat.emissive.setHex(0xd946ef);
    } else {
      this.heroRig.statusRingMat.color.setHex(0x39ff14);
      this.heroRig.statusRingMat.emissive.setHex(0x22c55e);
    }

    const arrowPulse = 0.92 + Math.sin(this.elapsedTime * 7) * 0.1;
    this.heroRig.arrowMesh.scale.setScalar(arrowPulse * this.currentScale);

    this.heroRig.mopRig.visible = isMop;
    if (isMop) {
      this.heroRig.mopPadLeft.rotation.y += dt * 11;
      this.heroRig.mopPadRight.rotation.y -= dt * 11;
    }

    this.heroRig.sockProp.visible = isJammed;
    if (isJammed) {
      this.heroRig.sockProp.rotation.y = Math.sin(this.elapsedTime * 28) * 0.35;
    }

    this.heroRig.turboGroup.visible = isTurbo;
    if (isTurbo) {
      const flicker = 0.85 + Math.random() * 0.35;
      this.heroRig.turboGroup.scale.set(1, 1, flicker);
    }

    this.heroRig.confuseHalo.visible = isConfused || isSlipping;
    if (isConfused || isSlipping) {
      this.heroRig.confuseHalo.rotation.y += dt * (isSlipping ? 9.5 : 5.2);
      this.heroRig.confuseHalo.position.y = 0.95 + Math.sin(this.elapsedTime * 6) * 0.08;
    }

    this.heroRig.shieldGroup.visible = hasShield;
    if (hasShield) {
      this.heroRig.shieldGroup.scale.setScalar(0.85 + 0.18 * this.currentScale);
      this.heroRig.shieldRing.rotation.z += dt * 2.8;
      this.heroRig.shieldRing.rotation.x = Math.PI / 2 + Math.sin(this.elapsedTime * 2.2) * 0.25;
      this.heroRig.shieldSphereMat.opacity = 0.22 + Math.sin(this.elapsedTime * 5) * 0.06;
    }
  }

  // ============================================================================
  // 1. INVASIÓN DE RATONES (`MOUSE_INVASION`)
  // ============================================================================

  private spawnMouseInvasion(count: number, durationSec: number): void {
    // Limitar simultáneos totales para mantener 60 FPS fluidos
    const maxAllowed = Math.max(0, 16 - this.activeMice.length);
    const spawnCount = Math.min(count, maxAllowed);

    for (let i = 0; i < spawnCount; i++) {
      const rig = createMouseRig();
      const corridorZ = CORRIDOR_CENTERS_Z[i % CORRIDOR_CENTERS_Z.length]!;
      const fromLeft = i % 2 === 0;
      const startX = fromLeft ? -HALF_W + 1.8 : HALF_W - 1.8;
      const startZ = THREE.MathUtils.clamp(
        corridorZ + (Math.random() - 0.5) * 2.2,
        -HALF_D + 2.5,
        HALF_D - 4.0,
      );

      rig.root.position.set(startX, 0, startZ);
      this.scene.add(rig.root);

      const firstTarget = this.dirtSurface.getRandomWalkablePoint();
      this.activeMice.push({
        rig,
        x: startX,
        z: startZ,
        yaw: fromLeft ? -Math.PI / 2 : Math.PI / 2,
        speed: 8.4 + Math.random() * 2.4,
        zigPhase: Math.random() * Math.PI * 2,
        zigFreq: 7.5 + Math.random() * 3.5,
        targetX: firstTarget.x,
        targetZ: firstTarget.z,
        retargetTimer: 0.4 + Math.random() * 0.8,
        trailTimer: 0.08,
        remainingSec: durationSec + (Math.random() - 0.5) * 1.2,
        escaping: false,
        escapeTimer: 1.5,
      });

      this.spawnBurstParticles(startX, 0.25, startZ, 6, 0x94a3b8, 2.5);
    }
  }

  private updateMice(dt: number): void {
    for (let i = this.activeMice.length - 1; i >= 0; i--) {
      const m = this.activeMice[i]!;
      m.zigPhase += dt * m.zigFreq;

      if (!m.escaping) {
        m.remainingSec -= dt;
        if (m.remainingSec <= 0) {
          m.escaping = true;
          // Correr hacia el borde izquierdo o derecho más cercano
          m.targetX = m.x < 0 ? -HALF_W + 0.8 : HALF_W - 0.8;
          m.targetZ = this.findNearestCorridorZ(m.z);
        }
      } else {
        m.escapeTimer -= dt;
        const nearEdge = Math.abs(m.x) > HALF_W - 2.0 || m.escapeTimer <= 0;
        if (nearEdge) {
          this.spawnBurstParticles(m.x, 0.2, m.z, 6, 0xa8a29e, 2.2);
          this.scene.remove(m.rig.root);
          m.rig.dispose();
          this.activeMice.splice(i, 1);
          continue;
        }
      }

      if (!m.escaping) {
        m.retargetTimer -= dt;
        const dist = Math.hypot(m.targetX - m.x, m.targetZ - m.z);
        if (m.retargetTimer <= 0 || dist < 1.1) {
          const next = this.dirtSurface.getRandomWalkablePoint();
          m.targetX = next.x;
          m.targetZ = next.z;
          m.retargetTimer = 1.1 + Math.random() * 0.9;
        }
      }

      const wp = this.computeAisleWaypoint(m.x, m.z, m.targetX, m.targetZ);
      const dx = wp.x - m.x;
      const dz = wp.z - m.z;
      const len = Math.hypot(dx, dz);
      if (len > 0.05) {
        const baseYaw = Math.atan2(-dx / len, -dz / len);
        // Zig-zag rápido característico
        const zigOffset = m.escaping ? 0 : Math.sin(m.zigPhase) * 0.62;
        const desiredYaw = normalizeAngle(baseYaw + zigOffset);
        m.yaw = normalizeAngle(m.yaw + normalizeAngle(desiredYaw - m.yaw) * Math.min(1, dt * 13));

        const stepSpeed = m.escaping ? m.speed * 1.35 : m.speed;
        const resolved = this.resolveCollisions(
          m.x - Math.sin(m.yaw) * stepSpeed * dt,
          m.z - Math.cos(m.yaw) * stepSpeed * dt,
          0.35,
        );
        m.x = resolved.x;
        m.z = resolved.z;
      }

      // Animación de cuerpo, patitas y cola
      m.rig.root.position.set(m.x, 0, m.z);
      m.rig.root.rotation.y = m.yaw;
      m.rig.bodyGroup.position.y = Math.abs(Math.sin(m.zigPhase * 2.2)) * 0.08;
      m.rig.tailPivot.rotation.y = Math.sin(m.zigPhase * 2.5) * 0.65;
      m.rig.legs.forEach((leg, idx) => {
        leg.position.z += 0;
        leg.rotation.x = Math.sin(m.zigPhase * 2.8 + idx * Math.PI * 0.5) * 0.65;
      });
      if (m.escaping && m.escapeTimer < 0.4) {
        m.rig.root.scale.setScalar(Math.max(0.05, m.escapeTimer / 0.4));
      }

      // Rastro continuo de migajas y pequeñas manchas
      m.trailTimer -= dt;
      if (m.trailTimer <= 0 && !m.escaping) {
        m.trailTimer = 0.2;
        this.dirtSurface.addTrailDirt(
          m.x,
          m.z,
          0.55 + Math.random() * 0.22,
          Math.random() < 0.6 ? 'crumbs' : 'mud',
          0.9,
        );
        if (Math.random() < 0.35) {
          this.spawnSparkleParticle(m.x, 0.12, m.z, 0xa16207);
        }
      }
    }
  }

  // ============================================================================
  // 2. CAMIÓN DE BASURA 3D (`GARBAGE_TRUCK`)
  // ============================================================================

  private spawnGarbageTruck(): void {
    // Limitar simultáneos para mantener 60 FPS (recicla el camión más antiguo si hay spam)
    while (this.activeTrucks.length >= MAX_ACTIVE_TRUCKS) {
      const oldest = this.activeTrucks.shift()!;
      this.scene.remove(oldest.rig.root);
      oldest.rig.dispose();
    }

    const avoidPoints: Array<{ x: number; z: number }> = [
      ...this.recentTruckDropPoints,
      ...this.activeTrucks.map((t) => ({ x: t.stopX, z: t.stopZ })),
    ];

    // Elegir una zona aleatoria válida y distinta del mapa (prefiriendo zonas más limpias)
    const targetZone = this.pickRandomPlayablePoint({
      obstacleMargin: 1.4,
      edgeMarginX: 3.4,
      edgeMarginZNorth: 3.8,
      edgeMarginZSouth: 5.0,
      avoidPoints,
      minDistance: 11.5,
      preferCleanest: true,
      candidates: 28,
    });

    // Elegir lateral aleatorio (Norte, Sur, Este u Oeste), evitando repetir el último lateral
    const allSides: CardinalSide[] = ['north', 'south', 'east', 'west'];
    const activeSides = new Set(this.activeTrucks.map((t) => t.side));
    let candidateSides = allSides.filter((s) => s !== this.lastTruckSide && !activeSides.has(s));
    if (candidateSides.length === 0) {
      candidateSides = allSides.filter((s) => s !== this.lastTruckSide);
    }
    const side = candidateSides[Math.floor(Math.random() * candidateSides.length)] ?? 'west';
    this.lastTruckSide = side;

    let dirX: -1 | 0 | 1 = 0;
    let dirZ: -1 | 0 | 1 = 0;
    let startX = 0;
    let startZ = 0;
    let stopX = 0;
    let stopZ = 0;
    let yaw = 0;

    if (side === 'west' || side === 'east') {
      dirX = side === 'west' ? 1 : -1;
      // Forward local es -Z -> mirando hacia +X es -PI/2; mirando hacia -X es +PI/2
      yaw = dirX > 0 ? -Math.PI / 2 : Math.PI / 2;

      const occupiedZ = new Set(
        this.activeTrucks.filter((t) => t.dirX !== 0).map((t) => Math.round(t.z)),
      );
      const sortedLanes = [...TRUCK_HORIZONTAL_LANES_Z].sort(
        (a, b) => Math.abs(a - targetZone.z) - Math.abs(b - targetZone.z),
      );
      const laneZ =
        sortedLanes.find((z) => !occupiedZ.has(Math.round(z))) ?? sortedLanes[0] ?? -5.0;

      startX = dirX > 0 ? -HALF_W - 4.8 : HALF_W + 4.8;
      startZ = laneZ;
      stopX = THREE.MathUtils.clamp(targetZone.x, -14.0, 14.0);
      stopZ = laneZ;
    } else {
      dirZ = side === 'north' ? 1 : -1;
      // Forward local es -Z -> mirando hacia +Z es PI; mirando hacia -Z es 0
      yaw = dirZ > 0 ? Math.PI : 0;

      const occupiedX = new Set(
        this.activeTrucks.filter((t) => t.dirZ !== 0).map((t) => Math.round(t.x)),
      );
      const sortedLanes = [...TRUCK_VERTICAL_LANES_X].sort(
        (a, b) => Math.abs(a - targetZone.x) - Math.abs(b - targetZone.x),
      );
      const laneX =
        sortedLanes.find((x) => !occupiedX.has(Math.round(x))) ?? sortedLanes[0] ?? 0.0;

      startX = laneX;
      startZ = dirZ > 0 ? -HALF_D - 4.8 : HALF_D + 4.8;
      stopX = laneX;
      stopZ = THREE.MathUtils.clamp(targetZone.z, -16.5, 14.5);
    }

    this.recordRecentPoint(this.recentTruckDropPoints, { x: stopX, z: stopZ }, 5);

    const rig = createGarbageTruckRig();
    rig.root.position.set(startX, 0, startZ);
    rig.root.rotation.y = yaw;
    this.scene.add(rig.root);

    this.activeTrucks.push({
      rig,
      side,
      dirX,
      dirZ,
      x: startX,
      z: startZ,
      stopX,
      stopZ,
      phase: 'entering',
      phaseTimer: 0,
      driveDropCooldown: 0.3,
      dumpBurstsLeft: 8,
      dumpCooldown: 0,
      wheelAngle: 0,
    });
  }

  /**
   * Lanza una bolsa o caja de basura en trayectoria parabólica balística desde el camión
   * hacia un punto transitable aleatorio en un radio amplio del escenario.
   */
  private launchTruckGarbageProjectile(
    originX: number,
    originY: number,
    originZ: number,
    minRange: number,
    maxRange: number,
    splatRadius: number,
    splatStyle: DirtStyle,
  ): void {
    const landing =
      this.pickPlayablePointInRing(originX, originZ, minRange, maxRange, 0.7) ??
      this.pickRandomPlayablePoint({ obstacleMargin: 0.8, preferCleanest: false, candidates: 12 });

    const dx = landing.x - originX;
    const dz = landing.z - originZ;
    const dist = Math.hypot(dx, dz);
    const flightTime = THREE.MathUtils.clamp(0.54 + dist * 0.055 + Math.random() * 0.14, 0.56, 1.38);

    const vx = dx / flightTime;
    const vz = dz / flightTime;
    const vy = (0.18 - originY + 0.5 * FALLING_TRASH_GRAVITY * flightTime * flightTime) / flightTime;

    const mesh = Math.random() < 0.72 ? createGarbageBagMesh() : createFallingTrashMesh();
    mesh.position.set(originX, originY, originZ);
    this.scene.add(mesh);

    this.pushFallingTrash({
      mesh,
      vx,
      vy,
      vz,
      rotVx: (Math.random() - 0.5) * 9.5,
      rotVz: (Math.random() - 0.5) * 9.5,
      bounced: false,
      lifeSec: flightTime + 1.55,
      splatRadius,
      splatStyle,
    });
  }

  private updateGarbageTrucks(dt: number): void {
    const dumpStyles: DirtStyle[] = ['mud', 'paint_dark', 'cola', 'crumbs', 'orange'];

    for (let i = this.activeTrucks.length - 1; i >= 0; i--) {
      const truck = this.activeTrucks[i]!;
      truck.phaseTimer += dt;

      // Luces intermitentes alternas en el techo de la cabina
      const blink = Math.sin(this.elapsedTime * 16) > 0;
      truck.rig.beaconLeftMat.emissiveIntensity = blink ? 2.4 : 0.15;
      truck.rig.beaconRightMat.emissiveIntensity = blink ? 0.15 : 2.4;
      truck.rig.beaconLight.intensity = blink ? 3.8 : 1.4;

      const rearX = truck.x - truck.dirX * 3.1;
      const rearZ = truck.z - truck.dirZ * 3.1;
      const insideArena =
        Math.abs(truck.x) < HALF_W - 1.4 && Math.abs(truck.z) < HALF_D - 1.8;

      if (truck.phase === 'entering') {
        const speed = 13.8;
        truck.x += truck.dirX * speed * dt;
        truck.z += truck.dirZ * speed * dt;
        truck.wheelAngle -= speed * dt * 1.9;
        truck.rig.brakeLightMat.emissiveIntensity = 0.25;

        // Durante el recorrido de entrada, ir soltando bolsas y manchas en parábola a lo largo de la franja
        if (insideArena) {
          truck.driveDropCooldown -= dt;
          if (truck.driveDropCooldown <= 0) {
            truck.driveDropCooldown = 0.34;
            const style = dumpStyles[Math.floor(Math.random() * dumpStyles.length)]!;
            this.launchTruckGarbageProjectile(
              rearX + (Math.random() - 0.5) * 0.9,
              2.0,
              rearZ + (Math.random() - 0.5) * 0.9,
              3.2,
              11.0,
              1.35 + Math.random() * 0.35,
              style,
            );
            const trailPt = this.pickPlayablePointInRing(rearX, rearZ, 1.0, 4.8, 0.7);
            if (trailPt) {
              this.dirtSurface.addMudSplat(trailPt.x, trailPt.z, 1.35 + Math.random() * 0.45, style);
            }
          }
        }

        const arrived =
          (truck.dirX > 0 && truck.x >= truck.stopX) ||
          (truck.dirX < 0 && truck.x <= truck.stopX) ||
          (truck.dirZ > 0 && truck.z >= truck.stopZ) ||
          (truck.dirZ < 0 && truck.z <= truck.stopZ);
        if (arrived) {
          truck.x = truck.stopX;
          truck.z = truck.stopZ;
          truck.phase = 'lifting';
          truck.phaseTimer = 0;
          truck.rig.brakeLightMat.emissiveIntensity = 2.0;
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
        }
      } else if (truck.phase === 'lifting') {
        const t = Math.min(1, truck.phaseTimer / 0.72);
        // Levantar la caja compactadora y abrir la compuerta trasera
        truck.rig.bedPivot.rotation.x = t * 0.44;
        truck.rig.tailgatePivot.rotation.x = -t * 1.28;
        if (t >= 1) {
          truck.phase = 'dumping';
          truck.phaseTimer = 0;
          truck.dumpCooldown = 0;
          this.sound.playDumpCrash();
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.72);
        }
      } else if (truck.phase === 'dumping') {
        // Avanzar despacio mientras descarga para cubrir una franja larga en lugar de un solo punto
        const creepSpeed = 2.7;
        const nextX = truck.x + truck.dirX * creepSpeed * dt;
        const nextZ = truck.z + truck.dirZ * creepSpeed * dt;
        if (Math.abs(nextX) < HALF_W - 4.2 && Math.abs(nextZ) < HALF_D - 5.2) {
          truck.x = nextX;
          truck.z = nextZ;
          truck.wheelAngle -= creepSpeed * dt * 1.9;
        }

        truck.dumpCooldown -= dt;
        if (truck.dumpCooldown <= 0 && truck.dumpBurstsLeft > 0) {
          truck.dumpCooldown = 0.2;
          truck.dumpBurstsLeft -= 1;

          const curRearX = truck.x - truck.dirX * 3.1;
          const curRearZ = truck.z - truck.dirZ * 3.1;

          // Lanzar múltiples bolsas y cajas en parábolas de amplio radio por todo el escenario
          for (let b = 0; b < 3; b++) {
            const minR = b === 0 ? 3.0 : b === 1 ? 6.5 : 10.0;
            const maxR = b === 0 ? 7.5 : b === 1 ? 12.5 : 17.5;
            const style = dumpStyles[(truck.dumpBurstsLeft + b) % dumpStyles.length]!;
            this.launchTruckGarbageProjectile(
              curRearX + (Math.random() - 0.5) * 1.1,
              1.9 + Math.random() * 0.8,
              curRearZ + (Math.random() - 0.5) * 1.1,
              minR,
              maxR,
              1.45 + Math.random() * 0.45,
              style,
            );
          }

          // Manchas grandes dispersadas alrededor de distintas zonas del recorrido
          const splatPt =
            this.pickPlayablePointInRing(curRearX, curRearZ, 2.2, 10.5, 0.75) ?? {
              x: this.clampWorldX(curRearX),
              z: this.clampWorldZ(curRearZ),
            };
          this.dirtSurface.addMudSplat(
            splatPt.x,
            splatPt.z,
            1.95 + Math.random() * 0.75,
            truck.dumpBurstsLeft % 2 === 0 ? 'mud' : 'paint_dark',
          );
          this.spawnBurstParticles(curRearX, 1.15, curRearZ, 9, 0x5c3416, 4.8);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.44);
        }

        if (truck.dumpBurstsLeft <= 0 && truck.phaseTimer >= 1.75) {
          truck.phase = 'lowering';
          truck.phaseTimer = 0;
        }
      } else if (truck.phase === 'lowering') {
        const t = Math.min(1, truck.phaseTimer / 0.68);
        truck.rig.bedPivot.rotation.x = (1 - t) * 0.44;
        truck.rig.tailgatePivot.rotation.x = -(1 - t) * 1.28;
        if (t >= 1) {
          truck.phase = 'exiting';
          truck.phaseTimer = 0;
          truck.driveDropCooldown = 0.25;
          truck.rig.brakeLightMat.emissiveIntensity = 0.25;
          this.sound.playTruckHorn();
        }
      } else if (truck.phase === 'exiting') {
        const speed = 16.0;
        truck.x += truck.dirX * speed * dt;
        truck.z += truck.dirZ * speed * dt;
        truck.wheelAngle -= speed * dt * 2.1;

        // Dejar algunas bolsas rezagadas al acelerar hacia la salida
        if (insideArena) {
          truck.driveDropCooldown -= dt;
          if (truck.driveDropCooldown <= 0) {
            truck.driveDropCooldown = 0.42;
            const style = dumpStyles[Math.floor(Math.random() * dumpStyles.length)]!;
            this.launchTruckGarbageProjectile(
              rearX,
              1.85,
              rearZ,
              3.5,
              11.5,
              1.35,
              style,
            );
          }
        }

        const exited =
          (truck.dirX > 0 && truck.x > HALF_W + 6.5) ||
          (truck.dirX < 0 && truck.x < -HALF_W - 6.5) ||
          (truck.dirZ > 0 && truck.z > HALF_D + 6.5) ||
          (truck.dirZ < 0 && truck.z < -HALF_D - 6.5);
        if (exited) {
          this.scene.remove(truck.rig.root);
          truck.rig.dispose();
          this.activeTrucks.splice(i, 1);
          continue;
        }
      }

      truck.rig.root.position.set(truck.x, 0, truck.z);
      for (const w of truck.rig.wheels) {
        w.rotation.x = truck.wheelAngle;
      }
    }
  }

  // ============================================================================
  // 3. LLUVIA DE BOTES DE SUCIEDAD / PINTURA (`MUD_BUCKETS`)
  // ============================================================================

  private spawnMudBuckets(count: number): void {
    const paintOptions: ReadonlyArray<{ style: DirtStyle; hex: number }> = [
      { style: 'mud', hex: 0x5c3416 },
      { style: 'paint_dark', hex: 0x1e1b4b },
      { style: 'paint_magenta', hex: 0xc026d3 },
      { style: 'paint_cyan', hex: 0x0891b2 },
      { style: 'orange', hex: 0xea580c },
    ];

    for (let i = 0; i < count; i++) {
      // Reciclar el bote más antiguo si se supera el límite simultáneo (60 FPS)
      while (this.activeMudBuckets.length >= MAX_ACTIVE_MUD_BUCKETS) {
        const oldest = this.activeMudBuckets.shift()!;
        this.scene.remove(oldest.rig.root);
        oldest.rig.dispose();
      }
      const opt = paintOptions[i % paintOptions.length]!;
      const target =
        i < 2
          ? {
              x: this.clampWorldX(this.robotX + (Math.random() - 0.5) * 8.0),
              z: this.clampWorldZ(this.robotZ + (Math.random() - 0.5) * 8.0),
            }
          : this.dirtSurface.getRandomWalkablePoint();

      const rig = createMudBucketRig(opt.hex);
      const startY = 9.5 + i * 1.2 + Math.random() * 2.2;
      rig.root.position.set(target.x, startY, target.z);
      // Inclinado al caer
      rig.root.rotation.set(0.75 + Math.random() * 0.5, Math.random() * Math.PI * 2, 0.65);
      this.scene.add(rig.root);

      const rollAngle = Math.random() * Math.PI * 2;
      const rollSpeed = 4.6 + Math.random() * 2.6;
      this.activeMudBuckets.push({
        rig,
        x: target.x,
        y: startY,
        z: target.z,
        vx: Math.cos(rollAngle) * rollSpeed,
        vy: -2.0,
        vz: Math.sin(rollAngle) * rollSpeed,
        rollAxisX: -Math.sin(rollAngle),
        rollAxisZ: Math.cos(rollAngle),
        landed: false,
        paintStyle: opt.style,
        paintHex: opt.hex,
        trailTimer: 0,
        lifeSec: 3.1 + Math.random() * 0.7,
      });
    }
  }

  private updateMudBuckets(dt: number): void {
    for (let i = this.activeMudBuckets.length - 1; i >= 0; i--) {
      const b = this.activeMudBuckets[i]!;

      if (!b.landed) {
        b.vy -= 19.5 * dt;
        b.y += b.vy * dt;
        b.rig.root.rotation.x += dt * 3.8;
        b.rig.root.rotation.z += dt * 2.9;

        if (b.y <= 0.4) {
          b.y = 0.4;
          b.landed = true;
          b.vy = 3.2; // Primer rebote
          // Volcar de costado para rodar derramando pintura
          b.rig.root.rotation.set(Math.PI / 2, Math.atan2(b.vx, b.vz), 0);
          this.dirtSurface.addMudSplat(b.x, b.z, 1.75, b.paintStyle);
          this.spawnBurstParticles(b.x, 0.35, b.z, 14, b.paintHex, 4.4);
          this.sound.playBucketClang();
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
        }
      } else {
        // Rebote amortiguado y rodado sobre el piso dejando charcos amplios
        if (b.y > 0.4 || b.vy > 0) {
          b.vy -= 18.0 * dt;
          b.y = Math.max(0.4, b.y + b.vy * dt);
          if (b.y <= 0.4) b.vy = 0;
        }

        const nextPos = this.resolveCollisions(b.x + b.vx * dt, b.z + b.vz * dt, 0.48);
        // Si rebotó contra obstáculo o pared, invertir velocidad
        if (Math.abs(nextPos.x - (b.x + b.vx * dt)) > 0.02) b.vx *= -0.7;
        if (Math.abs(nextPos.z - (b.z + b.vz * dt)) > 0.02) b.vz *= -0.7;
        b.x = nextPos.x;
        b.z = nextPos.z;

        const speed = Math.hypot(b.vx, b.vz);
        b.vx *= Math.max(0.2, 1 - dt * 0.85);
        b.vz *= Math.max(0.2, 1 - dt * 0.85);

        // Girar mientras rueda
        b.rig.root.rotation.x += b.rollAxisZ * speed * dt * 2.2;
        b.rig.root.rotation.z -= b.rollAxisX * speed * dt * 2.2;

        b.trailTimer -= dt;
        if (b.trailTimer <= 0 && speed > 0.6) {
          b.trailTimer = 0.16;
          this.dirtSurface.addTrailDirt(b.x, b.z, 1.05 + Math.random() * 0.35, b.paintStyle, 0.96);
          this.spawnSparkleParticle(b.x, 0.18, b.z, b.paintHex);
        }

        b.lifeSec -= dt;
        if (b.lifeSec < 0.45) {
          b.rig.root.scale.setScalar(Math.max(0.02, b.lifeSec / 0.45));
        }
        if (b.lifeSec <= 0) {
          this.scene.remove(b.rig.root);
          b.rig.dispose();
          this.activeMudBuckets.splice(i, 1);
          continue;
        }
      }

      b.rig.root.position.set(b.x, b.y, b.z);
    }
  }

  // ============================================================================
  // 4. DERRAME GIGANTE RESBALADIZO (`OIL_SPILL`)
  // ============================================================================

  private spawnOilSpill(durationSec: number): void {
    // Limitar mallas 3D simultáneas reciclando los derrames más antiguos (60 FPS fluidos)
    while (this.activeOilSpills.length >= MAX_ACTIVE_OIL_SPILLS) {
      const oldest = this.activeOilSpills.shift()!;
      this.scene.remove(oldest.rig.root);
      oldest.rig.dispose();
    }

    const avoidPoints: Array<{ x: number; z: number }> = [
      ...this.recentOilSpillPoints,
      ...this.activeOilSpills.map((o) => ({ x: o.x, z: o.z })),
    ];

    // Elegir coordenadas aleatorias válidas en cualquier parte del mapa ampliado, evitando repetir punto
    const spot = this.pickRandomPlayablePoint({
      obstacleMargin: 1.35,
      edgeMarginX: 2.8,
      edgeMarginZNorth: 3.3,
      edgeMarginZSouth: 4.7,
      avoidPoints,
      minDistance: 9.5,
      preferCleanest: true,
      candidates: 28,
    });
    this.recordRecentPoint(this.recentOilSpillPoints, spot, 5);

    const clearance = this.getClearanceAt(spot.x, spot.z);
    const maxRadius = Math.max(2.2, Math.min(4.7, clearance * 0.96));
    const aspect = 0.92 + Math.random() * 0.16;

    const rig = createOilSpillRig();
    rig.root.position.set(spot.x, 0, spot.z);
    const drumYaw = Math.random() * Math.PI * 2;
    rig.drumGroup.rotation.y = drumYaw;
    rig.drumGroup.position.set(Math.cos(drumYaw) * 0.78, 8.2, Math.sin(drumYaw) * 0.78);
    const mainRotZ = Math.random() * Math.PI * 2;
    rig.puddleMesh.rotation.z = mainRotZ;
    rig.sheenRing.rotation.z = mainRotZ;
    rig.puddleMesh.scale.setScalar(0.05);
    rig.sheenRing.scale.setScalar(0.05);
    rig.pourStream.visible = false;

    // Generar 5 charcos secundarios alrededor para cubrir mucho más terreno al impactar el bidón
    const secondaryPuddles: SecondaryOilPuddle[] = [];
    const usedSubPoints: Array<{ x: number; z: number }> = [spot];
    const desiredSubCount = 5;
    for (let s = 0; s < desiredSubCount; s++) {
      const subPt = this.pickPlayablePointInRing(
        spot.x,
        spot.z,
        3.6,
        11.2,
        0.95,
        usedSubPoints,
        3.1,
      );
      if (!subPt) continue;
      usedSubPoints.push(subPt);

      const subClear = this.getClearanceAt(subPt.x, subPt.z);
      const subMaxRadius = Math.max(1.25, Math.min(2.45, subClear * 0.94));
      const subAspect = 0.84 + Math.random() * 0.3;
      const subRotZ = Math.random() * Math.PI * 2;
      const meshes = rig.addSecondaryPuddle(subPt.x - spot.x, subPt.z - spot.z, subRotZ);

      secondaryPuddles.push({
        x: subPt.x,
        z: subPt.z,
        maxRadius: subMaxRadius,
        currentRadius: 0.08,
        aspect: subAspect,
        delayAfterImpact: 0.16 + s * 0.08 + Math.random() * 0.08,
        dirtPainted: false,
        cleanedAway: false,
        puddleMesh: meshes.puddleMesh,
        sheenRing: meshes.sheenRing,
      });
    }

    this.scene.add(rig.root);

    this.activeOilSpills.push({
      rig,
      x: spot.x,
      z: spot.z,
      maxRadius,
      currentRadius: 0.2,
      aspect,
      age: 0,
      impactAge: 0,
      duration: durationSec,
      drumFallY: 8.2,
      drumTipped: false,
      dirtPainted: false,
      mainCleanedAway: false,
      secondaryPuddles,
    });
  }

  private spawnOilSplashArc(fromX: number, fromZ: number, toX: number, toZ: number): void {
    const droplets = 4;
    for (let d = 0; d < droplets; d++) {
      if (this.particles.length > 260) break;
      const mat = new THREE.MeshBasicMaterial({
        color: d % 2 === 0 ? 0x0f172a : 0x38bdf8,
        transparent: true,
        opacity: 0.92,
      });
      const mesh = new THREE.Mesh(this.particleSphereGeo, mat);
      mesh.position.set(fromX, 0.55, fromZ);
      this.scene.add(mesh);

      const flightSec = 0.34 + d * 0.05;
      const grav = 11.5;
      this.particles.push({
        mesh,
        vx: (toX - fromX) / flightSec + (Math.random() - 0.5) * 0.9,
        vy: (0.15 - 0.55 + 0.5 * grav * flightSec * flightSec) / flightSec,
        vz: (toZ - fromZ) / flightSec + (Math.random() - 0.5) * 0.9,
        gravity: grav,
        life: flightSec + 0.12,
        maxLife: flightSec + 0.12,
        startScale: 1.25,
        endScale: 0.35,
      });
    }
  }

  private updateOilSpills(dt: number): void {
    for (let i = this.activeOilSpills.length - 1; i >= 0; i--) {
      const oil = this.activeOilSpills[i]!;
      oil.age += dt;

      // Caída y volcado del bidón industrial
      if (!oil.drumTipped) {
        oil.drumFallY -= 21.0 * dt;
        if (oil.drumFallY <= 0.62) {
          oil.drumFallY = 0.62;
          oil.drumTipped = true;
          oil.impactAge = 0;
          oil.rig.pourStream.visible = true;
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.38);
          this.spawnBurstParticles(oil.x, 0.45, oil.z, 18, 0x0f172a, 4.8);
          // Salpicaduras visibles volando hacia los charcos secundarios alrededor
          for (const sub of oil.secondaryPuddles) {
            this.spawnOilSplashArc(oil.x, oil.z, sub.x, sub.z);
          }
        }
        oil.rig.drumGroup.position.y = oil.drumFallY;
      } else {
        oil.impactAge += dt;

        // Inclinar el bidón en el suelo mientras derrama
        oil.rig.drumGroup.rotation.z = Math.min(
          Math.PI / 2,
          oil.rig.drumGroup.rotation.z + dt * 5.2,
        );
        oil.rig.drumGroup.position.y = 0.56;

        // Expandir el charco principal brillante
        if (!oil.mainCleanedAway) {
          const growRate = 6.2;
          oil.currentRadius = Math.min(oil.maxRadius, oil.currentRadius + growRate * dt);
          const pulse = 0.94 + Math.sin(this.elapsedTime * 4) * 0.04;
          oil.rig.puddleMesh.scale.set(
            oil.currentRadius * oil.aspect,
            oil.currentRadius / oil.aspect,
            1,
          );
          oil.rig.sheenRing.scale.set(
            oil.currentRadius * oil.aspect * pulse,
            (oil.currentRadius / oil.aspect) * pulse,
            1,
          );

          // Pintar suciedad real de aceite en el piso cuando el charco ya se extendió
          if (!oil.dirtPainted && oil.currentRadius >= oil.maxRadius * 0.82) {
            oil.dirtPainted = true;
            this.dirtSurface.addOilSpill(oil.x, oil.z, oil.maxRadius * 1.02);
          }

          if (oil.dirtPainted && this.dirtSurface.getDirtIntensityAt(oil.x, oil.z) < 0.05) {
            oil.mainCleanedAway = true;
            oil.rig.puddleMesh.visible = false;
            oil.rig.sheenRing.visible = false;
          }
        }

        // Expandir charcos secundarios salpicados alrededor del impacto
        let anySecondaryDirty = false;
        for (const sub of oil.secondaryPuddles) {
          if (sub.cleanedAway) continue;
          if (oil.impactAge < sub.delayAfterImpact) {
            anySecondaryDirty = true;
            continue;
          }

          sub.puddleMesh.visible = true;
          sub.sheenRing.visible = true;
          sub.currentRadius = Math.min(sub.maxRadius, sub.currentRadius + 5.6 * dt);
          const subPulse = 0.93 + Math.sin(this.elapsedTime * 4.4 + sub.x) * 0.045;
          sub.puddleMesh.scale.set(
            sub.currentRadius * sub.aspect,
            sub.currentRadius / sub.aspect,
            1,
          );
          sub.sheenRing.scale.set(
            sub.currentRadius * sub.aspect * subPulse,
            (sub.currentRadius / sub.aspect) * subPulse,
            1,
          );

          if (!sub.dirtPainted && sub.currentRadius >= sub.maxRadius * 0.78) {
            sub.dirtPainted = true;
            this.dirtSurface.addOilSpill(sub.x, sub.z, sub.maxRadius * 1.08);
            this.spawnBurstParticles(sub.x, 0.25, sub.z, 7, 0x0f172a, 3.2);
          }

          if (sub.dirtPainted && this.dirtSurface.getDirtIntensityAt(sub.x, sub.z) < 0.05) {
            sub.cleanedAway = true;
            sub.puddleMesh.visible = false;
            sub.sheenRing.visible = false;
          } else {
            anySecondaryDirty = true;
          }
        }

        // Ocultar chorro tras 3.5s y desaparecer bidón al final
        if (oil.age > 3.5) {
          oil.rig.pourStream.visible = false;
        }
        if (oil.age > 5.0) {
          const drumFade = Math.max(0.01, 1 - (oil.age - 5.0) / 0.8);
          oil.rig.drumGroup.scale.setScalar(drumFade);
          if (drumFade <= 0.02) oil.rig.drumGroup.visible = false;
        }

        // Comprobar si el robot pasa por el charco principal o cualquiera de sus salpicaduras -> ¡patinazo!
        if (this.oilSlipRemaining <= 0 && this.oilSlipCooldown <= 0) {
          const stillDirtyHere =
            this.dirtSurface.getDirtIntensityAt(this.robotX, this.robotZ) > 0.08;
          if (stillDirtyHere) {
            let overOil =
              !oil.mainCleanedAway &&
              Math.hypot(this.robotX - oil.x, this.robotZ - oil.z) < oil.currentRadius * 0.92;
            if (!overOil) {
              for (const sub of oil.secondaryPuddles) {
                if (
                  !sub.cleanedAway &&
                  sub.currentRadius > 0.45 &&
                  Math.hypot(this.robotX - sub.x, this.robotZ - sub.z) < sub.currentRadius * 0.96
                ) {
                  overOil = true;
                  break;
                }
              }
            }
            if (overOil) {
              this.oilSlipRemaining = 1.3;
              this.oilSlipCooldown = 2.8;
              const slipSpeed = Math.max(8.5, this.currentSpeed * 1.35);
              const randomDeflect = (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.5);
              const slipYaw = this.robotYaw + randomDeflect;
              this.oilSlipVelX = -Math.sin(slipYaw) * slipSpeed;
              this.oilSlipVelZ = -Math.cos(slipYaw) * slipSpeed;
              this.sound.playOilSkid();
              this.spawnBurstParticles(this.robotX, 0.25, this.robotZ, 12, 0x38bdf8, 4.0);
            }
          }
        }

        // Si el jugador ya limpió todos los charcos de este derrame, acelerar el desvanecimiento
        if (oil.dirtPainted && oil.mainCleanedAway && !anySecondaryDirty && oil.age < oil.duration - 1.2) {
          oil.age = oil.duration - 1.2;
        }
      }

      // Desvanecimiento suave al concluir duración
      const remaining = oil.duration - oil.age;
      if (remaining < 1.2) {
        const alpha = Math.max(0, remaining / 1.2);
        oil.rig.puddleMat.opacity = 0.86 * alpha;
        oil.rig.sheenMat.opacity = 0.45 * alpha;
      }

      if (remaining <= 0) {
        this.scene.remove(oil.rig.root);
        oil.rig.dispose();
        this.activeOilSpills.splice(i, 1);
      }
    }
  }

  // ============================================================================
  // 5. MASCOTA TRAVIESA (`MISCHIEVOUS_PET`)
  // ============================================================================

  private spawnMischievousPet(): 'dog' | 'cat' {
    while (this.activePets.length >= MAX_ACTIVE_PETS) {
      const oldest = this.activePets.shift()!;
      this.scene.remove(oldest.rig.root);
      oldest.rig.dispose();
    }
    const variant = this.nextPetVariant;
    this.nextPetVariant = variant === 'dog' ? 'cat' : 'dog';

    const rig = createMischievousPetRig(variant);
    const fromLeft = Math.random() > 0.5;
    const startX = fromLeft ? -HALF_W + 1.6 : HALF_W - 1.6;
    const startZ = Math.random() > 0.5 ? -5.0 : 5.0;

    // Ruta loca en zig-zag cruzando la plaza central y pasillos antes de escapar por el borde opuesto
    const mid1X = fromLeft ? -8.0 : 8.0;
    const mid2X = fromLeft ? 8.0 : -8.0;
    const exitX = fromLeft ? HALF_W - 1.2 : -HALF_W + 1.2;
    const waypoints: Array<{ x: number; z: number }> = [
      { x: mid1X, z: startZ },
      { x: 0, z: -startZ * 0.9 },
      { x: mid2X, z: startZ * 0.85 },
      { x: 0, z: 0 },
      { x: mid2X, z: -startZ },
      { x: exitX, z: -startZ },
    ];

    rig.root.position.set(startX, 0, startZ);
    this.scene.add(rig.root);

    this.activePets.push({
      rig,
      x: startX,
      z: startZ,
      yaw: fromLeft ? -Math.PI / 2 : Math.PI / 2,
      speed: variant === 'cat' ? 14.5 : 13.2,
      waypoints,
      waypointIdx: 0,
      pawTimer: 0.05,
      pawSide: 1,
      knockTimer: 0.45,
      leanAngle: 0,
    });

    this.spawnBurstParticles(startX, 0.5, startZ, 10, 0x78350f, 3.8);
    return variant;
  }

  private updateMischievousPets(dt: number): void {
    for (let i = this.activePets.length - 1; i >= 0; i--) {
      const pet = this.activePets[i]!;
      const goal = pet.waypoints[pet.waypointIdx];
      if (!goal) {
        this.spawnBurstParticles(pet.x, 0.4, pet.z, 10, 0xfbbf24, 3.4);
        this.scene.remove(pet.rig.root);
        pet.rig.dispose();
        this.activePets.splice(i, 1);
        continue;
      }

      const wp = this.computeAisleWaypoint(pet.x, pet.z, goal.x, goal.z);
      const dx = wp.x - pet.x;
      const dz = wp.z - pet.z;
      const len = Math.hypot(dx, dz);

      let turnDiff = 0;
      if (len > 0.1) {
        const desiredYaw = Math.atan2(-dx / len, -dz / len);
        turnDiff = normalizeAngle(desiredYaw - pet.yaw);
        pet.yaw = normalizeAngle(pet.yaw + turnDiff * Math.min(1, dt * 8.5));

        const resolved = this.resolveCollisions(
          pet.x - Math.sin(pet.yaw) * pet.speed * dt,
          pet.z - Math.cos(pet.yaw) * pet.speed * dt,
          0.55,
        );
        pet.x = resolved.x;
        pet.z = resolved.z;
      }

      if (Math.hypot(goal.x - pet.x, goal.z - pet.z) < 1.65) {
        pet.waypointIdx += 1;
      }

      // Animación de galope, derrape lateral y meneo de cola
      const stride = this.elapsedTime * 19;
      pet.rig.root.position.set(pet.x, Math.abs(Math.sin(stride)) * 0.24, pet.z);
      pet.rig.root.rotation.y = pet.yaw;

      const targetLean = THREE.MathUtils.clamp(-turnDiff * 0.7, -0.45, 0.45);
      pet.leanAngle += (targetLean - pet.leanAngle) * Math.min(1, dt * 10);
      pet.rig.bodyPivot.rotation.z = pet.leanAngle;
      pet.rig.tailPivot.rotation.y = Math.sin(stride * 1.4) * 0.7;

      pet.rig.legs.forEach((leg, idx) => {
        const phase = idx < 2 ? stride : stride + Math.PI;
        leg.rotation.x = Math.sin(phase) * 0.82;
      });

      // Huellas de barro constantes en todo el recorrido
      pet.pawTimer -= dt;
      if (pet.pawTimer <= 0) {
        pet.pawTimer = 0.095;
        pet.pawSide = pet.pawSide === 1 ? -1 : 1;
        const sideX = Math.cos(pet.yaw) * 0.26 * pet.pawSide;
        const sideZ = -Math.sin(pet.yaw) * 0.26 * pet.pawSide;
        this.dirtSurface.addPawPrint(pet.x + sideX, pet.z + sideZ, pet.yaw, 0.65);

        // Chispas de barro cuando derrapa fuerte
        if (Math.abs(turnDiff) > 0.45) {
          this.spawnBurstParticles(pet.x, 0.16, pet.z, 4, 0x78350f, 3.2);
        }
      }

      // Tumbar objetos/cajas volando a su paso
      pet.knockTimer -= dt;
      if (pet.knockTimer <= 0) {
        pet.knockTimer = 0.55;
        const prop = createFallingTrashMesh();
        prop.position.set(pet.x, 0.45, pet.z);
        this.scene.add(prop);
        const sideSign = Math.random() > 0.5 ? 1 : -1;
        this.pushFallingTrash({
          mesh: prop,
          vx: Math.cos(pet.yaw) * sideSign * (3.8 + Math.random() * 2.5),
          vy: 3.4 + Math.random() * 2.4,
          vz: -Math.sin(pet.yaw) * sideSign * (3.8 + Math.random() * 2.5),
          rotVx: (Math.random() - 0.5) * 14,
          rotVz: (Math.random() - 0.5) * 14,
          bounced: false,
          lifeSec: 2.1,
          splatRadius: 1.05,
          splatStyle: 'mud',
        });
      }
    }
  }

  // ============================================================================
  // 6. TORBELLINO DE BASURA (`DUST_TORNADO`)
  // ============================================================================

  private spawnDustTornado(durationSec: number): void {
    while (this.activeTornadoes.length >= MAX_ACTIVE_TORNADOES) {
      const oldest = this.activeTornadoes.shift()!;
      this.scene.remove(oldest.rig.root);
      oldest.rig.dispose();
    }
    const rig = createDustTornadoRig();
    const startPt = {
      x: THREE.MathUtils.clamp(this.robotX + (Math.random() > 0.5 ? 5 : -5), -14, 14),
      z: THREE.MathUtils.clamp(this.robotZ + (Math.random() > 0.5 ? -4 : 4), -16, 14),
    };
    rig.root.position.set(startPt.x, 0, startPt.z);
    rig.root.scale.setScalar(0.1);
    this.scene.add(rig.root);

    this.activeTornadoes.push({
      rig,
      x: startPt.x,
      z: startPt.z,
      age: 0,
      duration: durationSec,
      centerOffsetX: (Math.random() - 0.5) * 6,
      centerOffsetZ: (Math.random() - 0.5) * 6,
      phase: Math.random() * Math.PI * 2,
      scatterTimer: 0.15,
    });
  }

  private updateDustTornadoes(dt: number): void {
    const styles: DirtStyle[] = ['mud', 'crumbs', 'cola', 'paint_dark', 'orange'];

    for (let i = this.activeTornadoes.length - 1; i >= 0; i--) {
      const tor = this.activeTornadoes[i]!;
      tor.age += dt;
      const remaining = tor.duration - tor.age;

      if (remaining <= 0) {
        this.spawnBurstParticles(tor.x, 1.2, tor.z, 18, 0x94a3b8, 5.2);
        this.scene.remove(tor.rig.root);
        tor.rig.dispose();
        this.activeTornadoes.splice(i, 1);
        continue;
      }

      // Escala de aparición y disipación suave
      let scale = 1;
      if (tor.age < 0.45) scale = Math.max(0.1, tor.age / 0.45);
      else if (remaining < 0.7) scale = Math.max(0.05, remaining / 0.7);
      tor.rig.root.scale.setScalar(scale);

      // Movimiento amplio en curva de Lissajous recorriendo la plaza y los pasillos
      const t = tor.age * 0.85 + tor.phase;
      const targetX = THREE.MathUtils.clamp(Math.sin(t) * 14.5 + tor.centerOffsetX, -17, 17);
      const targetZ = THREE.MathUtils.clamp(Math.cos(t * 0.72) * 14.0 + tor.centerOffsetZ, -19, 17);
      tor.x += (targetX - tor.x) * Math.min(1, dt * 2.2);
      tor.z += (targetZ - tor.z) * Math.min(1, dt * 2.2);
      tor.rig.root.position.set(tor.x, 0, tor.z);

      // Rotación y balanceo en S de las capas del embudo grisáceo
      tor.rig.funnelLayers.forEach((layer, idx) => {
        layer.rotation.y += dt * (8.5 + idx * 1.6);
        const sway = idx * 0.085;
        layer.position.x = Math.sin(this.elapsedTime * 7.5 + idx * 0.8) * sway;
        layer.position.z = Math.cos(this.elapsedTime * 6.8 + idx * 0.8) * sway;
      });

      // Basura orbitando alrededor del torbellino
      for (const d of tor.rig.debrisOrbiters) {
        d.angle += dt * d.speed;
        const bob = Math.sin(this.elapsedTime * 5 + d.angle) * 0.25;
        d.mesh.position.set(
          Math.cos(d.angle) * d.radius,
          d.height + bob,
          Math.sin(d.angle) * d.radius,
        );
        d.mesh.rotation.x += dt * 7;
        d.mesh.rotation.y += dt * 9;
      }

      // Esparcir manchas de basura en múltiples puntos aleatorios simultáneamente
      tor.scatterTimer -= dt;
      if (tor.scatterTimer <= 0) {
        tor.scatterTimer = 0.32;
        for (let s = 0; s < 2; s++) {
          const ang = Math.random() * Math.PI * 2;
          const dist = 1.2 + Math.random() * 5.8;
          const sx = this.clampWorldX(tor.x + Math.cos(ang) * dist);
          const sz = this.clampWorldZ(tor.z + Math.sin(ang) * dist);
          const style = styles[Math.floor(Math.random() * styles.length)]!;
          this.dirtSurface.addTrailDirt(sx, sz, 0.95 + Math.random() * 0.55, style, 0.94);
          this.spawnSparkleParticle(sx, 0.3, sz, 0x94a3b8);
        }

        // Ocasionalmente lanzar una pieza física de basura desde el vórtice
        if (Math.random() < 0.55) {
          const debris = createFallingTrashMesh();
          debris.position.set(tor.x, 1.8 + Math.random() * 1.5, tor.z);
          this.scene.add(debris);
          const ang = Math.random() * Math.PI * 2;
          this.pushFallingTrash({
            mesh: debris,
            vx: Math.cos(ang) * (4.2 + Math.random() * 3.0),
            vy: 2.2 + Math.random() * 2.0,
            vz: Math.sin(ang) * (4.2 + Math.random() * 3.0),
            rotVx: (Math.random() - 0.5) * 14,
            rotVz: (Math.random() - 0.5) * 14,
            bounced: false,
            lifeSec: 1.7,
            splatRadius: 0.9,
            splatStyle: 'crumbs',
          });
        }
      }

      // Empujar ligeramente al robot si está dentro del radio del viento
      const dx = this.robotX - tor.x;
      const dz = this.robotZ - tor.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 7.2 && dist > 0.05) {
        const strength = (1 - dist / 7.2) * 5.6;
        // Combinación de empuje radial y remolino tangencial
        const pushX = ((dx / dist) * 0.72 + (-dz / dist) * 0.68) * strength * dt;
        const pushZ = ((dz / dist) * 0.72 + (dx / dist) * 0.68) * strength * dt;
        const resolved = this.resolveCollisions(
          this.robotX + pushX,
          this.robotZ + pushZ,
          0.82 * this.currentScale,
        );
        this.robotX = resolved.x;
        this.robotZ = resolved.z;
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.14 * (1 - dist / 7.2));
      }
    }
  }

  private clearActiveSabotageEntities(): void {
    for (const m of this.activeMice) {
      this.scene.remove(m.rig.root);
      m.rig.dispose();
    }
    this.activeMice.length = 0;

    for (const t of this.activeTrucks) {
      this.scene.remove(t.rig.root);
      t.rig.dispose();
    }
    this.activeTrucks.length = 0;

    for (const b of this.activeMudBuckets) {
      this.scene.remove(b.rig.root);
      b.rig.dispose();
    }
    this.activeMudBuckets.length = 0;

    for (const o of this.activeOilSpills) {
      this.scene.remove(o.rig.root);
      o.rig.dispose();
    }
    this.activeOilSpills.length = 0;

    for (const p of this.activePets) {
      this.scene.remove(p.rig.root);
      p.rig.dispose();
    }
    this.activePets.length = 0;

    for (const tor of this.activeTornadoes) {
      this.scene.remove(tor.rig.root);
      tor.rig.dispose();
    }
    this.activeTornadoes.length = 0;

    this.recentTruckDropPoints.length = 0;
    this.recentOilSpillPoints.length = 0;
    this.lastTruckSide = null;
  }

  // ============================================================================
  // ESCUADRÓN DE MINI-ROBOTS 3D (`ROBOT_SQUAD`)
  // ============================================================================

  private spawnMiniRobotSquad(count: number, durationSec: number, viewer: ViewerContext): void {
    const label = viewer.username || viewer.displayName || 'TikTokFan';
    for (let i = 0; i < count; i++) {
      const angle = (i * Math.PI * 2) / count + Math.random() * 0.5;
      const startPos = this.resolveCollisions(
        this.robotX + Math.cos(angle) * 1.55,
        this.robotZ + Math.sin(angle) * 1.55,
        0.48,
      );
      const rig = createMiniRobotRig(label, viewer.avatarUrl);
      rig.root.position.set(startPos.x, 0, startPos.z);
      this.scene.add(rig.root);

      const initialGoal = this.dirtSurface.getRandomWalkablePoint();
      this.miniRobots.push({
        rig,
        x: startPos.x,
        z: startPos.z,
        yaw: angle,
        targetX: initialGoal.x,
        targetZ: initialGoal.z,
        retargetTimer: 0.2,
        remainingSec: durationSec,
      });

      this.spawnBurstParticles(startPos.x, 0.35, startPos.z, 10, 0x22d3ee, 3.2);
    }
  }

  private updateMiniRobots(dt: number): void {
    for (let i = this.miniRobots.length - 1; i >= 0; i--) {
      const bot = this.miniRobots[i]!;
      bot.remainingSec -= dt;
      if (bot.remainingSec <= 0) {
        this.spawnBurstParticles(bot.x, 0.35, bot.z, 10, 0x39ff14, 3.0);
        this.scene.remove(bot.rig.root);
        bot.rig.dispose();
        this.miniRobots.splice(i, 1);
        continue;
      }

      bot.retargetTimer -= dt;
      const dist = Math.hypot(bot.targetX - bot.x, bot.targetZ - bot.z);
      if (bot.retargetTimer <= 0 || dist < 0.75) {
        const dirty = this.dirtSurface.findNearestDirtyPoint(bot.x, bot.z);
        if (dirty) {
          bot.targetX = dirty.x;
          bot.targetZ = dirty.z;
        } else {
          const rnd = this.dirtSurface.getRandomWalkablePoint();
          bot.targetX = rnd.x;
          bot.targetZ = rnd.z;
        }
        bot.retargetTimer = 1.0 + Math.random() * 0.5;
      }

      const wp = this.computeAisleWaypoint(bot.x, bot.z, bot.targetX, bot.targetZ);
      const dx = wp.x - bot.x;
      const dz = wp.z - bot.z;
      const len = Math.hypot(dx, dz);
      if (len > 0.05) {
        const desiredYaw = Math.atan2(-dx / len, -dz / len);
        bot.yaw = normalizeAngle(
          bot.yaw + normalizeAngle(desiredYaw - bot.yaw) * Math.min(1, dt * 8),
        );
        const speed = 6.6;
        const resolved = this.resolveCollisions(
          bot.x - Math.sin(bot.yaw) * speed * dt,
          bot.z - Math.cos(bot.yaw) * speed * dt,
          0.46,
        );
        bot.x = resolved.x;
        bot.z = resolved.z;
      }

      bot.rig.root.position.set(bot.x, 0, bot.z);
      bot.rig.root.rotation.y = bot.yaw;
      bot.rig.leftBrush.rotation.y += dt * 16;
      bot.rig.rightBrush.rotation.y -= dt * 16;
      bot.rig.lidarSpinner.rotation.y += dt * 8;
      bot.rig.badgeSprite.position.y = 1.38 + Math.sin(this.elapsedTime * 4.2 + i) * 0.08;

      const cleanedGrid = this.cleanWithDynamicScore(bot.x, bot.z, 1.0, false);
      if (cleanedGrid > 0.8 && Math.random() < 0.3) {
        this.spawnSparkleParticle(bot.x, 0.14, bot.z, 0x39ff14);
      }
    }
  }

  // ============================================================================
  // LLUVIA DE BASURA / PRODUCTOS DESDE LAS ESTANTERÍAS (`TRASH_RAIN`)
  // ============================================================================

  private spawnFallingShelfTrash(): void {
    const dropPoints = this.supermarket.shelfDropPoints;
    if (dropPoints.length === 0) return;

    const nearby = dropPoints.filter(
      (pt) => Math.hypot(pt.x - this.robotX, pt.z - this.robotZ) < 18,
    );
    const pool = nearby.length > 0 ? nearby : dropPoints;
    const origin = pool[Math.floor(Math.random() * pool.length)]!;

    const mesh = createFallingTrashMesh();
    mesh.position.set(origin.x, origin.y + Math.random() * 0.4, origin.z);
    this.scene.add(mesh);

    const aisleX = this.findNearestAisleX(origin.x);
    const pushDirX = Math.sign(aisleX - origin.x) || (Math.random() > 0.5 ? 1 : -1);

    this.pushFallingTrash({
      mesh,
      vx: pushDirX * (1.2 + Math.random() * 1.4),
      vy: 1.0 + Math.random() * 1.2,
      vz: (Math.random() - 0.5) * 1.4,
      rotVx: (Math.random() - 0.5) * 10,
      rotVz: (Math.random() - 0.5) * 10,
      bounced: false,
      lifeSec: 1.9,
    });
  }

  private disposeFallingTrashItem(item: FallingTrashItem): void {
    this.scene.remove(item.mesh);
    item.mesh.geometry.dispose();
    if (Array.isArray(item.mesh.material)) {
      item.mesh.material.forEach((m) => m.dispose());
    } else {
      item.mesh.material.dispose();
    }
  }

  /**
   * Inserta un proyectil 3D de basura respetando el límite máximo simultáneo (`MAX_FALLING_TRASH`)
   * y reciclando las mallas más antiguas para preservar 60 FPS fluidos bajo spam.
   */
  private pushFallingTrash(item: FallingTrashItem): void {
    while (this.fallingTrash.length >= MAX_FALLING_TRASH) {
      const bouncedIdx = this.fallingTrash.findIndex((t) => t.bounced);
      const removeIdx = bouncedIdx >= 0 ? bouncedIdx : 0;
      const [recycled] = this.fallingTrash.splice(removeIdx, 1);
      if (recycled) {
        this.disposeFallingTrashItem(recycled);
      }
    }
    this.fallingTrash.push(item);
  }

  private updateFallingTrash(dt: number): void {
    const spillStyles: DirtStyle[] = ['mud', 'lime', 'orange', 'berry', 'cola'];

    for (let i = this.fallingTrash.length - 1; i >= 0; i--) {
      const item = this.fallingTrash[i]!;
      item.vy -= FALLING_TRASH_GRAVITY * dt;
      item.mesh.position.x = this.clampWorldX(item.mesh.position.x + item.vx * dt, 0.4);
      item.mesh.position.y += item.vy * dt;
      item.mesh.position.z = this.clampWorldZ(item.mesh.position.z + item.vz * dt, 0.4);
      item.mesh.rotation.x += item.rotVx * dt;
      item.mesh.rotation.z += item.rotVz * dt;

      if (item.mesh.position.y <= 0.18) {
        item.mesh.position.y = 0.18;
        if (!item.bounced) {
          item.bounced = true;
          item.vy = 2.6;
          item.vx *= 0.45;
          item.vz *= 0.45;
          const style =
            item.splatStyle ?? spillStyles[Math.floor(Math.random() * spillStyles.length)]!;
          const radius = item.splatRadius ?? 0.95;
          this.dirtSurface.addMudSplat(item.mesh.position.x, item.mesh.position.z, radius, style);
          this.spawnBurstParticles(
            item.mesh.position.x,
            0.22,
            item.mesh.position.z,
            7,
            0x78350f,
            2.8,
          );
          this.sound.playMudSplat();
        } else {
          item.vy = 0;
          item.vx *= 0.8;
          item.vz *= 0.8;
        }
      }

      item.lifeSec -= dt;
      if (item.lifeSec < 0.35) {
        item.mesh.scale.setScalar(Math.max(0.01, item.lifeSec / 0.35));
      }
      if (item.lifeSec <= 0) {
        this.disposeFallingTrashItem(item);
        this.fallingTrash.splice(i, 1);
      }
    }
  }

  private clearFallingTrash(): void {
    for (const item of this.fallingTrash) {
      this.disposeFallingTrashItem(item);
    }
    this.fallingTrash.length = 0;
  }

  // ============================================================================
  // EFECTOS DE PARTÍCULAS 3D, ESPUMA Y CONFETI DE VICTORIA
  // ============================================================================

  private spawnFoamExplosion(cx: number, cz: number): void {
    const ringGeo = new THREE.RingGeometry(0.5, 1.2, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(cx, 0.08, cz);
    this.scene.add(ring);
    this.foamWaves.push({ mesh: ring, age: 0, duration: 0.78, maxRadius: 9.8 });

    for (let i = 0; i < 48; i++) {
      const ox = (Math.random() - 0.5) * 6.0;
      const oz = (Math.random() - 0.5) * 14.0;
      const color = i % 3 === 0 ? 0x67e8f9 : 0xffffff;
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 });
      const mesh = new THREE.Mesh(this.particleSphereGeo, mat);
      mesh.position.set(cx + ox, 0.25 + Math.random() * 0.4, cz + oz);
      this.scene.add(mesh);

      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 2.4,
        vy: 1.8 + Math.random() * 3.6,
        vz: (Math.random() - 0.5) * 2.4,
        gravity: 3.2,
        life: 0.65 + Math.random() * 0.5,
        maxLife: 1.1,
        startScale: 1.5 + Math.random() * 1.4,
        endScale: 0.1,
      });
    }
  }

  private updateFoamWaves(dt: number): void {
    for (let i = this.foamWaves.length - 1; i >= 0; i--) {
      const wave = this.foamWaves[i]!;
      wave.age += dt;
      const t = Math.min(1, wave.age / wave.duration);
      const scale = 1 + t * wave.maxRadius;
      wave.mesh.scale.set(scale * 0.68, scale, 1);
      (wave.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      if (wave.age >= wave.duration) {
        this.scene.remove(wave.mesh);
        wave.mesh.geometry.dispose();
        (wave.mesh.material as THREE.Material).dispose();
        this.foamWaves.splice(i, 1);
      }
    }
  }

  private spawnSparkleParticle(x: number, y: number, z: number, colorHex: number): void {
    if (this.particles.length > 220) return;
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 });
    const mesh = new THREE.Mesh(this.particleSphereGeo, mat);
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 1.4 + Math.random() * 1.8,
      vz: (Math.random() - 0.5) * 1.4,
      gravity: 2.5,
      life: 0.42 + Math.random() * 0.25,
      maxLife: 0.65,
      startScale: 0.75,
      endScale: 0.05,
    });
  }

  private spawnBurstParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed: number,
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 260) break;
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 });
      const mesh = new THREE.Mesh(this.particleSphereGeo, mat);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);

      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.7);
      this.particles.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 1.8 + Math.random() * speed * 0.7,
        vz: Math.sin(ang) * spd,
        gravity: 9.5,
        life: 0.5 + Math.random() * 0.35,
        maxLife: 0.85,
        startScale: 0.9 + Math.random() * 0.5,
        endScale: 0.05,
      });
    }
  }

  private spawnVictoryConfetti(): void {
    const colors = [0x39ff14, 0x22d3ee, 0xfacc15, 0xf43f5e, 0xe879f9, 0x3b82f6];
    for (let i = 0; i < 75; i++) {
      const color = colors[i % colors.length]!;
      const mat = new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.particleBoxGeo, mat);
      mesh.position.set(
        this.robotX + (Math.random() - 0.5) * 5.5,
        1.4 + Math.random() * 2.8,
        this.robotZ + (Math.random() - 0.5) * 5.5,
      );
      this.scene.add(mesh);

      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 5.8,
        vy: 3.6 + Math.random() * 4.4,
        vz: (Math.random() - 0.5) * 5.8,
        gravity: 5.5,
        life: 1.6 + Math.random() * 0.7,
        maxLife: 2.3,
        startScale: 1.25,
        endScale: 0.4,
      });
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }

      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 5;
      p.mesh.rotation.y += dt * 4;

      const t = 1 - p.life / p.maxLife;
      const s = p.startScale + (p.endScale - p.startScale) * t;
      p.mesh.scale.setScalar(Math.max(0.02, s));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t * 0.9);
    }
  }

  // ============================================================================
  // CÁMARA EN TERCERA PERSONA ADAPTADA AL ESCENARIO AMPLIADO (16:9 <-> 9:16)
  // ============================================================================

  private getCameraProfile(aspect: number): {
    fov: number;
    turboFovDelta: number;
    camY: number;
    turboCamYDelta: number;
    camZOffset: number;
    camZMin: number;
    camZMax: number;
    camXFollow: number;
    camXClamp: number;
    lookXFollow: number;
    lookXClamp: number;
    lookY: number;
    lookZOffset: number;
  } {
    if (aspect >= 1) {
      // Modo Horizontal / Panorámico (16:9): cámara elevada y amplia sobre el mega-escenario
      const wideT = THREE.MathUtils.clamp((aspect - 1.0) / 0.85, 0, 1.25);
      const wideCapped = Math.min(1, wideT);
      return {
        fov: 56 - wideCapped * 3.0,
        turboFovDelta: 4.5,
        camY: 10.6 + Math.min(1.1, wideT) * 1.4,
        turboCamYDelta: 0.7,
        camZOffset: 10.8 + Math.min(1.1, wideT) * 1.6,
        camZMin: -11.5,
        camZMax: 35.5,
        camXFollow: 0.84 - wideCapped * 0.16,
        camXClamp: 14.5 - wideCapped * 2.0,
        lookXFollow: 0.9 - wideCapped * 0.12,
        lookXClamp: 15.6 - wideCapped * 1.5,
        lookY: 0.85,
        lookZOffset: -3.0 - wideCapped * 0.5,
      };
    }

    // Modo Vertical (9:16): mayor altura + FOV ampliado para abarcar pasillos y eventos entrantes
    const portraitT = THREE.MathUtils.clamp((1.0 - aspect) / (1.0 - 9 / 16), 0, 1.3);
    const portraitCapped = Math.min(1, portraitT);
    return {
      fov: 56 + portraitT * 8.0,
      turboFovDelta: 4.0,
      camY: 11.2 + portraitT * 2.1,
      turboCamYDelta: 0.65,
      camZOffset: 11.2 + portraitT * 2.2,
      camZMin: -11.5,
      camZMax: 37.5,
      camXFollow: 0.86 + portraitCapped * 0.08,
      camXClamp: 15.5 + portraitCapped * 1.4,
      lookXFollow: 0.92 + portraitCapped * 0.05,
      lookXClamp: 16.5 + portraitCapped * 1.2,
      lookY: 0.82 - portraitCapped * 0.15,
      lookZOffset: -2.8 + portraitCapped * 0.65,
    };
  }

  private updateFollowCamera(dt: number): void {
    const profile = this.getCameraProfile(this.viewportAspect);
    const isTurbo = this.turboRemaining > 0;
    const hasMajorSpectacle =
      this.activeTrucks.length > 0 ||
      this.activeTornadoes.length > 0 ||
      this.activePets.length > 0;

    // Alejamiento cinematográfico suave cuando ocurre un gran evento 3D
    const targetEventZoom = hasMajorSpectacle ? 1 : 0;
    this.eventZoomFactor += (targetEventZoom - this.eventZoomFactor) * Math.min(1, dt * 2.4);

    // Si el camión o torbellino está activo, sesgar sutilmente el encuadre hacia la acción sin perder al robot
    let focusX = this.robotX;
    let focusZ = this.robotZ;
    if (this.activeTrucks.length > 0) {
      const tr = this.activeTrucks[this.activeTrucks.length - 1]!;
      focusX = THREE.MathUtils.lerp(this.robotX, tr.x, 0.25);
      focusZ = THREE.MathUtils.lerp(this.robotZ, tr.z, 0.22);
    } else if (this.activeTornadoes.length > 0) {
      const tor = this.activeTornadoes[this.activeTornadoes.length - 1]!;
      focusX = THREE.MathUtils.lerp(this.robotX, tor.x, 0.2);
      focusZ = THREE.MathUtils.lerp(this.robotZ, tor.z, 0.18);
    }

    const desiredCamX = THREE.MathUtils.clamp(
      focusX * profile.camXFollow,
      -profile.camXClamp,
      profile.camXClamp,
    );
    const desiredCamZ = THREE.MathUtils.clamp(
      focusZ + profile.camZOffset + this.eventZoomFactor * 2.6,
      profile.camZMin,
      profile.camZMax + 3.0,
    );
    const desiredCamY =
      profile.camY + (isTurbo ? profile.turboCamYDelta : 0) + this.eventZoomFactor * 2.4;

    this.cameraTargetPos.set(desiredCamX, desiredCamY, desiredCamZ);
    this.camera.position.lerp(this.cameraTargetPos, Math.min(1, dt * 4.2));

    const targetFov =
      profile.fov + (isTurbo ? profile.turboFovDelta : 0) + this.eventZoomFactor * 3.0;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 5.5);
      this.camera.updateProjectionMatrix();
    }

    if (this.shakeIntensity > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.7;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.4);
    }

    const lookAheadX = THREE.MathUtils.clamp(
      focusX * profile.lookXFollow,
      -profile.lookXClamp,
      profile.lookXClamp,
    );
    const lookAheadZ = focusZ + profile.lookZOffset;
    this.cameraLookDesired.set(lookAheadX, profile.lookY, lookAheadZ);
    this.cameraLookTarget.lerp(this.cameraLookDesired, Math.min(1, dt * 6.0));
    this.camera.lookAt(this.cameraLookTarget);
  }

  // ============================================================================
  // POSICIONES ALEATORIAS TRANSITABLES (CON DISTANCIA MÍNIMA Y ZONA MÁS LIMPIA)
  // ============================================================================

  private recordRecentPoint(
    history: Array<{ x: number; z: number }>,
    pt: { x: number; z: number },
    maxItems: number,
  ): void {
    history.push({ x: pt.x, z: pt.z });
    while (history.length > maxItems) {
      history.shift();
    }
  }

  private getClearanceAt(x: number, z: number): number {
    let minClear = Math.min(
      x - (-HALF_W + 0.55),
      HALF_W - 0.55 - x,
      z - (-HALF_D + 0.55),
      HALF_D - 0.55 - z,
    );
    for (const obs of this.supermarket.obstacles) {
      const clampedX = THREE.MathUtils.clamp(x, obs.minX, obs.maxX);
      const clampedZ = THREE.MathUtils.clamp(z, obs.minZ, obs.maxZ);
      const dist = Math.hypot(x - clampedX, z - clampedZ);
      if (dist < minClear) {
        minClear = dist;
      }
    }
    return Math.max(0, minClear);
  }

  private isPlayablePoint(
    x: number,
    z: number,
    obstacleMargin: number,
    edgeMarginX: number,
    edgeMarginZNorth: number,
    edgeMarginZSouth: number,
  ): boolean {
    if (
      x < -HALF_W + edgeMarginX ||
      x > HALF_W - edgeMarginX ||
      z < -HALF_D + edgeMarginZNorth ||
      z > HALF_D - edgeMarginZSouth
    ) {
      return false;
    }
    if (!this.dirtSurface.isWalkableWorld(x, z)) {
      return false;
    }
    for (const obs of this.supermarket.obstacles) {
      if (this.pointInObstacle(x, z, obs, obstacleMargin)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Elige coordenadas `(x, z)` aleatorias válidas dentro de todo el área transitable del mapa
   * ampliado (`42 × 50`), respetando márgenes seguros de paredes/muebles, distancia mínima
   * respecto a eventos previos y priorizando zonas más limpias cuando hay múltiples eventos seguidos.
   */
  private pickRandomPlayablePoint(options: PlayablePointOptions = {}): { x: number; z: number } {
    const obstacleMargin = options.obstacleMargin ?? 1.25;
    const edgeMarginX = options.edgeMarginX ?? 2.6;
    const edgeMarginZNorth = options.edgeMarginZNorth ?? 3.2;
    const edgeMarginZSouth = options.edgeMarginZSouth ?? 4.6;
    const avoidPoints = options.avoidPoints ?? [];
    const minDistance = options.minDistance ?? 0;
    const preferCleanest = options.preferCleanest ?? true;
    const targetCandidates = options.candidates ?? 24;

    const minX = -HALF_W + edgeMarginX;
    const maxX = HALF_W - edgeMarginX;
    const minZ = -HALF_D + edgeMarginZNorth;
    const maxZ = HALF_D - edgeMarginZSouth;

    const validCandidates: Array<{ x: number; z: number; minAvoidDist: number }> = [];
    const maxAttempts = targetCandidates * 6;

    for (let attempt = 0; attempt < maxAttempts && validCandidates.length < targetCandidates; attempt++) {
      const x = minX + Math.random() * (maxX - minX);
      const z = minZ + Math.random() * (maxZ - minZ);
      if (!this.isPlayablePoint(x, z, obstacleMargin, edgeMarginX, edgeMarginZNorth, edgeMarginZSouth)) {
        continue;
      }

      let minAvoidDist = Infinity;
      for (const ap of avoidPoints) {
        const d = Math.hypot(x - ap.x, z - ap.z);
        if (d < minAvoidDist) minAvoidDist = d;
      }
      validCandidates.push({ x, z, minAvoidDist });
    }

    if (validCandidates.length === 0) {
      return this.dirtSurface.getRandomWalkablePoint();
    }

    const farEnough =
      minDistance > 0
        ? validCandidates.filter((c) => c.minAvoidDist >= minDistance)
        : validCandidates;

    if (farEnough.length > 0) {
      if (!preferCleanest) {
        const pick = farEnough[Math.floor(Math.random() * farEnough.length)]!;
        return { x: pick.x, z: pick.z };
      }

      let best = farEnough[0]!;
      let bestScore = Infinity;
      for (const c of farEnough) {
        const localDirt = this.dirtSurface.getAverageDirtInRadius(c.x, c.z, 2.6);
        const score = localDirt + Math.random() * 0.28;
        if (score < bestScore) {
          bestScore = score;
          best = c;
        }
      }
      return { x: best.x, z: best.z };
    }

    // Si hay muchos eventos activos y ninguno supera `minDistance`, elegir el más separado y limpio
    let best = validCandidates[0]!;
    let bestValue = -Infinity;
    for (const c of validCandidates) {
      const localDirt = preferCleanest ? this.dirtSurface.getAverageDirtInRadius(c.x, c.z, 2.6) : 0;
      const distTerm = Number.isFinite(c.minAvoidDist) ? c.minAvoidDist : 20;
      const value = distTerm * 0.75 - localDirt * 4.5 + Math.random() * 1.4;
      if (value > bestValue) {
        bestValue = value;
        best = c;
      }
    }
    return { x: best.x, z: best.z };
  }

  /**
   * Busca un punto transitable aleatorio dentro de un anillo radial alrededor de `(centerX, centerZ)`
   * para dispersar proyectiles del camión o charcos secundarios de aceite por zonas variadas.
   */
  private pickPlayablePointInRing(
    centerX: number,
    centerZ: number,
    minRadius: number,
    maxRadius: number,
    obstacleMargin = 0.85,
    avoidPoints: ReadonlyArray<{ x: number; z: number }> = [],
    minAvoidDist = 2.4,
  ): { x: number; z: number } | null {
    const edgeMarginX = 2.2;
    const edgeMarginZNorth = 2.6;
    const edgeMarginZSouth = 4.2;

    for (let attempt = 0; attempt < 30; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = minRadius + Math.random() * Math.max(0.1, maxRadius - minRadius);
      const x = centerX + Math.cos(ang) * rad;
      const z = centerZ + Math.sin(ang) * rad;

      if (!this.isPlayablePoint(x, z, obstacleMargin, edgeMarginX, edgeMarginZNorth, edgeMarginZSouth)) {
        continue;
      }

      let tooClose = false;
      for (const ap of avoidPoints) {
        if (Math.hypot(x - ap.x, z - ap.z) < minAvoidDist) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        return { x, z };
      }
    }
    return null;
  }

  // ============================================================================
  // COLISIONES CON GÓNDOLAS, MOBILIARIO Y NAVEGACIÓN POR PASILLOS
  // ============================================================================

  private clampWorldX(x: number, radius = 0.85): number {
    return THREE.MathUtils.clamp(x, -HALF_W + radius + 0.15, HALF_W - radius - 0.15);
  }

  private clampWorldZ(z: number, radius = 0.85): number {
    return THREE.MathUtils.clamp(z, -HALF_D + radius + 0.15, HALF_D - radius - 0.15);
  }

  private resolveCollisions(x: number, z: number, radius: number): { x: number; z: number } {
    let rx = this.clampWorldX(x, radius);
    let rz = this.clampWorldZ(z, radius);

    for (const obs of this.supermarket.obstacles) {
      const closestX = THREE.MathUtils.clamp(rx, obs.minX, obs.maxX);
      const closestZ = THREE.MathUtils.clamp(rz, obs.minZ, obs.maxZ);
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          const pushLeft = Math.abs(rx - obs.minX);
          const pushRight = Math.abs(obs.maxX - rx);
          const pushTop = Math.abs(rz - obs.minZ);
          const pushBot = Math.abs(obs.maxZ - rz);
          const minPush = Math.min(pushLeft, pushRight, pushTop, pushBot);
          if (minPush === pushLeft) rx = obs.minX - radius;
          else if (minPush === pushRight) rx = obs.maxX + radius;
          else if (minPush === pushTop) rz = obs.minZ - radius;
          else rz = obs.maxZ + radius;
        }
      }
    }

    return {
      x: this.clampWorldX(rx, radius),
      z: this.clampWorldZ(rz, radius),
    };
  }

  private findNearestAisleX(x: number): number {
    let best: number = AISLE_CENTERS_X[0];
    let bestDist = Infinity;
    for (const ax of AISLE_CENTERS_X) {
      const d = Math.abs(x - ax);
      if (d < bestDist) {
        bestDist = d;
        best = ax;
      }
    }
    return best;
  }

  private findNearestCorridorZ(z: number): number {
    let best: number = CORRIDOR_CENTERS_Z[0];
    let bestDist = Infinity;
    for (const cz of CORRIDOR_CENTERS_Z) {
      const d = Math.abs(z - cz);
      if (d < bestDist) {
        bestDist = d;
        best = cz;
      }
    }
    return best;
  }

  private isLineBlockedByGondola(x1: number, z1: number, x2: number, z2: number): boolean {
    const pad = 0.65;
    const steps = 12;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const px = x1 + (x2 - x1) * t;
      const pz = z1 + (z2 - z1) * t;
      for (const obs of this.supermarket.obstacles) {
        if (this.pointInObstacle(px, pz, obs, pad)) {
          return true;
        }
      }
    }
    return false;
  }

  private pointInObstacle(x: number, z: number, obs: AisleObstacle, pad: number): boolean {
    return (
      x >= obs.minX - pad &&
      x <= obs.maxX + pad &&
      z >= obs.minZ - pad &&
      z <= obs.maxZ + pad
    );
  }

  private computeAisleWaypoint(
    fromX: number,
    fromZ: number,
    goalX: number,
    goalZ: number,
  ): { x: number; z: number } {
    if (!this.isLineBlockedByGondola(fromX, fromZ, goalX, goalZ)) {
      return { x: goalX, z: goalZ };
    }

    const myAisleX = this.findNearestAisleX(fromX);
    const corridorZ = this.findNearestCorridorZ((fromZ + goalZ) * 0.5);

    if (Math.abs(fromZ - corridorZ) > 1.35) {
      return { x: myAisleX, z: corridorZ };
    }
    const goalAisleX = this.findNearestAisleX(goalX);
    return { x: goalAisleX, z: corridorZ };
  }

  // ============================================================================
  // CONTROL MANUAL (TECLADO + RATÓN / TÁCTIL)
  // ============================================================================

  private handleKeyDown(ev: KeyboardEvent): void {
    const target = ev.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

    const code = ev.code;
    if (
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      this.sound.unlock();
      this.pressedKeys.add(code);
    }
  }

  private handleKeyUp(ev: KeyboardEvent): void {
    this.pressedKeys.delete(ev.code);
  }

  private handlePointerDown(ev: PointerEvent): void {
    this.sound.unlock();
    this.pointerActive = true;
    this.updatePointerWorldTarget(ev);
  }

  private handlePointerMove(ev: PointerEvent): void {
    if (!this.pointerActive) return;
    this.updatePointerWorldTarget(ev);
  }

  private updatePointerWorldTarget(ev: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.floorPlane, hit)) {
      this.pointerWorldTarget = hit;
    }
  }

  private readManualInputVector(): { x: number; z: number } | null {
    let mx = 0;
    let mz = 0;
    if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) mz -= 1;
    if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) mz += 1;
    if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft')) mx -= 1;
    if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) mx += 1;

    if (mx !== 0 || mz !== 0) {
      const len = Math.hypot(mx, mz);
      return { x: mx / len, z: mz / len };
    }

    if (this.pointerActive && this.pointerWorldTarget) {
      const dx = this.pointerWorldTarget.x - this.robotX;
      const dz = this.pointerWorldTarget.z - this.robotZ;
      const len = Math.hypot(dx, dz);
      if (len > 0.35) {
        return { x: dx / len, z: dz / len };
      }
    }

    return null;
  }

  // ============================================================================
  // VICTORIA Y SNAPSHOT DEL HUD (100% EN ESPAÑOL)
  // ============================================================================

  private handleAllDirtCleaned(): void {
    this.dirtRemaining = 0;
    this.dirtSurface.clearAllImmediately();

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
    this.trashRainRemaining = 0;
    this.oilSlipRemaining = 0;
    this.clearFallingTrash();
    this.clearActiveSabotageEntities();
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
    this.dirtRemaining = 0;
    this.dirtSurface.clearAllImmediately();
    this.trashRainRemaining = 0;
    this.oilSlipRemaining = 0;
    this.clearFallingTrash();
    this.clearActiveSabotageEntities();

    const completedLevel = this.level;
    this.wins += 1;
    const reachedTargetWins = this.wins >= this.targetWins && this.wins % this.targetWins === 0;

    let nextLevel = completedLevel + 1;
    if (!this.infiniteLevels && nextLevel > this.maxLevels) {
      nextLevel = 1;
    }
    this.level = nextLevel;

    this.sound.playVictoryFanfare(reachedTargetWins);
    this.spawnVictoryConfetti();
    this.victoryCooldown = reachedTargetWins ? 3.2 : 2.1;

    this.onVictory({
      completedLevel,
      nextLevel,
      wins: this.wins,
      targetWins: this.targetWins,
      reachedTargetWins,
    });
    this.emitSnapshot();
  }

  private emitSnapshot(): void {
    const activeEffects: ActiveEffectBadge[] = [];
    if (this.shieldCharges > 0) {
      activeEffects.push({
        key: 'SHIELD_BUBBLE',
        label: `🛡️ Escudo Activo x${this.shieldCharges}`,
        kind: 'help',
      });
    }
    if (this.turboRemaining > 0) {
      activeEffects.push({
        key: 'TURBO_BOOST',
        label: `🔥 Turbo ${Math.ceil(this.turboRemaining)}s`,
        kind: 'help',
      });
    }
    if (this.mopRemaining > 0) {
      activeEffects.push({
        key: 'MOP_MODE',
        label: `🧽 Mopa 3D ${Math.ceil(this.mopRemaining)}s`,
        kind: 'help',
      });
    }
    if (this.miniRobots.length > 0) {
      activeEffects.push({
        key: 'ROBOT_SQUAD',
        label: `🤖 Escuadrón x${this.miniRobots.length}`,
        kind: 'help',
      });
    }
    if (this.jamRemaining > 0) {
      activeEffects.push({
        key: 'SOCK_JAM',
        label: `🧦 Atascado ${Math.ceil(this.jamRemaining)}s`,
        kind: 'sabotage',
      });
    }
    if (this.oilSlipRemaining > 0) {
      activeEffects.push({
        key: 'OIL_SLIP',
        label: `🛢️ Patinando ${Math.ceil(this.oilSlipRemaining)}s`,
        kind: 'sabotage',
      });
    } else if (this.activeOilSpills.length > 0) {
      activeEffects.push({
        key: 'OIL_SPILL',
        label:
          this.activeOilSpills.length > 1
            ? `🛢️ Derrames x${this.activeOilSpills.length}`
            : '🛢️ Derrame Activo',
        kind: 'sabotage',
      });
    }
    if (this.activeMice.length > 0) {
      activeEffects.push({
        key: 'MOUSE_INVASION',
        label: `🐭 Ratones x${this.activeMice.length}`,
        kind: 'sabotage',
      });
    }
    if (this.activeTrucks.length > 0) {
      activeEffects.push({
        key: 'GARBAGE_TRUCK',
        label:
          this.activeTrucks.length > 1
            ? `🚛 Camiones x${this.activeTrucks.length}`
            : '🚛 Camión de Basura',
        kind: 'sabotage',
      });
    }
    if (this.activeMudBuckets.length > 0) {
      activeEffects.push({
        key: 'MUD_BUCKETS',
        label: `🪣 Botes x${this.activeMudBuckets.length}`,
        kind: 'sabotage',
      });
    }
    if (this.activePets.length > 0) {
      activeEffects.push({
        key: 'MISCHIEVOUS_PET',
        label: '🐾 Mascota Traviesa',
        kind: 'sabotage',
      });
    }
    if (this.activeTornadoes.length > 0) {
      const maxRem = Math.max(...this.activeTornadoes.map((t) => Math.max(0, t.duration - t.age)));
      activeEffects.push({
        key: 'DUST_TORNADO',
        label: `🌪️ Torbellino ${Math.ceil(maxRem)}s`,
        kind: 'sabotage',
      });
    }
    if (this.trashRainRemaining > 0) {
      activeEffects.push({
        key: 'TRASH_RAIN',
        label: `🗑️ Lluvia Basura ${Math.ceil(this.trashRainRemaining)}s`,
        kind: 'sabotage',
      });
    }
    if (this.shrinkRemaining > 0) {
      activeEffects.push({
        key: 'SHRINK_ROBOT',
        label: `🔽 Mini 50% ${Math.ceil(this.shrinkRemaining)}s`,
        kind: 'sabotage',
      });
    }
    if (this.confuseRemaining > 0) {
      activeEffects.push({
        key: 'CONFUSE_PATH',
        label: `💫 Confundido ${Math.ceil(this.confuseRemaining)}s`,
        kind: 'sabotage',
      });
    }

    const hasRemainingDirt =
      this.dirtRemaining > 0 && this.dirtSurface.getDirtyCellCount() > 0;
    const dirtLeft = hasRemainingDirt ? Math.max(1, Math.round(this.dirtRemaining)) : 0;
    const dirtPercent =
      this.dirtInitial > 0
        ? Math.min(100, Math.max(0, (dirtLeft / this.dirtInitial) * 100))
        : 0;

    this.onSnapshot({
      level: this.level,
      maxLevels: this.maxLevels,
      infiniteLevels: this.infiniteLevels,
      wins: this.wins,
      targetWins: this.targetWins,
      dirtLeft,
      dirtInitial: this.dirtInitial,
      dirtPercent,
      autoMode: this.autoMode,
      winTimerEnabled: this.winTimerEnabled,
      winTimerDurationSec: this.winTimerDurationSec,
      isCountdownActive: this.isCountdownActive,
      winTimerRemainingSec: this.isCountdownActive ? this.winTimerRemainingSec : 0,
      activeEffects,
    });
  }

  public dispose(): void {
    this.stop();
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);

    this.clearFallingTrash();
    this.clearActiveSabotageEntities();

    for (const bot of this.miniRobots) {
      this.scene.remove(bot.rig.root);
      bot.rig.dispose();
    }
    this.miniRobots.length = 0;

    this.dirtSurface.dispose();
    this.supermarket.dispose();
    this.particleSphereGeo.dispose();
    this.particleBoxGeo.dispose();
    this.renderer.dispose();
  }
}
