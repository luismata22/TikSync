import * as THREE from 'three';

export interface HeroRobotRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  lidarSpinner: THREE.Group;
  leftBrush: THREE.Group;
  rightBrush: THREE.Group;
  statusRingMat: THREE.MeshStandardMaterial;
  arrowMesh: THREE.Mesh;
  mopRig: THREE.Group;
  mopPadLeft: THREE.Mesh;
  mopPadRight: THREE.Mesh;
  sockProp: THREE.Group;
  shieldGroup: THREE.Group;
  shieldSphereMat: THREE.MeshPhysicalMaterial;
  shieldRing: THREE.Mesh;
  turboGroup: THREE.Group;
  confuseHalo: THREE.Group;
}

export interface MiniRobotRig {
  root: THREE.Group;
  leftBrush: THREE.Group;
  rightBrush: THREE.Group;
  lidarSpinner: THREE.Group;
  badgeSprite: THREE.Sprite;
  dispose: () => void;
}

/**
 * Construye un cepillo lateral giratorio de 3 cerdas para el robot aspiradora.
 */
function createSideBrush(scale = 1, bristleColor = 0x22d3ee): THREE.Group {
  const brush = new THREE.Group();
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });
  const bristleMat = new THREE.MeshStandardMaterial({
    color: bristleColor,
    emissive: bristleColor,
    emissiveIntensity: 0.25,
    roughness: 0.35,
  });

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08 * scale, 0.08 * scale, 0.06 * scale, 10),
    hubMat,
  );
  brush.add(hub);

  const armGeo = new THREE.BoxGeometry(0.035 * scale, 0.025 * scale, 0.42 * scale);
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const arm = new THREE.Mesh(armGeo, bristleMat);
    arm.position.set(Math.sin(angle) * 0.21 * scale, 0, Math.cos(angle) * 0.21 * scale);
    arm.rotation.y = angle;
    brush.add(arm);
  }
  return brush;
}

/**
 * Crea una textura procedural de flecha direccional brillante para el piso frente al robot.
 */
function createFloorArrowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 128, 128);
  ctx.shadowColor = '#22d3ee';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(64, 14);
  ctx.lineTo(110, 74);
  ctx.lineTo(84, 74);
  ctx.lineTo(84, 114);
  ctx.lineTo(44, 114);
  ctx.lineTo(44, 74);
  ctx.lineTo(18, 74);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Construye el modelo 3D principal del Robot Aspiradora con:
 * - Cuerpo cilíndrico brillante + parachoques frontal
 * - Sensor LiDAR superior giratorio
 * - Cepillos laterales animados
 * - Anillo LED de estado + flecha direccional en el piso
 * - Mopa Gigante 3D acoplable (`MOP_MODE`)
 * - Calcetín atascado 3D (`SOCK_JAM`)
 * - Cúpula de Escudo 3D (`SHIELD_BUBBLE`)
 * - Propulsores Turbo Neón (`TURBO_BOOST`)
 * - Halo de confusión (`CONFUSE_PATH`)
 */
export function createHeroRobotRig(): HeroRobotRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const radius = 0.78;
  const height = 0.34;

  // Cuerpo cilíndrico blanco perlado brillante
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.16,
    metalness: 0.25,
  });
  const darkRimMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.32,
    metalness: 0.55,
  });

  const lowerRim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.02, radius * 0.98, 0.12, 32),
    darkRimMat,
  );
  lowerRim.position.y = 0.1;
  lowerRim.castShadow = true;
  lowerRim.receiveShadow = true;
  bodyGroup.add(lowerRim);

  const mainBody = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.96, radius, height, 32),
    chassisMat,
  );
  mainBody.position.y = 0.24;
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  bodyGroup.add(mainBody);

  // Tapa superior ligeramente abombada
  const topCap = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.78, radius * 0.94, 0.08, 32),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.14, metalness: 0.3 }),
  );
  topCap.position.y = 0.43;
  bodyGroup.add(topCap);

  // Anillo LED de estado en la corona superior
  const statusRingMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });
  const statusRing = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.74, 0.042, 12, 36), statusRingMat);
  statusRing.rotation.x = Math.PI / 2;
  statusRing.position.y = 0.47;
  bodyGroup.add(statusRing);

  // Franja de parachoques frontal (hacia -Z local, el frente del robot)
  const bumper = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.01, 0.05, 10, 24, Math.PI * 0.85),
    darkRimMat,
  );
  bumper.rotation.x = Math.PI / 2;
  bumper.rotation.z = Math.PI * 0.575;
  bumper.position.y = 0.17;
  bodyGroup.add(bumper);

  // Faros LED frontales
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x67e8f9,
    emissiveIntensity: 1.2,
  });
  const hlGeo = new THREE.BoxGeometry(0.16, 0.06, 0.05);
  const hlLeft = new THREE.Mesh(hlGeo, headlightMat);
  hlLeft.position.set(-0.28, 0.26, -radius + 0.02);
  bodyGroup.add(hlLeft);
  const hlRight = new THREE.Mesh(hlGeo, headlightMat);
  hlRight.position.set(0.28, 0.26, -radius + 0.02);
  bodyGroup.add(hlRight);

  // Torreta LiDAR superior giratoria
  const lidarBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.29, 0.15, 24),
    darkRimMat,
  );
  lidarBase.position.set(0, 0.52, -0.06);
  lidarBase.castShadow = true;
  bodyGroup.add(lidarBase);

  const lidarGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.23, 0.23, 0.11, 24),
    new THREE.MeshPhysicalMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.55,
      roughness: 0.1,
    }),
  );
  lidarGlass.position.set(0, 0.58, -0.06);
  bodyGroup.add(lidarGlass);

  const lidarCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.25, 0.05, 24),
    chassisMat,
  );
  lidarCap.position.set(0, 0.65, -0.06);
  bodyGroup.add(lidarCap);

  const lidarSpinner = new THREE.Group();
  lidarSpinner.position.set(0, 0.58, -0.06);
  const laserEye = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.06, 0.26),
    new THREE.MeshBasicMaterial({ color: 0x39ff14 }),
  );
  laserEye.position.z = -0.1;
  lidarSpinner.add(laserEye);
  bodyGroup.add(lidarSpinner);

  // Cepillos laterales giratorios (delanteros izquierdo y derecho)
  const leftBrush = createSideBrush(1.05, 0x22d3ee);
  leftBrush.position.set(-0.62, 0.06, -0.52);
  bodyGroup.add(leftBrush);

  const rightBrush = createSideBrush(1.05, 0x22d3ee);
  rightBrush.position.set(0.62, 0.06, -0.52);
  bodyGroup.add(rightBrush);

  // Flecha direccional sobre el piso al frente del robot
  const arrowTex = createFloorArrowTexture();
  const arrowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.85, 0.85),
    new THREE.MeshBasicMaterial({
      map: arrowTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  arrowMesh.rotation.x = -Math.PI / 2;
  arrowMesh.position.set(0, 0.035, -1.35);
  root.add(arrowMesh);

  // ============================================================================
  // ACCESORIO 3D: MODO MOPA GIGANTE (`MOP_MODE`)
  // ============================================================================
  const mopRig = new THREE.Group();
  mopRig.visible = false;
  const mopBar = new THREE.Mesh(
    new THREE.BoxGeometry(2.9, 0.14, 0.34),
    new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    }),
  );
  mopBar.position.set(0, 0.2, 0.65);
  mopRig.add(mopBar);

  const mopPadMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x22d3ee,
    emissiveIntensity: 0.25,
    roughness: 0.85,
  });
  const mopPadGeo = new THREE.CylinderGeometry(0.76, 0.82, 0.12, 20);
  const mopPadLeft = new THREE.Mesh(mopPadGeo, mopPadMat);
  mopPadLeft.position.set(-0.82, 0.08, 0.68);
  mopRig.add(mopPadLeft);

  const mopPadRight = new THREE.Mesh(mopPadGeo, mopPadMat);
  mopPadRight.position.set(0.82, 0.08, 0.68);
  mopRig.add(mopPadRight);
  bodyGroup.add(mopRig);

  // ============================================================================
  // PROP 3D: CALCETÍN ATASCADO EN EL CEPILLO (`SOCK_JAM`)
  // ============================================================================
  const sockProp = new THREE.Group();
  sockProp.visible = false;
  sockProp.position.set(0.55, 0.18, -0.68);
  const sockRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.85 });
  const sockWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });

  const sockLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.48, 10), sockRedMat);
  sockLeg.rotation.z = -0.65;
  sockLeg.rotation.x = 0.4;
  sockProp.add(sockLeg);

  const sockStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.128, 0.12, 10), sockWhiteMat);
  sockStripe.position.set(0.06, 0.05, 0.03);
  sockStripe.rotation.z = -0.65;
  sockStripe.rotation.x = 0.4;
  sockProp.add(sockStripe);

  const sockFoot = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.22, 6, 8), sockWhiteMat);
  sockFoot.position.set(0.18, -0.06, -0.1);
  sockFoot.rotation.z = Math.PI / 2;
  sockProp.add(sockFoot);
  bodyGroup.add(sockProp);

  // ============================================================================
  // PROP 3D: CÚPULA DE ESCUDO BURBUJA (`SHIELD_BUBBLE`)
  // ============================================================================
  const shieldGroup = new THREE.Group();
  shieldGroup.visible = false;
  const shieldSphereMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.28,
    roughness: 0.06,
    metalness: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const shieldSphere = new THREE.Mesh(new THREE.SphereGeometry(1.32, 28, 20), shieldSphereMat);
  shieldSphere.position.y = 0.45;
  shieldGroup.add(shieldSphere);

  const shieldRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.34, 0.04, 10, 42),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.8 }),
  );
  shieldRing.rotation.x = Math.PI / 2;
  shieldRing.position.y = 0.45;
  shieldGroup.add(shieldRing);
  root.add(shieldGroup);

  // ============================================================================
  // PROP 3D: PROPULSORES TURBO NEÓN (`TURBO_BOOST`)
  // ============================================================================
  const turboGroup = new THREE.Group();
  turboGroup.visible = false;
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.85,
  });
  const flameInnerMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.95,
  });
  for (const tx of [-0.34, 0.34]) {
    const outerCone = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.95, 10), flameOuterMat);
    outerCone.rotation.x = Math.PI / 2;
    outerCone.position.set(tx, 0.24, 1.15);
    turboGroup.add(outerCone);

    const innerCone = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.65, 8), flameInnerMat);
    innerCone.rotation.x = Math.PI / 2;
    innerCone.position.set(tx, 0.24, 1.0);
    turboGroup.add(innerCone);
  }
  bodyGroup.add(turboGroup);

  // ============================================================================
  // PROP 3D: HALO DE CONFUSIÓN (`CONFUSE_PATH`)
  // ============================================================================
  const confuseHalo = new THREE.Group();
  confuseHalo.visible = false;
  confuseHalo.position.y = 1.15;
  const starGeo = new THREE.OctahedronGeometry(0.13, 0);
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xe879f9,
    emissive: 0xd946ef,
    emissiveIntensity: 0.9,
  });
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const star = new THREE.Mesh(starGeo, starMat);
    star.position.set(Math.cos(ang) * 0.62, 0, Math.sin(ang) * 0.62);
    confuseHalo.add(star);
  }
  root.add(confuseHalo);

  return {
    root,
    bodyGroup,
    lidarSpinner,
    leftBrush,
    rightBrush,
    statusRingMat,
    arrowMesh,
    mopRig,
    mopPadLeft,
    mopPadRight,
    sockProp,
    shieldGroup,
    shieldSphereMat,
    shieldRing,
    turboGroup,
    confuseHalo,
  };
}

/**
 * Dibuja un badge 3D flotante con la foto de perfil circular y `@usuario` del espectador de TikTok.
 */
function renderViewerBadgeCanvas(
  canvas: HTMLCanvasElement,
  username: string,
  avatarImg: HTMLImageElement | null,
): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const cleanUser = username.startsWith('@') ? username : `@${username}`;
  const initial = cleanUser.replace(/^@+/, '').charAt(0).toUpperCase() || 'T';

  // Avatar circular en la parte superior
  const cx = w / 2;
  const cy = 62;
  const r = 46;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
  ctx.fillStyle = '#22d3ee';
  ctx.shadowColor = '#22d3ee';
  ctx.shadowBlur = 14;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  if (avatarImg && avatarImg.complete && avatarImg.naturalWidth > 0) {
    ctx.drawImage(avatarImg, cx - r, cy - r, r * 2, r * 2);
  } else {
    const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    grad.addColorStop(0, '#06b6d4');
    grad.addColorStop(1, '#d946ef');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 48px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initial, cx, cy + 2);
  }
  ctx.restore();

  // Etiqueta pill con el nombre del espectador debajo del avatar
  const pillY = 122;
  const pillH = 44;
  const pillW = w - 24;
  const pillX = 12;

  ctx.save();
  ctx.fillStyle = 'rgba(9, 13, 26, 0.9)';
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 22);
  ctx.fill();
  ctx.stroke();

  const label = cleanUser.length > 15 ? `${cleanUser.slice(0, 14)}…` : cleanUser;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 24px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, pillY + pillH / 2 + 1);
  ctx.restore();
}

/**
 * Construye un Mini-Robot 3D autónomo (`ROBOT_SQUAD`) con el avatar y nombre
 * del espectador flotando encima en 3D.
 */
export function createMiniRobotRig(username: string, avatarUrl?: string | null): MiniRobotRig {
  const root = new THREE.Group();
  const scale = 0.56;

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.76 * scale, 0.8 * scale, 0.34 * scale, 22),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.2, metalness: 0.3 }),
  );
  body.position.y = 0.17 * scale + 0.04;
  body.castShadow = true;
  root.add(body);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.62 * scale, 0.045 * scale, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x39ff14 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.36 * scale + 0.04;
  root.add(ring);

  const lidarSpinner = new THREE.Group();
  lidarSpinner.position.y = 0.44 * scale + 0.04;
  const lidarDot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18 * scale, 0.2 * scale, 0.14 * scale, 14),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 }),
  );
  lidarSpinner.add(lidarDot);
  root.add(lidarSpinner);

  const leftBrush = createSideBrush(scale * 1.15, 0x39ff14);
  leftBrush.position.set(-0.56 * scale, 0.05, -0.46 * scale);
  root.add(leftBrush);

  const rightBrush = createSideBrush(scale * 1.15, 0x39ff14);
  rightBrush.position.set(0.56 * scale, 0.05, -0.46 * scale);
  root.add(rightBrush);

  // Sprite 3D flotante con avatar y `@usuario`
  const badgeCanvas = document.createElement('canvas');
  badgeCanvas.width = 256;
  badgeCanvas.height = 180;
  renderViewerBadgeCanvas(badgeCanvas, username, null);

  const badgeTex = new THREE.CanvasTexture(badgeCanvas);
  badgeTex.colorSpace = THREE.SRGBColorSpace;
  const badgeMat = new THREE.SpriteMaterial({
    map: badgeTex,
    transparent: true,
    depthTest: false,
  });
  const badgeSprite = new THREE.Sprite(badgeMat);
  badgeSprite.position.set(0, 1.38, 0);
  badgeSprite.scale.set(1.75, 1.24, 1);
  badgeSprite.renderOrder = 20;
  root.add(badgeSprite);

  // Cargar avatar real del espectador de TikTok en segundo plano (CORS seguro)
  let disposed = false;
  if (avatarUrl) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (disposed) return;
      try {
        renderViewerBadgeCanvas(badgeCanvas, username, img);
        badgeTex.needsUpdate = true;
      } catch {
        // Si el CDN bloquea canvas tainting, mantenemos el badge con inicial
      }
    };
    img.src = avatarUrl;
  }

  const dispose = (): void => {
    disposed = true;
    badgeTex.dispose();
    badgeMat.dispose();
  };

  return {
    root,
    leftBrush,
    rightBrush,
    lidarSpinner,
    badgeSprite,
    dispose,
  };
}

const TRASH_COLORS = [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x3b82f6, 0xec4899, 0x8b5cf6];

/**
 * Crea un producto/caja/botella 3D que cae desde las estanterías en `TRASH_RAIN`.
 */
export function createFallingTrashMesh(): THREE.Mesh {
  const color = TRASH_COLORS[Math.floor(Math.random() * TRASH_COLORS.length)]!;
  const roll = Math.random();
  const geo =
    roll < 0.45
      ? new THREE.BoxGeometry(0.32, 0.42, 0.24)
      : roll < 0.78
        ? new THREE.CylinderGeometry(0.11, 0.13, 0.38, 8)
        : new THREE.DodecahedronGeometry(0.2, 0);
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.4,
    metalness: 0.15,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}
