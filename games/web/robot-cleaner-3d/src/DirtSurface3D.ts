import * as THREE from 'three';
import { HALF_D, HALF_W, WORLD_DEPTH, WORLD_WIDTH } from './SupermarketScene';
import type { AisleObstacle } from './types';

const GRID_W = 120;
const GRID_H = 150;
const CANVAS_W = 768;
const CANVAS_H = 960;

/**
 * Superficie 3D dinámica de suciedad sobre las baldosas del supermercado:
 * - Mantiene una cuadrícula numérica exacta (`120x150`) sincronizada con una textura
 *   de alta resolución (`768x960`) que se borra suavemente al paso del robot y mini-robots.
 * - Excluye estrictamente las huellas de góndolas, estantes y cajas registradoras
 *   para garantizar que el contador `DIRT LEFT` pueda llegar al 0 exacto sin manchas inaccesibles.
 */
export class DirtSurface3D {
  public readonly mesh: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;

  private readonly walkable: Uint8Array;
  private readonly dirtGrid: Float32Array;

  private totalGridDirt = 0;
  private initialDirtScore = 10000;
  private dirtScoreScale = 1;
  private textureDirty = true;

  constructor(obstacles: readonly AisleObstacle[]) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = CANVAS_W;
    this.canvas.height = CANVAS_H;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el contexto 2D para DirtSurface3D.');
    }
    this.ctx = ctx;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;

    const geo = new THREE.PlaneGeometry(WORLD_WIDTH, WORLD_DEPTH);
    const mat = new THREE.MeshStandardMaterial({
      map: this.texture,
      transparent: true,
      roughness: 0.72,
      metalness: 0.04,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0.014;
    this.mesh.receiveShadow = true;

    this.walkable = new Uint8Array(GRID_W * GRID_H);
    this.dirtGrid = new Float32Array(GRID_W * GRID_H);

    this.buildWalkableMask(obstacles);
  }

  private buildWalkableMask(obstacles: readonly AisleObstacle[]): void {
    const wallMargin = 0.45;
    const obstacleMargin = 0.36;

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

  /**
   * Genera toda la suciedad inicial del nivel distribuida en los pasillos del supermercado.
   * Nivel 1 = 10,000 puntos; cada nivel incrementa complejidad y suciedad inicial.
   */
  public populateForLevel(level: number): void {
    this.ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    this.dirtGrid.fill(0);
    this.totalGridDirt = 0;

    this.initialDirtScore = 10000 + Math.max(0, level - 1) * 1500;

    // 1. Capa de polvo/barro disperso por todos los pasillos caminables
    const mudPatchCount = Math.min(260, 145 + level * 14);
    const spillPatchCount = Math.min(85, 36 + level * 5);

    const walkableIndices: number[] = [];
    for (let i = 0; i < this.walkable.length; i++) {
      if (this.walkable[i] === 1) walkableIndices.push(i);
    }

    const pickWalkablePoint = (): { x: number; z: number } => {
      const idx = walkableIndices[Math.floor(Math.random() * walkableIndices.length)] ?? 0;
      const gx = idx % GRID_W;
      const gy = Math.floor(idx / GRID_W);
      return {
        x: this.gridXToWorldX(gx + 0.5),
        z: this.gridYToWorldZ(gy + 0.5),
      };
    };

    // Manchas principales de barro y huellas en pasillos
    for (let i = 0; i < mudPatchCount; i++) {
      const pt = pickWalkablePoint();
      const radius = 0.65 + Math.random() * 1.15;
      this.paintDirtBlob(pt.x, pt.z, radius, 'mud', 0.85);
    }

    // Derrames coloridos de supermercado (jugo, soda verde, jarabe naranja, salsa berry)
    const spillKinds: Array<'lime' | 'orange' | 'berry' | 'cola'> = [
      'lime',
      'orange',
      'berry',
      'cola',
    ];
    for (let i = 0; i < spillPatchCount; i++) {
      const pt = pickWalkablePoint();
      const radius = 0.55 + Math.random() * 0.95;
      const kind = spillKinds[i % spillKinds.length]!;
      this.paintDirtBlob(pt.x, pt.z, radius, kind, 0.92);
    }

    // Limpiar visualmente cualquier borde que haya invadido una celda no caminable
    this.maskOutNonWalkableCanvas();

    // Recalcular suma exacta y calibrar escala para empezar exactamente en `initialDirtScore`
    this.recomputeTotalGridDirt();
    this.dirtScoreScale =
      this.totalGridDirt > 0.001 ? this.initialDirtScore / this.totalGridDirt : 1;
    this.textureDirty = true;
  }

  /**
   * Añade una mancha grande de barro o derrame (sabotajes `MUD_SPLASH` o `TRASH_RAIN`)
   * incrementando en tiempo real el contador `DIRT LEFT`.
   */
  public addMudSplat(
    worldX: number,
    worldZ: number,
    radius: number,
    style: 'mud' | 'lime' | 'orange' | 'berry' | 'cola' = 'mud',
  ): number {
    const before = this.totalGridDirt;
    this.paintDirtBlob(worldX, worldZ, radius, style, 0.98);
    // Salpicaduras secundarias alrededor
    for (let i = 0; i < 4; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = radius * (0.6 + Math.random() * 0.55);
      this.paintDirtBlob(
        worldX + Math.cos(ang) * dist,
        worldZ + Math.sin(ang) * dist,
        radius * (0.25 + Math.random() * 0.2),
        style,
        0.9,
      );
    }
    this.maskOutNonWalkableCanvas();
    this.recomputeTotalGridDirt();
    this.textureDirty = true;
    return Math.round((this.totalGridDirt - before) * this.dirtScoreScale);
  }

  /**
   * Limpia suavemente un área circular bajo el robot (o mini-robot) y retorna
   * la cantidad de puntos de suciedad eliminados.
   */
  public cleanAt(worldX: number, worldZ: number, worldRadius: number, isMop = false): number {
    const gxCenter = this.worldXToGridX(worldX);
    const gyCenter = this.worldZToGridY(worldZ);
    const rx = (worldRadius / WORLD_WIDTH) * GRID_W;
    const ry = (worldRadius / WORLD_DEPTH) * GRID_H;

    const minGx = Math.max(0, Math.floor(gxCenter - rx - 1));
    const maxGx = Math.min(GRID_W - 1, Math.ceil(gxCenter + rx + 1));
    const minGy = Math.max(0, Math.floor(gyCenter - ry - 1));
    const maxGy = Math.min(GRID_H - 1, Math.ceil(gyCenter + ry + 1));

    let removedGridDirt = 0;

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
        const clearFactor = isMop ? Math.min(1, falloff * 3.2) : Math.min(1, falloff * 2.2);
        const nextVal = current * (1 - clearFactor);
        const finalVal = nextVal < 0.08 ? 0 : nextVal;
        removedGridDirt += current - finalVal;
        this.dirtGrid[idx] = finalVal;
      }
    }

    if (removedGridDirt > 0) {
      this.totalGridDirt = Math.max(0, this.totalGridDirt - removedGridDirt);

      // Borrado suave con destination-out sobre la textura 3D
      const cx = this.worldXToCanvasX(worldX);
      const cy = this.worldZToCanvasY(worldZ);
      const cr = (worldRadius / WORLD_WIDTH) * CANVAS_W;

      this.ctx.save();
      this.ctx.globalCompositeOperation = 'destination-out';
      const grad = this.ctx.createRadialGradient(cx, cy, cr * (isMop ? 0.55 : 0.35), cx, cy, cr);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.75, 'rgba(0,0,0,0.88)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      this.ctx.fillStyle = grad;
      this.ctx.beginPath();
      this.ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.restore();

      this.textureDirty = true;
    }

    return removedGridDirt * this.dirtScoreScale;
  }

  /**
   * Limpia instantáneamente un tramo completo de pasillo (`CLEAN_BOMB` espuma expansiva).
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
        }
      }
    }

    if (removedGridDirt > 0) {
      this.totalGridDirt = Math.max(0, this.totalGridDirt - removedGridDirt);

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

    return Math.round(removedGridDirt * this.dirtScoreScale);
  }

  /**
   * Busca el punto sucio más conveniente para guiar el Modo Automático inteligente.
   */
  public findNearestDirtyPoint(fromX: number, fromZ: number): { x: number; z: number } | null {
    let bestDistSq = Infinity;
    let bestGx = -1;
    let bestGy = -1;

    // Barrido rápido con stride 2 (y fallback stride 1 si queda poca suciedad)
    for (const stride of [2, 1]) {
      for (let gy = 0; gy < GRID_H; gy += stride) {
        const wz = this.gridYToWorldZ(gy + 0.5);
        const dz = wz - fromZ;
        for (let gx = 0; gx < GRID_W; gx += stride) {
          const idx = gy * GRID_W + gx;
          if (this.dirtGrid[idx]! < 0.12) continue;
          const wx = this.gridXToWorldX(gx + 0.5);
          const dx = wx - fromX;
          // Pequeña preferencia por seguir en el mismo pasillo (eje X cercano)
          const aisleBias = Math.abs(dx) > 3.2 ? 18 : 0;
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
   * Devuelve una posición aleatoria caminable dentro de los pasillos del supermercado.
   */
  public getRandomWalkablePoint(): { x: number; z: number } {
    for (let attempt = 0; attempt < 60; attempt++) {
      const gx = Math.floor(Math.random() * GRID_W);
      const gy = Math.floor(Math.random() * GRID_H);
      if (this.walkable[gy * GRID_W + gx] === 1) {
        return {
          x: this.gridXToWorldX(gx + 0.5),
          z: this.gridYToWorldZ(gy + 0.5),
        };
      }
    }
    return { x: 0, z: 0 };
  }

  public getDirtLeft(): number {
    const raw = this.totalGridDirt * this.dirtScoreScale;
    // Evitar píxeles residuales invisibles que impidan completar el piso
    if (raw < Math.max(25, this.initialDirtScore * 0.0035)) {
      return 0;
    }
    return Math.round(raw);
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
    this.ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    this.textureDirty = true;
  }

  /**
   * Sube la textura a GPU únicamente si cambió en este fotograma (60 FPS estables).
   */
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
    style: 'mud' | 'lime' | 'orange' | 'berry' | 'cola',
    intensity: number,
  ): void {
    const cx = this.worldXToCanvasX(worldX);
    const cy = this.worldZToCanvasY(worldZ);
    const cr = (worldRadius / WORLD_WIDTH) * CANVAS_W;

    const palette: Record<typeof style, [string, string, string]> = {
      mud: ['rgba(76, 46, 24, 0.92)', 'rgba(104, 65, 34, 0.78)', 'rgba(120, 79, 44, 0)'],
      lime: ['rgba(34, 197, 94, 0.85)', 'rgba(74, 222, 128, 0.65)', 'rgba(74, 222, 128, 0)'],
      orange: ['rgba(234, 88, 12, 0.85)', 'rgba(251, 146, 60, 0.65)', 'rgba(251, 146, 60, 0)'],
      berry: ['rgba(190, 24, 93, 0.85)', 'rgba(244, 114, 182, 0.62)', 'rgba(244, 114, 182, 0)'],
      cola: ['rgba(58, 28, 14, 0.88)', 'rgba(92, 49, 24, 0.66)', 'rgba(92, 49, 24, 0)'],
    };
    const [inner, mid, outer] = palette[style];

    this.ctx.save();
    this.ctx.globalCompositeOperation = 'source-over';

    // Forma orgánica con 3 lóbulos superpuestos
    for (let lobe = 0; lobe < 3; lobe++) {
      const ox = lobe === 0 ? 0 : (Math.random() - 0.5) * cr * 0.7;
      const oy = lobe === 0 ? 0 : (Math.random() - 0.5) * cr * 0.7;
      const lr = cr * (lobe === 0 ? 1 : 0.55 + Math.random() * 0.35);

      const grad = this.ctx.createRadialGradient(cx + ox, cy + oy, lr * 0.12, cx + ox, cy + oy, lr);
      grad.addColorStop(0, inner);
      grad.addColorStop(0.55, mid);
      grad.addColorStop(1, outer);
      this.ctx.fillStyle = grad;
      this.ctx.beginPath();
      this.ctx.arc(cx + ox, cy + oy, lr, 0, Math.PI * 2);
      this.ctx.fill();
    }

    // Motas oscuras / gotitas realistas
    this.ctx.fillStyle = inner;
    for (let d = 0; d < 6; d++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = cr * (0.7 + Math.random() * 0.55);
      const dr = 2 + Math.random() * 4.5;
      this.ctx.beginPath();
      this.ctx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, dr, 0, Math.PI * 2);
      this.ctx.fill();
    }
    this.ctx.restore();

    // Actualizar cuadrícula numérica solo en celdas caminables
    const gxCenter = this.worldXToGridX(worldX);
    const gyCenter = this.worldZToGridY(worldZ);
    const rx = (worldRadius / WORLD_WIDTH) * GRID_W;
    const ry = (worldRadius / WORLD_DEPTH) * GRID_H;

    const minGx = Math.max(0, Math.floor(gxCenter - rx));
    const maxGx = Math.min(GRID_W - 1, Math.ceil(gxCenter + rx));
    const minGy = Math.max(0, Math.floor(gyCenter - ry));
    const maxGy = Math.min(GRID_H - 1, Math.ceil(gyCenter + ry));

    for (let gy = minGy; gy <= maxGy; gy++) {
      const dy = (gy + 0.5 - gyCenter) / ry;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const idx = gy * GRID_W + gx;
        if (this.walkable[idx] === 0) continue;
        const dx = (gx + 0.5 - gxCenter) / rx;
        const d2 = dx * dx + dy * dy;
        if (d2 > 1) continue;
        const addVal = (1 - Math.sqrt(d2)) * intensity;
        this.dirtGrid[idx] = Math.min(1, this.dirtGrid[idx]! + addVal);
      }
    }
  }

  private maskOutNonWalkableCanvas(): void {
    const cellW = CANVAS_W / GRID_W;
    const cellH = CANVAS_H / GRID_H;
    this.ctx.save();
    this.ctx.globalCompositeOperation = 'destination-out';
    this.ctx.fillStyle = '#000';
    for (let gy = 0; gy < GRID_H; gy++) {
      for (let gx = 0; gx < GRID_W; gx++) {
        if (this.walkable[gy * GRID_W + gx] === 0) {
          this.ctx.fillRect(gx * cellW - 0.5, gy * cellH - 0.5, cellW + 1, cellH + 1);
        }
      }
    }
    this.ctx.restore();
  }

  private recomputeTotalGridDirt(): void {
    let sum = 0;
    for (let i = 0; i < this.dirtGrid.length; i++) {
      sum += this.dirtGrid[i]!;
    }
    this.totalGridDirt = sum;
  }
}
