/**
 * Capa física y visual de suciedad en tiempo real (`DirtSurface`).
 * Combina un Canvas offscreen de alta resolución (`destination-out` para borrar, `source-over` para ensuciar)
 * con una malla espacial sincronizada (`62 x 98` celdas) para que el contador `DIRT LEFT` refleje
 * al instante la suciedad real restante en pantalla a 60 FPS sin leer píxeles de GPU (`getImageData`).
 */
export class DirtSurface {
  public readonly arenaLeft = 22;
  public readonly arenaTop = 148;
  public readonly arenaWidth = 496;
  public readonly arenaHeight = 788;

  private readonly cols = 62;
  private readonly rows = 98;
  private readonly cellW: number;
  private readonly cellH: number;
  private readonly cells: Float32Array;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly dpr = 2;

  private initialDirt = 10_000;
  private totalDirt = 10_000;

  constructor() {
    this.cellW = this.arenaWidth / this.cols;
    this.cellH = this.arenaHeight / this.rows;
    this.cells = new Float32Array(this.cols * this.rows);

    this.canvas = document.createElement('canvas');
    this.canvas.width = this.arenaWidth * this.dpr;
    this.canvas.height = this.arenaHeight * this.dpr;
    const context = this.canvas.getContext('2d');
    if (!context) {
      throw new Error('No se pudo inicializar el lienzo 2D de suciedad.');
    }
    this.ctx = context;
    this.ctx.scale(this.dpr, this.dpr);
  }

  public get arenaRight(): number {
    return this.arenaLeft + this.arenaWidth;
  }

  public get arenaBottom(): number {
    return this.arenaTop + this.arenaHeight;
  }

  public getInitialDirt(): number {
    return this.initialDirt;
  }

  public getDirtLeft(): number {
    return Math.max(0, Math.ceil(this.totalDirt));
  }

  public getDirtPercent(): number {
    if (this.initialDirt <= 0) return 0;
    return Math.max(0, Math.min(100, (this.totalDirt / this.initialDirt) * 100));
  }

  /**
   * Genera un nuevo piso cubierto de polvo, manchas de barro, derrames y pisadas
   * escalando progresivamente `DIRT LEFT` según el nivel (`10,000` en Nivel 1, `+2,500` por nivel).
   */
  public generateForLevel(level: number): void {
    const safeLevel = Math.max(1, Math.floor(level));
    this.initialDirt = 10_000 + (safeLevel - 1) * 2_500;

    // 1. Pintar capa visual rica de polvo, derrames y charcos de barro en el canvas offscreen
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, this.arenaWidth, this.arenaHeight);

    // Película base de polvo opaco sobre las baldosas
    ctx.fillStyle = 'rgba(78, 63, 46, 0.56)';
    ctx.fillRect(0, 0, this.arenaWidth, this.arenaHeight);

    // Vetas orgánicas de polvo y tráfico de supermercado/mansión
    const puddleCount = 26 + Math.min(28, safeLevel * 3);
    const hotspots: Array<{ x: number; y: number; r: number; weight: number }> = [];

    for (let i = 0; i < puddleCount; i++) {
      const x = 24 + Math.random() * (this.arenaWidth - 48);
      const y = 24 + Math.random() * (this.arenaHeight - 48);
      const r = 28 + Math.random() * 52;
      hotspots.push({ x, y, r, weight: 0.9 + Math.random() * 1.1 });

      const grad = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
      const isSpill = i % 4 === 0;
      if (isSpill) {
        grad.addColorStop(0, 'rgba(92, 54, 28, 0.85)');
        grad.addColorStop(0.65, 'rgba(110, 72, 38, 0.58)');
        grad.addColorStop(1, 'rgba(92, 54, 28, 0)');
      } else {
        grad.addColorStop(0, 'rgba(66, 46, 30, 0.88)');
        grad.addColorStop(0.6, 'rgba(84, 62, 42, 0.55)');
        grad.addColorStop(1, 'rgba(66, 46, 30, 0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pisadas de barro y motas oscuras para textura realista
    const speckCount = 260 + Math.min(220, safeLevel * 20);
    for (let i = 0; i < speckCount; i++) {
      const sx = 8 + Math.random() * (this.arenaWidth - 16);
      const sy = 8 + Math.random() * (this.arenaHeight - 16);
      const sr = 2.2 + Math.random() * 5.8;
      ctx.fillStyle =
        i % 3 === 0 ? 'rgba(48, 33, 21, 0.78)' : 'rgba(104, 81, 56, 0.65)';
      ctx.beginPath();
      ctx.ellipse(
        sx,
        sy,
        sr,
        sr * (0.55 + Math.random() * 0.5),
        Math.random() * Math.PI,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    ctx.restore();

    // 2. Poblar la cuadrícula espacial con pesos alineados a las manchas visuales
    let rawSum = 0;
    for (let r = 0; r < this.rows; r++) {
      const cy = (r + 0.5) * this.cellH;
      for (let c = 0; c < this.cols; c++) {
        const cx = (c + 0.5) * this.cellW;
        let density = 1.0;
        for (let h = 0; h < hotspots.length; h++) {
          const hs = hotspots[h]!;
          const dx = cx - hs.x;
          const dy = cy - hs.y;
          const distSq = dx * dx + dy * dy;
          const radSq = hs.r * hs.r;
          if (distSq < radSq) {
            density += (1 - distSq / radSq) * hs.weight;
          }
        }
        const idx = r * this.cols + c;
        this.cells[idx] = density;
        rawSum += density;
      }
    }

    // Normalizar para que la suma inicial sea exactamente `this.initialDirt`
    const scale = rawSum > 0 ? this.initialDirt / rawSum : 1;
    let exactTotal = 0;
    for (let i = 0; i < this.cells.length; i++) {
      const val = this.cells[i]! * scale;
      this.cells[i] = val;
      exactTotal += val;
    }
    this.totalDirt = exactTotal;
  }

  /**
   * Dibuja la capa de suciedad actual sobre el canvas principal del escenario.
   */
  public drawOnto(targetCtx: CanvasRenderingContext2D): void {
    targetCtx.drawImage(
      this.canvas,
      this.arenaLeft,
      this.arenaTop,
      this.arenaWidth,
      this.arenaHeight,
    );
  }

  /**
   * Aspira/borra suciedad en un área circular alrededor de `(worldX, worldY)`.
   * Retorna cuántas unidades de suciedad se eliminaron en este paso.
   */
  public cleanCircle(worldX: number, worldY: number, radius: number, strength = 1): number {
    const lx = worldX - this.arenaLeft;
    const ly = worldY - this.arenaTop;

    // Borrado visual suave en el canvas offscreen
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const grad = ctx.createRadialGradient(lx, ly, radius * 0.52, lx, ly, radius * 1.08);
    const alpha = Math.min(1, 0.88 * strength);
    grad.addColorStop(0, `rgba(0, 0, 0, ${alpha})`);
    grad.addColorStop(0.78, `rgba(0, 0, 0, ${alpha * 0.82})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(lx, ly, radius * 1.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Actualización sincronizada de celdas espaciales
    const minC = Math.max(0, Math.floor((lx - radius) / this.cellW));
    const maxC = Math.min(this.cols - 1, Math.floor((lx + radius) / this.cellW));
    const minR = Math.max(0, Math.floor((ly - radius) / this.cellH));
    const maxR = Math.min(this.rows - 1, Math.floor((ly + radius) / this.cellH));
    const radSq = radius * radius;

    let removed = 0;
    for (let r = minR; r <= maxR; r++) {
      const cy = (r + 0.5) * this.cellH;
      const dy = cy - ly;
      for (let c = minC; c <= maxC; c++) {
        const cx = (c + 0.5) * this.cellW;
        const dx = cx - lx;
        const distSq = dx * dx + dy * dy;
        if (distSq <= radSq) {
          const idx = r * this.cols + c;
          const current = this.cells[idx]!;
          if (current > 0) {
            const falloff = distSq <= radSq * 0.65 ? 1 : 1 - (distSq / radSq - 0.65) / 0.35;
            const delta = Math.min(current, current * Math.min(1, falloff * strength));
            const finalDelta = current - delta < 0.08 ? current : delta;
            this.cells[idx] = current - finalDelta;
            removed += finalDelta;
          }
        }
      }
    }

    if (removed > 0) {
      this.totalDirt = Math.max(0, this.totalDirt - removed);
      this.checkAutoSparkleFinish();
    }
    return removed;
  }

  /**
   * Modo Mopa Gigante (`MOP_MODE`): limpia una franja transversal ancha perpendicular al avance del robot.
   */
  public cleanMopBar(
    worldX: number,
    worldY: number,
    headingAngle: number,
    halfWidth: number,
    thickness: number,
  ): number {
    const perpX = -Math.sin(headingAngle);
    const perpY = Math.cos(headingAngle);
    let removed = 0;
    const steps = 5;
    for (let i = -steps; i <= steps; i++) {
      const t = (i / steps) * halfWidth;
      removed += this.cleanCircle(worldX + perpX * t, worldY + perpY * t, thickness, 1);
    }
    return removed;
  }

  /**
   * Bomba de Espuma (`CLEAN_BOMB`): limpia instantáneamente un área circular enorme
   * garantizando al menos `-targetCleanAmount` (por defecto `-1,500`) de suciedad real.
   */
  public triggerCleanBomb(worldX: number, worldY: number, targetCleanAmount = 1_500): number {
    let removed = this.cleanCircle(worldX, worldY, 138, 1);

    // Si en ese punto ya estaba parcialmente limpio, la onda expansiva de espuma alcanza manchas adicionales
    let extraAttempts = 0;
    while (removed < targetCleanAmount && this.totalDirt > 0 && extraAttempts < 6) {
      extraAttempts++;
      const dirtySpot = this.findDirtiestSpot();
      if (!dirtySpot) break;
      removed += this.cleanCircle(dirtySpot.x, dirtySpot.y, 72, 1);
    }

    this.checkAutoSparkleFinish();
    return removed;
  }

  /**
   * Salpicadura de Barro (`MUD_SPLASH`): pinta una mancha grande de lodo oscuro
   * sobre el piso (preferiblemente zonas limpias) aumentando `DIRT LEFT`.
   */
  public addMudSplat(worldX: number, worldY: number, radius: number, dirtAmount: number): void {
    const lx = Math.max(radius * 0.6, Math.min(this.arenaWidth - radius * 0.6, worldX - this.arenaLeft));
    const ly = Math.max(radius * 0.6, Math.min(this.arenaHeight - radius * 0.6, worldY - this.arenaTop));

    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';

    // Mancha central orgánica de barro brillante
    const grad = ctx.createRadialGradient(lx, ly, radius * 0.15, lx, ly, radius);
    grad.addColorStop(0, 'rgba(68, 40, 18, 0.95)');
    grad.addColorStop(0.68, 'rgba(92, 55, 25, 0.86)');
    grad.addColorStop(0.92, 'rgba(72, 43, 20, 0.45)');
    grad.addColorStop(1, 'rgba(72, 43, 20, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(lx, ly, radius, 0, Math.PI * 2);
    ctx.fill();

    // Gotas secundarias de salpicadura alrededor
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2 + Math.random() * 0.5;
      const dist = radius * (0.62 + Math.random() * 0.45);
      const dx = lx + Math.cos(ang) * dist;
      const dy = ly + Math.sin(ang) * dist;
      const dr = radius * (0.16 + Math.random() * 0.18);
      ctx.fillStyle = 'rgba(74, 44, 20, 0.88)';
      ctx.beginPath();
      ctx.arc(dx, dy, dr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Reflejo húmedo sutil encima del lodo
    ctx.fillStyle = 'rgba(255, 235, 205, 0.16)';
    ctx.beginPath();
    ctx.ellipse(lx - radius * 0.22, ly - radius * 0.22, radius * 0.28, radius * 0.14, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    this.distributeDirtToGrid(lx, ly, radius, dirtAmount);
  }

  /**
   * Lluvia de Basura (`TRASH_RAIN`): estampa papeles arrugados, vasos y envoltorios en el suelo
   * incrementando `DIRT LEFT` para que el robot deba aspirarlos.
   */
  public addTrashPiece(
    worldX: number,
    worldY: number,
    dirtAmount: number,
    variant: number,
  ): void {
    const lx = Math.max(14, Math.min(this.arenaWidth - 14, worldX - this.arenaLeft));
    const ly = Math.max(14, Math.min(this.arenaHeight - 14, worldY - this.arenaTop));

    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.translate(lx, ly);
    ctx.rotate((variant * 1.7) % (Math.PI * 2));

    // Sombra bajo la basura
    ctx.fillStyle = 'rgba(25, 18, 12, 0.55)';
    ctx.beginPath();
    ctx.ellipse(2, 3, 12, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    const mod = variant % 3;
    if (mod === 0) {
      // Papel arrugado
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-9, -5);
      ctx.lineTo(2, -9);
      ctx.lineTo(10, -2);
      ctx.lineTo(7, 8);
      ctx.lineTo(-4, 9);
      ctx.lineTo(-10, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (mod === 1) {
      // Envoltorio colorido de snack
      ctx.fillStyle = '#f97316';
      ctx.fillRect(-10, -6, 20, 12);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-4, -6, 8, 12);
    } else {
      // Vaso derramado + mancha
      ctx.fillStyle = 'rgba(92, 54, 28, 0.72)';
      ctx.beginPath();
      ctx.arc(5, 3, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.moveTo(-9, -6);
      ctx.lineTo(5, -4);
      ctx.lineTo(3, 5);
      ctx.lineTo(-9, 6);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
    this.distributeDirtToGrid(lx, ly, 18, dirtAmount);
  }

  /**
   * Busca una zona limpia (o aleatoria) ideal para que `MUD_SPLASH` ensucie donde más duele.
   */
  public findCleanestSpot(): { x: number; y: number } {
    let bestX = this.arenaLeft + this.arenaWidth * 0.5;
    let bestY = this.arenaTop + this.arenaHeight * 0.5;
    let lowestDirt = Number.POSITIVE_INFINITY;

    for (let sample = 0; sample < 18; sample++) {
      const c = 4 + Math.floor(Math.random() * (this.cols - 8));
      const r = 4 + Math.floor(Math.random() * (this.rows - 8));
      const val = this.cells[r * this.cols + c]!;
      if (val < lowestDirt) {
        lowestDirt = val;
        bestX = this.arenaLeft + (c + 0.5) * this.cellW;
        bestY = this.arenaTop + (r + 0.5) * this.cellH;
      }
    }
    return { x: bestX, y: bestY };
  }

  /**
   * Encuentra un parche con suciedad pendiente cercano a `(fromX, fromY)` para guiar
   * el Piloto Automático inteligente y los Mini-Robots de `ROBOT_SQUAD`.
   */
  public findDirtyTargetNear(fromX: number, fromY: number): { x: number; y: number } | null {
    if (this.totalDirt <= 0) return null;

    let bestScore = -1;
    let bestC = -1;
    let bestR = -1;

    // Barrido por bloques 2x2 para máxima velocidad en 60 FPS
    for (let r = 0; r < this.rows; r += 2) {
      const wy = this.arenaTop + (r + 0.5) * this.cellH;
      for (let c = 0; c < this.cols; c += 2) {
        const val = this.cells[r * this.cols + c]!;
        if (val <= 0.12) continue;
        const wx = this.arenaLeft + (c + 0.5) * this.cellW;
        const dist = Math.hypot(wx - fromX, wy - fromY);
        const score = (val + 1.5) / (38 + dist * 0.85);
        if (score > bestScore) {
          bestScore = score;
          bestC = c;
          bestR = r;
        }
      }
    }

    if (bestC >= 0 && bestR >= 0) {
      return {
        x: this.arenaLeft + (bestC + 0.5) * this.cellW,
        y: this.arenaTop + (bestR + 0.5) * this.cellH,
      };
    }

    return this.findDirtiestSpot();
  }

  public findDirtiestSpot(): { x: number; y: number } | null {
    let maxVal = 0;
    let maxIdx = -1;
    for (let i = 0; i < this.cells.length; i++) {
      const v = this.cells[i]!;
      if (v > maxVal) {
        maxVal = v;
        maxIdx = i;
      }
    }
    if (maxIdx < 0) return null;
    const r = Math.floor(maxIdx / this.cols);
    const c = maxIdx % this.cols;
    return {
      x: this.arenaLeft + (c + 0.5) * this.cellW,
      y: this.arenaTop + (r + 0.5) * this.cellH,
    };
  }

  private distributeDirtToGrid(lx: number, ly: number, radius: number, dirtAmount: number): void {
    if (dirtAmount <= 0) return;

    const minC = Math.max(0, Math.floor((lx - radius) / this.cellW));
    const maxC = Math.min(this.cols - 1, Math.floor((lx + radius) / this.cellW));
    const minR = Math.max(0, Math.floor((ly - radius) / this.cellH));
    const maxR = Math.min(this.rows - 1, Math.floor((ly + radius) / this.cellH));
    const radSq = radius * radius;

    const weights: Array<{ idx: number; w: number }> = [];
    let weightSum = 0;

    for (let r = minR; r <= maxR; r++) {
      const cy = (r + 0.5) * this.cellH;
      const dy = cy - ly;
      for (let c = minC; c <= maxC; c++) {
        const cx = (c + 0.5) * this.cellW;
        const dx = cx - lx;
        const distSq = dx * dx + dy * dy;
        if (distSq <= radSq) {
          const w = 1 - (distSq / radSq) * 0.6;
          weights.push({ idx: r * this.cols + c, w });
          weightSum += w;
        }
      }
    }

    if (weightSum <= 0) return;
    for (const item of weights) {
      const add = (item.w / weightSum) * dirtAmount;
      this.cells[item.idx] = this.cells[item.idx]! + add;
    }
    this.totalDirt += dirtAmount;
    if (this.totalDirt > this.initialDirt) {
      this.initialDirt = Math.ceil(this.totalDirt);
    }
  }

  /**
   * Cuando resta menos del 0.45% (migajas invisibles en bordes), completa automáticamente
   * el brillo final para evitar que el jugador quede buscando 1 píxel residual.
   */
  private checkAutoSparkleFinish(): void {
    const threshold = Math.max(45, this.initialDirt * 0.0045);
    if (this.totalDirt > 0 && this.totalDirt <= threshold) {
      this.cells.fill(0);
      this.totalDirt = 0;
      this.ctx.clearRect(0, 0, this.arenaWidth, this.arenaHeight);
    }
  }
}
