import * as THREE from 'three';
import { HALF_D, HALF_W, WORLD_DEPTH, WORLD_WIDTH } from './SupermarketScene';
import { DEFAULT_BASE_DIRT_CAPACITY } from './storage';
import type { AisleObstacle } from './types';

const GRID_W = 168;
const GRID_H = 200;
const CANVAS_W = 1024;
const CANVAS_H = 1220;
const DIRT_CELL_THRESHOLD = 0.08;

export interface CleanAtResult {
  removedGridDirt: number;
  removedCells: number;
  remainingGridDirt: number;
  remainingDirtyCells: number;
}

export interface RegenerateDirtOptions {
  targetGridDirt: number;
  minSplats?: number;
  maxSplats?: number;
  styles?: readonly DirtStyle[];
  nearPoint?: { x: number; z: number } | null;
}

export interface RegenerateDirtResult {
  addedGridDirt: number;
  splatCount: number;
  spots: Array<{ x: number; z: number }>;
}

export interface CleanFractionResult {
  removedGridDirt: number;
  removedCells: number;
  cleanedSpots: Array<{ x: number; z: number }>;
}

export type DirtStyle =
  | 'mud'
  | 'lime'
  | 'orange'
  | 'berry'
  | 'cola'
  | 'oil'
  | 'paint_dark'
  | 'paint_cyan'
  | 'paint_magenta'
  | 'crumbs';

/**
 * Superficie 3D dinámica de suciedad sobre el mapa ampliado (`42 × 50`):
 * - Cuadrícula numérica exacta (`168×200`) sincronizada con textura de alta resolución (`1024×1220`).
 * - Usa una máscara precomputada (`walkableMaskCanvas`) para recortar zonas no caminables en O(1)
 *   y actualización incremental de `totalGridDirt` para mantener 60 FPS incluso con ratones,
 *   camión de basura, botes rodando, mascota y torbellino ensuciando al mismo tiempo.
 */
export class DirtSurface3D {
  public readonly mesh: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly walkableMaskCanvas: HTMLCanvasElement;
  private readonly texture: THREE.CanvasTexture;

  private readonly walkable: Uint8Array;
  private readonly walkableIndices: number[] = [];
  private readonly dirtGrid: Float32Array;

  private totalGridDirt = 0;
  private dirtyCellCount = 0;
  private baselineFullDirt = 1;
  private baseDirtCapacity = DEFAULT_BASE_DIRT_CAPACITY;
  private initialDirtScore = DEFAULT_BASE_DIRT_CAPACITY;
  private dirtScoreScale = 1;
  private textureDirty = true;

  constructor(obstacles: readonly AisleObstacle[], baseDirtCapacity = DEFAULT_BASE_DIRT_CAPACITY) {
    this.baseDirtCapacity = baseDirtCapacity;
    this.initialDirtScore = baseDirtCapacity;

    this.canvas = document.createElement('canvas');
    this.canvas.width = CANVAS_W;
    this.canvas.height = CANVAS_H;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el contexto 2D para DirtSurface3D.');
    }
    this.ctx = ctx;

    this.walkableMaskCanvas = document.createElement('canvas');
    this.walkableMaskCanvas.width = CANVAS_W;
    this.walkableMaskCanvas.height = CANVAS_H;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;

    const geo = new THREE.PlaneGeometry(WORLD_WIDTH, WORLD_DEPTH);
    const mat = new THREE.MeshStandardMaterial({
      map: this.texture,
      transparent: true,
      roughness: 0.65,
      metalness: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0.015;
    this.mesh.receiveShadow = true;

    this.walkable = new Uint8Array(GRID_W * GRID_H);
    this.dirtGrid = new Float32Array(GRID_W * GRID_H);

    this.buildWalkableMask(obstacles);
  }

  private buildWalkableMask(obstacles: readonly AisleObstacle[]): void {
    const wallMargin = 0.52;
    const obstacleMargin = 0.36;

    const mctx = this.walkableMaskCanvas.getContext('2d')!;
    mctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    mctx.fillStyle = '#ffffff';
    const cellW = CANVAS_W / GRID_W;
    const cellH = CANVAS_H / GRID_H;

    this.walkableIndices.length = 0;

    for (let gy = 0; gy < GRID_H; gy++) {
      const wz = this.gridYToWorldZ(gy + 0.5);
      for (let gx = 0; gx < GRID_W; gx++) {
        const wx = this.gridXToWorldX(gx + 0.5);
        const idx = gy * GRID_W + gx;

        if (
          wx < -HALF_W + wallMargin ||
          wx > HALF_W - wallMargin ||
          wz < -HALF_D + wallMargin ||
          wz > HALF_D - wallMargin
        ) {
          this.walkable[idx] = 0;
          continue;
        }

        let blocked = false;
        for (const obs of obstacles) {
          if (
            wx >= obs.minX - obstacleMargin &&
            wx <= obs.maxX + obstacleMargin &&
            wz >= obs.minZ - obstacleMargin &&
            wz <= obs.maxZ + obstacleMargin
          ) {
            blocked = true;
            break;
          }
        }
        this.walkable[idx] = blocked ? 0 : 1;
        if (!blocked) {
          this.walkableIndices.push(idx);
          mctx.fillRect(gx * cellW - 0.4, gy * cellH - 0.4, cellW + 0.8, cellH + 0.8);
        }
      }
    }
  }

  public worldXToGridX(wx: number): number {
    return ((wx + HALF_W) / WORLD_WIDTH) * GRID_W;
  }

  public worldZToGridY(wz: number): number {
    return ((wz + HALF_D) / WORLD_DEPTH) * GRID_H;
  }

  public gridXToWorldX(gx: number): number {
    return (gx / GRID_W) * WORLD_WIDTH - HALF_W;
  }

  public gridYToWorldZ(gy: number): number {
    return (gy / GRID_H) * WORLD_DEPTH - HALF_D;
  }

  private worldXToCanvasX(wx: number): number {
    return ((wx + HALF_W) / WORLD_WIDTH) * CANVAS_W;
  }

  private worldZToCanvasY(wz: number): number {
    return ((wz + HALF_D) / WORLD_DEPTH) * CANVAS_H;
  }

  public isWalkableWorld(wx: number, wz: number): boolean {
    const gx = Math.floor(this.worldXToGridX(wx));
    const gy = Math.floor(this.worldZToGridY(wz));
    if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) return false;
    return this.walkable[gy * GRID_W + gx] === 1;
  }

  public getDirtIntensityAt(wx: number, wz: number): number {
    const gx = Math.floor(this.worldXToGridX(wx));
    const gy = Math.floor(this.worldZToGridY(wz));
    if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) return 0;
    return this.dirtGrid[gy * GRID_W + gx] ?? 0;
  }

  /**
   * Calcula la intensidad promedio de suciedad en un radio alrededor de `(worldX, worldZ)`
   * para identificar zonas más limpias del mapa al dispersar sabotajes consecutivos.
   */
  public getAverageDirtInRadius(worldX: number, worldZ: number, worldRadius: number): number {
    const gxCenter = this.worldXToGridX(worldX);
    const gyCenter = this.worldZToGridY(worldZ);
    const rx = Math.max(1, (worldRadius / WORLD_WIDTH) * GRID_W);
    const ry = Math.max(1, (worldRadius / WORLD_DEPTH) * GRID_H);

    const minGx = Math.max(0, Math.floor(gxCenter - rx));
    const maxGx = Math.min(GRID_W - 1, Math.ceil(gxCenter + rx));
    const minGy = Math.max(0, Math.floor(gyCenter - ry));
    const maxGy = Math.min(GRID_H - 1, Math.ceil(gyCenter + ry));

    let sum = 0;
    let count = 0;
    for (let gy = minGy; gy <= maxGy; gy += 2) {
      const dy = (gy + 0.5 - gyCenter) / ry;
      const dy2 = dy * dy;
      if (dy2 > 1) continue;
      for (let gx = minGx; gx <= maxGx; gx += 2) {
        const dx = (gx + 0.5 - gxCenter) / rx;
        if (dx * dx + dy2 > 1) continue;
        const idx = gy * GRID_W + gx;
        if (this.walkable[idx] === 0) continue;
        sum += this.dirtGrid[idx] ?? 0;
        count += 1;
      }
    }

    return count > 0 ? sum / count : 1;
  }

  /**
   * Genera toda la suciedad inicial del nivel distribuida en los 5 pasillos,
   * la plaza central y las zonas de descanso del mapa ampliado.
   */
  public populateForLevel(level: number, baseCapacity?: number): void {
    if (typeof baseCapacity === 'number' && Number.isFinite(baseCapacity)) {
      this.baseDirtCapacity = Math.max(5000, Math.min(100000, Math.round(baseCapacity)));
    }

    this.ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    this.dirtGrid.fill(0);
    this.totalGridDirt = 0;
    this.dirtyCellCount = 0;

    const levelStep = Math.round(this.baseDirtCapacity * 0.14);
    this.initialDirtScore = this.baseDirtCapacity + Math.max(0, level - 1) * levelStep;

    // Mayor densidad de manchas acorde al área ~3x más grande
    const mudPatchCount = Math.min(540, 320 + level * 26);
    const spillPatchCount = Math.min(185, 82 + level * 10);

    const pickWalkablePoint = (): { x: number; z: number } => {
      const idx =
        this.walkableIndices[Math.floor(Math.random() * this.walkableIndices.length)] ?? 0;
      const gx = idx % GRID_W;
      const gy = Math.floor(idx / GRID_W);
      return {
        x: this.gridXToWorldX(gx + 0.5),
        z: this.gridYToWorldZ(gy + 0.5),
      };
    };

    for (let i = 0; i < mudPatchCount; i++) {
      const pt = pickWalkablePoint();
      const radius = 0.8 + Math.random() * 1.45;
      this.paintDirtBlob(pt.x, pt.z, radius, 'mud', 0.86);
    }

    const spillKinds: Array<'lime' | 'orange' | 'berry' | 'cola'> = [
      'lime',
      'orange',
      'berry',
      'cola',
    ];
    for (let i = 0; i < spillPatchCount; i++) {
      const pt = pickWalkablePoint();
      const radius = 0.7 + Math.random() * 1.15;
      const kind = spillKinds[i % spillKinds.length]!;
      this.paintDirtBlob(pt.x, pt.z, radius, kind, 0.92);
    }

    this.maskOutNonWalkableCanvas();

    this.recomputeGridStats();
    this.baselineFullDirt = Math.max(1, this.totalGridDirt);
    this.dirtScoreScale =
      this.totalGridDirt > 0.001 ? this.initialDirtScore / this.totalGridDirt : 1;
    this.textureDirty = true;
  }

  /**
   * Añade una mancha grande de barro, pintura o derrame (sabotajes)
   * incrementando en tiempo real el contador de Suciedad Restante.
   */
  public addMudSplat(
    worldX: number,
    worldZ: number,
    radius: number,
    style: DirtStyle = 'mud',
  ): number {
    const before = this.totalGridDirt;
    this.paintDirtBlob(worldX, worldZ, radius, style, 0.98);
    for (let i = 0; i < 4; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = radius * (0.58 + Math.random() * 0.55);
      this.paintDirtBlob(
        worldX + Math.cos(ang) * dist,
        worldZ + Math.sin(ang) * dist,
        radius * (0.24 + Math.random() * 0.22),
        style,
        0.9,
      );
    }
    this.maskOutNonWalkableCanvas();
    this.textureDirty = true;
    return Math.round(Math.max(0, this.totalGridDirt - before) * this.dirtScoreScale);
  }

  /**
   * Añade una mancha ligera o migajas en movimiento continuo (ratones, botes rodando, torbellino).
   */
  public addTrailDirt(
    worldX: number,
    worldZ: number,
    radius: number,
    style: DirtStyle = 'crumbs',
    intensity = 0.88,
  ): number {
    const before = this.totalGridDirt;
    this.paintDirtBlob(worldX, worldZ, radius, style, intensity);
    this.maskOutNonWalkableCanvas();
    this.textureDirty = true;
    return Math.round(Math.max(0, this.totalGridDirt - before) * this.dirtScoreScale);
  }

  /**
   * Pinta un derrame enorme y brillante de aceite en el suelo (`OIL_SPILL`).
   */
  public addOilSpill(worldX: number, worldZ: number, radius: number): number {
    const before = this.totalGridDirt;
    this.paintDirtBlob(worldX, worldZ, radius, 'oil', 1.0);
    // Lóbulos gruesos adicionales alrededor del centro
    for (let i = 0; i < 7; i++) {
      const ang = (i * Math.PI * 2) / 7 + Math.random() * 0.35;
      const dist = radius * (0.45 + Math.random() * 0.35);
      this.paintDirtBlob(
        worldX + Math.cos(ang) * dist,
        worldZ + Math.sin(ang) * dist,
        radius * (0.36 + Math.random() * 0.16),
        'oil',
        0.98,
      );
    }
    this.maskOutNonWalkableCanvas();
    this.textureDirty = true;
    return Math.round(Math.max(0, this.totalGridDirt - before) * this.dirtScoreScale);
  }

  /**
   * Pinta una huella de pata embarrada orientada según la dirección de la mascota (`MISCHIEVOUS_PET`).
   */
  public addPawPrint(worldX: number, worldZ: number, yaw: number, radius = 0.62): number {
    const before = this.totalGridDirt;
    const cx = this.worldXToCanvasX(worldX);
    const cy = this.worldZToCanvasY(worldZ);
    const cr = (radius / WORLD_WIDTH) * CANVAS_W;

    this.ctx.save();
    this.ctx.translate(cx, cy);
    this.ctx.rotate(-yaw);
    this.ctx.fillStyle = 'rgba(72, 40, 18, 0.92)';

    // Almohadilla principal
    this.ctx.beginPath();
    this.ctx.ellipse(0, cr * 0.14, cr * 0.48, cr * 0.36, 0, 0, Math.PI * 2);
    this.ctx.fill();

    // 4 deditos frontales
    const toes: ReadonlyArray<readonly [number, number]> = [
      [-0.45, -0.26],
      [-0.16, -0.45],
      [0.16, -0.45],
      [0.45, -0.26],
    ];
    for (const [tx, ty] of toes) {
      this.ctx.beginPath();
      this.ctx.ellipse(tx * cr, ty * cr, cr * 0.18, cr * 0.22, 0, 0, Math.PI * 2);
      this.ctx.fill();
    }
    this.ctx.restore();

    this.addGridDirtDisk(worldX, worldZ, radius * 1.05, 0.95);
    this.maskOutNonWalkableCanvas();
    this.textureDirty = true;
    return Math.round(Math.max(0, this.totalGridDirt - before) * this.dirtScoreScale);
  }

  /**
   * Regenera manchas visibles en el suelo (priorizando zonas ya limpiadas) al recibir
   * sabotajes `+amount` para garantizar que nunca existan puntos sin suciedad visible.
   */
  public regenerateDirtInCleanAreas(options: RegenerateDirtOptions): RegenerateDirtResult {
    const targetGridDirt = Math.max(0, options.targetGridDirt);
    const minSplats = Math.max(1, Math.round(options.minSplats ?? 3));
    const maxSplats = Math.max(minSplats, Math.min(260, Math.round(options.maxSplats ?? 180)));
    const styles: readonly DirtStyle[] =
      options.styles && options.styles.length > 0
        ? options.styles
        : ['mud', 'cola', 'orange', 'berry', 'lime', 'crumbs', 'paint_dark'];

    const cleanPool: number[] = [];
    for (let i = 0; i < this.walkableIndices.length; i++) {
      const idx = this.walkableIndices[i]!;
      if (this.dirtGrid[idx]! < 0.25) {
        cleanPool.push(idx);
      }
    }

    const pickTargetPoint = (splatIndex: number): { x: number; z: number } => {
      if (splatIndex === 0 && options.nearPoint) {
        const nx = Math.max(
          -HALF_W + 1.1,
          Math.min(HALF_W - 1.1, options.nearPoint.x + (Math.random() - 0.5) * 4.5),
        );
        const nz = Math.max(
          -HALF_D + 1.1,
          Math.min(HALF_D - 1.1, options.nearPoint.z + (Math.random() - 0.5) * 4.5),
        );
        if (this.isWalkableWorld(nx, nz)) {
          return { x: nx, z: nz };
        }
      }

      // Priorizar zonas que ya habían sido limpiadas (85% del tiempo cuando existan)
      const useCleanPool = cleanPool.length > 0 && Math.random() < 0.85;
      const pool = useCleanPool ? cleanPool : this.walkableIndices;
      if (pool.length === 0) {
        return { x: 0, z: 0 };
      }

      // Intentar elegir una celda que siga limpia si el pool es de zonas limpias
      let chosenIdx = pool[Math.floor(Math.random() * pool.length)]!;
      if (useCleanPool) {
        for (let attempt = 0; attempt < 4; attempt++) {
          const cand = cleanPool[Math.floor(Math.random() * cleanPool.length)]!;
          if (this.dirtGrid[cand]! < 0.25) {
            chosenIdx = cand;
            break;
          }
        }
      }

      const gx = chosenIdx % GRID_W;
      const gy = Math.floor(chosenIdx / GRID_W);
      return {
        x: this.gridXToWorldX(gx + 0.5),
        z: this.gridYToWorldZ(gy + 0.5),
      };
    };

    const beforeTotal = this.totalGridDirt;
    const spots: Array<{ x: number; z: number }> = [];
    let splatCount = 0;

    while (splatCount < maxSplats) {
      const addedSoFar = this.totalGridDirt - beforeTotal;
      if (splatCount >= minSplats && addedSoFar >= targetGridDirt && this.dirtyCellCount > 0) {
        break;
      }

      const pt = pickTargetPoint(splatCount);
      const style = styles[splatCount % styles.length]!;
      const radius = 0.95 + Math.random() * 1.15;
      this.paintDirtBlob(pt.x, pt.z, radius, style, 0.94);

      if (spots.length < 18) {
        spots.push(pt);
      }
      splatCount += 1;
    }

    // Garantía absoluta: si el contador > 0, siempre debe haber al menos una mancha visible
    if (this.dirtyCellCount <= 0) {
      const fallback = this.getRandomWalkablePoint();
      this.paintDirtBlob(fallback.x, fallback.z, 1.45, styles[0] ?? 'mud', 0.96);
      spots.push(fallback);
      splatCount += 1;
    }

    this.maskOutNonWalkableCanvas();
    this.textureDirty = true;

    return {
      addedGridDirt: Math.max(0, this.totalGridDirt - beforeTotal),
      splatCount,
      spots,
    };
  }

  /**
   * Elimina al instante una fracción (`0..1`) de la suciedad visible del piso al recibir
   * una acción directa de limpieza (`-amount`). Si `keepAtLeastOne` es true, conserva al menos
   * una celda sucia visible cuando todavía queda puntaje > 0 en el marcador.
   */
  public cleanFractionOfDirt(
    fraction: number,
    focusX: number,
    focusZ: number,
    keepAtLeastOne = true,
  ): CleanFractionResult {
    if (this.dirtyCellCount <= 0 || this.totalGridDirt <= 0 || fraction <= 0) {
      return { removedGridDirt: 0, removedCells: 0, cleanedSpots: [] };
    }

    if (fraction >= 1 && !keepAtLeastOne) {
      const prevDirt = this.totalGridDirt;
      const prevCells = this.dirtyCellCount;
      this.clearAllImmediately();
      return { removedGridDirt: prevDirt, removedCells: prevCells, cleanedSpots: [{ x: focusX, z: focusZ }] };
    }

    const minKeepCells = keepAtLeastOne ? 1 : 0;
    if (this.dirtyCellCount <= minKeepCells) {
      return { removedGridDirt: 0, removedCells: 0, cleanedSpots: [] };
    }

    const targetRemove = this.totalGridDirt * Math.min(0.995, fraction);
    const cleanedSpots: Array<{ x: number; z: number }> = [];
    let removedTotal = 0;
    let removedCellsTotal = 0;

    // Caso quirúrgico: poca suciedad o fracción muy pequeña -> limpiar celda por celda
    if (targetRemove <= 25 || this.dirtyCellCount <= 36) {
      const res = this.cleanDirtyCellsSurgically(
        targetRemove,
        focusX,
        focusZ,
        minKeepCells,
        cleanedSpots,
      );
      removedTotal += res.removedGridDirt;
      removedCellsTotal += res.removedCells;
    } else {
      // Limpieza orgánica por parches irradiando desde (focusX, focusZ)
      const candidates: Array<{ gx: number; gy: number; wx: number; wz: number; score: number }> = [];
      for (let gy = 0; gy < GRID_H; gy += 3) {
        const wz = this.gridYToWorldZ(gy + 0.5);
        const dz = wz - focusZ;
        for (let gx = 0; gx < GRID_W; gx += 3) {
          const idx = gy * GRID_W + gx;
          if (this.dirtGrid[idx]! < DIRT_CELL_THRESHOLD) continue;
          const wx = this.gridXToWorldX(gx + 0.5);
          const dx = wx - focusX;
          const distSq = dx * dx + dz * dz;
          candidates.push({
            gx,
            gy,
            wx,
            wz,
            score: distSq * (0.68 + Math.random() * 0.64),
          });
        }
      }

      candidates.sort((a, b) => a.score - b.score);

      const basePatchRadius =
        targetRemove > 1400 ? 2.75 : targetRemove > 450 ? 2.05 : targetRemove > 120 ? 1.45 : 0.95;

      for (const cand of candidates) {
        if (removedTotal >= targetRemove) break;
        if (this.dirtyCellCount <= minKeepCells) break;

        const idx = cand.gy * GRID_W + cand.gx;
        if (this.dirtGrid[idx]! < DIRT_CELL_THRESHOLD) continue;

        const remainingNeed = targetRemove - removedTotal;
        let patchRadius = basePatchRadius;
        if (remainingNeed < 50 || this.dirtyCellCount <= 45) {
          patchRadius = 0.72;
        } else if (remainingNeed < 180) {
          patchRadius = Math.min(patchRadius, 1.25);
        }

        const diskRes = this.erasePatchAt(cand.wx, cand.wz, patchRadius, minKeepCells);
        if (diskRes.removedGridDirt > 0) {
          removedTotal += diskRes.removedGridDirt;
          removedCellsTotal += diskRes.removedCells;
          if (cleanedSpots.length < 14) {
            cleanedSpots.push({ x: cand.wx, z: cand.wz });
          }
        }
      }

      // Ajuste fino si aún faltó una porción notable del objetivo
      if (removedTotal < targetRemove * 0.88 && this.dirtyCellCount > minKeepCells) {
        const res = this.cleanDirtyCellsSurgically(
          targetRemove - removedTotal,
          focusX,
          focusZ,
          minKeepCells,
          cleanedSpots,
        );
        removedTotal += res.removedGridDirt;
        removedCellsTotal += res.removedCells;
      }
    }

    if (this.dirtyCellCount <= 0) {
      this.clearAllImmediately();
    } else if (removedTotal > 0) {
      this.totalGridDirt = Math.max(0, this.totalGridDirt - removedTotal);
      if (this.totalGridDirt <= 1e-6) {
        this.recomputeGridStats();
      }
      this.textureDirty = true;
    }

    return {
      removedGridDirt: removedTotal,
      removedCells: removedCellsTotal,
      cleanedSpots,
    };
  }

  private erasePatchAt(
    worldX: number,
    worldZ: number,
    worldRadius: number,
    minKeepCells: number,
  ): { removedGridDirt: number; removedCells: number } {
    const gxCenter = this.worldXToGridX(worldX);
    const gyCenter = this.worldZToGridY(worldZ);
    const rx = (worldRadius / WORLD_WIDTH) * GRID_W;
    const ry = (worldRadius / WORLD_DEPTH) * GRID_H;

    const minGx = Math.max(0, Math.floor(gxCenter - rx));
    const maxGx = Math.min(GRID_W - 1, Math.ceil(gxCenter + rx));
    const minGy = Math.max(0, Math.floor(gyCenter - ry));
    const maxGy = Math.min(GRID_H - 1, Math.ceil(gyCenter + ry));

    let removedGridDirt = 0;
    let removedCells = 0;
    let stoppedByKeep = false;
    const clearedCoords: Array<[number, number]> = [];

    outer: for (let gy = minGy; gy <= maxGy; gy++) {
      const dy = (gy + 0.5 - gyCenter) / ry;
      const dy2 = dy * dy;
      if (dy2 > 1) continue;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const dx = (gx + 0.5 - gxCenter) / rx;
        if (dx * dx + dy2 > 1) continue;
        const idx = gy * GRID_W + gx;
        const current = this.dirtGrid[idx]!;
        if (current <= 0) continue;

        if (this.dirtyCellCount <= minKeepCells) {
          stoppedByKeep = true;
          break outer;
        }

        this.dirtGrid[idx] = 0;
        this.dirtyCellCount -= 1;
        removedGridDirt += current;
        removedCells += 1;
        clearedCoords.push([gx, gy]);
      }
    }

    if (removedCells > 0) {
      if (!stoppedByKeep) {
        const cx = this.worldXToCanvasX(worldX);
        const cy = this.worldZToCanvasY(worldZ);
        const cr = (worldRadius / WORLD_WIDTH) * CANVAS_W;

        this.ctx.save();
        this.ctx.globalCompositeOperation = 'destination-out';
        const grad = this.ctx.createRadialGradient(cx, cy, cr * 0.65, cx, cy, cr * 1.04);
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(0.82, 'rgba(0,0,0,0.92)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        this.ctx.fillStyle = grad;
        this.ctx.beginPath();
        this.ctx.arc(cx, cy, cr * 1.04, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();
      } else {
        const cellW = CANVAS_W / GRID_W;
        const cellH = CANVAS_H / GRID_H;
        for (const [gx, gy] of clearedCoords) {
          this.ctx.clearRect(gx * cellW - 0.8, gy * cellH - 0.8, cellW + 1.6, cellH + 1.6);
        }
      }
    }

    return { removedGridDirt, removedCells };
  }

  private cleanDirtyCellsSurgically(
    targetRemove: number,
    focusX: number,
    focusZ: number,
    minKeepCells: number,
    cleanedSpots: Array<{ x: number; z: number }>,
  ): { removedGridDirt: number; removedCells: number } {
    const dirtyCells: Array<{ gx: number; gy: number; idx: number; distSq: number }> = [];
    for (let i = 0; i < this.walkableIndices.length; i++) {
      const idx = this.walkableIndices[i]!;
      if (this.dirtGrid[idx]! < DIRT_CELL_THRESHOLD) continue;
      const gx = idx % GRID_W;
      const gy = Math.floor(idx / GRID_W);
      const wx = this.gridXToWorldX(gx + 0.5);
      const wz = this.gridYToWorldZ(gy + 0.5);
      const dx = wx - focusX;
      const dz = wz - focusZ;
      dirtyCells.push({ gx, gy, idx, distSq: dx * dx + dz * dz });
    }

    dirtyCells.sort((a, b) => a.distSq - b.distSq);

    const cellW = CANVAS_W / GRID_W;
    const cellH = CANVAS_H / GRID_H;
    let removedGridDirt = 0;
    let removedCells = 0;

    for (const cell of dirtyCells) {
      if (removedGridDirt >= targetRemove) break;
      if (this.dirtyCellCount <= minKeepCells) break;

      const current = this.dirtGrid[cell.idx]!;
      if (current <= 0) continue;

      this.dirtGrid[cell.idx] = 0;
      this.dirtyCellCount -= 1;
      removedGridDirt += current;
      removedCells += 1;

      this.ctx.clearRect(cell.gx * cellW - 0.8, cell.gy * cellH - 0.8, cellW + 1.6, cellH + 1.6);
      if (cleanedSpots.length < 14 && removedCells % 4 === 1) {
        cleanedSpots.push({
          x: this.gridXToWorldX(cell.gx + 0.5),
          z: this.gridYToWorldZ(cell.gy + 0.5),
        });
      }
    }

    return { removedGridDirt, removedCells };
  }

  /**
   * Limpia suavemente un área circular bajo el robot (o mini-robot) y retorna
   * las métricas exactas de suciedad eliminada y celdas sucias restantes.
   */
  public cleanAt(worldX: number, worldZ: number, worldRadius: number, isMop = false): CleanAtResult {
    const gxCenter = this.worldXToGridX(worldX);
    const gyCenter = this.worldZToGridY(worldZ);
    const rx = (worldRadius / WORLD_WIDTH) * GRID_W;
    const ry = (worldRadius / WORLD_DEPTH) * GRID_H;

    const minGx = Math.max(0, Math.floor(gxCenter - rx - 1));
    const maxGx = Math.min(GRID_W - 1, Math.ceil(gxCenter + rx + 1));
    const minGy = Math.max(0, Math.floor(gyCenter - ry - 1));
    const maxGy = Math.min(GRID_H - 1, Math.ceil(gyCenter + ry + 1));

    let removedGridDirt = 0;
    let removedCells = 0;

    for (let gy = minGy; gy <= maxGy; gy++) {
      const dy = (gy + 0.5 - gyCenter) / ry;
      const dy2 = dy * dy;
      if (dy2 > 1.05) continue;

      for (let gx = minGx; gx <= maxGx; gx++) {
        const dx = (gx + 0.5 - gxCenter) / rx;
        const dist2 = dx * dx + dy2;
        if (dist2 > 1) continue;

        const idx = gy * GRID_W + gx;
        const current = this.dirtGrid[idx]!;
        if (current <= 0) continue;

        const falloff = 1 - Math.sqrt(dist2);
        const clearFactor = isMop ? Math.min(1, falloff * 3.3) : Math.min(1, falloff * 2.35);
        const nextVal = current * (1 - clearFactor);
        const finalVal = nextVal < DIRT_CELL_THRESHOLD ? 0 : nextVal;
        if (finalVal < current) {
          removedGridDirt += current - finalVal;
          if (finalVal === 0) {
            this.dirtyCellCount = Math.max(0, this.dirtyCellCount - 1);
            removedCells += 1;
          }
          this.dirtGrid[idx] = finalVal;
        }
      }
    }

    if (removedGridDirt > 0) {
      if (this.dirtyCellCount <= 0) {
        this.clearAllImmediately();
      } else {
        this.totalGridDirt = Math.max(0, this.totalGridDirt - removedGridDirt);
        if (this.totalGridDirt <= 1e-6) {
          this.recomputeGridStats();
        }

        const cx = this.worldXToCanvasX(worldX);
        const cy = this.worldZToCanvasY(worldZ);
        const cr = (worldRadius / WORLD_WIDTH) * CANVAS_W;

        this.ctx.save();
        this.ctx.globalCompositeOperation = 'destination-out';
        const grad = this.ctx.createRadialGradient(
          cx,
          cy,
          cr * (isMop ? 0.65 : 0.52),
          cx,
          cy,
          cr,
        );
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(0.8, 'rgba(0,0,0,0.9)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        this.ctx.fillStyle = grad;
        this.ctx.beginPath();
        this.ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();

        this.textureDirty = true;
      }
    }

    return {
      removedGridDirt,
      removedCells,
      remainingGridDirt: this.totalGridDirt,
      remainingDirtyCells: this.dirtyCellCount,
    };
  }

  /**
   * Limpia instantáneamente un tramo amplio de pasillo (`CLEAN_BOMB` espuma expansiva).
   */
  public cleanAisleBlast(worldX: number, worldZ: number, radiusX: number, radiusZ: number): number {
    const gxCenter = this.worldXToGridX(worldX);
    const gyCenter = this.worldZToGridY(worldZ);
    const rx = (radiusX / WORLD_WIDTH) * GRID_W;
    const ry = (radiusZ / WORLD_DEPTH) * GRID_H;

    const minGx = Math.max(0, Math.floor(gxCenter - rx));
    const maxGx = Math.min(GRID_W - 1, Math.ceil(gxCenter + rx));
    const minGy = Math.max(0, Math.floor(gyCenter - ry));
    const maxGy = Math.min(GRID_H - 1, Math.ceil(gyCenter + ry));

    let removedGridDirt = 0;
    for (let gy = minGy; gy <= maxGy; gy++) {
      const dy = (gy + 0.5 - gyCenter) / ry;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const dx = (gx + 0.5 - gxCenter) / rx;
        if (dx * dx + dy * dy > 1.1) continue;
        const idx = gy * GRID_W + gx;
        const current = this.dirtGrid[idx]!;
        if (current > 0) {
          removedGridDirt += current;
          this.dirtGrid[idx] = 0;
          this.dirtyCellCount = Math.max(0, this.dirtyCellCount - 1);
        }
      }
    }

    if (removedGridDirt > 0) {
      if (this.dirtyCellCount <= 0) {
        this.clearAllImmediately();
      } else {
        this.totalGridDirt = Math.max(0, this.totalGridDirt - removedGridDirt);
        if (this.totalGridDirt <= 1e-6) {
          this.recomputeGridStats();
        }

        const cx = this.worldXToCanvasX(worldX);
        const cy = this.worldZToCanvasY(worldZ);
        const crx = (radiusX / WORLD_WIDTH) * CANVAS_W;
        const cry = (radiusZ / WORLD_DEPTH) * CANVAS_H;

        this.ctx.save();
        this.ctx.globalCompositeOperation = 'destination-out';
        this.ctx.beginPath();
        this.ctx.ellipse(cx, cy, crx, cry, 0, 0, Math.PI * 2);
        this.ctx.fillStyle = 'rgba(0,0,0,1)';
        this.ctx.fill();
        this.ctx.restore();

        this.textureDirty = true;
      }
    }

    return Math.round(removedGridDirt * this.dirtScoreScale);
  }

  /**
   * Busca el punto sucio más conveniente para guiar el Modo Automático inteligente.
   */
  public findNearestDirtyPoint(fromX: number, fromZ: number): { x: number; z: number } | null {
    let bestDistSq = Infinity;
    let bestGx = -1;
    let bestGy = -1;

    for (const stride of [3, 1]) {
      for (let gy = 0; gy < GRID_H; gy += stride) {
        const wz = this.gridYToWorldZ(gy + 0.5);
        const dz = wz - fromZ;
        for (let gx = 0; gx < GRID_W; gx += stride) {
          const idx = gy * GRID_W + gx;
          if (this.dirtGrid[idx]! < DIRT_CELL_THRESHOLD) continue;
          const wx = this.gridXToWorldX(gx + 0.5);
          const dx = wx - fromX;
          const aisleBias = Math.abs(dx) > 3.6 ? 22 : 0;
          const distSq = dx * dx + dz * dz + aisleBias;
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            bestGx = gx;
            bestGy = gy;
          }
        }
      }
      if (bestGx >= 0) break;
    }

    if (bestGx < 0 || bestGy < 0) return null;
    return {
      x: this.gridXToWorldX(bestGx + 0.5),
      z: this.gridYToWorldZ(bestGy + 0.5),
    };
  }

  /**
   * Devuelve una posición aleatoria caminable dentro del escenario ampliado.
   */
  public getRandomWalkablePoint(): { x: number; z: number } {
    if (this.walkableIndices.length > 0) {
      const idx =
        this.walkableIndices[Math.floor(Math.random() * this.walkableIndices.length)] ?? 0;
      const gx = idx % GRID_W;
      const gy = Math.floor(idx / GRID_W);
      return {
        x: this.gridXToWorldX(gx + 0.5),
        z: this.gridYToWorldZ(gy + 0.5),
      };
    }
    return { x: 0, z: 0 };
  }

  public getTotalGridDirt(): number {
    return this.totalGridDirt;
  }

  public getDirtyCellCount(): number {
    return this.dirtyCellCount;
  }

  public getWalkableCellCount(): number {
    return this.walkableIndices.length;
  }

  public getBaselineFullDirt(): number {
    return this.baselineFullDirt;
  }

  public getDirtLeft(): number {
    if (this.dirtyCellCount <= 0 || this.totalGridDirt <= 0) {
      return 0;
    }
    return Math.round(this.totalGridDirt * this.dirtScoreScale);
  }

  public getInitialDirt(): number {
    return this.initialDirtScore;
  }

  public getDirtPercent(): number {
    const left = this.getDirtLeft();
    if (this.initialDirtScore <= 0) return 0;
    return Math.min(100, Math.max(0, (left / this.initialDirtScore) * 100));
  }

  public clearAllImmediately(): void {
    this.dirtGrid.fill(0);
    this.totalGridDirt = 0;
    this.dirtyCellCount = 0;
    this.ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    this.textureDirty = true;
  }

  public flushTextureIfDirty(): void {
    if (this.textureDirty) {
      this.texture.needsUpdate = true;
      this.textureDirty = false;
    }
  }

  public dispose(): void {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    if (Array.isArray(this.mesh.material)) {
      this.mesh.material.forEach((m) => m.dispose());
    } else {
      this.mesh.material.dispose();
    }
  }

  private paintDirtBlob(
    worldX: number,
    worldZ: number,
    worldRadius: number,
    style: DirtStyle,
    intensity: number,
  ): void {
    const cx = this.worldXToCanvasX(worldX);
    const cy = this.worldZToCanvasY(worldZ);
    const cr = (worldRadius / WORLD_WIDTH) * CANVAS_W;

    const palette: Record<DirtStyle, [string, string, string]> = {
      mud: ['rgba(76, 46, 24, 0.92)', 'rgba(104, 65, 34, 0.78)', 'rgba(120, 79, 44, 0)'],
      lime: ['rgba(34, 197, 94, 0.85)', 'rgba(74, 222, 128, 0.65)', 'rgba(74, 222, 128, 0)'],
      orange: ['rgba(234, 88, 12, 0.85)', 'rgba(251, 146, 60, 0.65)', 'rgba(251, 146, 60, 0)'],
      berry: ['rgba(190, 24, 93, 0.85)', 'rgba(244, 114, 182, 0.62)', 'rgba(244, 114, 182, 0)'],
      cola: ['rgba(58, 28, 14, 0.88)', 'rgba(92, 49, 24, 0.66)', 'rgba(92, 49, 24, 0)'],
      oil: ['rgba(12, 14, 24, 0.96)', 'rgba(30, 41, 66, 0.88)', 'rgba(56, 189, 248, 0)'],
      paint_dark: ['rgba(24, 24, 32, 0.94)', 'rgba(63, 46, 36, 0.82)', 'rgba(63, 46, 36, 0)'],
      paint_cyan: ['rgba(8, 145, 178, 0.9)', 'rgba(34, 211, 238, 0.72)', 'rgba(34, 211, 238, 0)'],
      paint_magenta: ['rgba(162, 28, 175, 0.9)', 'rgba(232, 121, 249, 0.72)', 'rgba(232, 121, 249, 0)'],
      crumbs: ['rgba(120, 82, 42, 0.88)', 'rgba(161, 118, 68, 0.72)', 'rgba(161, 118, 68, 0)'],
    };
    const [inner, mid, outer] = palette[style];

    this.ctx.save();
    this.ctx.globalCompositeOperation = 'source-over';

    const lobes = style === 'crumbs' ? 2 : 3;
    for (let lobe = 0; lobe < lobes; lobe++) {
      const ox = lobe === 0 ? 0 : (Math.random() - 0.5) * cr * 0.45;
      const oy = lobe === 0 ? 0 : (Math.random() - 0.5) * cr * 0.45;
      const lr = cr * (lobe === 0 ? 0.94 : 0.46 + Math.random() * 0.22);

      const grad = this.ctx.createRadialGradient(
        cx + ox,
        cy + oy,
        lr * 0.12,
        cx + ox,
        cy + oy,
        lr,
      );
      grad.addColorStop(0, inner);
      grad.addColorStop(0.55, mid);
      grad.addColorStop(1, outer);
      this.ctx.fillStyle = grad;
      this.ctx.beginPath();
      this.ctx.arc(cx + ox, cy + oy, lr, 0, Math.PI * 2);
      this.ctx.fill();
    }

    // Reflejo brillante para charcos de aceite o pintura oscura
    if (style === 'oil' || style === 'paint_dark') {
      this.ctx.fillStyle =
        style === 'oil' ? 'rgba(99, 102, 241, 0.28)' : 'rgba(255, 255, 255, 0.24)';
      this.ctx.beginPath();
      this.ctx.ellipse(cx - cr * 0.22, cy - cr * 0.2, cr * 0.34, cr * 0.16, -0.45, 0, Math.PI * 2);
      this.ctx.fill();
    }

    // Motas / migajas / gotitas contenidas dentro del radio exacto de la celda
    this.ctx.fillStyle = inner;
    const dotCount = style === 'crumbs' ? 9 : 6;
    for (let d = 0; d < dotCount; d++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = cr * (style === 'crumbs' ? 0.22 + Math.random() * 0.58 : 0.35 + Math.random() * 0.48);
      const dr = 1.6 + Math.random() * 3.4;
      this.ctx.beginPath();
      this.ctx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, dr, 0, Math.PI * 2);
      this.ctx.fill();
    }
    this.ctx.restore();

    this.addGridDirtDisk(worldX, worldZ, worldRadius, intensity);
  }

  private addGridDirtDisk(
    worldX: number,
    worldZ: number,
    worldRadius: number,
    intensity: number,
  ): void {
    const gxCenter = this.worldXToGridX(worldX);
    const gyCenter = this.worldZToGridY(worldZ);
    const rx = (worldRadius / WORLD_WIDTH) * GRID_W;
    const ry = (worldRadius / WORLD_DEPTH) * GRID_H;

    const minGx = Math.max(0, Math.floor(gxCenter - rx));
    const maxGx = Math.min(GRID_W - 1, Math.ceil(gxCenter + rx));
    const minGy = Math.max(0, Math.floor(gyCenter - ry));
    const maxGy = Math.min(GRID_H - 1, Math.ceil(gyCenter + ry));

    let added = 0;
    for (let gy = minGy; gy <= maxGy; gy++) {
      const dy = (gy + 0.5 - gyCenter) / ry;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const idx = gy * GRID_W + gx;
        if (this.walkable[idx] === 0) continue;
        const dx = (gx + 0.5 - gxCenter) / rx;
        const d2 = dx * dx + dy * dy;
        if (d2 > 1) continue;
        const prev = this.dirtGrid[idx]!;
        const addVal = (1 - Math.sqrt(d2)) * intensity;
        if (addVal <= 0) continue;
        const candidate = Math.min(1, prev + addVal);
        const next = candidate < DIRT_CELL_THRESHOLD ? 0 : candidate;
        if (next > prev) {
          if (prev === 0 && next > 0) {
            this.dirtyCellCount += 1;
          }
          this.dirtGrid[idx] = next;
          added += next - prev;
        }
      }
    }
    this.totalGridDirt += added;
  }

  private maskOutNonWalkableCanvas(): void {
    this.ctx.save();
    this.ctx.globalCompositeOperation = 'destination-in';
    this.ctx.drawImage(this.walkableMaskCanvas, 0, 0);
    this.ctx.restore();
  }

  private recomputeGridStats(): void {
    let sum = 0;
    let count = 0;
    for (let i = 0; i < this.dirtGrid.length; i++) {
      const v = this.dirtGrid[i]!;
      if (v >= DIRT_CELL_THRESHOLD) {
        sum += v;
        count += 1;
      } else if (v > 0) {
        this.dirtGrid[i] = 0;
      }
    }
    this.totalGridDirt = sum;
    this.dirtyCellCount = count;
  }
}
