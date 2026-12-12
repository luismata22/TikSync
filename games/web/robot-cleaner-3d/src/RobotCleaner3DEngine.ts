import * as THREE from 'three';
import type { ActionParams } from '@tiksync/web-sdk';
import { DirtSurface3D } from './DirtSurface3D';
import {
  createFallingTrashMesh,
  createHeroRobotRig,
  createMiniRobotRig,
  type HeroRobotRig,
  type MiniRobotRig,
} from './RobotModels';
import type { SoundEngine } from './SoundEngine';
import {
  AISLE_CENTERS_X,
  buildSupermarketScene,
  CORRIDOR_CENTERS_Z,
  HALF_D,
  HALF_W,
  type SupermarketBuildResult,
} from './SupermarketScene';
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

const SABOTAGE_ACTIONS = new Set([
  'MUD_SPLASH',
  'SOCK_JAM',
  'TRASH_RAIN',
  'SHRINK_ROBOT',
  'CONFUSE_PATH',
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
 * - Supermercado procedural lleno de góndolas, productos, ventanales y cajas registradoras
 * - Limpieza dinámica sobre textura 3D sincronizada con el contador `DIRT LEFT`
 * - IA inteligente por pasillos + Control Manual (WASD/Flechas/Ratón/Táctil)
 * - 10 acciones interactivas de TikTok Live con mini-robots 3D y efectos visuales/sonoros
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

  // Geometrías/materiales reutilizables para pool ligero de partículas
  private readonly particleSphereGeo = new THREE.SphereGeometry(0.11, 7, 7);
  private readonly particleBoxGeo = new THREE.BoxGeometry(0.16, 0.16, 0.04);

  private readonly particles: Particle3D[] = [];
  private readonly miniRobots: ActiveMiniRobot[] = [];
  private readonly fallingTrash: FallingTrashItem[] = [];
  private readonly foamWaves: FoamShockwave[] = [];

  // Estado de partida / niveles / Wins
  private level: number;
  private maxLevels: number;
  private infiniteLevels: boolean;
  private wins: number;
  private targetWins: number;
  private autoMode: boolean;

  // Estado físico y navegación del robot principal
  private robotX = 0;
  private robotZ = 2.0;
  private robotYaw = 0; // 0 = mirando hacia -Z (hacia el fondo del supermercado)
  private currentSpeed = 0;
  private currentScale = 1;

  // Navegación inteligente en Modo Automático
  private aiGoalX = 0;
  private aiGoalZ = -4;
  private aiRetargetTimer = 0;
  private stuckCheckTimer = 0;
  private lastStuckX = 0;
  private lastStuckZ = 2;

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

  // Cámara, temblor y bucle 60 FPS
  private readonly cameraTargetPos = new THREE.Vector3();
  private readonly cameraLookTarget = new THREE.Vector3();
  private readonly cameraLookDesired = new THREE.Vector3();
  private viewportAspect = 16 / 9;
  private shakeIntensity = 0;
  private elapsedTime = 0;
  private cleanPopCooldown = 0;
  private sparkleSpawnAcc = 0;
  private snapshotTimer = 0;
  private victoryCooldown = 0;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private running = false;

  // Listeners vinculados para limpieza segura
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
    this.wins = Math.max(0, options.wins);
    this.targetWins = Math.max(1, options.targetWins);
    this.autoMode = options.autoMode;

    // 1. Renderer WebGL optimizado para 60 FPS a pantalla completa dinámica (landscape y portrait)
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

    // 2. Escena y Cámara 3D arcade adaptable (panorámica en horizontal / centrada en vertical)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f172a);
    this.scene.fog = new THREE.Fog(0xdbeafe, 28, 64);

    const initialRect = this.canvas.getBoundingClientRect();
    const initialW = Math.max(1, initialRect.width || window.innerWidth || 1280);
    const initialH = Math.max(1, initialRect.height || window.innerHeight || 720);
    this.viewportAspect = initialW / initialH;
    const initialProfile = this.getCameraProfile(this.viewportAspect);

    this.camera = new THREE.PerspectiveCamera(initialProfile.fov, this.viewportAspect, 0.2, 120);
    this.camera.position.set(0, initialProfile.camY, 7.2 + initialProfile.camZOffset);
    this.cameraLookTarget.set(0, initialProfile.lookY, 7.2 + initialProfile.lookZOffset);

    // 3. Iluminación luminosa vibrante tipo supermercado arcade
    const hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0x94a3b8, 1.05);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
    sunLight.position.set(8, 18, 9);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 42;
    sunLight.shadow.camera.left = -16;
    sunLight.shadow.camera.right = 16;
    sunLight.shadow.camera.top = 18;
    sunLight.shadow.camera.bottom = -18;
    sunLight.shadow.bias = -0.0005;
    this.scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0x7dd3fc, 0.45);
    fillLight.position.set(-10, 10, -14);
    this.scene.add(fillLight);

    // 4. Construir supermercado, suciedad dinámica y robot principal 3D
    this.supermarket = buildSupermarketScene();
    this.scene.add(this.supermarket.group);

    this.dirtSurface = new DirtSurface3D(this.supermarket.obstacles);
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
  // EJECUCIÓN DE LAS 10 ACCIONES INTERACTIVAS DE TIKTOK LIVE
  // ============================================================================

  public executeAction(
    rawActionKey: string,
    params: ActionParams,
    viewer: ViewerContext,
  ): ActionExecutionOutcome {
    const key = rawActionKey.trim().toUpperCase();
    const isSabotage = SABOTAGE_ACTIONS.has(key);

    // 1. Si es sabotaje y el robot tiene escudo activo -> bloquearlo!
    if (isSabotage && this.shieldCharges > 0) {
      this.shieldCharges = Math.max(0, this.shieldCharges - 1);
      this.sound.playShieldDeflect();
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
      this.spawnBurstParticles(this.robotX, 0.7, this.robotZ, 18, 0x38bdf8, 4.5);
      this.emitSnapshot();
      return {
        executed: true,
        blockedByShield: true,
        centerAlert: {
          title: '🛡️ ¡SABOTAJE BLOQUEADO!',
          subtitle:
            this.shieldCharges > 0
              ? `Escudo restante: ${this.shieldCharges}`
              : '¡Última carga del escudo consumida!',
          variant: 'shield',
        },
      };
    }

    switch (key) {
      // ---------------------- 5 SABOTAJES ----------------------
      case 'MUD_SPLASH': {
        const splatCount = Math.max(2, Math.min(10, Math.round(readNumberParam(params, 'splatCount', 4))));
        const styles: Array<'mud' | 'cola' | 'orange' | 'berry'> = ['mud', 'mud', 'cola', 'orange', 'berry'];
        for (let i = 0; i < splatCount; i++) {
          const target =
            i === 0
              ? {
                  x: this.clampWorldX(this.robotX + (Math.random() - 0.5) * 4.5),
                  z: this.clampWorldZ(this.robotZ + (Math.random() - 0.5) * 4.5),
                }
              : this.dirtSurface.getRandomWalkablePoint();
          const style = styles[i % styles.length]!;
          this.dirtSurface.addMudSplat(target.x, target.z, 1.35 + Math.random() * 0.55, style);
          this.spawnBurstParticles(target.x, 0.35, target.z, 12, 0x78350f, 3.8);
        }
        this.sound.playMudSplat();
        this.sound.playGiftChime(false);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.32);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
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
        this.sound.playJamAlert();
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.48);
        this.spawnBurstParticles(this.robotX, 0.4, this.robotZ, 16, 0xef4444, 4.2);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          centerAlert: {
            title: '🧦 SOCK! BRUSH JAMMED!',
            subtitle: `¡CEPILLO ATASCADO ${Math.round(dur)}s! (Velocidad 15%)`,
            variant: 'sabotage',
          },
        };
      }

      case 'TRASH_RAIN': {
        const dur = Math.max(3, Math.min(25, readNumberParam(params, 'duration', 8)));
        this.trashRainRemaining = Math.max(this.trashRainRemaining, dur);
        this.trashSpawnCooldown = 0;
        this.sound.playGiftChime(false);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.3);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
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
        this.sound.playGiftChime(false);
        this.spawnBurstParticles(this.robotX, 0.4, this.robotZ, 14, 0xf43f5e, 3.6);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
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
        this.sound.playConfuseWarble();
        this.spawnBurstParticles(this.robotX, 0.8, this.robotZ, 16, 0xe879f9, 3.8);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          centerAlert: {
            title: '💫 ¡RUTA CONFUNDIDA!',
            subtitle: `Navegación alterada por ${Math.round(dur)}s`,
            variant: 'sabotage',
          },
        };
      }

      // ---------------------- 5 AYUDAS ----------------------
      case 'ROBOT_SQUAD': {
        const count = Math.max(1, Math.min(6, Math.round(readNumberParam(params, 'count', 3))));
        const dur = Math.max(5, Math.min(35, readNumberParam(params, 'duration', 15)));
        this.spawnMiniRobotSquad(count, dur, viewer);
        this.sound.playGiftChime(true);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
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
        this.sound.playTurboIgnite();
        this.spawnBurstParticles(this.robotX, 0.4, this.robotZ, 20, 0xf97316, 5.2);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          centerAlert: {
            title: '🔥 ¡TURBO BOOST x2!',
            subtitle: `Velocidad y limpieza potenciadas (${Math.round(dur)}s)`,
            variant: 'help',
          },
        };
      }

      case 'MOP_MODE': {
        const dur = Math.max(3, Math.min(30, readNumberParam(params, 'duration', 12)));
        this.mopRemaining = Math.max(this.mopRemaining, dur);
        this.sound.playGiftChime(true);
        this.spawnBurstParticles(this.robotX, 0.35, this.robotZ, 20, 0x22d3ee, 4.4);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          centerAlert: {
            title: '🧽 ¡MODO MOPA 3D x3!',
            subtitle: `Mopa gigante reluciente por ${Math.round(dur)}s`,
            variant: 'help',
          },
        };
      }

      case 'CLEAN_BOMB': {
        // Explosión de espuma que despeja al instante el pasillo entero (~-1,500 de suciedad)
        const aisleCenterX = this.findNearestAisleX(this.robotX);
        this.dirtSurface.cleanAisleBlast(aisleCenterX, this.robotZ, 3.4, 8.2);
        this.spawnFoamExplosion(aisleCenterX, this.robotZ);
        this.sound.playFoamExplosion();
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.42);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          centerAlert: {
            title: '🫧 ¡BOMBA DE ESPUMA!',
            subtitle: '¡Pasillo despejado al instante (-1,500)!',
            variant: 'help',
          },
        };
      }

      case 'SHIELD_BUBBLE': {
        const charges = Math.max(1, Math.min(5, Math.round(readNumberParam(params, 'charges', 2))));
        this.shieldCharges = Math.min(5, Math.max(this.shieldCharges + charges, charges));
        this.sound.playShieldActivate();
        this.spawnBurstParticles(this.robotX, 0.55, this.robotZ, 18, 0x38bdf8, 4.0);
        this.emitSnapshot();
        return {
          executed: true,
          blockedByShield: false,
          centerAlert: {
            title: `🛡️ ¡ESCUDO BURBUJA x${this.shieldCharges}!`,
            subtitle: `Bloquea los próximos ${this.shieldCharges} sabotajes`,
            variant: 'help',
          },
        };
      }

      default:
        return { executed: false, blockedByShield: false };
    }
  }

  // ============================================================================
  // CARGA DE NIVEL Y LIMPIEZA DE ENTIDADES
  // ============================================================================

  private loadLevelFloor(levelNum: number): void {
    this.dirtSurface.populateForLevel(levelNum);
    this.victoryCooldown = 0;

    // Colocar el robot en el pasillo central mirando hacia los ventanales
    this.robotX = 0;
    this.robotZ = 7.2;
    this.robotYaw = 0;
    this.currentSpeed = 0;
    this.aiRetargetTimer = 0;
    this.lastStuckX = this.robotX;
    this.lastStuckZ = this.robotZ;

    // Limpiar basura cayendo al cambiar de piso
    this.clearFallingTrash();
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

    // 2. Lluvia de basura/productos desde las estanterías (`TRASH_RAIN`)
    if (this.trashRainRemaining > 0) {
      this.trashRainRemaining = Math.max(0, this.trashRainRemaining - dt);
      this.trashSpawnCooldown -= dt;
      if (this.trashSpawnCooldown <= 0) {
        this.spawnFallingShelfTrash();
        this.trashSpawnCooldown = 0.28;
      }
    }

    // 3. Mover y limpiar con el Robot Principal
    this.updateHeroMovement(dt);
    this.updateHeroTransform(dt);

    // 4. Actualizar Mini-Robots autónomos (`ROBOT_SQUAD`)
    this.updateMiniRobots(dt);

    // 5. Actualizar física de productos cayendo, ondas de espuma y partículas 3D
    this.updateFallingTrash(dt);
    this.updateFoamWaves(dt);
    this.updateParticles(dt);

    // 6. Subir textura de suciedad si cambió este frame
    this.dirtSurface.flushTextureIfDirty();

    // 7. Actualizar sonido del motor de aspiradora
    this.sound.updateVacuumMotor(
      this.currentSpeed / 6.5,
      this.turboRemaining > 0,
      this.jamRemaining > 0,
      this.mopRemaining > 0,
    );

    // 8. Actualizar cámara 3D en tercera persona
    this.updateFollowCamera(dt);

    // 9. Comprobar victoria de nivel (`DIRT LEFT === 0`)
    if (this.victoryCooldown > 0) {
      this.victoryCooldown -= dt;
      if (this.victoryCooldown <= 0) {
        this.loadLevelFloor(this.level);
        this.emitSnapshot();
      }
    } else if (this.dirtSurface.getDirtLeft() <= 0) {
      this.triggerLevelVictory();
    }

    // 10. Publicar snapshot periódico para el HUD (~15 Hz)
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

    // Velocidad base (unidades/segundo en el supermercado 3D)
    let maxSpeed = 6.2;
    if (isTurbo) maxSpeed *= 2.0;
    if (isJammed) maxSpeed *= 0.15;

    // Radio de colisión y de limpieza
    const targetScale = isShrunk ? 0.5 : 1.0;
    this.currentScale += (targetScale - this.currentScale) * Math.min(1, dt * 9);
    const collisionRadius = 0.82 * this.currentScale;

    let cleanRadius = 1.25 * this.currentScale;
    if (isTurbo) cleanRadius *= 1.32;
    if (isMop) cleanRadius *= 2.45; // Modo Mopa 3D limpia casi el triple de ancho

    // Leer entrada manual (teclado o puntero en el piso)
    const manualVec = this.readManualInputVector();
    let desiredDirX = 0;
    let desiredDirZ = 0;
    let hasDirection = false;

    if (manualVec) {
      // Si el usuario presiona teclas o arrastra con ratón, toma el mando
      desiredDirX = isConfused ? -manualVec.x : manualVec.x;
      desiredDirZ = isConfused ? -manualVec.z : manualVec.z;
      hasDirection = true;
    } else if (this.autoMode) {
      // Navegación Autónoma Inteligente por pasillos
      this.aiRetargetTimer -= dt;
      const distToGoal = Math.hypot(this.aiGoalX - this.robotX, this.aiGoalZ - this.robotZ);

      if (this.aiRetargetTimer <= 0 || distToGoal < 0.7) {
        const nextDirty = this.dirtSurface.findNearestDirtyPoint(this.robotX, this.robotZ);
        if (nextDirty) {
          this.aiGoalX = nextDirty.x;
          this.aiGoalZ = nextDirty.z;
        } else {
          const rnd = this.dirtSurface.getRandomWalkablePoint();
          this.aiGoalX = rnd.x;
          this.aiGoalZ = rnd.z;
        }
        this.aiRetargetTimer = 0.65;
      }

      // Guardián anti-atasco (si casi no avanzó en 1.2s, elegir punto cercano despejado)
      this.stuckCheckTimer += dt;
      if (this.stuckCheckTimer >= 1.2) {
        const moved = Math.hypot(this.robotX - this.lastStuckX, this.robotZ - this.lastStuckZ);
        if (moved < 0.25 && !isJammed) {
          const fallback = this.dirtSurface.getRandomWalkablePoint();
          this.aiGoalX = fallback.x;
          this.aiGoalZ = fallback.z;
        }
        this.lastStuckX = this.robotX;
        this.lastStuckZ = this.robotZ;
        this.stuckCheckTimer = 0;
      }

      // Enrutamiento por pasillos: si una góndola bloquea el camino directo, salir al pasillo transversal más cercano
      const steerTarget = this.computeAisleWaypoint(this.robotX, this.robotZ, this.aiGoalX, this.aiGoalZ);
      let dx = steerTarget.x - this.robotX;
      let dz = steerTarget.z - this.robotZ;
      const len = Math.hypot(dx, dz);
      if (len > 0.05) {
        dx /= len;
        dz /= len;
        if (isConfused) {
          // Oscilación errática de ruta en `CONFUSE_PATH`
          const drift = Math.sin(this.elapsedTime * 6.5) * 1.35 + Math.cos(this.elapsedTime * 3.1) * 0.6;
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

    // Limpiar el piso bajo el robot
    const cleaned = this.dirtSurface.cleanAt(this.robotX, this.robotZ, cleanRadius, isMop);
    if (cleaned > 1.5) {
      if (this.cleanPopCooldown <= 0 && cleaned > 9) {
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
      // Estela de fuego/neón del Turbo incluso sobre piso limpio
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
    const hasShield = this.shieldCharges > 0;

    this.heroRig.root.position.set(this.robotX, 0, this.robotZ);
    this.heroRig.root.rotation.y = this.robotYaw;
    this.heroRig.bodyGroup.scale.setScalar(this.currentScale);

    // Vibración dramática cuando el cepillo está atascado
    if (isJammed) {
      this.heroRig.bodyGroup.position.x = Math.sin(this.elapsedTime * 55) * 0.045;
      this.heroRig.bodyGroup.rotation.z = Math.sin(this.elapsedTime * 42) * 0.08;
    } else {
      this.heroRig.bodyGroup.position.x = 0;
      this.heroRig.bodyGroup.rotation.z = 0;
    }

    // Giro de torre LiDAR y cepillos laterales
    this.heroRig.lidarSpinner.rotation.y += dt * (isTurbo ? 14 : 7);
    const brushSpin = isJammed ? Math.sin(this.elapsedTime * 22) * 0.35 : dt * (isTurbo ? 24 : 13);
    this.heroRig.leftBrush.rotation.y += brushSpin;
    this.heroRig.rightBrush.rotation.y -= brushSpin;

    // Color dinámico del anillo LED de estado
    if (isJammed) {
      const blink = Math.sin(this.elapsedTime * 18) > 0;
      this.heroRig.statusRingMat.color.setHex(blink ? 0xef4444 : 0x7f1d1d);
      this.heroRig.statusRingMat.emissive.setHex(blink ? 0xef4444 : 0x450a0a);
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

    // Pulso de flecha direccional en el piso
    const arrowPulse = 0.92 + Math.sin(this.elapsedTime * 7) * 0.1;
    this.heroRig.arrowMesh.scale.setScalar(arrowPulse * this.currentScale);

    // Visibilidad y animación de accesorios 3D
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

    this.heroRig.confuseHalo.visible = isConfused;
    if (isConfused) {
      this.heroRig.confuseHalo.rotation.y += dt * 5.2;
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
  // ESCUADRÓN DE MINI-ROBOTS 3D (`ROBOT_SQUAD`)
  // ============================================================================

  private spawnMiniRobotSquad(count: number, durationSec: number, viewer: ViewerContext): void {
    const label = viewer.username || viewer.displayName || 'TikTokFan';
    for (let i = 0; i < count; i++) {
      const angle = (i * Math.PI * 2) / count + Math.random() * 0.5;
      const startPos = this.resolveCollisions(
        this.robotX + Math.cos(angle) * 1.45,
        this.robotZ + Math.sin(angle) * 1.45,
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
      if (bot.retargetTimer <= 0 || dist < 0.7) {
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
        bot.yaw = normalizeAngle(bot.yaw + normalizeAngle(desiredYaw - bot.yaw) * Math.min(1, dt * 8));
        const speed = 5.4;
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
      // Leve flotación del badge con foto y nombre del espectador
      bot.rig.badgeSprite.position.y = 1.38 + Math.sin(this.elapsedTime * 4.2 + i) * 0.08;

      // Limpiar suciedad bajo el mini-robot
      const cleaned = this.dirtSurface.cleanAt(bot.x, bot.z, 0.85, false);
      if (cleaned > 2 && Math.random() < 0.3) {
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

    // Preferir estanterías cercanas al robot para que el espectador vea caer los productos en pantalla
    const nearby = dropPoints.filter(
      (pt) => Math.hypot(pt.x - this.robotX, pt.z - this.robotZ) < 12,
    );
    const pool = nearby.length > 0 ? nearby : dropPoints;
    const origin = pool[Math.floor(Math.random() * pool.length)]!;

    const mesh = createFallingTrashMesh();
    mesh.position.set(origin.x, origin.y + Math.random() * 0.4, origin.z);
    this.scene.add(mesh);

    // Impulso lateral suave hacia el centro del pasillo
    const aisleX = this.findNearestAisleX(origin.x);
    const pushDirX = Math.sign(aisleX - origin.x) || (Math.random() > 0.5 ? 1 : -1);

    this.fallingTrash.push({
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

  private updateFallingTrash(dt: number): void {
    const spillStyles: Array<'mud' | 'lime' | 'orange' | 'berry' | 'cola'> = [
      'mud',
      'lime',
      'orange',
      'berry',
      'cola',
    ];

    for (let i = this.fallingTrash.length - 1; i >= 0; i--) {
      const item = this.fallingTrash[i]!;
      item.vy -= 14.5 * dt;
      item.mesh.position.x += item.vx * dt;
      item.mesh.position.y += item.vy * dt;
      item.mesh.position.z += item.vz * dt;
      item.mesh.rotation.x += item.rotVx * dt;
      item.mesh.rotation.z += item.rotVz * dt;

      if (item.mesh.position.y <= 0.18) {
        item.mesh.position.y = 0.18;
        if (!item.bounced) {
          item.bounced = true;
          item.vy = 2.6;
          item.vx *= 0.45;
          item.vz *= 0.45;
          const style = spillStyles[Math.floor(Math.random() * spillStyles.length)]!;
          this.dirtSurface.addMudSplat(item.mesh.position.x, item.mesh.position.z, 0.85, style);
          this.spawnBurstParticles(item.mesh.position.x, 0.22, item.mesh.position.z, 7, 0x78350f, 2.8);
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
        this.scene.remove(item.mesh);
        item.mesh.geometry.dispose();
        if (Array.isArray(item.mesh.material)) {
          item.mesh.material.forEach((m) => m.dispose());
        } else {
          item.mesh.material.dispose();
        }
        this.fallingTrash.splice(i, 1);
      }
    }
  }

  private clearFallingTrash(): void {
    for (const item of this.fallingTrash) {
      this.scene.remove(item.mesh);
      item.mesh.geometry.dispose();
      if (Array.isArray(item.mesh.material)) {
        item.mesh.material.forEach((m) => m.dispose());
      } else {
        item.mesh.material.dispose();
      }
    }
    this.fallingTrash.length = 0;
  }

  // ============================================================================
  // EFECTOS DE PARTÍCULAS 3D, ESPUMA Y CONFETI DE VICTORIA
  // ============================================================================

  private spawnFoamExplosion(cx: number, cz: number): void {
    const ringGeo = new THREE.RingGeometry(0.4, 1.0, 32);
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
    this.foamWaves.push({ mesh: ring, age: 0, duration: 0.72, maxRadius: 7.5 });

    // Burbujas blancas y cian espumosas a lo largo del pasillo
    for (let i = 0; i < 42; i++) {
      const ox = (Math.random() - 0.5) * 4.4;
      const oz = (Math.random() - 0.5) * 11.0;
      const color = i % 3 === 0 ? 0x67e8f9 : 0xffffff;
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 });
      const mesh = new THREE.Mesh(this.particleSphereGeo, mat);
      mesh.position.set(cx + ox, 0.25 + Math.random() * 0.4, cz + oz);
      this.scene.add(mesh);

      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 2.2,
        vy: 1.8 + Math.random() * 3.4,
        vz: (Math.random() - 0.5) * 2.2,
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
      wave.mesh.scale.set(scale * 0.65, scale, 1);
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
    if (this.particles.length > 180) return;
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
      if (this.particles.length > 220) break;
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
    for (let i = 0; i < 65; i++) {
      const color = colors[i % colors.length]!;
      const mat = new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.particleBoxGeo, mat);
      mesh.position.set(
        this.robotX + (Math.random() - 0.5) * 4,
        1.2 + Math.random() * 2.5,
        this.robotZ + (Math.random() - 0.5) * 4,
      );
      this.scene.add(mesh);

      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 5.2,
        vy: 3.4 + Math.random() * 4.0,
        vz: (Math.random() - 0.5) * 5.2,
        gravity: 5.5,
        life: 1.6 + Math.random() * 0.7,
        maxLife: 2.3,
        startScale: 1.15,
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
  // CÁMARA EN TERCERA PERSONA / PERSPECTIVA INCLINADA ADAPTABLE (16:9 <-> 9:16)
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
      // Modo Horizontal / Panorámico (16:9, escritorio, OBS horizontal):
      // amplía la perspectiva de pasillos y estanterías dejando el corredor central despejado.
      const wideT = THREE.MathUtils.clamp((aspect - 1.0) / 0.85, 0, 1.25);
      const wideCapped = Math.min(1, wideT);
      return {
        fov: 55 - wideCapped * 3.0,
        turboFovDelta: 4.5,
        camY: 7.4 + Math.min(1.1, wideT) * 0.95,
        turboCamYDelta: 0.5,
        camZOffset: 7.4 + Math.min(1.1, wideT) * 1.4,
        camZMin: -3.8,
        camZMax: 20.8,
        camXFollow: 0.82 - wideCapped * 0.26,
        camXClamp: 8.2 - wideCapped * 2.4,
        lookXFollow: 0.88 - wideCapped * 0.22,
        lookXClamp: 8.8 - wideCapped * 1.8,
        lookY: 0.78,
        lookZOffset: -2.5 - wideCapped * 0.45,
      };
    }

    // Modo Vertical (9:16, celular, OBS vertical):
    // aleja y eleva gradualmente la cámara + amplía el FOV para centrar al robot
    // y mantener visibles los pasillos y estanterías laterales sin recortar bordes.
    const portraitT = THREE.MathUtils.clamp((1.0 - aspect) / (1.0 - 9 / 16), 0, 1.3);
    const portraitCapped = Math.min(1, portraitT);
    return {
      fov: 55 + portraitT * 7.0,
      turboFovDelta: 4.0,
      camY: 7.4 + portraitT * 1.25,
      turboCamYDelta: 0.45,
      camZOffset: 7.4 + portraitT * 1.6,
      camZMin: -3.8,
      camZMax: 21.2,
      camXFollow: 0.82 + portraitCapped * 0.1,
      camXClamp: 8.2 + portraitCapped * 1.0,
      lookXFollow: 0.88 + portraitCapped * 0.08,
      lookXClamp: 8.8 + portraitCapped * 0.9,
      lookY: 0.78 - portraitCapped * 0.18,
      lookZOffset: -2.5 + portraitCapped * 0.75,
    };
  }

  private updateFollowCamera(dt: number): void {
    // Vista inclinada estilo arcade adaptable a la orientación del viewport
    const profile = this.getCameraProfile(this.viewportAspect);
    const isTurbo = this.turboRemaining > 0;

    const desiredCamX = THREE.MathUtils.clamp(
      this.robotX * profile.camXFollow,
      -profile.camXClamp,
      profile.camXClamp,
    );
    const desiredCamZ = THREE.MathUtils.clamp(
      this.robotZ + profile.camZOffset,
      profile.camZMin,
      profile.camZMax,
    );
    const desiredCamY = profile.camY + (isTurbo ? profile.turboCamYDelta : 0);

    this.cameraTargetPos.set(desiredCamX, desiredCamY, desiredCamZ);
    this.camera.position.lerp(this.cameraTargetPos, Math.min(1, dt * 4.5));

    // FOV dinámico suave según orientación + impulso Turbo
    const targetFov = profile.fov + (isTurbo ? profile.turboFovDelta : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }

    // Temblor de cámara en impactos / atasco / explosión
    if (this.shakeIntensity > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.7;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.4);
    }

    const lookAheadX = THREE.MathUtils.clamp(
      this.robotX * profile.lookXFollow,
      -profile.lookXClamp,
      profile.lookXClamp,
    );
    const lookAheadZ = this.robotZ + profile.lookZOffset;
    this.cameraLookDesired.set(lookAheadX, profile.lookY, lookAheadZ);
    this.cameraLookTarget.lerp(this.cameraLookDesired, Math.min(1, dt * 6.5));
    this.camera.lookAt(this.cameraLookTarget);
  }

  // ============================================================================
  // COLISIONES CON GÓNDOLAS Y NAVEGACIÓN INTELIGENTE POR PASILLOS
  // ============================================================================

  private clampWorldX(x: number, radius = 0.85): number {
    return THREE.MathUtils.clamp(x, -HALF_W + radius + 0.1, HALF_W - radius - 0.1);
  }

  private clampWorldZ(z: number, radius = 0.85): number {
    return THREE.MathUtils.clamp(z, -HALF_D + radius + 0.1, HALF_D - radius - 0.1);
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
          // Si el centro quedó dentro del AABB, empujar hacia el borde más cercano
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
    const steps = 10;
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

  /**
   * Calcula un punto intermedio inteligente cuando el objetivo está en otro pasillo
   * detrás de una góndola, para navegar suavemente por los corredores transversales.
   */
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

    // Si aún no estamos alineados con el corredor transversal, salir primero hacia él por nuestro pasillo
    if (Math.abs(fromZ - corridorZ) > 1.25) {
      return { x: myAisleX, z: corridorZ };
    }
    // Ya en el corredor transversal, cruzar hacia el pasillo del objetivo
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
  // VICTORIA Y SNAPSHOT DEL HUD
  // ============================================================================

  private triggerLevelVictory(): void {
    this.dirtSurface.clearAllImmediately();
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
        label: `🛡️ Escudo x${this.shieldCharges}`,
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
        label: `🤖 Mini-Bots x${this.miniRobots.length}`,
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
    if (this.trashRainRemaining > 0) {
      activeEffects.push({
        key: 'TRASH_RAIN',
        label: `🗑️ Basura ${Math.ceil(this.trashRainRemaining)}s`,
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

    this.onSnapshot({
      level: this.level,
      maxLevels: this.maxLevels,
      infiniteLevels: this.infiniteLevels,
      wins: this.wins,
      targetWins: this.targetWins,
      dirtLeft: this.dirtSurface.getDirtLeft(),
      dirtInitial: this.dirtSurface.getInitialDirt(),
      dirtPercent: this.dirtSurface.getDirtPercent(),
      autoMode: this.autoMode,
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
