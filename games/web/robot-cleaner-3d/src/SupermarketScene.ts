import * as THREE from 'three';
import type { AisleObstacle } from './types';

export const WORLD_WIDTH = 24;
export const WORLD_DEPTH = 30;
export const HALF_W = WORLD_WIDTH / 2;
export const HALF_D = WORLD_DEPTH / 2;

export const AISLE_CENTERS_X = [-8.0, 0.0, 8.0] as const;
export const CORRIDOR_CENTERS_Z = [-11.9, -0.3, 10.6] as const;

export interface SupermarketBuildResult {
  group: THREE.Group;
  obstacles: AisleObstacle[];
  floorMesh: THREE.Mesh;
  shelfDropPoints: Array<{ x: number; y: number; z: number }>;
  dispose: () => void;
}

const PRODUCT_COLORS = [
  0xef4444, // rojo cereal
  0xf97316, // naranja jugo
  0xfacc15, // amarillo snack
  0x22c55e, // verde manzana
  0x06b6d4, // cian agua
  0x3b82f6, // azul soda
  0x8b5cf6, // violeta galletas
  0xec4899, // rosa yogur
  0xf43f5e, // coral salsa
  0x14b8a6, // turquesa menta
  0xf59e0b, // ámbar miel
  0xf8fafc, // blanco leche
];

/**
 * Genera una textura procedural nítida de baldosas brillantes de supermercado.
 */
function createFloorTileTexture(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  // Base crema/marfil luminosa de supermercado limpio
  ctx.fillStyle = '#edf2f7';
  ctx.fillRect(0, 0, size, size);

  const tiles = 4;
  const step = size / tiles;

  for (let row = 0; row < tiles; row++) {
    for (let col = 0; col < tiles; col++) {
      const isAlt = (row + col) % 2 === 0;
      const grad = ctx.createLinearGradient(
        col * step,
        row * step,
        (col + 1) * step,
        (row + 1) * step,
      );
      if (isAlt) {
        grad.addColorStop(0, '#f8fafc');
        grad.addColorStop(1, '#e6eef6');
      } else {
        grad.addColorStop(0, '#eff6ff');
        grad.addColorStop(1, '#dde8f3');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(col * step + 2, row * step + 2, step - 4, step - 4);

      // Brillo sutil diagonal en la cerámica
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.beginPath();
      ctx.moveTo(col * step + 6, row * step + 6);
      ctx.lineTo(col * step + step * 0.55, row * step + 6);
      ctx.lineTo(col * step + 6, row * step + step * 0.55);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Líneas de junta de baldosas definidas
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  for (let i = 0; i <= tiles; i++) {
    const pos = i * step;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(WORLD_WIDTH / 3, WORLD_DEPTH / 3);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  // Mapa de rugosidad: baldosas pulidas brillantes, juntas ligeramente mates
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#383838'; // ~0.22 roughness (brillante)
  rctx.fillRect(0, 0, size, size);
  rctx.strokeStyle = '#c8c8c8'; // juntas más mates
  rctx.lineWidth = 5;
  for (let i = 0; i <= tiles; i++) {
    const pos = i * step;
    rctx.beginPath();
    rctx.moveTo(pos, 0);
    rctx.lineTo(pos, size);
    rctx.stroke();
    rctx.beginPath();
    rctx.moveTo(0, pos);
    rctx.lineTo(size, pos);
    rctx.stroke();
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(WORLD_WIDTH / 3, WORLD_DEPTH / 3);

  return { map, roughnessMap };
}

/**
 * Crea la textura de un cartel de pasillo colgante estilo supermercado arcade.
 */
function createAisleSignTexture(
  aisleNumber: string,
  subtitle: string,
  accentHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  // Fondo marino brillante con borde neón
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 160);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 126, 160);
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 150, 512, 10);

  // Número grande de pasillo
  ctx.fillStyle = '#090d16';
  ctx.font = '900 84px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(aisleNumber, 63, 86);

  // Etiqueta PASILLO + categoría
  ctx.fillStyle = accentHex;
  ctx.font = '800 26px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('PASILLO / AISLE', 148, 52);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 40px Inter, system-ui, sans-serif';
  ctx.fillText(subtitle, 148, 108);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Crea el cielo exterior luminoso visible por los ventanales del supermercado.
 */
function createSkyBackdropTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#38bdf8');
  grad.addColorStop(0.58, '#bae6fd');
  grad.addColorStop(1, '#fef9c3');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Nubes estilizadas
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  const drawCloud = (cx: number, cy: number, s: number): void => {
    ctx.beginPath();
    ctx.arc(cx, cy, 22 * s, 0, Math.PI * 2);
    ctx.arc(cx + 22 * s, cy - 8 * s, 26 * s, 0, Math.PI * 2);
    ctx.arc(cx + 46 * s, cy, 20 * s, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCloud(80, 72, 1.0);
  drawCloud(255, 58, 1.25);
  drawCloud(410, 82, 0.9);

  // Sol cálido
  const sunGrad = ctx.createRadialGradient(430, 52, 6, 430, 52, 52);
  sunGrad.addColorStop(0, '#fffbeb');
  sunGrad.addColorStop(0.4, 'rgba(253, 224, 71, 0.75)');
  sunGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(360, 0, 140, 120);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Crea una textura de cartel promocional en las cabeceras de góndola.
 */
function createEndcapBannerTexture(title: string, bgHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 112);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 128, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Construye toda la escena procedural 3D del supermercado:
 * - Piso brillante con baldosas
 * - 4 góndolas centrales de doble cara + 2 estanterías laterales repletas de productos instanciados
 * - Ventanales panorámicos al fondo con estacionamiento, autos, árboles y cielo
 * - 3 cajas registradoras en el frente
 * - Carteles colgantes de pasillo e iluminación fluorescente
 */
export function buildSupermarketScene(): SupermarketBuildResult {
  const group = new THREE.Group();
  const obstacles: AisleObstacle[] = [];
  const shelfDropPoints: Array<{ x: number; y: number; z: number }> = [];
  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const disposableTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposableGeometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    disposableMaterials.push(mat);
    return mat;
  };
  const trackTex = <T extends THREE.Texture>(tex: T): T => {
    disposableTextures.push(tex);
    return tex;
  };

  // ============================================================================
  // 1. PISO DE BALDOSAS BRILLANTES
  // ============================================================================
  const floorTextures = createFloorTileTexture();
  trackTex(floorTextures.map);
  trackTex(floorTextures.roughnessMap);

  const floorGeo = trackGeo(new THREE.PlaneGeometry(WORLD_WIDTH, WORLD_DEPTH));
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: floorTextures.map,
      roughnessMap: floorTextures.roughnessMap,
      roughness: 0.28,
      metalness: 0.08,
    }),
  );
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Líneas de seguridad sutiles junto a los ventanales y zona de cajas
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35, metalness: 0.1 }),
  );
  const backStripe = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(WORLD_WIDTH - 2, 0.18)), trimMat);
  backStripe.rotation.x = -Math.PI / 2;
  backStripe.position.set(0, 0.005, -14.2);
  group.add(backStripe);

  // ============================================================================
  // 2. MATERIALES COMPARTIDOS PARA GÓNDOLAS Y ARQUITECTURA
  // ============================================================================
  const metalFrameMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.45 }),
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.55 }),
  );
  const backPanelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65, metalness: 0.1 }),
  );
  const priceRailRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, metalness: 0.1 }),
  );
  const priceRailYellowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.1 }),
  );
  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78, metalness: 0.05 }),
  );
  const wallAccentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45, metalness: 0.1 }),
  );

  // Acumuladores de instancias de productos para InstancedMesh (4 draw calls en total!)
  interface ProductInstance {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rotY: number;
    color: number;
  }
  const boxProducts: ProductInstance[] = [];
  const bottleProducts: ProductInstance[] = [];
  const canProducts: ProductInstance[] = [];
  const bagProducts: ProductInstance[] = [];

  // Generador determinista simple para que las góndolas siempre luzcan equilibradas
  let seed = 1337;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const populateShelfRow = (
    shelfX: number,
    shelfY: number,
    zStart: number,
    zEnd: number,
    facingSign: 1 | -1,
  ): void => {
    let z = zStart + 0.32;
    const categoryRoll = rand();
    const rowColorA = PRODUCT_COLORS[Math.floor(rand() * PRODUCT_COLORS.length)]!;
    const rowColorB = PRODUCT_COLORS[Math.floor(rand() * PRODUCT_COLORS.length)]!;

    while (z < zEnd - 0.32) {
      const pick = rand();
      const useColor = pick < 0.45 ? rowColorA : pick < 0.8 ? rowColorB : PRODUCT_COLORS[Math.floor(rand() * PRODUCT_COLORS.length)]!;
      const xOffset = shelfX + facingSign * (0.18 + rand() * 0.08);

      if (categoryRoll < 0.36) {
        // Cajas de cereal / galletas
        const sy = 0.36 + rand() * 0.2;
        const sz = 0.28 + rand() * 0.16;
        const sx = 0.22 + rand() * 0.12;
        boxProducts.push({
          x: xOffset,
          y: shelfY + sy * 0.5,
          z,
          sx,
          sy,
          sz,
          rotY: (rand() - 0.5) * 0.12,
          color: useColor,
        });
        z += sz + 0.07;
      } else if (categoryRoll < 0.64) {
        // Botellas de refresco / jugo
        const sy = 0.34 + rand() * 0.18;
        const r = 0.11 + rand() * 0.04;
        bottleProducts.push({
          x: xOffset,
          y: shelfY + sy * 0.5,
          z,
          sx: r,
          sy,
          sz: r,
          rotY: rand() * Math.PI * 2,
          color: useColor,
        });
        z += r * 2 + 0.08;
      } else if (categoryRoll < 0.84) {
        // Latas de conserva / bebidas (dos filas apiladas o una fila densa)
        const sy = 0.22 + rand() * 0.1;
        const r = 0.1 + rand() * 0.03;
        canProducts.push({
          x: xOffset,
          y: shelfY + sy * 0.5,
          z,
          sx: r,
          sy,
          sz: r,
          rotY: 0,
          color: useColor,
        });
        if (rand() > 0.45) {
          canProducts.push({
            x: xOffset,
            y: shelfY + sy * 1.5,
            z,
            sx: r * 0.96,
            sy,
            sz: r * 0.96,
            rotY: 0,
            color: useColor,
          });
        }
        z += r * 2 + 0.06;
      } else {
        // Paquetes grandes de snacks / detergente
        const sy = 0.34 + rand() * 0.14;
        const sz = 0.32 + rand() * 0.12;
        const sx = 0.24 + rand() * 0.1;
        bagProducts.push({
          x: xOffset,
          y: shelfY + sy * 0.5,
          z,
          sx,
          sy,
          sz,
          rotY: (rand() - 0.5) * 0.2,
          color: useColor,
        });
        z += sz + 0.09;
      }
    }
  };

  // ============================================================================
  // 3. GÓNDOLAS CENTRALES 3D (4 islas de doble cara -> 3 pasillos amplios)
  // ============================================================================
  interface GondolaSpec {
    id: string;
    cx: number;
    cz: number;
    width: number;
    length: number;
    bannerText: string;
    bannerColor: string;
  }

  const gondolas: GondolaSpec[] = [
    { id: 'gondola-nw', cx: -4.2, cz: -5.85, width: 2.2, length: 7.5, bannerText: 'OFERTA!', bannerColor: '#ef4444' },
    { id: 'gondola-ne', cx: 4.2, cz: -5.85, width: 2.2, length: 7.5, bannerText: '2x1 TOP', bannerColor: '#0284c7' },
    { id: 'gondola-sw', cx: -4.2, cz: 5.05, width: 2.2, length: 7.1, bannerText: 'SNACKS', bannerColor: '#f59e0b' },
    { id: 'gondola-se', cx: 4.2, cz: 5.05, width: 2.2, length: 7.1, bannerText: 'FRESH!', bannerColor: '#16a34a' },
  ];

  const shelfLevels = [0.42, 1.15, 1.88, 2.6];

  for (const g of gondolas) {
    const gondolaHeight = 3.25;
    const minX = g.cx - g.width / 2;
    const maxX = g.cx + g.width / 2;
    const minZ = g.cz - g.length / 2;
    const maxZ = g.cz + g.length / 2;

    obstacles.push({
      id: g.id,
      minX,
      maxX,
      minZ,
      maxZ,
      height: gondolaHeight,
      kind: 'gondola',
    });

    const gGroup = new THREE.Group();
    gGroup.position.set(g.cx, 0, g.cz);

    // Zócalo oscuro inferior
    const plinth = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(g.width, 0.36, g.length)),
      darkMetalMat,
    );
    plinth.position.y = 0.18;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    gGroup.add(plinth);

    // Panel divisor central vertical
    const spine = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.18, gondolaHeight, g.length - 0.1)),
      backPanelMat,
    );
    spine.position.y = gondolaHeight / 2;
    spine.castShadow = true;
    spine.receiveShadow = true;
    gGroup.add(spine);

    // Postes metálicos verticales en las esquinas y el centro
    const postGeo = trackGeo(new THREE.BoxGeometry(0.12, gondolaHeight + 0.08, 0.12));
    for (const pz of [-g.length / 2 + 0.08, 0, g.length / 2 - 0.08]) {
      const post = new THREE.Mesh(postGeo, darkMetalMat);
      post.position.set(0, (gondolaHeight + 0.08) / 2, pz);
      gGroup.add(post);
    }

    // Repisas metálicas de ambos lados + rieles de precios de colores
    const shelfGeo = trackGeo(new THREE.BoxGeometry(g.width, 0.07, g.length - 0.08));
    const railGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.08, g.length - 0.08));

    shelfLevels.forEach((sy, levelIdx) => {
      const shelfMesh = new THREE.Mesh(shelfGeo, metalFrameMat);
      shelfMesh.position.y = sy;
      shelfMesh.castShadow = true;
      shelfMesh.receiveShadow = true;
      gGroup.add(shelfMesh);

      const railMat = levelIdx % 2 === 0 ? priceRailRedMat : priceRailYellowMat;
      const leftRail = new THREE.Mesh(railGeo, railMat);
      leftRail.position.set(-g.width / 2 - 0.01, sy, 0);
      gGroup.add(leftRail);

      const rightRail = new THREE.Mesh(railGeo, railMat);
      rightRail.position.set(g.width / 2 + 0.01, sy, 0);
      gGroup.add(rightRail);

      // Llenar de productos ambos lados de esta repisa
      populateShelfRow(g.cx - g.width * 0.28, sy + 0.04, minZ + 0.15, maxZ - 0.15, -1);
      populateShelfRow(g.cx + g.width * 0.28, sy + 0.04, minZ + 0.15, maxZ - 0.15, 1);
    });

    // Tapa superior de góndola
    const topCap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(g.width * 0.65, 0.12, g.length)),
      darkMetalMat,
    );
    topCap.position.y = gondolaHeight;
    gGroup.add(topCap);

    // Cartel promocional en cabecera delantera y trasera
    const endTex = trackTex(createEndcapBannerTexture(g.bannerText, g.bannerColor));
    const endMat = trackMat(new THREE.MeshStandardMaterial({ map: endTex, roughness: 0.35 }));
    const signGeo = trackGeo(new THREE.PlaneGeometry(1.75, 0.78));

    const frontBanner = new THREE.Mesh(signGeo, endMat);
    frontBanner.position.set(0, 2.7, g.length / 2 + 0.02);
    gGroup.add(frontBanner);

    const backBanner = new THREE.Mesh(signGeo, endMat);
    backBanner.position.set(0, 2.7, -g.length / 2 - 0.02);
    backBanner.rotation.y = Math.PI;
    gGroup.add(backBanner);

    // Puntos de caída de productos para el sabotaje `TRASH_RAIN`
    for (let z = minZ + 0.8; z <= maxZ - 0.8; z += 1.6) {
      shelfDropPoints.push({ x: minX - 0.55, y: 2.8, z });
      shelfDropPoints.push({ x: maxX + 0.55, y: 2.8, z });
    }

    group.add(gGroup);
  }

  // ============================================================================
  // 4. ESTANTERÍAS DE PARED LATERALES (Izquierda y Derecha)
  // ============================================================================
  const buildWallShelf = (side: -1 | 1): void => {
    const shelfDepth = 1.25;
    const shelfLength = 23.0;
    const shelfHeight = 3.5;
    const cx = side * (HALF_W - shelfDepth / 2);
    const cz = -1.8;

    obstacles.push({
      id: side < 0 ? 'wall-shelf-left' : 'wall-shelf-right',
      minX: cx - shelfDepth / 2,
      maxX: cx + shelfDepth / 2,
      minZ: cz - shelfLength / 2,
      maxZ: cz + shelfLength / 2,
      height: shelfHeight,
      kind: 'wall-shelf',
    });

    const wGroup = new THREE.Group();
    wGroup.position.set(cx, 0, cz);

    const plinth = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(shelfDepth, 0.36, shelfLength)),
      darkMetalMat,
    );
    plinth.position.y = 0.18;
    plinth.receiveShadow = true;
    wGroup.add(plinth);

    const shelfGeo = trackGeo(new THREE.BoxGeometry(shelfDepth, 0.07, shelfLength));
    const railGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.08, shelfLength));

    const facingSign: 1 | -1 = side < 0 ? 1 : -1;
    shelfLevels.forEach((sy, idx) => {
      const sMesh = new THREE.Mesh(shelfGeo, metalFrameMat);
      sMesh.position.y = sy;
      sMesh.receiveShadow = true;
      wGroup.add(sMesh);

      const rail = new THREE.Mesh(railGeo, idx % 2 === 0 ? priceRailYellowMat : priceRailRedMat);
      rail.position.set(facingSign * (shelfDepth / 2 + 0.01), sy, 0);
      wGroup.add(rail);

      populateShelfRow(
        cx + facingSign * 0.12,
        sy + 0.04,
        cz - shelfLength / 2 + 0.3,
        cz + shelfLength / 2 - 0.3,
        facingSign,
      );
    });

    // Cenefa superior azul de refrigeradores / estantes
    const header = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(shelfDepth + 0.08, 0.45, shelfLength)),
      wallAccentMat,
    );
    header.position.y = shelfHeight;
    wGroup.add(header);

    group.add(wGroup);

    for (let z = cz - shelfLength / 2 + 1.5; z <= cz + shelfLength / 2 - 1.5; z += 2.6) {
      shelfDropPoints.push({
        x: cx + facingSign * (shelfDepth / 2 + 0.55),
        y: 3.0,
        z,
      });
    }
  };

  buildWallShelf(-1);
  buildWallShelf(1);

  // ============================================================================
  // 5. INSTANCED MESHES DE TODOS LOS PRODUCTOS (Cajas, Botellas, Latas, Paquetes)
  // ============================================================================
  const buildInstancedProducts = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    items: ProductInstance[],
  ): void => {
    if (items.length === 0) return;
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    items.forEach((item, idx) => {
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.rotY, 0);
      dummy.scale.set(item.sx, item.sy, item.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      color.setHex(item.color);
      mesh.setColorAt(idx, color);
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    group.add(mesh);
  };

  buildInstancedProducts(
    trackGeo(new THREE.BoxGeometry(1, 1, 1)),
    trackMat(new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.05 })),
    boxProducts,
  );
  buildInstancedProducts(
    trackGeo(new THREE.CylinderGeometry(0.55, 1, 1, 8)),
    trackMat(new THREE.MeshStandardMaterial({ roughness: 0.18, metalness: 0.12 })),
    bottleProducts,
  );
  buildInstancedProducts(
    trackGeo(new THREE.CylinderGeometry(1, 1, 1, 8)),
    trackMat(new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.55 })),
    canProducts,
  );
  buildInstancedProducts(
    trackGeo(new THREE.BoxGeometry(1, 1, 1)),
    trackMat(new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.08 })),
    bagProducts,
  );

  // ============================================================================
  // 6. PAREDES LATERALES, VENTANALES AL FONDO Y ESTACIONAMIENTO EXTERIOR
  // ============================================================================
  const wallHeight = 5.6;
  const sideWallGeo = trackGeo(new THREE.BoxGeometry(0.4, wallHeight, WORLD_DEPTH));

  const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
  leftWall.position.set(-HALF_W - 0.2, wallHeight / 2, 0);
  group.add(leftWall);

  const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
  rightWall.position.set(HALF_W + 0.2, wallHeight / 2, 0);
  group.add(rightWall);

  // Franja decorativa superior de color vivo en paredes laterales
  const stripeGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.55, WORLD_DEPTH));
  const leftTopStripe = new THREE.Mesh(stripeGeo, wallAccentMat);
  leftTopStripe.position.set(-HALF_W - 0.18, wallHeight - 0.5, 0);
  group.add(leftTopStripe);

  const rightTopStripe = new THREE.Mesh(stripeGeo, wallAccentMat);
  rightTopStripe.position.set(HALF_W + 0.18, wallHeight - 0.5, 0);
  group.add(rightTopStripe);

  // Ventanales panorámicos en la pared del fondo (z = -HALF_D)
  const windowWallZ = -HALF_D;
  const lowSill = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(WORLD_WIDTH + 0.8, 0.85, 0.35)),
    wallMat,
  );
  lowSill.position.set(0, 0.425, windowWallZ);
  group.add(lowSill);

  const topHeader = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(WORLD_WIDTH + 0.8, 0.9, 0.4)),
    wallAccentMat,
  );
  topHeader.position.set(0, wallHeight - 0.45, windowWallZ);
  group.add(topHeader);

  // Vidrio semitransparente luminoso
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.22,
      roughness: 0.08,
      metalness: 0.1,
    }),
  );
  const glassPane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(WORLD_WIDTH, wallHeight - 1.7)),
    glassMat,
  );
  glassPane.position.set(0, 0.85 + (wallHeight - 1.7) / 2, windowWallZ);
  group.add(glassPane);

  // Columnas de aluminio de los ventanales
  const mullionGeo = trackGeo(new THREE.BoxGeometry(0.22, wallHeight - 1.6, 0.28));
  for (let mx = -HALF_W; mx <= HALF_W; mx += 4.0) {
    const mullion = new THREE.Mesh(mullionGeo, darkMetalMat);
    mullion.position.set(mx, 0.85 + (wallHeight - 1.6) / 2, windowWallZ);
    group.add(mullion);
  }

  // Escena exterior más allá del ventanal: acera, estacionamiento, autos, árboles y cielo
  const sidewalk = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(WORLD_WIDTH + 24, 3.2)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.85 })),
  );
  sidewalk.rotation.x = -Math.PI / 2;
  sidewalk.position.set(0, -0.02, windowWallZ - 1.6);
  group.add(sidewalk);

  const parkingLot = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(WORLD_WIDTH + 34, 24)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.92 })),
  );
  parkingLot.rotation.x = -Math.PI / 2;
  parkingLot.position.set(0, -0.05, windowWallZ - 15.0);
  group.add(parkingLot);

  // Líneas blancas del estacionamiento
  const lineMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
  const parkLineGeo = trackGeo(new THREE.PlaneGeometry(0.16, 4.6));
  for (let px = -14; px <= 14; px += 3.5) {
    const pLine = new THREE.Mesh(parkLineGeo, lineMat);
    pLine.rotation.x = -Math.PI / 2;
    pLine.position.set(px, -0.03, windowWallZ - 6.2);
    group.add(pLine);
  }

  // Autos estacionados coloridos (low-poly vibrantes visibles por los ventanales)
  const carSpecs = [
    { x: -10.5, z: windowWallZ - 6.3, color: 0xef4444, yaw: 0.04 },
    { x: -3.5, z: windowWallZ - 6.1, color: 0x3b82f6, yaw: -0.05 },
    { x: 3.5, z: windowWallZ - 6.4, color: 0xfacc15, yaw: 0.03 },
    { x: 10.5, z: windowWallZ - 6.2, color: 0x10b981, yaw: -0.02 },
  ];
  const carWindowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15 }));
  const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 }));

  for (const car of carSpecs) {
    const carGroup = new THREE.Group();
    carGroup.position.set(car.x, 0, car.z);
    carGroup.rotation.y = car.yaw;

    const bodyMat = trackMat(
      new THREE.MeshStandardMaterial({ color: car.color, roughness: 0.25, metalness: 0.35 }),
    );
    const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.72, 4.1)), bodyMat);
    chassis.position.y = 0.62;
    carGroup.add(chassis);

    const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 0.65, 2.2)), carWindowMat);
    cabin.position.set(0, 1.24, -0.15);
    carGroup.add(cabin);

    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10));
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelOffsets: ReadonlyArray<readonly [number, number]> = [
      [-1.02, 1.25],
      [1.02, 1.25],
      [-1.02, -1.25],
      [1.02, -1.25],
    ];
    for (const [wx, wz] of wheelOffsets) {
      const wheel = new THREE.Mesh(wheelGeo, tireMat);
      wheel.position.set(wx, 0.34, wz);
      carGroup.add(wheel);
    }

    group.add(carGroup);
  }

  // Árboles alegres al fondo del estacionamiento
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 }));
  const foliageMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.75 }));
  for (const tx of [-15, -7.5, 0, 7.5, 15]) {
    const tree = new THREE.Group();
    tree.position.set(tx, 0, windowWallZ - 12.5);
    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.32, 2.1, 7)), trunkMat);
    trunk.position.y = 1.05;
    tree.add(trunk);

    const crown = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(1.45, 0)), foliageMat);
    crown.position.y = 2.8;
    tree.add(crown);
    group.add(tree);
  }

  // Cielo luminoso al fondo
  const skyTex = trackTex(createSkyBackdropTexture());
  const skyPlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(72, 26)),
    trackMat(new THREE.MeshBasicMaterial({ map: skyTex })),
  );
  skyPlane.position.set(0, 9.5, windowWallZ - 24);
  group.add(skyPlane);

  // ============================================================================
  // 7. CAJAS REGISTRADORAS EN LA ZONA FRONTAL (z ≈ +13.5)
  // ============================================================================
  const checkoutCounterMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.2 }),
  );
  const conveyorMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.15 }),
  );
  const screenGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.5,
      roughness: 0.2,
    }),
  );

  const checkoutCentersX = [-7.6, 0.0, 7.6];
  checkoutCentersX.forEach((cx, idx) => {
    const cw = 3.2;
    const cd = 1.5;
    const cz = 13.55;

    obstacles.push({
      id: `checkout-${idx + 1}`,
      minX: cx - cw / 2,
      maxX: cx + cw / 2,
      minZ: cz - cd / 2,
      maxZ: cz + cd / 2,
      height: 1.4,
      kind: 'checkout',
    });

    const cGroup = new THREE.Group();
    cGroup.position.set(cx, 0, cz);

    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cw, 0.98, cd)), checkoutCounterMat);
    base.position.y = 0.49;
    base.castShadow = true;
    base.receiveShadow = true;
    cGroup.add(base);

    const belt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cw - 0.9, 0.08, 0.72)), conveyorMat);
    belt.position.set(-0.32, 1.01, 0);
    cGroup.add(belt);

    // Monitor táctil de caja registradora
    const stand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.09, 0.42, 8)), darkMetalMat);
    stand.position.set(1.0, 1.18, 0);
    cGroup.add(stand);

    const monitor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.38, 0.08)), screenGlowMat);
    monitor.position.set(1.0, 1.46, 0);
    monitor.rotation.y = -0.35;
    cGroup.add(monitor);

    // Poste iluminado de número de caja
    const lanePole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6)), metalFrameMat);
    lanePole.position.set(-1.3, 1.72, 0.4);
    cGroup.add(lanePole);

    const laneCube = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.45, 0.45, 0.45)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x39ff14,
          emissive: 0x22c55e,
          emissiveIntensity: 0.45,
        }),
      ),
    );
    laneCube.position.set(-1.3, 2.55, 0.4);
    cGroup.add(laneCube);

    group.add(cGroup);
  });

  // ============================================================================
  // 8. CARTELES COLGANTES DE PASILLO E ILUMINACIÓN SUPERIOR
  // ============================================================================
  const aisleSigns = [
    { x: -8.0, z: -5.8, num: '1', label: 'SNACKS & CEREAL', color: '#22d3ee' },
    { x: 0.0, z: -5.8, num: '2', label: 'BEBIDAS & SODA', color: '#39ff14' },
    { x: 8.0, z: -5.8, num: '3', label: 'MERCADO FRESH', color: '#facc15' },
  ];

  const signBoxGeo = trackGeo(new THREE.BoxGeometry(2.85, 0.88, 0.14));
  const rodGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 6));

  for (const s of aisleSigns) {
    const signTex = trackTex(createAisleSignTexture(s.num, s.label, s.color));
    const faceMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: 0xffffff,
        emissiveMap: signTex,
        emissiveIntensity: 0.32,
        roughness: 0.35,
      }),
    );

    const signMesh = new THREE.Mesh(signBoxGeo, [
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      faceMat,
      faceMat,
    ]);
    signMesh.position.set(s.x, 4.45, s.z);
    group.add(signMesh);

    const leftRod = new THREE.Mesh(rodGeo, darkMetalMat);
    leftRod.position.set(s.x - 1.1, 5.4, s.z);
    group.add(leftRod);

    const rightRod = new THREE.Mesh(rodGeo, darkMetalMat);
    rightRod.position.set(s.x + 1.1, 5.4, s.z);
    group.add(rightRod);
  }

  // Lámparas fluorescentes LED en lo alto de los pasillos
  const lightBarMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xf8fafc }),
  );
  const lightBarGeo = trackGeo(new THREE.BoxGeometry(0.4, 0.08, 4.2));
  for (const lx of AISLE_CENTERS_X) {
    for (const lz of [-9.5, -2.5, 4.5]) {
      const bar = new THREE.Mesh(lightBarGeo, lightBarMat);
      bar.position.set(lx, 5.65, lz);
      group.add(bar);
    }
  }

  const dispose = (): void => {
    disposableGeometries.forEach((g) => g.dispose());
    disposableMaterials.forEach((m) => m.dispose());
    disposableTextures.forEach((t) => t.dispose());
  };

  return {
    group,
    obstacles,
    floorMesh,
    shelfDropPoints,
    dispose,
  };
}
