import * as THREE from 'three';

function createResourceTracker() {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const dispose = (): void => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return { trackGeo, trackMat, dispose };
}

// ============================================================================
// 1. INVASIÓN DE RATONES (`MOUSE_INVASION`) — Forward local: -Z
// ============================================================================

export interface MouseRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  tailPivot: THREE.Group;
  legs: THREE.Mesh[];
  dispose: () => void;
}

export function createMouseRig(): MouseRig {
  const { trackGeo, trackMat, dispose } = createResourceTracker();
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const furColors = [0x94a3b8, 0x64748b, 0xa8a29e, 0x78716c];
  const furColor = furColors[Math.floor(Math.random() * furColors.length)]!;

  const furMat = trackMat(new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.78 }));
  const pinkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.55 }));
  const eyeMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x0f172a }));

  // Cuerpo ovalado alargado
  const torso = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 12, 10)), furMat);
  torso.scale.set(0.88, 0.76, 1.48);
  torso.position.set(0, 0.24, 0.04);
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Cabeza / hocico puntiagudo hacia -Z
  const snout = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.2, 0.44, 10)), furMat);
  snout.rotation.x = -Math.PI / 2;
  snout.position.set(0, 0.23, -0.44);
  snout.castShadow = true;
  bodyGroup.add(snout);

  // Nariz rosada brillante
  const nose = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.055, 8, 8)), pinkMat);
  nose.position.set(0, 0.23, -0.66);
  bodyGroup.add(nose);

  // Ojos oscuros
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.04, 7, 7));
  for (const ex of [-0.11, 0.11]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(ex, 0.31, -0.36);
    bodyGroup.add(eye);
  }

  // Orejas grandes redondas con interior rosado
  const earOuterGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 12));
  const earInnerGeo = trackGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.046, 10));
  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(side * 0.17, 0.42, -0.22);
    ear.rotation.x = Math.PI / 2 - 0.25;
    ear.rotation.z = side * 0.38;

    const outer = new THREE.Mesh(earOuterGeo, furMat);
    const inner = new THREE.Mesh(earInnerGeo, pinkMat);
    inner.position.y = -0.005;
    ear.add(outer, inner);
    bodyGroup.add(ear);
  }

  // Cola rosada animada (pivota en la parte trasera +Z)
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.2, 0.42);
  const tailSeg1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.04, 0.42, 7)), pinkMat);
  tailSeg1.rotation.x = Math.PI / 2 - 0.18;
  tailSeg1.position.set(0, 0.04, 0.2);
  tailPivot.add(tailSeg1);

  const tailSeg2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.025, 0.36, 7)), pinkMat);
  tailSeg2.rotation.x = Math.PI / 2 + 0.15;
  tailSeg2.position.set(0, 0.05, 0.56);
  tailPivot.add(tailSeg2);
  bodyGroup.add(tailPivot);

  // 4 patitas pequeñas animadas
  const legGeo = trackGeo(new THREE.BoxGeometry(0.07, 0.12, 0.12));
  const legs: THREE.Mesh[] = [];
  const legPositions: ReadonlyArray<readonly [number, number]> = [
    [-0.14, -0.18],
    [0.14, -0.18],
    [-0.15, 0.22],
    [0.15, 0.22],
  ];
  for (const [lx, lz] of legPositions) {
    const leg = new THREE.Mesh(legGeo, pinkMat);
    leg.position.set(lx, 0.06, lz);
    bodyGroup.add(leg);
    legs.push(leg);
  }

  return { root, bodyGroup, tailPivot, legs, dispose };
}

// ============================================================================
// 2. CAMIÓN DE BASURA 3D (`GARBAGE_TRUCK`) — Forward local: -Z
// ============================================================================

export interface GarbageTruckRig {
  root: THREE.Group;
  bedPivot: THREE.Group;
  tailgatePivot: THREE.Group;
  wheels: THREE.Mesh[];
  beaconLeftMat: THREE.MeshStandardMaterial;
  beaconRightMat: THREE.MeshStandardMaterial;
  beaconLight: THREE.PointLight;
  brakeLightMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createGarbageTruckRig(): GarbageTruckRig {
  const { trackGeo, trackMat, dispose } = createResourceTracker();
  const root = new THREE.Group();

  const cabGreenMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.3, metalness: 0.25 }),
  );
  const bodyGreenMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.38, metalness: 0.2 }),
  );
  const stripeYellowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.32, metalness: 0.15 }),
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.55 }),
  );
  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.8 }),
  );
  const windshieldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.12, metalness: 0.5 }),
  );
  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfef08a,
      emissiveIntensity: 1.5,
    }),
  );
  const brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.4,
    }),
  );
  const beaconLeftMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.0,
    }),
  );
  const beaconRightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.2,
    }),
  );

  // Chasis base longitudinal
  const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.42, 5.8)), darkMetalMat);
  chassis.position.set(0, 0.58, 0.15);
  chassis.castShadow = true;
  root.add(chassis);

  // Parachoques frontal (-Z)
  const frontBumper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.38, 0.32, 0.26)), chromeMat);
  frontBumper.position.set(0, 0.52, -2.82);
  root.add(frontBumper);

  // Cabina frontal
  const cab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.22, 1.85, 1.82)), cabGreenMat);
  cab.position.set(0, 1.65, -1.85);
  cab.castShadow = true;
  cab.receiveShadow = true;
  root.add(cab);

  // Parabrisas y ventanillas laterales
  const windshield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.96, 0.78, 0.1)), windshieldMat);
  windshield.position.set(0, 1.92, -2.74);
  root.add(windshield);

  const sideWinGeo = trackGeo(new THREE.BoxGeometry(2.26, 0.68, 0.95));
  const sideWin = new THREE.Mesh(sideWinGeo, windshieldMat);
  sideWin.position.set(0, 1.92, -1.9);
  root.add(sideWin);

  // Parrilla frontal + Faros LED
  const grille = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.55, 0.1)), darkMetalMat);
  grille.position.set(0, 1.08, -2.75);
  root.add(grille);

  const hlGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.22, 0.1));
  for (const hx of [-0.82, 0.82]) {
    const hl = new THREE.Mesh(hlGeo, headlightMat);
    hl.position.set(hx, 1.0, -2.76);
    root.add(hl);
  }

  // Luces intermitentes naranjas en el techo de la cabina + PointLight
  const beaconGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.16, 0.22, 10));
  const beaconL = new THREE.Mesh(beaconGeo, beaconLeftMat);
  beaconL.position.set(-0.68, 2.68, -1.85);
  root.add(beaconL);

  const beaconR = new THREE.Mesh(beaconGeo, beaconRightMat);
  beaconR.position.set(0.68, 2.68, -1.85);
  root.add(beaconR);

  const beaconLight = new THREE.PointLight(0xf59e0b, 3.2, 11);
  beaconLight.position.set(0, 3.2, -1.6);
  root.add(beaconLight);

  // Caja compactadora trasera basculante (`bedPivot` pivota atrás en z = +2.65)
  const bedPivot = new THREE.Group();
  bedPivot.position.set(0, 0.85, 2.65);
  root.add(bedPivot);

  const compactor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.38, 2.15, 3.65)), bodyGreenMat);
  compactor.position.set(0, 1.08, -1.82);
  compactor.castShadow = true;
  compactor.receiveShadow = true;
  bedPivot.add(compactor);

  // Franjas amarillas de precaución en los laterales del compactador
  const stripeGeo = trackGeo(new THREE.BoxGeometry(2.42, 0.26, 3.45));
  const sideStripe = new THREE.Mesh(stripeGeo, stripeYellowMat);
  sideStripe.position.set(0, 0.56, -1.82);
  bedPivot.add(sideStripe);

  // Compuerta trasera articulada (se abre hacia arriba para descargar basura)
  const tailgatePivot = new THREE.Group();
  tailgatePivot.position.set(0, 2.08, 0.02);
  bedPivot.add(tailgatePivot);

  const tailgate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.32, 1.95, 0.48)), darkMetalMat);
  tailgate.position.set(0, -0.96, 0.22);
  tailgate.castShadow = true;
  tailgatePivot.add(tailgate);

  const tailgateHazard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.1, 0.24, 0.52)),
    stripeYellowMat,
  );
  tailgateHazard.position.set(0, -1.6, 0.24);
  tailgatePivot.add(tailgateHazard);

  // Luces de freno traseras
  const blGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.2, 0.12));
  for (const bx of [-0.82, 0.82]) {
    const bl = new THREE.Mesh(blGeo, brakeLightMat);
    bl.position.set(bx, -1.78, 0.46);
    tailgatePivot.add(bl);
  }

  // 6 ruedas giratorias con rines metálicos
  const tireGeo = trackGeo(new THREE.CylinderGeometry(0.52, 0.52, 0.36, 14));
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.39, 10));
  rimGeo.rotateZ(Math.PI / 2);

  const wheels: THREE.Mesh[] = [];
  const wheelCoords: ReadonlyArray<readonly [number, number]> = [
    [-1.18, -1.95],
    [1.18, -1.95],
    [-1.18, 0.85],
    [1.18, 0.85],
    [-1.18, 2.15],
    [1.18, 2.15],
  ];
  for (const [wx, wz] of wheelCoords) {
    const tire = new THREE.Mesh(tireGeo, darkMetalMat);
    tire.position.set(wx, 0.52, wz);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, chromeMat);
    tire.add(rim);
    root.add(tire);
    wheels.push(tire);
  }

  return {
    root,
    bedPivot,
    tailgatePivot,
    wheels,
    beaconLeftMat,
    beaconRightMat,
    beaconLight,
    brakeLightMat,
    dispose,
  };
}

/**
 * Crea una bolsa de basura negra/verde o caja aplastada que descarga el camión de basura.
 */
export function createGarbageBagMesh(): THREE.Mesh {
  const roll = Math.random();
  if (roll < 0.55) {
    const geo = new THREE.DodecahedronGeometry(0.34 + Math.random() * 0.14, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: roll < 0.35 ? 0x1e293b : 0x14532d,
      roughness: 0.42,
      metalness: 0.12,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.set(1.1, 0.85, 1.05);
    mesh.castShadow = true;
    return mesh;
  }
  const geo = new THREE.BoxGeometry(0.48, 0.36, 0.44);
  const mat = new THREE.MeshStandardMaterial({
    color: roll < 0.8 ? 0xb4834c : 0x78350f,
    roughness: 0.85,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

// ============================================================================
// 3. BOTES DE SUCIEDAD / PINTURA (`MUD_BUCKETS`)
// ============================================================================

export interface MudBucketRig {
  root: THREE.Group;
  dispose: () => void;
}

export function createMudBucketRig(paintColorHex: number): MudBucketRig {
  const { trackGeo, trackMat, dispose } = createResourceTracker();
  const root = new THREE.Group();

  const bucketMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.6 }),
  );
  const bandMat = trackMat(
    new THREE.MeshStandardMaterial({ color: paintColorHex, roughness: 0.32, metalness: 0.1 }),
  );
  const paintMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: paintColorHex,
      emissive: paintColorHex,
      emissiveIntensity: 0.18,
      roughness: 0.1,
      metalness: 0.25,
    }),
  );

  // Cuerpo cilíndrico cónico del bote
  const body = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.32, 0.72, 16)), bucketMat);
  body.castShadow = true;
  root.add(body);

  // Etiqueta / banda de color del contenido
  const band = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.395, 0.355, 0.28, 16, 1, true)),
    bandMat,
  );
  band.position.y = 0.02;
  root.add(band);

  // Borde superior metálico
  const rim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.42, 0.035, 8, 18)), bucketMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.35;
  root.add(rim);

  // Contenido brillante de lodo / pintura desbordándose por la boca
  const liquidTop = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.38, 0.38, 0.08, 14)), paintMat);
  liquidTop.position.y = 0.33;
  root.add(liquidTop);

  const drip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 10, 8)), paintMat);
  drip.scale.set(1.1, 1.5, 0.7);
  drip.position.set(0.36, 0.22, 0);
  root.add(drip);

  // Asa metálica arqueada
  const handle = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.42, 0.022, 6, 16, Math.PI)),
    bucketMat,
  );
  handle.position.y = 0.35;
  handle.rotation.z = 0.25;
  root.add(handle);

  return { root, dispose };
}

// ============================================================================
// 4. DERRAME GIGANTE RESBALADIZO (`OIL_SPILL`)
// ============================================================================

export interface OilSpillSecondaryMesh {
  puddleMesh: THREE.Mesh;
  sheenRing: THREE.Mesh;
}

export interface OilSpillRig {
  root: THREE.Group;
  drumGroup: THREE.Group;
  puddleMesh: THREE.Mesh;
  sheenRing: THREE.Mesh;
  pourStream: THREE.Mesh;
  puddleMat: THREE.MeshStandardMaterial;
  sheenMat: THREE.MeshBasicMaterial;
  addSecondaryPuddle: (localX: number, localZ: number, rotZ?: number) => OilSpillSecondaryMesh;
  dispose: () => void;
}

export function createOilSpillRig(): OilSpillRig {
  const { trackGeo, trackMat, dispose } = createResourceTracker();
  const root = new THREE.Group();

  // Bidón industrial amarillo/negro volcado derramando aceite
  const drumGroup = new THREE.Group();
  root.add(drumGroup);

  const drumYellowMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.45 }),
  );
  const drumBlackMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.65 }),
  );
  const oilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0b0f1a,
      emissive: 0x1e1b4b,
      emissiveIntensity: 0.35,
      roughness: 0.05,
      metalness: 0.85,
    }),
  );

  const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.55, 0.55, 1.38, 18)), drumYellowMat);
  barrel.castShadow = true;
  drumGroup.add(barrel);

  // Anillos negros de refuerzo del bidón
  const ribGeo = trackGeo(new THREE.TorusGeometry(0.56, 0.045, 8, 20));
  for (const ry of [-0.48, 0, 0.48]) {
    const rib = new THREE.Mesh(ribGeo, drumBlackMat);
    rib.rotation.x = Math.PI / 2;
    rib.position.y = ry;
    drumGroup.add(rib);
  }

  // Tapa negra superior abierta
  const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.53, 0.53, 0.06, 16)), drumBlackMat);
  cap.position.y = 0.69;
  drumGroup.add(cap);

  // Chorro de aceite saliendo del bidón
  const pourStream = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.32, 0.9, 10)), oilMat);
  pourStream.position.set(0, 0.96, 0);
  drumGroup.add(pourStream);

  // Geometrías y materiales compartidos entre el charco principal y sus salpicaduras secundarias
  const puddleGeo = trackGeo(new THREE.CircleGeometry(1, 28));
  const puddleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x090d16,
      emissive: 0x1e1b4b,
      emissiveIntensity: 0.4,
      roughness: 0.04,
      metalness: 0.88,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    }),
  );
  const puddleMesh = new THREE.Mesh(puddleGeo, puddleMat);
  puddleMesh.rotation.x = -Math.PI / 2;
  puddleMesh.position.y = 0.026;
  root.add(puddleMesh);

  // Brillo tornasolado / borde de advertencia resbaladizo
  const sheenGeo = trackGeo(new THREE.RingGeometry(0.76, 0.96, 28));
  const sheenMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const sheenRing = new THREE.Mesh(sheenGeo, sheenMat);
  sheenRing.rotation.x = -Math.PI / 2;
  sheenRing.position.y = 0.029;
  root.add(sheenRing);

  const addSecondaryPuddle = (
    localX: number,
    localZ: number,
    rotZ = 0,
  ): OilSpillSecondaryMesh => {
    const subPuddle = new THREE.Mesh(puddleGeo, puddleMat);
    subPuddle.rotation.x = -Math.PI / 2;
    subPuddle.rotation.z = rotZ;
    subPuddle.position.set(localX, 0.025, localZ);
    subPuddle.scale.setScalar(0.01);
    subPuddle.visible = false;
    root.add(subPuddle);

    const subSheen = new THREE.Mesh(sheenGeo, sheenMat);
    subSheen.rotation.x = -Math.PI / 2;
    subSheen.rotation.z = rotZ;
    subSheen.position.set(localX, 0.028, localZ);
    subSheen.scale.setScalar(0.01);
    subSheen.visible = false;
    root.add(subSheen);

    return { puddleMesh: subPuddle, sheenRing: subSheen };
  };

  return {
    root,
    drumGroup,
    puddleMesh,
    sheenRing,
    pourStream,
    puddleMat,
    sheenMat,
    addSecondaryPuddle,
    dispose,
  };
}

// ============================================================================
// 5. MASCOTA TRAVIESA 3D (`MISCHIEVOUS_PET`) — Perro o Gato · Forward local: -Z
// ============================================================================

export interface MischievousPetRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  tailPivot: THREE.Group;
  legs: THREE.Mesh[];
  variant: 'dog' | 'cat';
  dispose: () => void;
}

export function createMischievousPetRig(variant: 'dog' | 'cat'): MischievousPetRig {
  const { trackGeo, trackMat, dispose } = createResourceTracker();
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const primaryColor = variant === 'dog' ? 0xd97706 : 0xf97316;
  const secondaryColor = variant === 'dog' ? 0xfef3c7 : 0x1e293b;
  const collarColor = variant === 'dog' ? 0xef4444 : 0x22d3ee;

  const furMat = trackMat(new THREE.MeshStandardMaterial({ color: primaryColor, roughness: 0.72 }));
  const accentMat = trackMat(new THREE.MeshStandardMaterial({ color: secondaryColor, roughness: 0.78 }));
  const collarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: collarColor,
      emissive: collarColor,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    }),
  );
  const darkMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x0f172a }));
  const mudPawMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3416, roughness: 0.9 }));

  // Torso atlético
  const torso = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(variant === 'dog' ? 0.66 : 0.54, 0.52, variant === 'dog' ? 1.24 : 1.1)),
    furMat,
  );
  torso.position.set(0, 0.62, 0);
  torso.castShadow = true;
  bodyPivot.add(torso);

  // Pecho / mancha frontal
  const chest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.36, 0.3)), accentMat);
  chest.position.set(0, 0.56, -0.52);
  bodyPivot.add(chest);

  // Collar neón
  const collar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.14, 0.18)), collarMat);
  collar.position.set(0, 0.78, -0.58);
  bodyPivot.add(collar);

  // Cabeza
  const head = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.56, 0.5, 0.54)),
    furMat,
  );
  head.position.set(0, 0.98, -0.78);
  head.castShadow = true;
  bodyPivot.add(head);

  // Hocico
  const muzzle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.3, 0.22, variant === 'dog' ? 0.34 : 0.18)),
    accentMat,
  );
  muzzle.position.set(0, 0.88, variant === 'dog' ? -1.16 : -1.08);
  bodyPivot.add(muzzle);

  const nose = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.09, 0.08)), darkMat);
  nose.position.set(0, 0.95, variant === 'dog' ? -1.33 : -1.18);
  bodyPivot.add(nose);

  // Ojos
  const eyeGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.1, 0.06));
  for (const ex of [-0.15, 0.15]) {
    const eye = new THREE.Mesh(eyeGeo, darkMat);
    eye.position.set(ex, 1.06, -1.05);
    bodyPivot.add(eye);
  }

  // Orejas distintivas: caídas para perro / puntiagudas para gato
  if (variant === 'dog') {
    const earGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.38, 0.24));
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, accentMat);
      ear.position.set(side * 0.32, 0.96, -0.72);
      ear.rotation.z = side * 0.24;
      bodyPivot.add(ear);
    }
  } else {
    const earGeo = trackGeo(new THREE.ConeGeometry(0.13, 0.3, 4));
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, accentMat);
      ear.position.set(side * 0.18, 1.35, -0.76);
      ear.rotation.z = -side * 0.16;
      bodyPivot.add(ear);
    }
  }

  // Cola animada
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.78, 0.56);
  const tail = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.06, 0.09, 0.72, 8)),
    variant === 'cat' ? accentMat : furMat,
  );
  tail.rotation.x = variant === 'cat' ? 0.35 : 0.75;
  tail.position.set(0, 0.24, 0.22);
  tailPivot.add(tail);
  bodyPivot.add(tailPivot);

  // 4 patas con extremos manchados de barro
  const legGeo = trackGeo(new THREE.BoxGeometry(0.17, 0.46, 0.19));
  const pawGeo = trackGeo(new THREE.BoxGeometry(0.19, 0.12, 0.22));
  const legs: THREE.Mesh[] = [];
  const legCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.22, -0.4],
    [0.22, -0.4],
    [-0.22, 0.4],
    [0.22, 0.4],
  ];
  for (const [lx, lz] of legCoords) {
    const leg = new THREE.Mesh(legGeo, furMat);
    leg.position.set(lx, 0.24, lz);
    leg.castShadow = true;
    const paw = new THREE.Mesh(pawGeo, mudPawMat);
    paw.position.set(0, -0.19, -0.02);
    leg.add(paw);
    bodyPivot.add(leg);
    legs.push(leg);
  }

  return { root, bodyPivot, tailPivot, legs, variant, dispose };
}

// ============================================================================
// 6. TORBELLINO DE BASURA 3D (`DUST_TORNADO`)
// ============================================================================

export interface DustTornadoDebris {
  mesh: THREE.Mesh;
  radius: number;
  height: number;
  speed: number;
  angle: number;
}

export interface DustTornadoRig {
  root: THREE.Group;
  funnelLayers: THREE.Mesh[];
  debrisOrbiters: DustTornadoDebris[];
  vortexLight: THREE.PointLight;
  dispose: () => void;
}

export function createDustTornadoRig(): DustTornadoRig {
  const { trackGeo, trackMat, dispose } = createResourceTracker();
  const root = new THREE.Group();

  const funnelLayers: THREE.Mesh[] = [];
  const layerCount = 7;

  // Anillos cónicos apilados formando un embudo grisáceo translúcido dinámico
  for (let i = 0; i < layerCount; i++) {
    const t = i / (layerCount - 1);
    const radiusTop = 0.52 + t * 1.95;
    const radiusBottom = 0.36 + t * 1.55;
    const height = 0.72;

    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0x94a3b8 : 0x64748b,
        emissive: 0x334155,
        emissiveIntensity: 0.22,
        transparent: true,
        opacity: 0.36 + (1 - Math.abs(t - 0.45)) * 0.24,
        roughness: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );

    const mesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 14, 1, true)),
      mat,
    );
    mesh.position.y = 0.38 + i * 0.62;
    root.add(mesh);
    funnelLayers.push(mesh);
  }

  // Nube base de polvo rozando el suelo
  const baseRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.82, 0.24, 8, 18)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xa8a29e,
        transparent: true,
        opacity: 0.5,
        roughness: 0.95,
        depthWrite: false,
      }),
    ),
  );
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.2;
  root.add(baseRing);
  funnelLayers.push(baseRing);

  // Basura orbitando alrededor del embudo (papeles, latas, cajas pequeñas)
  const debrisColors = [0xf8fafc, 0xef4444, 0xfacc15, 0x22c55e, 0xc2955e, 0x38bdf8];
  const paperGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.04, 0.22));
  const canGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 8));
  const boxGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.24, 0.24));

  const debrisOrbiters: DustTornadoDebris[] = [];
  for (let i = 0; i < 14; i++) {
    const color = debrisColors[i % debrisColors.length]!;
    const mat = trackMat(new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
    const geo = i % 3 === 0 ? paperGeo : i % 3 === 1 ? canGeo : boxGeo;
    const mesh = new THREE.Mesh(geo, mat);
    const height = 0.55 + (i / 14) * 3.8;
    const radius = 0.75 + (height / 4.2) * 1.65;
    const angle = (i * Math.PI * 2) / 14;
    const speed = 5.2 + (i % 4) * 1.4;
    mesh.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    root.add(mesh);
    debrisOrbiters.push({ mesh, radius, height, speed, angle });
  }

  const vortexLight = new THREE.PointLight(0x94a3b8, 1.8, 12);
  vortexLight.position.set(0, 2.2, 0);
  root.add(vortexLight);

  return { root, funnelLayers, debrisOrbiters, vortexLight, dispose };
}
