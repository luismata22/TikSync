import * as THREE from 'three';
import type { AisleObstacle } from './types';

// Mapa ampliado (~2.92x el área original de 24×30 = 720 -> 42×50 = 2,100 u²)
export const WORLD_WIDTH = 42;
export const WORLD_DEPTH = 50;
export const HALF_W = WORLD_WIDTH / 2;
export const HALF_D = WORLD_DEPTH / 2;

export const AISLE_CENTERS_X = [-16.0, -8.0, 0.0, 8.0, 16.0] as const;
export const CORRIDOR_CENTERS_Z = [-20.0, -5.0, 5.0, 18.8] as const;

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
 * Crea una textura procedural de alfombra decorativa (zona lounge o plaza central).
 */
function createRugTexture(
  primaryHex: string,
  borderHex: string,
  accentHex: string,
  pattern: 'plaza' | 'lounge',
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, 512, 512);

  // Trama sutil textil
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 512; i += 12) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Marco doble decorativo
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 22;
  ctx.strokeRect(18, 18, 476, 476);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(44, 44, 424, 424);

  if (pattern === 'plaza') {
    // Emblema geométrico central
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(256, 256, 130, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(256, 142);
    ctx.lineTo(370, 256);
    ctx.lineTo(256, 370);
    ctx.lineTo(142, 256);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Franjas modernas de zona lounge
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let y = 92; y <= 380; y += 72) {
      ctx.fillRect(72, y, 368, 22);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Crea la textura de un cartel de pasillo colgante estilo supermercado en español.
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

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 160);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 126, 160);
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 150, 512, 10);

  ctx.fillStyle = '#090d16';
  ctx.font = '900 84px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(aisleNumber, 63, 86);

  ctx.fillStyle = accentHex;
  ctx.font = '800 26px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('PASILLO', 148, 52);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 36px Inter, system-ui, sans-serif';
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

  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  const drawCloud = (cx: number, cy: number, s: number): void => {
    ctx.beginPath();
    ctx.arc(cx, cy, 22 * s, 0, Math.PI * 2);
    ctx.arc(cx + 22 * s, cy - 8 * s, 26 * s, 0, Math.PI * 2);
    ctx.arc(cx + 46 * s, cy, 20 * s, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCloud(60, 72, 1.0);
  drawCloud(210, 56, 1.25);
  drawCloud(360, 78, 0.95);
  drawCloud(450, 62, 0.8);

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
  ctx.font = '900 42px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 128, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Construye el escenario 3D ampliado (~3x área original) del Mega-Mercado interactivo:
 * - Piso brillante de baldosas (`42 × 50`) con 5 pasillos longitudinales y 4 corredores transversales
 * - Plaza central abierta con alfombra decorativa ideal para eventos masivos 3D
 * - 10 góndolas de doble cara + estanterías de pared con cientos de productos (`InstancedMesh`)
 * - Zonas de descanso laterales y traseras con sofás 3D, alfombras, plantas en maceta y pilas de cajas
 * - Ventanales panorámicos al fondo con estacionamiento, autos, árboles y cielo
 * - 5 cajas registradoras frontales, carteles colgantes en español y barras LED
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
  // 1. PISO DE BALDOSAS BRILLANTES Y ALFOMBRAS DECORATIVAS (CAMINABLES)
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
  const backStripe = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(WORLD_WIDTH - 3, 0.22)), trimMat);
  backStripe.rotation.x = -Math.PI / 2;
  backStripe.position.set(0, 0.004, -HALF_D + 1.2);
  group.add(backStripe);

  const frontStripe = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(WORLD_WIDTH - 3, 0.22)), trimMat);
  frontStripe.rotation.x = -Math.PI / 2;
  frontStripe.position.set(0, 0.004, HALF_D - 4.4);
  group.add(frontStripe);

  // Alfombra central de plaza (totalmente caminable y limpiable; y = 0.005 debajo de la suciedad y = 0.014)
  const plazaRugTex = trackTex(createRugTexture('#1e3a5f', '#0ea5e9', '#38bdf8', 'plaza'));
  const plazaRug = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(11.6, 8.2)),
    trackMat(new THREE.MeshStandardMaterial({ map: plazaRugTex, roughness: 0.85, metalness: 0.02 })),
  );
  plazaRug.rotation.x = -Math.PI / 2;
  plazaRug.position.set(0, 0.005, 0);
  plazaRug.receiveShadow = true;
  group.add(plazaRug);

  // Alfombras de zonas lounge laterales (izquierda y derecha)
  const loungeRugTexLeft = trackTex(createRugTexture('#4c1d4b', '#ec4899', '#f9a8d4', 'lounge'));
  const loungeRugLeft = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(4.2, 7.6)),
    trackMat(new THREE.MeshStandardMaterial({ map: loungeRugTexLeft, roughness: 0.88 })),
  );
  loungeRugLeft.rotation.x = -Math.PI / 2;
  loungeRugLeft.position.set(-18.6, 0.005, 0);
  loungeRugLeft.receiveShadow = true;
  group.add(loungeRugLeft);

  const loungeRugTexRight = trackTex(createRugTexture('#14532d', '#22c55e', '#86efac', 'lounge'));
  const loungeRugRight = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(4.2, 7.6)),
    trackMat(new THREE.MeshStandardMaterial({ map: loungeRugTexRight, roughness: 0.88 })),
  );
  loungeRugRight.rotation.x = -Math.PI / 2;
  loungeRugRight.position.set(18.6, 0.005, 0);
  loungeRugRight.receiveShadow = true;
  group.add(loungeRugRight);

  // Alfombras junto a los ventanales panorámicos
  const windowRugTex = trackTex(createRugTexture('#334155', '#f59e0b', '#fde047', 'lounge'));
  const windowRugMat = trackMat(new THREE.MeshStandardMaterial({ map: windowRugTex, roughness: 0.88 }));
  for (const rx of [-12.0, 12.0]) {
    const rug = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.8, 2.8)), windowRugMat);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(rx, 0.005, -22.2);
    rug.receiveShadow = true;
    group.add(rug);
  }

  // ============================================================================
  // 2. MATERIALES COMPARTIDOS PARA GÓNDOLAS, ARQUITECTURA Y MOBILIARIO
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

  // Acumuladores de instancias de productos para InstancedMesh (4 draw calls totales)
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
      const useColor =
        pick < 0.45
          ? rowColorA
          : pick < 0.8
            ? rowColorB
            : PRODUCT_COLORS[Math.floor(rand() * PRODUCT_COLORS.length)]!;
      const xOffset = shelfX + facingSign * (0.18 + rand() * 0.08);

      if (categoryRoll < 0.36) {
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
        z += sz + 0.09;
      } else if (categoryRoll < 0.64) {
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
        z += r * 2 + 0.1;
      } else if (categoryRoll < 0.84) {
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
        if (rand() > 0.5) {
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
        z += r * 2 + 0.08;
      } else {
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
        z += sz + 0.11;
      }
    }
  };

  // ============================================================================
  // 3. GÓNDOLAS CENTRALES 3D (10 islas de doble cara rodeando la plaza central)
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
    // Fila Norte (z ∈ [-15.8, -7.4])
    { id: 'gondola-n1', cx: -12.0, cz: -11.6, width: 2.2, length: 8.4, bannerText: '¡OFERTA!', bannerColor: '#ef4444' },
    { id: 'gondola-n2', cx: -4.0, cz: -11.6, width: 2.2, length: 8.4, bannerText: '2x1 HOY', bannerColor: '#0284c7' },
    { id: 'gondola-n3', cx: 4.0, cz: -11.6, width: 2.2, length: 8.4, bannerText: 'BEBIDAS', bannerColor: '#8b5cf6' },
    { id: 'gondola-n4', cx: 12.0, cz: -11.6, width: 2.2, length: 8.4, bannerText: '¡FRESCO!', bannerColor: '#16a34a' },

    // Fila Central Exterior (z ∈ [-2.7, 2.7], dejando una enorme Plaza Central libre)
    { id: 'gondola-mw', cx: -12.0, cz: 0.0, width: 2.2, length: 5.4, bannerText: 'PROMO', bannerColor: '#ec4899' },
    { id: 'gondola-me', cx: 12.0, cz: 0.0, width: 2.2, length: 5.4, bannerText: 'HOGAR', bannerColor: '#0d9488' },

    // Fila Sur (z ∈ [7.4, 15.8])
    { id: 'gondola-s1', cx: -12.0, cz: 11.6, width: 2.2, length: 8.4, bannerText: 'SNACKS', bannerColor: '#f59e0b' },
    { id: 'gondola-s2', cx: -4.0, cz: 11.6, width: 2.2, length: 8.4, bannerText: 'CEREALES', bannerColor: '#ea580c' },
    { id: 'gondola-s3', cx: 4.0, cz: 11.6, width: 2.2, length: 8.4, bannerText: 'LIMPIEZA', bannerColor: '#06b6d4' },
    { id: 'gondola-s4', cx: 12.0, cz: 11.6, width: 2.2, length: 8.4, bannerText: 'EXPRESS', bannerColor: '#e11d48' },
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

    const plinth = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(g.width, 0.36, g.length)),
      darkMetalMat,
    );
    plinth.position.y = 0.18;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    gGroup.add(plinth);

    const spine = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.18, gondolaHeight, g.length - 0.1)),
      backPanelMat,
    );
    spine.position.y = gondolaHeight / 2;
    spine.castShadow = true;
    spine.receiveShadow = true;
    gGroup.add(spine);

    const postGeo = trackGeo(new THREE.BoxGeometry(0.12, gondolaHeight + 0.08, 0.12));
    for (const pz of [-g.length / 2 + 0.08, 0, g.length / 2 - 0.08]) {
      const post = new THREE.Mesh(postGeo, darkMetalMat);
      post.position.set(0, (gondolaHeight + 0.08) / 2, pz);
      gGroup.add(post);
    }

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

      populateShelfRow(g.cx - g.width * 0.28, sy + 0.04, minZ + 0.15, maxZ - 0.15, -1);
      populateShelfRow(g.cx + g.width * 0.28, sy + 0.04, minZ + 0.15, maxZ - 0.15, 1);
    });

    const topCap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(g.width * 0.65, 0.12, g.length)),
      darkMetalMat,
    );
    topCap.position.y = gondolaHeight;
    gGroup.add(topCap);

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

    for (let z = minZ + 0.8; z <= maxZ - 0.8; z += 1.9) {
      shelfDropPoints.push({ x: minX - 0.55, y: 2.8, z });
      shelfDropPoints.push({ x: maxX + 0.55, y: 2.8, z });
    }

    group.add(gGroup);
  }

  // ============================================================================
  // 4. ESTANTERÍAS DE PARED LATERALES (Segmentadas para dejar zonas Lounge)
  // ============================================================================
  const buildWallShelfSegment = (side: -1 | 1, idSuffix: string, cz: number, shelfLength: number): void => {
    const shelfDepth = 1.3;
    const shelfHeight = 3.5;
    const cx = side * (HALF_W - shelfDepth / 2);

    obstacles.push({
      id: `wall-shelf-${side < 0 ? 'left' : 'right'}-${idSuffix}`,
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

    const header = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(shelfDepth + 0.08, 0.45, shelfLength)),
      wallAccentMat,
    );
    header.position.y = shelfHeight;
    wGroup.add(header);

    group.add(wGroup);

    for (let z = cz - shelfLength / 2 + 1.5; z <= cz + shelfLength / 2 - 1.5; z += 2.8) {
      shelfDropPoints.push({
        x: cx + facingSign * (shelfDepth / 2 + 0.55),
        y: 3.0,
        z,
      });
    }
  };

  // Tramos norte y sur en ambas paredes (dejando el tramo central z ∈ [-6.5, +6.5] para sofás, plantas y zona de descanso)
  buildWallShelfSegment(-1, 'north', -12.0, 10.6);
  buildWallShelfSegment(-1, 'south', 11.6, 10.2);
  buildWallShelfSegment(1, 'north', -12.0, 10.6);
  buildWallShelfSegment(1, 'south', 11.6, 10.2);

  // ============================================================================
  // 4B. MOBILIARIO DECORATIVO EN BORDES: SOFÁS, PLANTAS EN MACETA Y CAJAS
  // ============================================================================
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.72 }));
  const potMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 }));
  const soilMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.95 }));
  const plantLeafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.6 }));
  const plantLeafLightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.55 }));
  const cardboardMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc2955e, roughness: 0.85 }));
  const cardboardDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa1733f, roughness: 0.88 }));
  const tapeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.45 }));

  const addSofa = (
    id: string,
    cx: number,
    cz: number,
    rotY: number,
    fabricColor: number,
    length = 4.0,
  ): void => {
    const sofaGroup = new THREE.Group();
    sofaGroup.position.set(cx, 0, cz);
    sofaGroup.rotation.y = rotY;

    const fabricMat = trackMat(
      new THREE.MeshStandardMaterial({ color: fabricColor, roughness: 0.82, metalness: 0.04 }),
    );
    const cushionMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.88 }),
    );

    const depth = 1.45;
    // Base + asiento
    const seat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(length, 0.46, depth)), fabricMat);
    seat.position.set(0, 0.36, 0);
    seat.castShadow = true;
    seat.receiveShadow = true;
    sofaGroup.add(seat);

    // Respaldo
    const backrest = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(length, 0.85, 0.34)),
      fabricMat,
    );
    backrest.position.set(0, 0.85, -depth / 2 + 0.17);
    backrest.castShadow = true;
    sofaGroup.add(backrest);

    // Reposabrazos izquierdo y derecho
    const armGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.62, depth));
    const armL = new THREE.Mesh(armGeo, fabricMat);
    armL.position.set(-length / 2 + 0.16, 0.62, 0);
    armL.castShadow = true;
    sofaGroup.add(armL);

    const armR = new THREE.Mesh(armGeo, fabricMat);
    armR.position.set(length / 2 - 0.16, 0.62, 0);
    armR.castShadow = true;
    sofaGroup.add(armR);

    // Cojines decorativos
    const pillowGeo = trackGeo(new THREE.BoxGeometry(0.55, 0.42, 0.22));
    for (const px of [-length * 0.28, length * 0.28]) {
      const pillow = new THREE.Mesh(pillowGeo, cushionMat);
      pillow.position.set(px, 0.78, -depth * 0.18);
      pillow.rotation.x = -0.18;
      pillow.rotation.z = px < 0 ? 0.12 : -0.12;
      sofaGroup.add(pillow);
    }

    // Patas de madera
    const legGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.05, 0.16, 6));
    for (const lx of [-length / 2 + 0.2, length / 2 - 0.2]) {
      for (const lz of [-depth / 2 + 0.2, depth / 2 - 0.2]) {
        const leg = new THREE.Mesh(legGeo, woodMat);
        leg.position.set(lx, 0.08, lz);
        sofaGroup.add(leg);
      }
    }

    group.add(sofaGroup);

    // Calcular AABB según rotación (0 o ±PI/2)
    const isRotated90 = Math.abs(Math.sin(rotY)) > 0.7;
    const halfX = (isRotated90 ? depth : length) / 2;
    const halfZ = (isRotated90 ? length : depth) / 2;
    obstacles.push({
      id,
      minX: cx - halfX,
      maxX: cx + halfX,
      minZ: cz - halfZ,
      maxZ: cz + halfZ,
      height: 1.25,
      kind: 'furniture',
    });
  };

  // Sofás en zonas lounge laterales (mirando hacia el interior) y junto a ventanales
  addSofa('sofa-west', -19.85, 0.0, Math.PI / 2, 0x7c3aed, 4.2);
  addSofa('sofa-east', 19.85, 0.0, -Math.PI / 2, 0x0f766e, 4.2);
  addSofa('sofa-north-w', -12.0, -23.75, 0, 0x2563eb, 4.0);
  addSofa('sofa-north-e', 12.0, -23.75, 0, 0xd97706, 4.0);

  const addPottedPlant = (id: string, x: number, z: number, scale = 1): void => {
    const pGroup = new THREE.Group();
    pGroup.position.set(x, 0, z);
    pGroup.scale.setScalar(scale);

    const pot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.46, 0.34, 0.65, 10)), potMat);
    pot.position.y = 0.325;
    pot.castShadow = true;
    pot.receiveShadow = true;
    pGroup.add(pot);

    const soil = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 10)), soilMat);
    soil.position.y = 0.64;
    pGroup.add(soil);

    const stem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 0.85, 6)), woodMat);
    stem.position.y = 1.0;
    pGroup.add(stem);

    // Hojas frondosas en capas
    const leafGeo = trackGeo(new THREE.DodecahedronGeometry(0.42, 0));
    const offsets: ReadonlyArray<readonly [number, number, number, number]> = [
      [0, 1.55, 0, 1.05],
      [-0.32, 1.22, 0.22, 0.8],
      [0.34, 1.26, -0.18, 0.82],
      [0.12, 1.18, 0.34, 0.72],
      [-0.24, 1.32, -0.28, 0.76],
    ];
    offsets.forEach(([ox, oy, oz, s], idx) => {
      const bush = new THREE.Mesh(leafGeo, idx % 2 === 0 ? plantLeafMat : plantLeafLightMat);
      bush.position.set(ox, oy, oz);
      bush.scale.setScalar(s);
      bush.castShadow = true;
      pGroup.add(bush);
    });

    group.add(pGroup);

    const r = 0.52 * scale;
    obstacles.push({
      id,
      minX: x - r,
      maxX: x + r,
      minZ: z - r,
      maxZ: z + r,
      height: 1.9 * scale,
      kind: 'furniture',
    });
  };

  // Plantas decorativas en bordes, zonas lounge y ventanales
  const plantCoords: ReadonlyArray<readonly [string, number, number, number]> = [
    ['plant-wl-1', -19.8, -3.2, 1.1],
    ['plant-wl-2', -19.8, 3.2, 1.1],
    ['plant-el-1', 19.8, -3.2, 1.1],
    ['plant-el-2', 19.8, 3.2, 1.1],
    ['plant-win-1', -8.0, -23.9, 1.15],
    ['plant-win-2', 0.0, -23.9, 1.25],
    ['plant-win-3', 8.0, -23.9, 1.15],
    ['plant-front-w', -19.7, 19.2, 1.05],
    ['plant-front-e', 19.7, 19.2, 1.05],
  ];
  for (const [id, px, pz, sc] of plantCoords) {
    addPottedPlant(id, px, pz, sc);
  }

  // Pilas decorativas de cajas de cartón en las 4 esquinas de almacenamiento
  const addCrateStack = (id: string, cx: number, cz: number): void => {
    const cGroup = new THREE.Group();
    cGroup.position.set(cx, 0, cz);

    const specs: ReadonlyArray<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; dark?: boolean }> = [
      { x: -0.45, y: 0.45, z: -0.35, sx: 1.05, sy: 0.9, sz: 1.05, ry: 0.08 },
      { x: 0.55, y: 0.4, z: 0.25, sx: 0.95, sy: 0.8, sz: 0.95, ry: -0.14, dark: true },
      { x: -0.35, y: 1.28, z: -0.25, sx: 0.82, sy: 0.76, sz: 0.82, ry: 0.25, dark: true },
      { x: 0.45, y: 1.12, z: 0.28, sx: 0.72, sy: 0.64, sz: 0.72, ry: -0.22 },
    ];

    for (const s of specs) {
      const box = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(s.sx, s.sy, s.sz)),
        s.dark ? cardboardDarkMat : cardboardMat,
      );
      box.position.set(s.x, s.y, s.z);
      box.rotation.y = s.ry;
      box.castShadow = true;
      box.receiveShadow = true;
      cGroup.add(box);

      // Cinta de embalaje superior
      const tape = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(s.sx + 0.01, 0.02, 0.14)),
        tapeMat,
      );
      tape.position.set(s.x, s.y + s.sy / 2 + 0.01, s.z);
      tape.rotation.y = s.ry;
      cGroup.add(tape);
    }

    group.add(cGroup);
    obstacles.push({
      id,
      minX: cx - 1.15,
      maxX: cx + 1.15,
      minZ: cz - 1.05,
      maxZ: cz + 1.05,
      height: 1.8,
      kind: 'furniture',
    });
  };

  addCrateStack('crates-nw', -19.4, -23.3);
  addCrateStack('crates-ne', 19.4, -23.3);
  addCrateStack('crates-sw', -19.4, 23.0);
  addCrateStack('crates-se', 19.4, 23.0);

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
  const wallHeight = 6.4;
  const sideWallGeo = trackGeo(new THREE.BoxGeometry(0.45, wallHeight, WORLD_DEPTH));

  const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
  leftWall.position.set(-HALF_W - 0.22, wallHeight / 2, 0);
  group.add(leftWall);

  const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
  rightWall.position.set(HALF_W + 0.22, wallHeight / 2, 0);
  group.add(rightWall);

  // Franja decorativa superior de color vivo en paredes laterales
  const stripeGeo = trackGeo(new THREE.BoxGeometry(0.5, 0.6, WORLD_DEPTH));
  const leftTopStripe = new THREE.Mesh(stripeGeo, wallAccentMat);
  leftTopStripe.position.set(-HALF_W - 0.2, wallHeight - 0.55, 0);
  group.add(leftTopStripe);

  const rightTopStripe = new THREE.Mesh(stripeGeo, wallAccentMat);
  rightTopStripe.position.set(HALF_W + 0.2, wallHeight - 0.55, 0);
  group.add(rightTopStripe);

  // Ventanales panorámicos en la pared del fondo (z = -HALF_D)
  const windowWallZ = -HALF_D;
  const lowSill = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(WORLD_WIDTH + 0.9, 0.9, 0.38)),
    wallMat,
  );
  lowSill.position.set(0, 0.45, windowWallZ);
  group.add(lowSill);

  const topHeader = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(WORLD_WIDTH + 0.9, 1.0, 0.42)),
    wallAccentMat,
  );
  topHeader.position.set(0, wallHeight - 0.5, windowWallZ);
  group.add(topHeader);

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
    trackGeo(new THREE.PlaneGeometry(WORLD_WIDTH, wallHeight - 1.85)),
    glassMat,
  );
  glassPane.position.set(0, 0.9 + (wallHeight - 1.85) / 2, windowWallZ);
  group.add(glassPane);

  const mullionGeo = trackGeo(new THREE.BoxGeometry(0.24, wallHeight - 1.75, 0.3));
  for (let mx = -HALF_W; mx <= HALF_W; mx += 4.2) {
    const mullion = new THREE.Mesh(mullionGeo, darkMetalMat);
    mullion.position.set(mx, 0.9 + (wallHeight - 1.75) / 2, windowWallZ);
    group.add(mullion);
  }

  // Escena exterior más allá del ventanal: acera, estacionamiento, autos, árboles y cielo
  const sidewalk = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(WORLD_WIDTH + 34, 3.6)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.85 })),
  );
  sidewalk.rotation.x = -Math.PI / 2;
  sidewalk.position.set(0, -0.02, windowWallZ - 1.8);
  group.add(sidewalk);

  const parkingLot = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(WORLD_WIDTH + 48, 28)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.92 })),
  );
  parkingLot.rotation.x = -Math.PI / 2;
  parkingLot.position.set(0, -0.05, windowWallZ - 17.0);
  group.add(parkingLot);

  const lineMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
  const parkLineGeo = trackGeo(new THREE.PlaneGeometry(0.18, 4.8));
  for (let px = -24.5; px <= 24.5; px += 3.5) {
    const pLine = new THREE.Mesh(parkLineGeo, lineMat);
    pLine.rotation.x = -Math.PI / 2;
    pLine.position.set(px, -0.03, windowWallZ - 6.6);
    group.add(pLine);
  }

  const carSpecs = [
    { x: -21.0, z: windowWallZ - 6.7, color: 0x8b5cf6, yaw: 0.03 },
    { x: -14.0, z: windowWallZ - 6.5, color: 0xef4444, yaw: -0.04 },
    { x: -7.0, z: windowWallZ - 6.8, color: 0x3b82f6, yaw: 0.05 },
    { x: 0.0, z: windowWallZ - 6.4, color: 0xfacc15, yaw: -0.02 },
    { x: 7.0, z: windowWallZ - 6.7, color: 0x10b981, yaw: 0.04 },
    { x: 14.0, z: windowWallZ - 6.5, color: 0xf97316, yaw: -0.03 },
    { x: 21.0, z: windowWallZ - 6.8, color: 0xec4899, yaw: 0.02 },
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
  for (const tx of [-27, -18, -9, 0, 9, 18, 27]) {
    const tree = new THREE.Group();
    tree.position.set(tx, 0, windowWallZ - 14.0);
    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.26, 0.34, 2.3, 7)), trunkMat);
    trunk.position.y = 1.15;
    tree.add(trunk);

    const crown = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(1.6, 0)), foliageMat);
    crown.position.y = 3.0;
    tree.add(crown);
    group.add(tree);
  }

  const skyTex = trackTex(createSkyBackdropTexture());
  const skyPlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(124, 38)),
    trackMat(new THREE.MeshBasicMaterial({ map: skyTex })),
  );
  skyPlane.position.set(0, 12.5, windowWallZ - 29);
  group.add(skyPlane);

  // ============================================================================
  // 7. 5 CAJAS REGISTRADORAS EN LA ZONA FRONTAL (z ≈ +22.8)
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

  const checkoutCentersX = [-14.2, -7.1, 0.0, 7.1, 14.2];
  checkoutCentersX.forEach((cx, idx) => {
    const cw = 3.2;
    const cd = 1.55;
    const cz = 22.8;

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

    const stand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.09, 0.42, 8)), darkMetalMat);
    stand.position.set(1.0, 1.18, 0);
    cGroup.add(stand);

    const monitor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.38, 0.08)), screenGlowMat);
    monitor.position.set(1.0, 1.46, 0);
    monitor.rotation.y = -0.35;
    cGroup.add(monitor);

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
  // 8. 5 CARTELES COLGANTES DE PASILLO E ILUMINACIÓN LED SUPERIOR
  // ============================================================================
  const aisleSigns = [
    { x: -16.0, z: -11.5, num: '1', label: 'HOGAR Y LOUNGE', color: '#e879f9' },
    { x: -8.0, z: -11.5, num: '2', label: 'CEREALES Y SNACKS', color: '#22d3ee' },
    { x: 0.0, z: -11.5, num: '3', label: 'PLAZA Y BEBIDAS', color: '#39ff14' },
    { x: 8.0, z: -11.5, num: '4', label: 'MERCADO FRESCO', color: '#facc15' },
    { x: 16.0, z: -11.5, num: '5', label: 'PANADERÍA Y CAFÉ', color: '#fb923c' },
  ];

  const signBoxGeo = trackGeo(new THREE.BoxGeometry(3.0, 0.92, 0.14));
  const rodGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6));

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
    signMesh.position.set(s.x, 4.95, s.z);
    group.add(signMesh);

    const leftRod = new THREE.Mesh(rodGeo, darkMetalMat);
    leftRod.position.set(s.x - 1.15, 6.0, s.z);
    group.add(leftRod);

    const rightRod = new THREE.Mesh(rodGeo, darkMetalMat);
    rightRod.position.set(s.x + 1.15, 6.0, s.z);
    group.add(rightRod);
  }

  // Lámparas fluorescentes LED en lo alto de los 5 pasillos
  const lightBarMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
  const lightBarGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.08, 4.8));
  for (const lx of AISLE_CENTERS_X) {
    for (const lz of [-18.0, -9.0, 0.0, 9.0, 17.5]) {
      const bar = new THREE.Mesh(lightBarGeo, lightBarMat);
      bar.position.set(lx, 6.35, lz);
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
