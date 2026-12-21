import * as THREE from 'three';
import { EffectsManager } from './EffectsManager';
import {
  LANE_POSITIONS,
  MapBuilder,
  type RunnerRig,
} from './MapBuilder';
import type { SoundEngine } from './SoundEngine';
import type {
  ActiveEffectHudItem,
  CharacterSkinId,
  LaneIndex,
  RoundVictoryPayload,
  RunnerHudSnapshot,
  StreamerPreferences,
} from './types';

export interface SubwayEngineCallbacks {
  onHudUpdate: (snapshot: RunnerHudSnapshot) => void;
  onRoundVictory: (payload: RoundVictoryPayload) => void;
  onPlayerImpact: (kind: 'shield_blocked' | 'kurama_revived' | 'stumbled' | 'tornado_pushed') => void;
  onWinInterrupted?: (username: string) => void;
}

/**
 * SubwayRunnerEngine: Motor principal 3D a 60 FPS en Three.js para Subway Runner TikTok.
 * Maneja 3 carriles, saltos, agachado/deslizamiento, colisiones con trenes/rampas/barreras,
 * los 12 efectos interactivos de TikTok Live y cámara adaptativa 9:16 + 16:9.
 */
export class SubwayRunnerEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly mapBuilder: MapBuilder;
  private readonly effects: EffectsManager;
  private readonly runner: RunnerRig;
  private readonly sound: SoundEngine;
  private readonly callbacks: SubwayEngineCallbacks;

  private prefs: StreamerPreferences;
  private rafId: number | null = null;
  private lastTimeMs = 0;
  private hudEmitAccum = 0;
  private running = true;
  private locked = false;

  // Estado del corredor
  private lane: LaneIndex = 0;
  private playerX = 0;
  private playerY = 0;
  private velocityY = 0;
  private groundY = 0;
  private isGrounded = true;
  private rollTimer = 0;
  private stumbleTimer = 0;
  private invulnerableTimer = 0;
  private runCycle = 0;

  // Progreso de carrera
  private distance = 0;
  private coins = 0;
  private wins = 0;
  private extraLives = 0;
  private shieldCharges = 0;
  private victoryCooldown = 0;

  // Temporizador de Suspenso (Win Countdown)
  private isCountdownActive = false;
  private winTimerRemainingSec = 0;
  private lastCountdownWholeSecond = -1;

  // Temporizadores de efectos activos (segundos)
  private nimbusTimer = 0;
  private nimbusMax = 8;
  private shieldTimer = 0;
  private shieldMax = 20;
  private magnetTimer = 0;
  private magnetMax = 12;
  private jetpackTimer = 0;
  private jetpackMax = 7;
  private speedBoostTimer = 0;
  private speedBoostMax = 8;
  private tornadoSlowTimer = 0;
  private tornadoSlowMax = 4.5;

  private autoPilotCooldown = 0;
  private airCoinTimer = 0;

  // Entrada táctil / swipe
  private pointerStartX: number | null = null;
  private pointerStartY: number | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    prefs: StreamerPreferences,
    sound: SoundEngine,
    callbacks: SubwayEngineCallbacks,
  ) {
    this.canvas = canvas;
    this.prefs = { ...prefs };
    this.wins = prefs.wins;
    this.sound = sound;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x38bdf8);
    this.scene.fog = new THREE.Fog(0x7dd3fc, 52, 185);

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.2, 240);

    // Iluminación diurna urbana vibrante + luz hemisférica
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x334155, 1.05);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.45);
    sun.position.set(16, 32, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 110;
    sun.shadow.camera.left = -18;
    sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 24;
    sun.shadow.camera.bottom = -18;
    this.scene.add(sun);

    this.mapBuilder = new MapBuilder(this.scene);
    this.effects = new EffectsManager(this.scene);
    this.runner = this.mapBuilder.createRunnerRig(this.prefs.characterSkin);
    this.scene.add(this.runner.root);

    this.mapBuilder.resetTrackEntities();
    this.resize();
    this.attachInputListeners();
  }

  public getMapBuilder(): MapBuilder {
    return this.mapBuilder;
  }

  public getEffectsManager(): EffectsManager {
    return this.effects;
  }

  public getCurrentLane(): LaneIndex {
    return this.lane;
  }

  public setSubscriptionLocked(locked: boolean): void {
    this.locked = locked;
    if (locked && this.isCountdownActive) {
      this.cancelWinCountdown();
      this.emitHudSnapshot();
    }
  }

  public applyPreferences(next: StreamerPreferences): void {
    const skinChanged = next.characterSkin !== this.prefs.characterSkin;
    this.prefs = { ...next };
    this.wins = next.wins;
    if (skinChanged) {
      this.runner.applySkin(next.characterSkin);
    }

    if (this.isCountdownActive) {
      if (this.winTimerRemainingSec > next.winTimerDurationSec) {
        this.winTimerRemainingSec = next.winTimerDurationSec;
        this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
      }
      if (!next.winTimerEnabled) {
        this.cancelWinCountdown();
        this.completeRoundVictory();
        return;
      }
      if (this.distance < next.targetDistance) {
        this.cancelWinCountdown();
      }
    }

    this.emitHudSnapshot();
  }

  public setSkin(skin: CharacterSkinId): void {
    this.prefs.characterSkin = skin;
    this.runner.applySkin(skin);
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.running = true;
    this.lastTimeMs = performance.now();
    const tick = (now: number): void => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimeMs) / 1000));
      this.lastTimeMs = now;
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public resize(): void {
    const width = Math.max(320, window.innerWidth);
    const height = Math.max(320, window.innerHeight);
    this.renderer.setSize(width, height, false);
    const aspect = width / height;
    this.camera.aspect = aspect;
    // Adaptación fluida: 9:16 vertical necesita mayor FOV vertical para ver los 3 carriles completos
    this.camera.fov = aspect < 0.85 ? 74 : aspect < 1.2 ? 66 : 58;
    this.camera.updateProjectionMatrix();
  }

  // --- Controles de movimiento del corredor ---

  public moveLane(delta: -1 | 1): void {
    if (this.locked) return;
    const next = Math.max(-1, Math.min(1, this.lane + delta)) as LaneIndex;
    if (next !== this.lane) {
      this.lane = next;
      this.sound.playLaneSwitch();
    }
  }

  public jump(): void {
    if (this.locked) return;
    if (this.isFlying()) return;
    if (this.isGrounded) {
      this.velocityY = 14.8;
      this.isGrounded = false;
      this.rollTimer = 0;
      this.sound.playJump();
    }
  }

  public roll(): void {
    if (this.locked) return;
    if (this.isFlying()) return;
    if (!this.isGrounded) {
      // Fast-fall rápido al presionar abajo en el aire
      this.velocityY = Math.min(this.velocityY, -24);
    }
    this.rollTimer = 0.68;
    this.sound.playRoll();
  }

  public resetRound(keepWins = true): void {
    this.cancelWinCountdown();
    this.distance = 0;
    this.lane = 0;
    this.playerX = 0;
    this.playerY = 0;
    this.velocityY = 0;
    this.groundY = 0;
    this.isGrounded = true;
    this.rollTimer = 0;
    this.stumbleTimer = 0;
    this.invulnerableTimer = 1.2;
    this.victoryCooldown = 0;
    if (!keepWins) {
      this.wins = 0;
      this.coins = 0;
    }
    this.effects.clearHazards();
    this.mapBuilder.resetTrackEntities();
    this.emitHudSnapshot();
  }

  public addBonusDistance(meters: number): void {
    if (meters <= 0) return;
    this.distance = Math.min(this.prefs.targetDistance, this.distance + meters);
    this.emitHudSnapshot();
  }

  /**
   * Notifica al motor que se ejecutó un sabotaje desde TikTok Live / Simulador.
   * Si el Temporizador de Suspenso está activo y no está bloqueado por Escudo Infinito Gojo,
   * cancela la cuenta regresiva y retrocede la distancia para exigir volver a la meta.
   */
  public notifySabotageAction(username: string): boolean {
    if (this.locked || !this.isCountdownActive) {
      return false;
    }

    if (this.shieldCharges > 0 && this.shieldTimer > 0) {
      this.shieldCharges -= 1;
      if (this.shieldCharges <= 0) {
        this.shieldTimer = 0;
      }
      this.effects.triggerCameraShake(0.55, 3.0);
      this.effects.spawnBurst(
        new THREE.Vector3(this.playerX, this.playerY + 1.2, -1),
        0x38bdf8,
        28,
        13,
        6,
        1.25,
      );
      this.sound.playShieldBlock();
      this.callbacks.onPlayerImpact('shield_blocked');
      this.emitHudSnapshot();
      return false;
    }

    this.interruptWinCountdown(username);
    return true;
  }

  private handleDistanceGoalReached(): void {
    if (this.prefs.winTimerEnabled) {
      this.startWinCountdown();
    } else {
      this.completeRoundVictory();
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
    const pullback = Math.max(250, Math.min(600, Math.round(this.prefs.targetDistance * 0.08)));
    this.distance = Math.max(0, this.prefs.targetDistance - pullback);
    this.effects.triggerCameraShake(0.75, 3.0);
    this.sound.playWinInterrupted();
    this.callbacks.onWinInterrupted?.(username);
    this.emitHudSnapshot();
  }

  private completeRoundVictory(): void {
    this.cancelWinCountdown();
    this.wins += 1;
    this.prefs.wins = this.wins;
    this.victoryCooldown = 3.5;
    this.sound.playVictory();
    this.effects.spawnBurst(new THREE.Vector3(this.playerX, this.playerY + 2, -2), 0xfacc15, 36, 14, 10, 1.3);
    this.effects.spawnBurst(new THREE.Vector3(this.playerX, this.playerY + 2, -2), 0x38bdf8, 26, 12, 10, 1.2);
    const reachedGoal = this.wins >= this.prefs.targetWins;
    this.callbacks.onRoundVictory({
      wins: this.wins,
      targetWins: this.prefs.targetWins,
      reachedGoal,
      distance: this.prefs.targetDistance,
      coins: this.coins,
    });
    this.distance = 0;
    this.invulnerableTimer = 2.4;
    this.emitHudSnapshot();
  }

  // --- Invocación de las 12 Acciones Interactivas ---

  public triggerSpawnTrainBlue(lane?: LaneIndex, speed?: number): void {
    const targetLane = lane ?? this.lane;
    this.effects.spawnLaneWarning(targetLane, 0x38bdf8, 1.8);
    this.mapBuilder.spawnExpressBlueTrain(targetLane, -135, speed ?? 26);
    this.sound.playTrainHorn();
  }

  public triggerMeteorMadara(lane?: LaneIndex, count = 1): void {
    const total = Math.max(1, Math.min(3, Math.round(count)));
    const baseLane = lane ?? this.lane;
    const allLanes: LaneIndex[] = [-1, 0, 1];

    for (let i = 0; i < total; i++) {
      const targetLane =
        i === 0 ? baseLane : (allLanes[(allLanes.indexOf(baseLane) + i) % 3] ?? 0);
      window.setTimeout(() => {
        this.effects.spawnMadaraMeteor(targetLane, () => {
          this.sound.playMeteor();
        });
      }, i * 380);
    }
  }

  public triggerDeidaraBomb(lane?: LaneIndex, fuseSeconds = 1.55): void {
    const targetLane = lane ?? this.lane;
    this.effects.spawnDeidaraBomb(targetLane, fuseSeconds);
  }

  public triggerHulkSmash(): void {
    const pair: 'left-center' | 'center-right' =
      this.lane === 1 ? 'center-right' : this.lane === -1 ? 'left-center' : Math.random() < 0.5 ? 'left-center' : 'center-right';
    this.effects.spawnHulkSmash(pair);
    window.setTimeout(() => {
      this.sound.playHulkSmash();
    }, 320);
  }

  public triggerRhinoCharge(lane?: LaneIndex, speed = 28): void {
    const targetLane = lane ?? this.lane;
    this.effects.spawnRhinoCharge(targetLane, speed);
    this.sound.playRhinoCharge();
  }

  public triggerTornadoWind(duration = 7): void {
    this.effects.spawnTornadoWind(duration);
    this.sound.playTornado();
  }

  public activateFlyingNimbus(duration = 8): void {
    this.nimbusMax = Math.max(4, duration);
    this.nimbusTimer = Math.max(this.nimbusTimer, this.nimbusMax);
    this.mapBuilder.spawnAirCoinLine(this.lane, 5.2, 16, -16);
    this.effects.spawnBurst(new THREE.Vector3(this.playerX, this.playerY + 1.2, 0), 0xfacc15, 22, 9, 6);
    this.sound.playPowerUp();
  }

  public activateInfinityShield(duration = 20, charges = 1): void {
    this.shieldMax = Math.max(6, duration);
    this.shieldTimer = Math.max(this.shieldTimer, this.shieldMax);
    this.shieldCharges = Math.min(5, this.shieldCharges + Math.max(1, Math.round(charges)));
    this.effects.spawnBurst(new THREE.Vector3(this.playerX, this.playerY + 1.2, 0), 0x38bdf8, 22, 9, 4);
    this.sound.playPowerUp();
  }

  public activateCoinMagnet(duration = 12): void {
    this.magnetMax = Math.max(5, duration);
    this.magnetTimer = Math.max(this.magnetTimer, this.magnetMax);
    this.effects.spawnBurst(new THREE.Vector3(this.playerX, this.playerY + 1.2, 0), 0xec4899, 20, 8, 6);
    this.sound.playPowerUp();
  }

  public activateJetpackRocket(duration = 7): void {
    this.jetpackMax = Math.max(4, duration);
    this.jetpackTimer = Math.max(this.jetpackTimer, this.jetpackMax);
    for (const l of [-1, 0, 1] as LaneIndex[]) {
      this.mapBuilder.spawnAirCoinLine(l, 6.2, 12, -18);
    }
    this.effects.spawnBurst(new THREE.Vector3(this.playerX, this.playerY + 1.2, 0), 0xff6b00, 24, 10, 6);
    this.sound.playPowerUp();
  }

  public activateSpeedBoost(duration = 8): void {
    this.speedBoostMax = Math.max(4, duration);
    this.speedBoostTimer = Math.max(this.speedBoostTimer, this.speedBoostMax);
    this.effects.spawnBurst(new THREE.Vector3(this.playerX, this.playerY + 1.0, 0), 0xf43f5e, 22, 11, 8);
    this.sound.playPowerUp();
  }

  public activateKuramaSaveHeal(lives = 1): void {
    this.stumbleTimer = 0;
    this.tornadoSlowTimer = 0;
    this.extraLives = Math.min(5, this.extraLives + Math.max(1, Math.round(lives)));
    this.effects.spawnBurst(new THREE.Vector3(this.playerX, this.playerY + 1.2, 0), 0xff6b00, 26, 10, 5, 1.25);
    this.sound.playKuramaHeal();
  }

  private isFlying(): boolean {
    return this.nimbusTimer > 0 || this.jetpackTimer > 0;
  }

  private getCurrentForwardSpeed(): number {
    const progressRatio = Math.min(1, this.distance / Math.max(500, this.prefs.targetDistance));
    let speed = this.prefs.initialSpeed + progressRatio * 14 * this.prefs.difficultyRamp;

    if (this.jetpackTimer > 0) speed *= 1.55;
    else if (this.nimbusTimer > 0) speed *= 1.42;
    else if (this.speedBoostTimer > 0) speed *= 1.48;

    if (this.tornadoSlowTimer > 0) speed *= 0.62;
    if (this.stumbleTimer > 0) speed *= 0.52;

    return Math.max(12, Math.min(78, speed));
  }

  private update(dt: number): void {
    // Cuando está bloqueado por suscripción, mantener un fondo animado suave sin gameplay
    if (this.locked) {
      this.mapBuilder.update(dt, 14, 0);
      this.camera.position.set(0, 5.2, 8.8);
      this.camera.lookAt(0, 1.8, -16);
      return;
    }

    // 1. Temporizadores de efectos activos
    this.nimbusTimer = Math.max(0, this.nimbusTimer - dt);
    this.jetpackTimer = Math.max(0, this.jetpackTimer - dt);
    this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    this.tornadoSlowTimer = Math.max(0, this.tornadoSlowTimer - dt);
    this.rollTimer = Math.max(0, this.rollTimer - dt);
    this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
    this.invulnerableTimer = Math.max(0, this.invulnerableTimer - dt);
    this.victoryCooldown = Math.max(0, this.victoryCooldown - dt);

    if (this.shieldTimer > 0) {
      this.shieldTimer = Math.max(0, this.shieldTimer - dt);
      if (this.shieldTimer === 0) {
        this.shieldCharges = 0;
      }
    }

    const forwardSpeed = this.getCurrentForwardSpeed();
    const difficultyFactor = Math.min(
      1.5,
      (this.distance / Math.max(1000, this.prefs.targetDistance)) * this.prefs.difficultyRamp,
    );

    // 2. Piloto automático opcional (esquiva obstáculos automáticamente para demostración/AFK)
    if (this.prefs.autoPilot) {
      this.runAutoPilot(dt);
    }

    // 3. Avanzar pista infinita y obstáculos
    this.mapBuilder.update(dt, forwardSpeed, difficultyFactor, () => {
      this.sound.playTrainHorn();
    });

    // 4. Física horizontal (cambio de carril suave) y vertical (salto, rampa, techos, vuelo)
    const targetX = LANE_POSITIONS[this.lane];
    const lerpSpeed = Math.min(1, dt * 15);
    this.playerX += (targetX - this.playerX) * lerpSpeed;

    const flying = this.isFlying();
    const targetFlyY = this.jetpackTimer > 0 ? 6.0 : 5.0;

    if (flying) {
      this.playerY += (targetFlyY - this.playerY) * Math.min(1, dt * 6.5);
      this.velocityY = 0;
      this.isGrounded = false;

      // Generar monedas aéreas periódicas mientras vuela
      this.airCoinTimer -= dt;
      if (this.airCoinTimer <= 0) {
        this.airCoinTimer = 0.7;
        this.mapBuilder.spawnAirCoinLine(this.lane, targetFlyY + 0.3, 4, -26);
      }
    } else {
      this.groundY = this.computeSupportGroundY();
      this.velocityY -= 38 * dt;
      this.playerY += this.velocityY * dt;

      if (this.playerY <= this.groundY) {
        this.playerY = this.groundY;
        this.velocityY = 0;
        this.isGrounded = true;
      } else {
        this.isGrounded = false;
      }
    }

    const playerHeight = this.rollTimer > 0 ? 1.05 : 2.1;

    // 5. Verificar colisiones con obstáculos ferroviarios
    if (!flying) {
      this.checkObstacleCollisions(playerHeight);
    }

    // 6. Actualizar efectos 3D, partículas y colisiones con invocaciones Anime/Meme
    const hazardHit = this.effects.update(
      dt,
      forwardSpeed,
      this.playerX,
      this.playerY,
      playerHeight,
      flying || this.invulnerableTimer > 0,
      () => this.sound.playExplosion(),
      () => this.sound.playHulkSmash(),
    );

    if (hazardHit) {
      if (hazardHit.type === 'tornado_push') {
        this.tornadoSlowTimer = this.tornadoSlowMax;
        if (hazardHit.pushDir) {
          this.moveLane(hazardHit.pushDir);
        }
        this.effects.triggerCameraShake(0.42, 3.2);
        this.callbacks.onPlayerImpact('tornado_pushed');
      } else {
        this.handleCrashImpact();
      }
    }

    // 7. Recolección de monedas (+ Imán de Monedas y Nube Voladora)
    this.updateCoinsCollection(dt, flying);

    // 8. Distancia recorrida y meta de victorias / Temporizador de Suspenso
    if (this.isCountdownActive) {
      if (this.distance < this.prefs.targetDistance) {
        this.cancelWinCountdown();
      } else {
        this.distance = this.prefs.targetDistance;
        this.winTimerRemainingSec = Math.max(0, this.winTimerRemainingSec - dt);
        const wholeSec = Math.ceil(this.winTimerRemainingSec);
        if (wholeSec > 0 && wholeSec !== this.lastCountdownWholeSecond) {
          this.lastCountdownWholeSecond = wholeSec;
          this.sound.playCountdownTick(wholeSec <= 5);
        }
        if (this.winTimerRemainingSec <= 0) {
          this.completeRoundVictory();
        }
      }
    } else {
      this.distance += forwardSpeed * dt * 1.45;
      if (this.distance >= this.prefs.targetDistance && this.victoryCooldown <= 0) {
        this.distance = this.prefs.targetDistance;
        this.handleDistanceGoalReached();
      }
    }

    // 9. Animar personaje y efectos adheridos
    this.animateRunner(dt, forwardSpeed, flying);

    // 10. Cámara en tercera persona adaptativa + CameraShake
    const shake = this.effects.getCameraShakeOffset(dt);
    const aspect = this.camera.aspect;
    const camZ = aspect < 0.85 ? 9.8 : 8.4;
    const camY = (aspect < 0.85 ? 5.6 : 4.85) + this.playerY * 0.68;
    const camTargetX = this.playerX * 0.56;

    this.camera.position.set(camTargetX + shake.x, camY + shake.y, camZ + shake.z);
    this.camera.lookAt(this.playerX * 0.35, 1.75 + this.playerY * 0.58, -16);

    // Emitir snapshot de HUD (~15 Hz para UI ultra fluida sin saturar DOM)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }
  }

  private computeSupportGroundY(): number {
    let supportY = 0;
    const obstacles = this.mapBuilder.getObstacles();
    for (const obs of obstacles) {
      if (Math.abs(this.playerX - LANE_POSITIONS[obs.lane]) > 1.35) continue;
      const halfL = obs.length / 2;
      if (obs.z + halfL < -0.5 || obs.z - halfL > 0.5) continue;

      if (obs.isRamp) {
        // Interpolar altura de rampa desde Z_front (+halfL -> 0) hasta Z_back (-halfL -> height)
        const t = Math.max(0, Math.min(1, (obs.z + halfL) / Math.max(0.1, obs.length)));
        const rampY = t * obs.height;
        supportY = Math.max(supportY, rampY);
      } else if (obs.walkableTop && this.playerY >= obs.height - 0.65) {
        supportY = Math.max(supportY, obs.height);
      }
    }
    return supportY;
  }

  private checkObstacleCollisions(playerHeight: number): void {
    if (this.invulnerableTimer > 0) return;

    const obstacles = this.mapBuilder.getObstacles();
    for (const obs of obstacles) {
      if (obs.isRamp || obs.hitHandled) continue;
      const obsX = LANE_POSITIONS[obs.lane];
      if (Math.abs(this.playerX - obsX) > obs.width / 2 + 0.25) continue;

      const halfL = obs.length / 2;
      if (obs.z + halfL < -0.35 || obs.z - halfL > 0.35) continue;

      // Si el jugador está corriendo encima del tren, no hay colisión
      if (obs.walkableTop && this.playerY >= obs.height - 0.65) continue;

      // Comprobar rango vertical (permite agacharse bajo barrier_high o saltar sobre barrier_low)
      const overlapsY = this.playerY < obs.height - 0.12 && this.playerY + playerHeight > obs.minY + 0.1;
      if (overlapsY) {
        obs.hitHandled = true;
        this.handleCrashImpact(obs.id);
        return;
      }
    }
  }

  private handleCrashImpact(obstacleId?: number): void {
    // 1. Escudo Infinito de Gojo absorbe el choque
    if (this.shieldCharges > 0 && this.shieldTimer > 0) {
      this.shieldCharges -= 1;
      if (this.shieldCharges <= 0) {
        this.shieldTimer = 0;
      }
      this.invulnerableTimer = 1.6;
      if (obstacleId !== undefined) {
        this.mapBuilder.removeObstacleById(obstacleId);
      }
      this.mapBuilder.clearNearbyObstacles(-26, 8);
      this.effects.triggerCameraShake(0.65, 3.2);
      this.effects.spawnBurst(new THREE.Vector3(this.playerX, this.playerY + 1.2, -1), 0x38bdf8, 30, 14, 6, 1.3);
      this.sound.playShieldBlock();
      this.callbacks.onPlayerImpact('shield_blocked');
      this.emitHudSnapshot();
      return;
    }

    // 2. Vida Extra Kurama revive instantáneamente al 100% despejando las vías
    if (this.extraLives > 0) {
      this.extraLives -= 1;
      this.invulnerableTimer = 2.4;
      this.stumbleTimer = 0;
      this.mapBuilder.clearNearbyObstacles(-38, 12);
      this.effects.clearHazards();
      this.effects.triggerCameraShake(0.8, 2.8);
      this.effects.spawnBurst(new THREE.Vector3(this.playerX, this.playerY + 1.4, -1), 0xff6b00, 34, 15, 6, 1.4);
      this.sound.playKuramaHeal();
      this.callbacks.onPlayerImpact('kurama_revived');
      this.emitHudSnapshot();
      return;
    }

    // 3. Choque normal: tropiezo + penalización de distancia + breve invulnerabilidad para mantener el ritmo del directo
    const wasCountdownActive = this.isCountdownActive;
    this.stumbleTimer = 1.6;
    this.invulnerableTimer = 1.8;
    if (obstacleId !== undefined) {
      this.mapBuilder.removeObstacleById(obstacleId);
    }
    this.effects.triggerCameraShake(0.85, 3.0);
    this.effects.spawnBurst(new THREE.Vector3(this.playerX, this.playerY + 1.2, -0.5), 0xf43f5e, 24, 11, 14, 1.1);
    if (wasCountdownActive) {
      this.interruptWinCountdown('Obstáculo');
    } else {
      this.distance = Math.max(0, this.distance - 180);
      this.sound.playCrash();
      this.callbacks.onPlayerImpact('stumbled');
      this.emitHudSnapshot();
    }
  }

  private updateCoinsCollection(dt: number, flying: boolean): void {
    const magnetActive = this.magnetTimer > 0 || this.nimbusTimer > 0;
    const coins = this.mapBuilder.getCoins();
    const targetY = this.playerY + 1.1;

    for (const coin of coins) {
      if (coin.collected) continue;

      if (magnetActive && coin.z > -34 && coin.z < 6) {
        coin.magnetized = true;
      }

      if (coin.magnetized) {
        const pull = Math.min(1, dt * 14);
        coin.x += (this.playerX - coin.x) * pull;
        coin.y += (targetY - coin.y) * pull;
        coin.z += (0 - coin.z) * pull;
        coin.mesh.position.set(coin.x, coin.y, coin.z);
      }

      const dx = Math.abs(coin.x - this.playerX);
      const dy = Math.abs(coin.y - targetY);
      const dz = Math.abs(coin.z);

      const collectRadiusX = flying ? 1.55 : 1.05;
      if (dx < collectRadiusX && dy < 1.35 && dz < 1.25) {
        coin.collected = true;
        this.coins += 1;
        this.sound.playCoin();
        this.effects.spawnBurst(new THREE.Vector3(coin.x, coin.y, coin.z), 0xfacc15, 5, 5, 8, 0.55);
      }
    }
  }

  private animateRunner(dt: number, forwardSpeed: number, flying: boolean): void {
    this.runCycle += dt * forwardSpeed * 0.45;
    this.runner.root.position.set(this.playerX, this.playerY, 0);

    // Inclinación lateral al cambiar de carril
    const tilt = (LANE_POSITIONS[this.lane] - this.playerX) * -0.18;
    this.runner.bodyGroup.rotation.z = tilt;

    // Agacharse / Deslizarse
    if (this.rollTimer > 0 && !flying) {
      this.runner.bodyGroup.scale.set(1.08, 0.54, 1.12);
      this.runner.bodyGroup.rotation.x = -0.35;
    } else if (flying) {
      this.runner.bodyGroup.scale.set(1, 1, 1);
      this.runner.bodyGroup.rotation.x = 0.25;
    } else {
      this.runner.bodyGroup.scale.set(1, 1, 1);
      this.runner.bodyGroup.rotation.x = 0.08;
    }

    // Balanceo de extremidades
    const swing = flying ? 0.15 : this.isGrounded ? Math.sin(this.runCycle) * 0.95 : 0.45;
    this.runner.leftArm.rotation.x = swing;
    this.runner.rightArm.rotation.x = -swing;
    this.runner.leftLeg.rotation.x = -swing;
    this.runner.rightLeg.rotation.x = swing;

    // Efectos visuales adheridos al personaje
    const hasNimbus = this.nimbusTimer > 0;
    const hasJetpack = this.jetpackTimer > 0;
    const hasShield = this.shieldCharges > 0 && this.shieldTimer > 0;
    const hasKurama = this.extraLives > 0;

    this.runner.nimbusGroup.visible = hasNimbus;
    this.runner.ssjAura.visible = hasNimbus || this.speedBoostTimer > 0;
    this.runner.shieldSphere.visible = hasShield;
    this.runner.jetpackGroup.visible = hasJetpack;
    this.runner.kuramaRing.visible = hasKurama;

    if (hasNimbus) {
      this.runner.nimbusGroup.position.y = Math.sin(this.runCycle * 0.6) * 0.12;
      this.effects.spawnTrailSpark(new THREE.Vector3(this.playerX, this.playerY + 0.1, 0.5), 0xfacc15, 0.95);
    }
    if (this.runner.ssjAura.visible) {
      this.runner.ssjAura.rotation.y += dt * 7;
      const mat = this.runner.ssjAura.material as THREE.MeshBasicMaterial;
      mat.color.setHex(this.speedBoostTimer > 0 ? 0xf43f5e : 0xfacc15);
    }
    if (hasShield) {
      this.runner.shieldSphere.rotation.y += dt * 2.2;
      const pulse = 1 + Math.sin(this.runCycle * 0.8) * 0.04;
      this.runner.shieldSphere.scale.setScalar(pulse);
    }
    if (hasJetpack) {
      const fScale = 0.85 + Math.random() * 0.55;
      this.runner.jetFlameLeft.scale.set(1, fScale, 1);
      this.runner.jetFlameRight.scale.set(1, fScale, 1);
      this.effects.spawnTrailSpark(new THREE.Vector3(this.playerX, this.playerY + 0.35, 0.6), 0xff6b00, 1.0);
    }
    if (this.speedBoostTimer > 0) {
      this.effects.spawnTrailSpark(new THREE.Vector3(this.playerX, this.playerY + 0.45, 0.6), 0xf43f5e, 1.05);
    }
    if (hasKurama) {
      this.runner.kuramaRing.rotation.z += dt * 4.5;
    }

    // Parpadeo visual durante breve invulnerabilidad tras impacto
    if (this.invulnerableTimer > 0 && !flying) {
      this.runner.bodyGroup.visible = Math.floor(this.invulnerableTimer * 18) % 2 === 0;
    } else {
      this.runner.bodyGroup.visible = true;
    }
  }

  private runAutoPilot(dt: number): void {
    this.autoPilotCooldown -= dt;
    if (this.autoPilotCooldown > 0 || this.isFlying()) return;

    const obstacles = this.mapBuilder.getObstacles();
    const hazards = this.effects.getHazards();
    const isLaneDangerous = (testLane: LaneIndex): { danger: boolean; canJump: boolean; canRoll: boolean } => {
      for (const obs of obstacles) {
        if (obs.isRamp || obs.lane !== testLane) continue;
        if (obs.z > -22 && obs.z < 2) {
          return {
            danger: true,
            canJump: obs.kind === 'barrier_low' || obs.kind === 'stop_block',
            canRoll: obs.kind === 'barrier_high',
          };
        }
      }
      for (const h of hazards) {
        if (h.lanes.includes(testLane) && h.z > -24 && h.z < 3) {
          return { danger: true, canJump: false, canRoll: false };
        }
      }
      return { danger: false, canJump: false, canRoll: false };
    };

    const current = isLaneDangerous(this.lane);
    if (!current.danger) return;

    if (current.canRoll) {
      this.roll();
      this.autoPilotCooldown = 0.45;
      return;
    }

    const candidateLanes: LaneIndex[] =
      this.lane === 0 ? [-1, 1] : this.lane === -1 ? [0, 1] : [0, -1];
    for (const c of candidateLanes) {
      if (!isLaneDangerous(c).danger) {
        this.lane = c;
        this.sound.playLaneSwitch();
        this.autoPilotCooldown = 0.25;
        return;
      }
    }

    if (current.canJump) {
      this.jump();
      this.autoPilotCooldown = 0.45;
    }
  }

  private emitHudSnapshot(): void {
    const activeEffects: ActiveEffectHudItem[] = [];

    if (this.nimbusTimer > 0) {
      activeEffects.push({
        id: 'FLYING_NIMBUS',
        label: 'Nube SSJ',
        emoji: '☁️',
        color: '#facc15',
        remainingSec: this.nimbusTimer,
        totalSec: this.nimbusMax,
        category: 'help',
      });
    }
    if (this.jetpackTimer > 0) {
      activeEffects.push({
        id: 'JETPACK_ROCKET',
        label: 'Jetpack',
        emoji: '🚀',
        color: '#fb923c',
        remainingSec: this.jetpackTimer,
        totalSec: this.jetpackMax,
        category: 'help',
      });
    }
    if (this.shieldCharges > 0 && this.shieldTimer > 0) {
      activeEffects.push({
        id: 'INFINITY_SHIELD',
        label: 'Infinito Gojo',
        emoji: '🛡️',
        color: '#38bdf8',
        remainingSec: this.shieldTimer,
        totalSec: this.shieldMax,
        charges: this.shieldCharges,
        category: 'help',
      });
    }
    if (this.magnetTimer > 0) {
      activeEffects.push({
        id: 'COIN_MAGNET',
        label: 'Imán x3',
        emoji: '🧲',
        color: '#ec4899',
        remainingSec: this.magnetTimer,
        totalSec: this.magnetMax,
        category: 'help',
      });
    }
    if (this.speedBoostTimer > 0) {
      activeEffects.push({
        id: 'SPEED_BOOST',
        label: 'Turbo Fuego',
        emoji: '🔥',
        color: '#f43f5e',
        remainingSec: this.speedBoostTimer,
        totalSec: this.speedBoostMax,
        category: 'help',
      });
    }
    if (this.extraLives > 0) {
      activeEffects.push({
        id: 'KURAMA_SAVE_HEAL',
        label: 'Vida Kurama',
        emoji: '🦊',
        color: '#ff6b00',
        remainingSec: 1,
        totalSec: 1,
        charges: this.extraLives,
        category: 'help',
      });
    }
    if (this.tornadoSlowTimer > 0) {
      activeEffects.push({
        id: 'TORNADO_SLOW',
        label: 'Viento Tornado',
        emoji: '🌪️',
        color: '#94a3b8',
        remainingSec: this.tornadoSlowTimer,
        totalSec: this.tornadoSlowMax,
        category: 'sabotage',
      });
    }

    const forwardSpeed = this.getCurrentForwardSpeed();
    this.callbacks.onHudUpdate({
      distance: Math.floor(this.distance),
      targetDistance: this.prefs.targetDistance,
      wins: this.wins,
      targetWins: this.prefs.targetWins,
      speedKmh: Math.round(forwardSpeed * 2.4),
      coins: this.coins,
      extraLives: this.extraLives,
      shieldCharges: this.shieldCharges,
      lane: this.lane,
      isFlying: this.isFlying(),
      isStumbled: this.stumbleTimer > 0,
      winTimerEnabled: this.prefs.winTimerEnabled,
      winTimerDurationSec: this.prefs.winTimerDurationSec,
      isCountdownActive: this.isCountdownActive,
      winTimerRemainingSec: this.isCountdownActive ? this.winTimerRemainingSec : 0,
      activeEffects,
    });
  }

  private attachInputListeners(): void {
    window.addEventListener('resize', () => this.resize());

    window.addEventListener('keydown', (ev) => {
      if (this.locked) return;
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      const key = ev.key.toLowerCase();
      if (key === 'arrowleft' || key === 'a') {
        ev.preventDefault();
        this.sound.unlock();
        this.moveLane(-1);
      } else if (key === 'arrowright' || key === 'd') {
        ev.preventDefault();
        this.sound.unlock();
        this.moveLane(1);
      } else if (key === 'arrowup' || key === 'w' || key === ' ') {
        ev.preventDefault();
        this.sound.unlock();
        this.jump();
      } else if (key === 'arrowdown' || key === 's') {
        ev.preventDefault();
        this.sound.unlock();
        this.roll();
      }
    });

    // Control táctil / swipe para móviles y mouse drag
    this.canvas.addEventListener('pointerdown', (ev) => {
      if (this.locked) return;
      this.sound.unlock();
      this.pointerStartX = ev.clientX;
      this.pointerStartY = ev.clientY;
    });

    this.canvas.addEventListener('pointerup', (ev) => {
      if (this.locked || this.pointerStartX === null || this.pointerStartY === null) return;
      const dx = ev.clientX - this.pointerStartX;
      const dy = ev.clientY - this.pointerStartY;
      this.pointerStartX = null;
      this.pointerStartY = null;

      if (Math.hypot(dx, dy) < 28) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        this.moveLane(dx > 0 ? 1 : -1);
      } else if (dy < 0) {
        this.jump();
      } else {
        this.roll();
      }
    });
  }
}
