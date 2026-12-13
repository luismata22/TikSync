import * as THREE from 'three';
import { LANE_POSITIONS } from './MapBuilder';
import type { LaneIndex } from './types';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  scaleSpeed: number;
}

interface LaneWarningStrip {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

export type HazardKind = 'meteor' | 'bomb' | 'hulk' | 'rhino' | 'tornado';

export interface ActiveHazard {
  id: number;
  kind: HazardKind;
  lanes: LaneIndex[];
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  length: number;
  extraSpeed: number;
  life: number;
  maxLife: number;
  /** Estado auxiliar para caída de meteorito o mecha de bomba */
  phaseTime: number;
  impacted: boolean;
  hitHandled: boolean;
  mesh: THREE.Group;
}

export interface HazardCollisionResult {
  type: 'crash' | 'tornado_push';
  hazardId: number;
  kind: HazardKind;
  pushDir?: -1 | 1;
}

/**
 * EffectsManager: Administra CameraShake, explosiones de partículas 3D,
 * advertencias de carril y las invocaciones interactivas Anime/Meme en pista.
 */
export class EffectsManager {
  public readonly effectsGroup = new THREE.Group();

  private readonly particles: Particle[] = [];
  private readonly warnings: LaneWarningStrip[] = [];
  private readonly hazards: ActiveHazard[] = [];
  private nextHazardId = 1;

  private shakeIntensity = 0;
  private shakeDecay = 3.2;

  private readonly particleGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  private readonly warningGeo = new THREE.PlaneGeometry(2.3, 46);

  constructor(scene: THREE.Scene) {
    this.effectsGroup.name = 'SubwayEffects';
    this.warningGeo.rotateX(-Math.PI / 2);
    scene.add(this.effectsGroup);
  }

  public getHazards(): readonly ActiveHazard[] {
    return this.hazards;
  }

  public triggerCameraShake(intensity: number, decay = 3.4): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeDecay = decay;
  }

  public getCameraShakeOffset(dt: number): THREE.Vector3 {
    if (this.shakeIntensity <= 0.004) {
      this.shakeIntensity = 0;
      return new THREE.Vector3(0, 0, 0);
    }
    const offset = new THREE.Vector3(
      (Math.random() * 2 - 1) * this.shakeIntensity,
      (Math.random() * 2 - 1) * this.shakeIntensity * 0.85,
      (Math.random() * 2 - 1) * this.shakeIntensity * 0.4,
    );
    this.shakeIntensity = Math.max(0, this.shakeIntensity - this.shakeDecay * dt);
    return offset;
  }

  public spawnLaneWarning(lane: LaneIndex, colorHex = 0xef4444, duration = 1.6): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.warningGeo, mat);
    mesh.position.set(LANE_POSITIONS[lane], 0.16, -24);
    this.effectsGroup.add(mesh);
    this.warnings.push({ mesh, life: duration, maxLife: duration });
  }

  public spawnBurst(
    origin: THREE.Vector3,
    colorHex: number,
    count = 18,
    speed = 8,
    gravity = 16,
    scale = 1,
  ): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(origin);
      mesh.scale.setScalar(scale * (0.65 + Math.random() * 0.8));
      const angle = Math.random() * Math.PI * 2;
      const horiz = speed * (0.35 + Math.random() * 0.85);
      const vy = speed * (0.4 + Math.random() * 0.9);
      this.effectsGroup.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * horiz,
        vy,
        vz: Math.sin(angle) * horiz,
        life: 0.45 + Math.random() * 0.45,
        maxLife: 0.9,
        gravity,
        scaleSpeed: 1.2,
      });
    }
  }

  public spawnTrailSpark(origin: THREE.Vector3, colorHex: number, scale = 0.8): void {
    if (this.particles.length > 160) return;
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    const mesh = new THREE.Mesh(this.particleGeo, mat);
    mesh.position.set(
      origin.x + (Math.random() - 0.5) * 0.7,
      origin.y + Math.random() * 0.5,
      origin.z + 0.35,
    );
    mesh.scale.setScalar(scale);
    this.effectsGroup.add(mesh);
    this.particles.push({
      mesh,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 0.8 + Math.random() * 1.2,
      vz: 10 + Math.random() * 5,
      life: 0.32,
      maxLife: 0.32,
      gravity: 1.5,
      scaleSpeed: 2.2,
    });
  }

  /**
   * 2. SPAWN_METEOR_MADARA: Meteorito gigante cayendo en diagonal que crea cráter ardiente.
   */
  public spawnMadaraMeteor(lane: LaneIndex, onImpact?: () => void): void {
    this.spawnLaneWarning(lane, 0xf97316, 1.4);

    const group = new THREE.Group();
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.38, 1),
      new THREE.MeshStandardMaterial({
        color: 0x451a03,
        emissive: 0xea580c,
        emissiveIntensity: 0.85,
        roughness: 0.85,
      }),
    );
    group.add(rock);

    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(1.68, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0xff6b00,
        transparent: true,
        opacity: 0.38,
      }),
    );
    group.add(halo);

    const startX = LANE_POSITIONS[lane];
    const targetZ = -58;
    group.position.set(startX, 24, targetZ - 16);
    this.effectsGroup.add(group);

    this.hazards.push({
      id: this.nextHazardId++,
      kind: 'meteor',
      lanes: [lane],
      x: startX,
      y: 24,
      z: targetZ - 16,
      width: 2.35,
      height: 2.7,
      length: 3.1,
      extraSpeed: 0,
      life: 7.5,
      maxLife: 7.5,
      phaseTime: 0,
      impacted: false,
      hitHandled: false,
      mesh: group,
    });

    if (onImpact) {
      window.setTimeout(onImpact, 520);
    }
  }

  /**
   * 3. SPAWN_DEIDARA_BOMB / SPAWN_TNT: Bomba/sello explosivo con mecha que detona si no cambias de carril.
   */
  public spawnDeidaraBomb(lane: LaneIndex, fuseSeconds = 1.55): void {
    this.spawnLaneWarning(lane, 0xf43f5e, fuseSeconds);

    const group = new THREE.Group();
    // Esfera de arcilla blanca + sello rojo explosivo
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.92, 16, 14),
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0xef4444,
        emissiveIntensity: 0.35,
        roughness: 0.4,
      }),
    );
    body.position.y = 0.95;
    group.add(body);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.08, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.2;
    group.add(ring);

    const fuse = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.65, 8),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    );
    fuse.position.set(0, 1.92, 0);
    group.add(fuse);

    const startX = LANE_POSITIONS[lane];
    const startZ = -48;
    group.position.set(startX, 0, startZ);
    this.effectsGroup.add(group);

    this.hazards.push({
      id: this.nextHazardId++,
      kind: 'bomb',
      lanes: [lane],
      x: startX,
      y: 0,
      z: startZ,
      width: 2.35,
      height: 2.3,
      length: 2.6,
      extraSpeed: -2,
      life: Math.max(0.9, fuseSeconds + 1.8),
      maxLife: Math.max(0.9, fuseSeconds),
      phaseTime: 0,
      impacted: false,
      hitHandled: false,
      mesh: group,
    });
  }

  /**
   * 4. SUMMON_HULK_SMASH: Figura verde gigante que golpea el suelo bloqueando 2 carriles adyacentes.
   */
  public spawnHulkSmash(pair: 'left-center' | 'center-right'): void {
    const lanes: LaneIndex[] = pair === 'left-center' ? [-1, 0] : [0, 1];
    for (const l of lanes) {
      this.spawnLaneWarning(l, 0x22c55e, 1.8);
    }

    const centerX = (LANE_POSITIONS[lanes[0] ?? 0] + LANE_POSITIONS[lanes[1] ?? 0]) / 2;
    const group = new THREE.Group();
    const hulkMat = new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      roughness: 0.55,
      emissive: 0x14532d,
      emissiveIntensity: 0.25,
    });
    const shortsMat = new THREE.MeshStandardMaterial({ color: 0x6d28d9, roughness: 0.65 });

    // Torso masivo abarcando 2 carriles
    const torso = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.35, 1.9), hulkMat);
    torso.position.set(0, 2.45, 0);
    group.add(torso);

    const shorts = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.15, 1.55), shortsMat);
    shorts.position.set(0, 0.85, 0);
    group.add(shorts);

    const head = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.15, 1.1), hulkMat);
    head.position.set(0, 4.1, 0.2);
    group.add(head);

    // Puños gigantes golpeando ambos carriles
    const fistGeo = new THREE.BoxGeometry(1.35, 1.35, 1.45);
    const leftFist = new THREE.Mesh(fistGeo, hulkMat);
    leftFist.position.set(-1.95, 0.72, 0.9);
    group.add(leftFist);

    const rightFist = new THREE.Mesh(fistGeo, hulkMat);
    rightFist.position.set(1.95, 0.72, 0.9);
    group.add(rightFist);

    // Onda sísmica verde en el suelo
    const shockwave = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 3.3, 28),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      }),
    );
    shockwave.rotation.x = -Math.PI / 2;
    shockwave.position.y = 0.14;
    group.add(shockwave);

    const startZ = -68;
    group.position.set(centerX, 16, startZ);
    this.effectsGroup.add(group);

    this.hazards.push({
      id: this.nextHazardId++,
      kind: 'hulk',
      lanes,
      x: centerX,
      y: 16,
      z: startZ,
      width: 5.2,
      height: 4.5,
      length: 3.2,
      extraSpeed: 0,
      life: 8.5,
      maxLife: 8.5,
      phaseTime: 0,
      impacted: false,
      hitHandled: false,
      mesh: group,
    });
  }

  /**
   * 5. SPAWN_RHINO_CHARGE: Bestia/rinoceronte blindado embistiendo a toda velocidad por un carril.
   */
  public spawnRhinoCharge(lane: LaneIndex, extraSpeed = 28): void {
    this.spawnLaneWarning(lane, 0xf59e0b, 1.4);

    const group = new THREE.Group();
    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.45,
      metalness: 0.45,
    });
    const hornMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.4,
      roughness: 0.25,
    });

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.95, 1.55, 3.2), armorMat);
    body.position.set(0, 1.2, 0);
    group.add(body);

    const head = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.2, 1.35), armorMat);
    head.position.set(0, 1.32, 2.05);
    group.add(head);

    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.35, 8), hornMat);
    horn.rotation.x = Math.PI / 3;
    horn.position.set(0, 1.72, 2.95);
    group.add(horn);

    const eyeGeo = new THREE.BoxGeometry(0.24, 0.16, 0.1);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.48, 1.62, 2.72);
    group.add(eyeL);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.48, 1.62, 2.72);
    group.add(eyeR);

    const startX = LANE_POSITIONS[lane];
    const startZ = -115;
    group.position.set(startX, 0, startZ);
    this.effectsGroup.add(group);

    this.hazards.push({
      id: this.nextHazardId++,
      kind: 'rhino',
      lanes: [lane],
      x: startX,
      y: 0,
      z: startZ,
      width: 2.1,
      height: 2.2,
      length: 4.5,
      extraSpeed,
      life: 7.5,
      maxLife: 7.5,
      phaseTime: 0,
      impacted: true,
      hitHandled: false,
      mesh: group,
    });
  }

  /**
   * 6. TORNADO_WIND: Torbellino 3D avanzando por el carril central que empuja o ralentiza al jugador.
   */
  public spawnTornadoWind(duration = 7): void {
    this.spawnLaneWarning(0, 0x94a3b8, 2.0);

    const group = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
    });

    for (let i = 0; i < 8; i++) {
      const radius = 0.55 + i * 0.22;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.12, 8, 20), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.35 + i * 0.68;
      group.add(ring);
    }

    const startZ = -84;
    group.position.set(0, 0, startZ);
    this.effectsGroup.add(group);

    this.hazards.push({
      id: this.nextHazardId++,
      kind: 'tornado',
      lanes: [0],
      x: 0,
      y: 0,
      z: startZ,
      width: 3.1,
      height: 5.8,
      length: 4.2,
      extraSpeed: -6,
      life: Math.max(4, duration),
      maxLife: Math.max(4, duration),
      phaseTime: 0,
      impacted: true,
      hitHandled: false,
      mesh: group,
    });
  }

  /**
   * Actualiza todas las partículas, advertencias y entidades invocadas en pista.
   */
  public update(
    dt: number,
    forwardSpeed: number,
    playerX: number,
    playerY: number,
    playerHeight: number,
    isFlyingInvulnerable: boolean,
    onBombExplode?: () => void,
    onImpactShake?: () => void,
  ): HazardCollisionResult | null {
    // 1. Partículas
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (!p) continue;
      p.life -= dt;
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 7;
      p.mesh.rotation.y += dt * 5;
      const nextScale = Math.max(0.01, p.mesh.scale.x - p.scaleSpeed * dt);
      p.mesh.scale.setScalar(nextScale);

      if (p.life <= 0) {
        this.effectsGroup.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }

    // 2. Franjas de aviso en el carril
    for (let i = this.warnings.length - 1; i >= 0; i--) {
      const w = this.warnings[i];
      if (!w) continue;
      w.life -= dt;
      const mat = w.mesh.material as THREE.MeshBasicMaterial;
      const pulse = 0.22 + Math.abs(Math.sin(w.life * 16)) * 0.36;
      mat.opacity = Math.max(0, pulse * Math.min(1, w.life / 0.4));
      if (w.life <= 0) {
        this.effectsGroup.remove(w.mesh);
        mat.dispose();
        this.warnings.splice(i, 1);
      }
    }

    // 3. Hazards Anime / Meme
    let collision: HazardCollisionResult | null = null;

    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (!h) continue;
      h.life -= dt;
      h.phaseTime += dt;

      if (h.kind === 'meteor') {
        if (!h.impacted) {
          h.y -= 44 * dt;
          h.z += (forwardSpeed * 0.65 + 24) * dt;
          h.mesh.rotation.x += dt * 5;
          h.mesh.rotation.z += dt * 4;
          if (Math.random() < 0.7) {
            this.spawnTrailSpark(new THREE.Vector3(h.x, h.y, h.z), 0xff6b00, 1.15);
          }
          if (h.y <= 1.25) {
            h.y = 1.25;
            h.impacted = true;
            this.triggerCameraShake(0.95, 2.6);
            this.spawnBurst(new THREE.Vector3(h.x, 1.2, h.z), 0xff6b00, 28, 12, 18, 1.35);
            onImpactShake?.();
          }
        } else {
          h.z += forwardSpeed * dt;
          h.mesh.rotation.y += dt * 1.4;
        }
        h.mesh.position.set(h.x, h.y, h.z);
      } else if (h.kind === 'hulk') {
        if (!h.impacted) {
          h.y -= 52 * dt;
          h.z += forwardSpeed * 0.4 * dt;
          if (h.y <= 0) {
            h.y = 0;
            h.impacted = true;
            this.triggerCameraShake(1.05, 2.4);
            this.spawnBurst(new THREE.Vector3(h.x, 0.6, h.z), 0x4ade80, 26, 13, 18, 1.4);
            onImpactShake?.();
          }
        } else {
          h.z += forwardSpeed * dt;
        }
        h.mesh.position.set(h.x, h.y, h.z);
      } else if (h.kind === 'bomb') {
        h.z += (forwardSpeed + h.extraSpeed) * dt;
        h.mesh.position.set(h.x, 0, h.z);
        const pulse = 1 + Math.sin(h.phaseTime * 24) * 0.14;
        h.mesh.scale.setScalar(pulse);
        if (Math.random() < 0.55) {
          this.spawnTrailSpark(new THREE.Vector3(h.x, 2.1, h.z), 0xfacc15, 0.7);
        }

        // Detonación al llegar cerca o cumplirse la mecha
        if (!h.impacted && (h.phaseTime >= h.maxLife || h.z >= -4.2)) {
          h.impacted = true;
          this.triggerCameraShake(0.85, 3.0);
          this.spawnBurst(new THREE.Vector3(h.x, 1.1, h.z), 0xf43f5e, 30, 14, 15, 1.3);
          this.spawnBurst(new THREE.Vector3(h.x, 1.4, h.z), 0xfacc15, 16, 10, 12, 1.1);
          onBombExplode?.();

          // Si el jugador sigue en el carril de la bomba al explotar
          if (
            !isFlyingInvulnerable &&
            !h.hitHandled &&
            Math.abs(playerX - h.x) < 1.6 &&
            Math.abs(h.z) < 7.5 &&
            playerY < 2.8
          ) {
            h.hitHandled = true;
            collision = { type: 'crash', hazardId: h.id, kind: 'bomb' };
          }
          h.life = 0.05;
        }
      } else if (h.kind === 'rhino') {
        h.z += (forwardSpeed + h.extraSpeed) * dt;
        h.mesh.position.set(h.x, Math.abs(Math.sin(h.phaseTime * 18)) * 0.25, h.z);
        if (Math.random() < 0.65) {
          this.spawnTrailSpark(new THREE.Vector3(h.x, 0.35, h.z - 1.8), 0xd6d3d1, 0.9);
        }
      } else if (h.kind === 'tornado') {
        h.z += (forwardSpeed * 0.55) * dt;
        h.x = Math.sin(h.phaseTime * 2.8) * 1.15;
        h.mesh.position.set(h.x, 0, h.z);
        h.mesh.rotation.y += dt * 11;
        if (Math.random() < 0.7) {
          this.spawnTrailSpark(new THREE.Vector3(h.x, 1.5 + Math.random() * 2, h.z), 0xe2e8f0, 0.7);
        }
      }

      // Verificación de colisión con el corredor
      if (!collision && !h.hitHandled && h.impacted && !isFlyingInvulnerable) {
        const halfL = h.length / 2;
        const halfW = h.width / 2;
        const overlapsZ = h.z + halfL >= -0.45 && h.z - halfL <= 0.45;
        const overlapsX = Math.abs(playerX - h.x) < halfW + 0.36;
        const overlapsY = playerY < h.height && playerY + playerHeight > 0.1;

        if (overlapsZ && overlapsX && overlapsY) {
          h.hitHandled = true;
          if (h.kind === 'tornado') {
            collision = {
              type: 'tornado_push',
              hazardId: h.id,
              kind: 'tornado',
              pushDir: playerX >= h.x ? 1 : -1,
            };
          } else {
            collision = { type: 'crash', hazardId: h.id, kind: h.kind };
          }
        }
      }

      if (h.life <= 0 || h.z > 18) {
        this.effectsGroup.remove(h.mesh);
        this.hazards.splice(i, 1);
      }
    }

    return collision;
  }

  public clearHazards(): void {
    for (const h of this.hazards) {
      this.effectsGroup.remove(h.mesh);
    }
    this.hazards.length = 0;

    for (const w of this.warnings) {
      this.effectsGroup.remove(w.mesh);
      (w.mesh.material as THREE.MeshBasicMaterial).dispose();
    }
    this.warnings.length = 0;
  }
}
