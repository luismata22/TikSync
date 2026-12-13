import * as THREE from 'three';
import type { CharacterSkinId, LaneIndex } from './types';

export const LANE_WIDTH = 2.85;
export const LANE_POSITIONS: Readonly<Record<LaneIndex, number>> = {
  [-1]: -LANE_WIDTH,
  0: 0,
  1: LANE_WIDTH,
};

export const SEGMENT_LENGTH = 26;
export const SEGMENT_COUNT = 10;

export type ObstacleKind =
  | 'train_static'
  | 'train_moving'
  | 'barrier_low'
  | 'barrier_high'
  | 'stop_block'
  | 'ramp';

export interface TrackObstacle {
  id: number;
  kind: ObstacleKind;
  lane: LaneIndex;
  /** Coordenada Z actual (el jugador está en Z = 0, el horizonte en Z negativo). */
  z: number;
  /** Ancho X del hitbox */
  width: number;
  /** Altura máxima del hitbox */
  height: number;
  /** Altura mínima del hitbox (para barreras altas donde se puede pasar agachado) */
  minY: number;
  /** Largo total en eje Z */
  length: number;
  /** Velocidad adicional hacia el jugador (ej. trenes móviles) */
  extraSpeed: number;
  /** Si el jugador puede correr encima (techos de tren) */
  walkableTop: boolean;
  /** Si es una rampa que eleva al jugador */
  isRamp: boolean;
  /** Evita doble colisión con el mismo obstáculo */
  hitHandled: boolean;
  /** Evita duplicar sonido de bocina */
  hornPlayed: boolean;
  mesh: THREE.Group;
}

export interface TrackCoin {
  id: number;
  lane: LaneIndex;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  magnetized: boolean;
  mesh: THREE.Mesh;
}

export interface RunnerRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  torso: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  nimbusGroup: THREE.Group;
  ssjAura: THREE.Mesh;
  shieldSphere: THREE.Mesh;
  jetpackGroup: THREE.Group;
  jetFlameLeft: THREE.Mesh;
  jetFlameRight: THREE.Mesh;
  kuramaRing: THREE.Mesh;
  skinAccessories: THREE.Group;
  applySkin: (skin: CharacterSkinId) => void;
}

function createBallastTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, 0, 256, 256);

    // Grava y piedras procedurales
    for (let i = 0; i < 1800; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const r = 1 + Math.random() * 2.5;
      const shade = 65 + Math.floor(Math.random() * 65);
      ctx.fillStyle = `rgb(${shade}, ${shade + 5}, ${shade + 12})`;
      ctx.fillRect(x, y, r, r);
    }

    // Líneas oscuras de suciedad ferroviaria bajo cada carril
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(24, 0, 44, 256);
    ctx.fillRect(106, 0, 44, 256);
    ctx.fillRect(188, 0, 44, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  return tex;
}

function createHazardStripeTexture(colorA: string, colorB: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = colorA;
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = colorB;
    for (let x = -64; x < 192; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 16, 0);
      ctx.lineTo(x - 16, 64);
      ctx.lineTo(x - 32, 64);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 0, 256, 128);
    // Bloques de concreto
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
    ctx.lineWidth = 2;
    for (let y = 0; y <= 128; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    for (let x = 0; x <= 256; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 128);
      ctx.stroke();
    }
    // Franja urbana de graffiti / metro
    const grad = ctx.createLinearGradient(0, 44, 256, 86);
    grad.addColorStop(0, '#0ea5e9');
    grad.addColorStop(0.5, '#f43f5e');
    grad.addColorStop(1, '#f59e0b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 56, 256, 16);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(0, 96, 256, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * MapBuilder: Construye el mundo ferroviario infinito en 3D (3 vías, durmientes, rieles,
 * postes eléctricos, muros de concreto con vegetación, trenes azules, vallas, rampas y monedas).
 */
export class MapBuilder {
  public readonly worldGroup = new THREE.Group();
  public readonly obstaclesGroup = new THREE.Group();
  public readonly coinsGroup = new THREE.Group();

  private readonly trackSegments: THREE.Group[] = [];
  private readonly obstacles: TrackObstacle[] = [];
  private readonly coins: TrackCoin[] = [];

  private nextObstacleId = 1;
  private nextCoinId = 1;
  private distanceUntilNextWave = 22;
  private waveCounter = 0;

  // Materiales y geometrías compartidas para 60 FPS fluidos
  private readonly ballastMat: THREE.MeshStandardMaterial;
  private readonly railMat: THREE.MeshStandardMaterial;
  private readonly sleeperMat: THREE.MeshStandardMaterial;
  private readonly concreteWallMat: THREE.MeshStandardMaterial;
  private readonly curbMat: THREE.MeshStandardMaterial;
  private readonly steelPoleMat: THREE.MeshStandardMaterial;
  private readonly wireMat: THREE.MeshBasicMaterial;
  private readonly foliageMatA: THREE.MeshStandardMaterial;
  private readonly foliageMatB: THREE.MeshStandardMaterial;
  private readonly trunkMat: THREE.MeshStandardMaterial;

  private readonly trainBlueBodyMat: THREE.MeshStandardMaterial;
  private readonly trainExpressBodyMat: THREE.MeshStandardMaterial;
  private readonly trainStripeMat: THREE.MeshStandardMaterial;
  private readonly trainRoofMat: THREE.MeshStandardMaterial;
  private readonly trainWindowMat: THREE.MeshStandardMaterial;
  private readonly trainHeadlightMat: THREE.MeshBasicMaterial;
  private readonly trainTaillightMat: THREE.MeshBasicMaterial;
  private readonly trainDarkMat: THREE.MeshStandardMaterial;

  private readonly barrierRedWhiteMat: THREE.MeshStandardMaterial;
  private readonly barrierYellowBlackMat: THREE.MeshStandardMaterial;
  private readonly rampDeckMat: THREE.MeshStandardMaterial;
  private readonly coinMat: THREE.MeshStandardMaterial;
  private readonly coinGeo: THREE.CylinderGeometry;

  constructor(scene: THREE.Scene) {
    this.worldGroup.name = 'SubwayWorld';
    this.obstaclesGroup.name = 'SubwayObstacles';
    this.coinsGroup.name = 'SubwayCoins';

    scene.add(this.worldGroup);
    scene.add(this.obstaclesGroup);
    scene.add(this.coinsGroup);

    const ballastTex = createBallastTexture();
    const wallTex = createWallTexture();
    const redWhiteTex = createHazardStripeTexture('#ef4444', '#f8fafc');
    const yellowBlackTex = createHazardStripeTexture('#facc15', '#0f172a');

    this.ballastMat = new THREE.MeshStandardMaterial({
      map: ballastTex,
      roughness: 0.92,
      metalness: 0.05,
    });
    this.railMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.28,
      metalness: 0.85,
    });
    this.sleeperMat = new THREE.MeshStandardMaterial({
      color: 0x5c3d2e,
      roughness: 0.88,
      metalness: 0.05,
    });
    this.concreteWallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.82,
      metalness: 0.08,
    });
    this.curbMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.78,
      metalness: 0.1,
    });
    this.steelPoleMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.72,
    });
    this.wireMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    this.foliageMatA = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.85 });
    this.foliageMatB = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.82 });
    this.trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });

    this.trainBlueBodyMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      roughness: 0.32,
      metalness: 0.38,
    });
    this.trainExpressBodyMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.22,
      metalness: 0.5,
      emissive: 0x0369a1,
      emissiveIntensity: 0.3,
    });
    this.trainStripeMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.35,
      metalness: 0.2,
    });
    this.trainRoofMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.5,
      metalness: 0.3,
    });
    this.trainWindowMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.12,
      metalness: 0.85,
    });
    this.trainHeadlightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this.trainTaillightMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
    this.trainDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.7,
      metalness: 0.4,
    });

    this.barrierRedWhiteMat = new THREE.MeshStandardMaterial({
      map: redWhiteTex,
      roughness: 0.5,
    });
    this.barrierYellowBlackMat = new THREE.MeshStandardMaterial({
      map: yellowBlackTex,
      roughness: 0.5,
    });
    this.rampDeckMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.45,
      metalness: 0.25,
    });
    this.coinMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.85,
    });
    this.coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.14, 16);
    this.coinGeo.rotateZ(Math.PI / 2);

    this.buildInitialTrackPool();
  }

  public getObstacles(): readonly TrackObstacle[] {
    return this.obstacles;
  }

  public getCoins(): readonly TrackCoin[] {
    return this.coins;
  }

  private buildInitialTrackPool(): void {
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const seg = this.createTrackSegment(i % 4 === 3);
      seg.position.z = SEGMENT_LENGTH - i * SEGMENT_LENGTH;
      this.worldGroup.add(seg);
      this.trackSegments.push(seg);
    }
  }

  private createTrackSegment(includeTunnelArch: boolean): THREE.Group {
    const group = new THREE.Group();

    // Base de balasto (3 carriles + bordes)
    const bed = new THREE.Mesh(
      new THREE.BoxGeometry(LANE_WIDTH * 3 + 3.2, 0.4, SEGMENT_LENGTH),
      this.ballastMat,
    );
    bed.position.set(0, -0.2, 0);
    bed.receiveShadow = true;
    group.add(bed);

    // Aceras / bordes laterales
    const curbGeo = new THREE.BoxGeometry(1.1, 0.65, SEGMENT_LENGTH);
    const leftCurb = new THREE.Mesh(curbGeo, this.curbMat);
    leftCurb.position.set(-LANE_WIDTH * 1.5 - 1.1, 0.12, 0);
    leftCurb.receiveShadow = true;
    group.add(leftCurb);

    const rightCurb = new THREE.Mesh(curbGeo, this.curbMat);
    rightCurb.position.set(LANE_WIDTH * 1.5 + 1.1, 0.12, 0);
    rightCurb.receiveShadow = true;
    group.add(rightCurb);

    // 3 Vías: rieles metálicos + durmientes de madera
    const railGeo = new THREE.BoxGeometry(0.11, 0.14, SEGMENT_LENGTH);
    const sleeperGeo = new THREE.BoxGeometry(1.9, 0.1, 0.34);
    const lanes: LaneIndex[] = [-1, 0, 1];

    for (const lane of lanes) {
      const lx = LANE_POSITIONS[lane];
      const leftRail = new THREE.Mesh(railGeo, this.railMat);
      leftRail.position.set(lx - 0.68, 0.08, 0);
      group.add(leftRail);

      const rightRail = new THREE.Mesh(railGeo, this.railMat);
      rightRail.position.set(lx + 0.68, 0.08, 0);
      group.add(rightRail);

      for (let z = -SEGMENT_LENGTH / 2 + 1; z < SEGMENT_LENGTH / 2; z += 1.6) {
        const sleeper = new THREE.Mesh(sleeperGeo, this.sleeperMat);
        sleeper.position.set(lx, 0.02, z);
        group.add(sleeper);
      }
    }

    // Muros de concreto laterales con columnas
    const wallX = LANE_WIDTH * 1.5 + 1.85;
    const wallGeo = new THREE.BoxGeometry(0.8, 4.4, SEGMENT_LENGTH);
    const leftWall = new THREE.Mesh(wallGeo, this.concreteWallMat);
    leftWall.position.set(-wallX, 2.0, 0);
    group.add(leftWall);

    const rightWall = new THREE.Mesh(wallGeo, this.concreteWallMat);
    rightWall.position.set(wallX, 2.0, 0);
    group.add(rightWall);

    // Pilastras de refuerzo + vegetación urbana encima de los muros
    const pilasterGeo = new THREE.BoxGeometry(1.05, 4.65, 0.7);
    const bushGeo = new THREE.DodecahedronGeometry(1.35, 0);
    const treeTrunkGeo = new THREE.CylinderGeometry(0.24, 0.34, 2.4, 7);
    const treeCrownGeo = new THREE.DodecahedronGeometry(1.95, 1);

    for (let z = -SEGMENT_LENGTH / 2 + 3.2; z <= SEGMENT_LENGTH / 2 - 2; z += 6.5) {
      for (const side of [-1, 1] as const) {
        const pilaster = new THREE.Mesh(pilasterGeo, this.curbMat);
        pilaster.position.set(side * (wallX - 0.08), 2.15, z);
        group.add(pilaster);

        const bush = new THREE.Mesh(
          bushGeo,
          (Math.abs(z) % 2 > 1 ? this.foliageMatA : this.foliageMatB),
        );
        bush.position.set(side * (wallX + 0.4), 4.65, z + 1.4);
        bush.scale.set(1.0, 0.78, 1.3);
        group.add(bush);
      }
    }

    // Árboles urbanos detrás de ambos muros
    for (const zPos of [-7.5, 6.5]) {
      for (const side of [-1, 1] as const) {
        const treeX = side * (wallX + 2.4);
        const trunk = new THREE.Mesh(treeTrunkGeo, this.trunkMat);
        trunk.position.set(treeX, 5.2, zPos);
        group.add(trunk);

        const crown = new THREE.Mesh(
          treeCrownGeo,
          zPos < 0 ? this.foliageMatA : this.foliageMatB,
        );
        crown.position.set(treeX, 7.3, zPos);
        group.add(crown);
      }
    }

    // Postes eléctricos con pórtico aéreo y catenarias
    const poleGeo = new THREE.BoxGeometry(0.28, 7.6, 0.28);
    const leftPole = new THREE.Mesh(poleGeo, this.steelPoleMat);
    leftPole.position.set(-wallX + 0.55, 3.8, 0);
    group.add(leftPole);

    const rightPole = new THREE.Mesh(poleGeo, this.steelPoleMat);
    rightPole.position.set(wallX - 0.55, 3.8, 0);
    group.add(rightPole);

    const crossBeam = new THREE.Mesh(
      new THREE.BoxGeometry((wallX - 0.55) * 2 + 0.4, 0.24, 0.26),
      this.steelPoleMat,
    );
    crossBeam.position.set(0, 7.35, 0);
    group.add(crossBeam);

    // Cables aéreos por cada vía
    const wireGeo = new THREE.BoxGeometry(0.04, 0.04, SEGMENT_LENGTH);
    for (const lane of lanes) {
      const wire = new THREE.Mesh(wireGeo, this.wireMat);
      wire.position.set(LANE_POSITIONS[lane], 6.85, 0);
      group.add(wire);
    }

    // Arco de túnel iluminado cada 4 segmentos para dinamismo visual
    if (includeTunnelArch) {
      const archGroup = new THREE.Group();
      const archTop = new THREE.Mesh(
        new THREE.BoxGeometry(wallX * 2 + 1.4, 1.3, 4.2),
        this.curbMat,
      );
      archTop.position.set(0, 6.2, -5.5);
      archGroup.add(archTop);

      const neonStrip = new THREE.Mesh(
        new THREE.BoxGeometry(wallX * 1.8, 0.16, 0.35),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
      );
      neonStrip.position.set(0, 5.5, -3.5);
      archGroup.add(neonStrip);

      group.add(archGroup);
    }

    return group;
  }

  /**
   * Construye un tren azul detallado (estático o expreso móvil en sentido contrario).
   */
  public createBlueTrainMesh(isExpress: boolean, length = 12.5): THREE.Group {
    const train = new THREE.Group();
    const width = 2.32;
    const height = 3.15;

    // Chasis inferior
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.16, 0.45, length - 0.3),
      this.trainDarkMat,
    );
    chassis.position.set(0, 0.35, 0);
    train.add(chassis);

    // Carrocería principal azul
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(width, height - 0.6, length),
      isExpress ? this.trainExpressBodyMat : this.trainBlueBodyMat,
    );
    body.position.set(0, 0.55 + (height - 0.6) / 2, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    train.add(body);

    // Franja amarilla lateral / frontal
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.05, 0.32, length + 0.04),
      this.trainStripeMat,
    );
    stripe.position.set(0, 1.48, 0);
    train.add(stripe);

    // Techo claro (caminable)
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.12, 0.22, length - 0.12),
      this.trainRoofMat,
    );
    roof.position.set(0, height, 0);
    roof.receiveShadow = true;
    train.add(roof);

    // Unidades de aire acondicionado en el techo
    const acGeo = new THREE.BoxGeometry(1.1, 0.18, 1.8);
    for (const zOff of [-length * 0.26, length * 0.26]) {
      const ac = new THREE.Mesh(acGeo, this.curbMat);
      ac.position.set(0, height + 0.16, zOff);
      train.add(ac);
    }

    // Parabrisas frontal (lado +Z mirando al jugador)
    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.36, 0.92, 0.12),
      this.trainWindowMat,
    );
    windshield.position.set(0, 2.28, length / 2 + 0.02);
    train.add(windshield);

    // Faros frontales brillantes
    const lightGeo = new THREE.BoxGeometry(0.42, 0.28, 0.12);
    const leftLight = new THREE.Mesh(lightGeo, this.trainHeadlightMat);
    leftLight.position.set(-0.68, 1.05, length / 2 + 0.04);
    train.add(leftLight);

    const rightLight = new THREE.Mesh(lightGeo, this.trainHeadlightMat);
    rightLight.position.set(0.68, 1.05, length / 2 + 0.04);
    train.add(rightLight);

    // Luces traseras rojas
    const tailL = new THREE.Mesh(lightGeo, this.trainTaillightMat);
    tailL.position.set(-0.68, 1.05, -length / 2 - 0.04);
    train.add(tailL);
    const tailR = new THREE.Mesh(lightGeo, this.trainTaillightMat);
    tailR.position.set(0.68, 1.05, -length / 2 - 0.04);
    train.add(tailR);

    // Ventanas laterales
    const sideWinGeo = new THREE.BoxGeometry(width + 0.06, 0.72, 1.65);
    const winCount = Math.max(2, Math.floor(length / 2.7));
    for (let i = 0; i < winCount; i++) {
      const t = (i + 0.5) / winCount - 0.5;
      const win = new THREE.Mesh(sideWinGeo, this.trainWindowMat);
      win.position.set(0, 2.22, t * (length - 2.4));
      train.add(win);
    }

    // Barra de advertencia neón si es tren expreso invocado por TikTok
    if (isExpress) {
      const siren = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 0.22, 0.35),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e }),
      );
      siren.position.set(0, height + 0.26, length / 2 - 0.9);
      train.add(siren);
    }

    return train;
  }

  private createLowBarrierMesh(): THREE.Group {
    const g = new THREE.Group();
    const legGeo = new THREE.BoxGeometry(0.16, 1.15, 0.22);
    const leftLeg = new THREE.Mesh(legGeo, this.steelPoleMat);
    leftLeg.position.set(-0.98, 0.58, 0);
    g.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, this.steelPoleMat);
    rightLeg.position.set(0.98, 0.58, 0);
    g.add(rightLeg);

    const board = new THREE.Mesh(
      new THREE.BoxGeometry(2.26, 0.56, 0.24),
      this.barrierRedWhiteMat,
    );
    board.position.set(0, 0.92, 0);
    g.add(board);

    return g;
  }

  private createHighBarrierMesh(): THREE.Group {
    const g = new THREE.Group();
    const legGeo = new THREE.BoxGeometry(0.2, 2.9, 0.24);
    const leftLeg = new THREE.Mesh(legGeo, this.steelPoleMat);
    leftLeg.position.set(-1.05, 1.45, 0);
    g.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, this.steelPoleMat);
    rightLeg.position.set(1.05, 1.45, 0);
    g.add(rightLeg);

    // Panel superior alto: deja hueco libre de 0 a 1.32m para pasar agachado
    const topPanel = new THREE.Mesh(
      new THREE.BoxGeometry(2.38, 1.25, 0.3),
      this.barrierYellowBlackMat,
    );
    topPanel.position.set(0, 2.22, 0);
    g.add(topPanel);

    return g;
  }

  private createStopBlockMesh(): THREE.Group {
    const g = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 1.25, 1.45),
      this.trainDarkMat,
    );
    base.position.set(0, 0.62, 0);
    g.add(base);

    const bumper = new THREE.Mesh(
      new THREE.BoxGeometry(2.24, 0.52, 0.26),
      this.barrierRedWhiteMat,
    );
    bumper.position.set(0, 0.92, 0.74);
    g.add(bumper);

    return g;
  }

  private createRampMesh(length = 6.2): THREE.Group {
    const g = new THREE.Group();
    // Rampa inclinada desde Y=0 (+Z) hasta Y=3.15 (-Z)
    const slopeLen = Math.hypot(length, 3.15);
    const angle = Math.atan2(3.15, length);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.26, slopeLen),
      this.rampDeckMat,
    );
    deck.position.set(0, 1.56, 0);
    deck.rotation.x = angle;
    g.add(deck);

    // Soporte trasero
    const support = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 3.05, 0.45),
      this.steelPoleMat,
    );
    support.position.set(0, 1.52, -length / 2 + 0.22);
    g.add(support);

    return g;
  }

  /**
   * Genera un tren azul expreso invocado por un espectador de TikTok Live.
   */
  public spawnExpressBlueTrain(lane: LaneIndex, zStart = -138, extraSpeed = 24): TrackObstacle {
    const length = 14.5;
    const mesh = this.createBlueTrainMesh(true, length);
    mesh.position.set(LANE_POSITIONS[lane], 0, zStart);
    this.obstaclesGroup.add(mesh);

    const obs: TrackObstacle = {
      id: this.nextObstacleId++,
      kind: 'train_moving',
      lane,
      z: zStart,
      width: 2.25,
      height: 3.15,
      minY: 0,
      length,
      extraSpeed,
      walkableTop: true,
      isRamp: false,
      hitHandled: false,
      hornPlayed: false,
      mesh,
    };
    this.obstacles.push(obs);
    return obs;
  }

  /**
   * Genera una hilera aérea de monedas para Nube Voladora / Jetpack.
   */
  public spawnAirCoinLine(lane: LaneIndex, altitudeY: number, count = 14, startZ = -18): void {
    for (let i = 0; i < count; i++) {
      this.addCoin(lane, altitudeY, startZ - i * 3.1);
    }
  }

  private addCoin(lane: LaneIndex, y: number, z: number): void {
    const mesh = new THREE.Mesh(this.coinGeo, this.coinMat);
    const x = LANE_POSITIONS[lane];
    mesh.position.set(x, y, z);
    this.coinsGroup.add(mesh);
    this.coins.push({
      id: this.nextCoinId++,
      lane,
      x,
      y,
      z,
      collected: false,
      magnetized: false,
      mesh,
    });
  }

  private spawnProceduralWave(zAnchor: number, difficultyFactor: number): void {
    this.waveCounter++;
    const lanes: LaneIndex[] = [-1, 0, 1];
    // Elegir siempre al menos 1 carril seguro o saltable/agachable
    const safeLane = lanes[Math.floor(Math.random() * lanes.length)] ?? 0;

    for (const lane of lanes) {
      if (lane === safeLane) {
        // Colocar monedas o barrera saltable/agachable
        const roll = Math.random();
        if (roll < 0.45) {
          for (let i = 0; i < 5; i++) {
            this.addCoin(lane, 0.95, zAnchor - i * 2.5);
          }
        } else if (roll < 0.72) {
          this.spawnObstacle('barrier_low', lane, zAnchor);
          // Arco de monedas encima de la valla
          this.addCoin(lane, 1.3, zAnchor + 2.4);
          this.addCoin(lane, 2.45, zAnchor);
          this.addCoin(lane, 1.3, zAnchor - 2.4);
        } else {
          this.spawnObstacle('barrier_high', lane, zAnchor);
          this.addCoin(lane, 0.65, zAnchor);
          this.addCoin(lane, 0.65, zAnchor - 2.4);
        }
        continue;
      }

      const roll = Math.random();
      if (roll < 0.24) {
        // Rampa + tren estático + monedas en el techo
        this.spawnObstacle('ramp', lane, zAnchor + 9.2);
        this.spawnObstacle('train_static', lane, zAnchor - 0.5);
        for (let i = 0; i < 4; i++) {
          this.addCoin(lane, 4.05, zAnchor + 3.5 - i * 2.6);
        }
      } else if (roll < 0.52) {
        // Tren móvil viniendo en sentido contrario
        const moving = Math.random() < 0.45 + difficultyFactor * 0.2;
        this.spawnObstacle(moving ? 'train_moving' : 'train_static', lane, zAnchor);
      } else if (roll < 0.74) {
        this.spawnObstacle('stop_block', lane, zAnchor);
      } else if (roll < 0.88) {
        this.spawnObstacle('barrier_high', lane, zAnchor);
      } else {
        // Dejar libre con monedas
        for (let i = 0; i < 4; i++) {
          this.addCoin(lane, 0.95, zAnchor - i * 2.5);
        }
      }
    }
  }

  private spawnObstacle(kind: ObstacleKind, lane: LaneIndex, z: number): void {
    let mesh: THREE.Group;
    let width = 2.15;
    let height = 1.25;
    let minY = 0;
    let length = 1.4;
    let extraSpeed = 0;
    let walkableTop = false;
    let isRamp = false;

    if (kind === 'train_static' || kind === 'train_moving') {
      length = 12.6;
      width = 2.25;
      height = 3.15;
      extraSpeed = kind === 'train_moving' ? 14 : 0;
      walkableTop = true;
      mesh = this.createBlueTrainMesh(false, length);
    } else if (kind === 'barrier_low') {
      length = 0.8;
      height = 1.18;
      mesh = this.createLowBarrierMesh();
    } else if (kind === 'barrier_high') {
      length = 0.9;
      minY = 1.32;
      height = 2.95;
      mesh = this.createHighBarrierMesh();
    } else if (kind === 'ramp') {
      length = 6.2;
      height = 3.15;
      isRamp = true;
      mesh = this.createRampMesh(length);
    } else {
      length = 1.65;
      height = 1.28;
      mesh = this.createStopBlockMesh();
    }

    mesh.position.set(LANE_POSITIONS[lane], 0, z);
    this.obstaclesGroup.add(mesh);

    this.obstacles.push({
      id: this.nextObstacleId++,
      kind,
      lane,
      z,
      width,
      height,
      minY,
      length,
      extraSpeed,
      walkableTop,
      isRamp,
      hitHandled: false,
      hornPlayed: false,
      mesh,
    });
  }

  /**
   * Avanza el escenario, recicla segmentos, mueve obstáculos/monedas y genera nuevas oleadas.
   */
  public update(
    dt: number,
    forwardSpeed: number,
    difficultyFactor: number,
    onMovingTrainNear?: () => void,
  ): void {
    const moveZ = forwardSpeed * dt;

    // 1. Reciclar segmentos infinitos de vías
    let farthestZ = 0;
    for (const seg of this.trackSegments) {
      seg.position.z += moveZ;
      if (seg.position.z < farthestZ) {
        farthestZ = seg.position.z;
      }
    }
    for (const seg of this.trackSegments) {
      if (seg.position.z > SEGMENT_LENGTH * 1.35) {
        farthestZ -= SEGMENT_LENGTH;
        seg.position.z = farthestZ;
      }
    }

    // 2. Generar oleadas procedurales hacia el horizonte
    this.distanceUntilNextWave -= moveZ;
    if (this.distanceUntilNextWave <= 0) {
      this.spawnProceduralWave(-168, difficultyFactor);
      const spacing = Math.max(22, 34 - difficultyFactor * 8);
      this.distanceUntilNextWave = spacing + Math.random() * 8;
    }

    // 3. Actualizar obstáculos
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      if (!obs) continue;
      obs.z += (forwardSpeed + obs.extraSpeed) * dt;
      obs.mesh.position.z = obs.z;

      if (obs.kind === 'train_moving' && !obs.hornPlayed && obs.z > -44 && obs.z < -8) {
        obs.hornPlayed = true;
        onMovingTrainNear?.();
      }

      if (obs.z - obs.length / 2 > 22) {
        this.obstaclesGroup.remove(obs.mesh);
        this.obstacles.splice(i, 1);
      }
    }

    // 4. Actualizar monedas (rotación + avance)
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      if (!coin) continue;
      if (!coin.magnetized) {
        coin.z += moveZ;
        coin.mesh.position.z = coin.z;
      }
      coin.mesh.rotation.y += dt * 3.8;

      if (coin.collected || coin.z > 16) {
        this.coinsGroup.remove(coin.mesh);
        this.coins.splice(i, 1);
      }
    }
  }

  public removeObstacleById(id: number): void {
    const idx = this.obstacles.findIndex((o) => o.id === id);
    if (idx === -1) return;
    const obs = this.obstacles[idx];
    if (obs) {
      this.obstaclesGroup.remove(obs.mesh);
    }
    this.obstacles.splice(idx, 1);
  }

  public clearNearbyObstacles(zMin = -42, zMax = 14): void {
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      if (!obs) continue;
      if (obs.z >= zMin && obs.z <= zMax) {
        this.obstaclesGroup.remove(obs.mesh);
        this.obstacles.splice(i, 1);
      }
    }
  }

  public resetTrackEntities(): void {
    for (const obs of this.obstacles) {
      this.obstaclesGroup.remove(obs.mesh);
    }
    this.obstacles.length = 0;

    for (const coin of this.coins) {
      this.coinsGroup.remove(coin.mesh);
    }
    this.coins.length = 0;

    this.distanceUntilNextWave = 18;
    // Sembrar oleadas iniciales para que la pista ya tenga acción al empezar
    this.spawnProceduralWave(-64, 0);
    this.spawnProceduralWave(-106, 0.1);
    this.spawnProceduralWave(-148, 0.15);
  }

  /**
   * Construye el rig 3D articulado del corredor con 4 skins intercambiables y accesorios de poder.
   */
  public createRunnerRig(initialSkin: CharacterSkinId): RunnerRig {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xfdba74, roughness: 0.65 });
    const torsoMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.5 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.4 });

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.82, 0.42), torsoMat);
    torso.position.set(0, 1.18, 0);
    torso.castShadow = true;
    bodyGroup.add(torso);

    // Cabeza
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.82, 0);
    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.54, 0.54), skinMat);
    headMesh.castShadow = true;
    headGroup.add(headMesh);
    bodyGroup.add(headGroup);

    // Contenedor de accesorios por skin (gorra, pelo anime, visor cyber, dorsal)
    const skinAccessories = new THREE.Group();
    bodyGroup.add(skinAccessories);

    // Brazos articulados
    const makeLimb = (
      w: number,
      h: number,
      d: number,
      mat: THREE.Material,
      offsetY: number,
      bootMat?: THREE.Material,
    ): THREE.Group => {
      const pivot = new THREE.Group();
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(0, offsetY, 0);
      mesh.castShadow = true;
      pivot.add(mesh);
      if (bootMat) {
        const boot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.22, d + 0.16), bootMat);
        boot.position.set(0, offsetY - h / 2 + 0.06, -0.05);
        pivot.add(boot);
      }
      return pivot;
    };

    const leftArm = makeLimb(0.24, 0.68, 0.24, torsoMat, -0.28);
    leftArm.position.set(-0.5, 1.5, 0);
    bodyGroup.add(leftArm);

    const rightArm = makeLimb(0.24, 0.68, 0.24, torsoMat, -0.28);
    rightArm.position.set(0.5, 1.5, 0);
    bodyGroup.add(rightArm);

    const leftLeg = makeLimb(0.28, 0.72, 0.28, pantsMat, -0.34, shoeMat);
    leftLeg.position.set(-0.2, 0.78, 0);
    bodyGroup.add(leftLeg);

    const rightLeg = makeLimb(0.28, 0.72, 0.28, pantsMat, -0.34, shoeMat);
    rightLeg.position.set(0.2, 0.78, 0);
    bodyGroup.add(rightLeg);

    // Nube Voladora (Flying Nimbus) bajo los pies
    const nimbusGroup = new THREE.Group();
    const nimbusMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      roughness: 0.6,
    });
    const puffCoords: Array<[number, number, number, number]> = [
      [0, -0.15, 0, 0.65],
      [-0.55, -0.2, 0.12, 0.48],
      [0.55, -0.2, 0.12, 0.48],
      [0, -0.18, 0.55, 0.46],
      [0, -0.18, -0.45, 0.5],
    ];
    for (const [px, py, pz, r] of puffCoords) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), nimbusMat);
      puff.position.set(px, py, pz);
      nimbusGroup.add(puff);
    }
    nimbusGroup.visible = false;
    root.add(nimbusGroup);

    // Aura Super Saiyajin
    const ssjAura = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 1.08, 2.6, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
      }),
    );
    ssjAura.position.set(0, 1.25, 0);
    ssjAura.visible = false;
    root.add(ssjAura);

    // Escudo Infinito de Gojo
    const shieldSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.48, 24, 18),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x6366f1,
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.28,
        roughness: 0.1,
        metalness: 0.2,
      }),
    );
    shieldSphere.position.set(0, 1.18, 0);
    shieldSphere.visible = false;
    root.add(shieldSphere);

    // Jetpack Cohete en la espalda
    const jetpackGroup = new THREE.Group();
    const tankGeo = new THREE.CylinderGeometry(0.16, 0.18, 0.85, 12);
    const tankMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.7,
      roughness: 0.25,
    });
    const tankL = new THREE.Mesh(tankGeo, tankMat);
    tankL.position.set(-0.22, 1.22, 0.34);
    jetpackGroup.add(tankL);
    const tankR = new THREE.Mesh(tankGeo, tankMat);
    tankR.position.set(0.22, 1.22, 0.34);
    jetpackGroup.add(tankR);

    const flameGeo = new THREE.ConeGeometry(0.18, 0.95, 10);
    flameGeo.rotateX(Math.PI);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff6b00,
      transparent: true,
      opacity: 0.88,
    });
    const jetFlameLeft = new THREE.Mesh(flameGeo, flameMat);
    jetFlameLeft.position.set(-0.22, 0.42, 0.34);
    jetpackGroup.add(jetFlameLeft);

    const jetFlameRight = new THREE.Mesh(flameGeo, flameMat);
    jetFlameRight.position.set(0.22, 0.42, 0.34);
    jetpackGroup.add(jetFlameRight);

    jetpackGroup.visible = false;
    bodyGroup.add(jetpackGroup);

    // Anillo naranja de Kurama (vida extra activa)
    const kuramaRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.08, 10, 28),
      new THREE.MeshBasicMaterial({ color: 0xff6b00, transparent: true, opacity: 0.75 }),
    );
    kuramaRing.rotation.x = Math.PI / 2;
    kuramaRing.position.set(0, 0.22, 0);
    kuramaRing.visible = false;
    root.add(kuramaRing);

    const applySkin = (skin: CharacterSkinId): void => {
      while (skinAccessories.children.length > 0) {
        const child = skinAccessories.children[0];
        if (child) skinAccessories.remove(child);
      }

      if (skin === 'classic') {
        torsoMat.color.setHex(0x2563eb);
        pantsMat.color.setHex(0x1e293b);
        shoeMat.color.setHex(0xef4444);

        // Gorra roja urbana + mochila
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(0.58, 0.2, 0.62),
          new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 }),
        );
        cap.position.set(0, 2.12, 0.04);
        skinAccessories.add(cap);

        const visor = new THREE.Mesh(
          new THREE.BoxGeometry(0.56, 0.08, 0.28),
          new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5 }),
        );
        visor.position.set(0, 2.04, 0.38);
        skinAccessories.add(visor);

        const backpack = new THREE.Mesh(
          new THREE.BoxGeometry(0.52, 0.58, 0.24),
          new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.6 }),
        );
        backpack.position.set(0, 1.24, 0.3);
        skinAccessories.add(backpack);
      } else if (skin === 'football') {
        torsoMat.color.setHex(0x38bdf8);
        pantsMat.color.setHex(0xffffff);
        shoeMat.color.setHex(0x22c55e);

        // Franja blanca dorsal #10 y cabello oscuro
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.84, 0.45),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
        );
        stripe.position.set(0, 1.18, 0);
        skinAccessories.add(stripe);

        const hair = new THREE.Mesh(
          new THREE.BoxGeometry(0.58, 0.24, 0.58),
          new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.7 }),
        );
        hair.position.set(0, 2.1, 0);
        skinAccessories.add(hair);
      } else if (skin === 'anime') {
        torsoMat.color.setHex(0xf97316);
        pantsMat.color.setHex(0xea580c);
        shoeMat.color.setHex(0x1d4ed8);

        // Cinturón azul + cabello erizado dorado estilo Saiyajin
        const belt = new THREE.Mesh(
          new THREE.BoxGeometry(0.76, 0.16, 0.46),
          new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.5 }),
        );
        belt.position.set(0, 0.84, 0);
        skinAccessories.add(belt);

        const hairMat = new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xca8a04,
          emissiveIntensity: 0.25,
          roughness: 0.35,
        });
        const spikeGeo = new THREE.ConeGeometry(0.18, 0.56, 6);
        const spikes: Array<[number, number, number, number, number]> = [
          [0, 2.28, 0, 0, 0],
          [-0.22, 2.22, 0.05, 0, 0.4],
          [0.22, 2.22, 0.05, 0, -0.4],
          [0, 2.22, 0.2, 0.45, 0],
          [0, 2.22, -0.2, -0.35, 0],
        ];
        for (const [sx, sy, sz, rx, rz] of spikes) {
          const spike = new THREE.Mesh(spikeGeo, hairMat);
          spike.position.set(sx, sy, sz);
          spike.rotation.set(rx, 0, rz);
          skinAccessories.add(spike);
        }
      } else {
        // Cyber Neón
        torsoMat.color.setHex(0x0f172a);
        pantsMat.color.setHex(0x1e293b);
        shoeMat.color.setHex(0x06b6d4);

        const neonTrim = new THREE.Mesh(
          new THREE.BoxGeometry(0.76, 0.16, 0.46),
          new THREE.MeshBasicMaterial({ color: 0x22d3ee }),
        );
        neonTrim.position.set(0, 1.35, 0);
        skinAccessories.add(neonTrim);

        const helmet = new THREE.Mesh(
          new THREE.BoxGeometry(0.6, 0.58, 0.6),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.2 }),
        );
        helmet.position.set(0, 1.84, 0);
        skinAccessories.add(helmet);

        const visor = new THREE.Mesh(
          new THREE.BoxGeometry(0.62, 0.18, 0.24),
          new THREE.MeshBasicMaterial({ color: 0xf43f5e }),
        );
        visor.position.set(0, 1.88, -0.24);
        skinAccessories.add(visor);
      }
    };

    applySkin(initialSkin);

    return {
      root,
      bodyGroup,
      headGroup,
      torso,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      nimbusGroup,
      ssjAura,
      shieldSphere,
      jetpackGroup,
      jetFlameLeft,
      jetFlameRight,
      kuramaRing,
      skinAccessories,
      applySkin,
    };
  }
}
