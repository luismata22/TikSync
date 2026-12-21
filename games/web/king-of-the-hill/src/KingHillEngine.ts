import { AvatarCache } from './AvatarCache';
import { DEMO_COUNTRIES } from './countryParser';
import type { SoundEngine } from './SoundEngine';
import type {
  ActiveEffectHudItem,
  CountryBadge,
  HallOfFameEntry,
  KingHillActionKey,
  KingHillHudSnapshot,
  StreamerPreferences,
  ViewerAttribution,
  WinCelebrationPayload,
} from './types';

export interface KingHillEngineCallbacks {
  onHudUpdate: (snapshot: KingHillHudSnapshot) => void;
  onWinCelebration: (payload: WinCelebrationPayload) => void;
  onWinInterrupted?: (username: string) => void;
}

interface ActiveKingState {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  country: CountryBadge | null;
  accentColor: string;
  reignSeconds: number;
  shieldCharges: number;
  doubleTimeTimer: number;
  freezeTimer: number;
  giantTimer: number;
  armorTimer: number;
  bouncePhase: number;
  scaleCurrent: number;
  hitFlash: number;
  shieldFlash: number;
  lastUrgentSecond: number;
}

type ProjectileKind = 'gauntlet' | 'crowd' | 'steal';

interface AttackProjectile {
  id: number;
  kind: ProjectileKind;
  viewer: ViewerAttribution;
  accentColor: string;
  startX: number;
  startY: number;
  x: number;
  y: number;
  ctrlX: number;
  ctrlY: number;
  progress: number;
  duration: number;
  radius: number;
  rotation: number;
  stealAmountSec: number;
  trail: Array<{ x: number; y: number }>;
}

interface FlyingAvatar {
  username: string;
  avatarUrl: string | null;
  country: CountryBadge | null;
  accentColor: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  vRot: number;
  life: number;
  maxLife: number;
  label: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  shape: 'circle' | 'spark' | 'confetti' | 'snowflake' | 'flame';
  rotation: number;
  vRot: number;
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  life: number;
  maxLife: number;
}

interface FloatingCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

interface LightningStrike {
  points: Array<{ x: number; y: number }>;
  branches: Array<Array<{ x: number; y: number }>>;
  life: number;
  maxLife: number;
  color: string;
}

interface QuakeCrack {
  segments: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  life: number;
  maxLife: number;
}

interface AmbientMote {
  nx: number;
  ny: number;
  speedY: number;
  driftX: number;
  size: number;
  phase: number;
  hue: string;
}

interface CrowdMember {
  angle: number;
  row: number;
  phase: number;
  color: string;
  hasLight: boolean;
}

interface ScheduledBombardment {
  remaining: number;
  timer: number;
  sourceViewer: ViewerAttribution;
}

const FALLBACK_CROWD_NAMES = [
  'carlos_mx',
  'valen_ve',
  'mateo_ar',
  'sofia_co',
  'diego_es',
  'camila_cl',
  'andres_pe',
  'luna_ec',
  'sebas_do',
  'paula_cr',
  'lucas_uy',
  'isabela_pa',
] as const;

function sanitizeUsername(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').trim().replace(/^@+/, '');
  return cleaned || 'espectador';
}

function readPositiveNumber(
  params: Record<string, unknown>,
  key: string,
  fallback: number,
  min = 1,
  max = 600,
): number {
  const raw = params[key];
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(min, Math.min(max, raw));
  }
  return fallback;
}

/**
 * Motor Canvas 2D a 60 FPS a pantalla completa fluida (100vw x 100vh) para "Rey de la Colina VS".
 * Adapta dinámicamente la arena coliseo, el podio dorado, la corona flotante, la física de
 * proyectiles/expulsión y las 10 acciones interactivas tanto a 16:9 horizontal como a 9:16 vertical.
 */
export class KingHillEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sound: SoundEngine;
  private readonly callbacks: KingHillEngineCallbacks;
  private readonly avatarCache = new AvatarCache();

  private prefs: StreamerPreferences;
  private subscriptionLocked = true;

  private width = 1280;
  private height = 720;
  private dpr = 1;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsed = 0;
  private hudSyncAccum = 0;

  // Estado principal del trono y sesión
  private king: ActiveKingState | null = null;
  private totalWinsAwarded = 0;
  private dethronesCount = 0;
  private readonly hallOfFame = new Map<string, HallOfFameEntry>();
  private readonly viewerCountries = new Map<string, CountryBadge>();
  private readonly recentChatViewers: ViewerAttribution[] = [];

  // Temporizador de Suspenso (Win Countdown)
  private isCountdownActive = false;
  private winTimerRemainingSec = 0;
  private lastCountdownWholeSecond = -1;

  // Entidades dinámicas de física y efectos
  private projectileSeq = 1;
  private readonly projectiles: AttackProjectile[] = [];
  private readonly flyingAvatars: FlyingAvatar[] = [];
  private readonly particles: Particle[] = [];
  private readonly shockwaves: ShockwaveRing[] = [];
  private readonly callouts: FloatingCallout[] = [];
  private readonly lightnings: LightningStrike[] = [];
  private readonly quakeCracks: QuakeCrack[] = [];
  private readonly bombardments: ScheduledBombardment[] = [];

  // Decoración ambiental del coliseo
  private readonly motes: AmbientMote[] = [];
  private readonly crowd: CrowdMember[] = [];

  // Feedback de cámara y flash
  private shakeIntensity = 0;
  private screenFlashAlpha = 0;
  private screenFlashColor = '#fde047';
  private crownPop = 0;
  private podiumPulse = 0;

  constructor(
    canvas: HTMLCanvasElement,
    prefs: StreamerPreferences,
    sound: SoundEngine,
    callbacks: KingHillEngineCallbacks,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el contexto 2D de #game-canvas.');
    }
    this.canvas = canvas;
    this.ctx = ctx;
    this.prefs = { ...prefs };
    this.sound = sound;
    this.callbacks = callbacks;

    this.initAmbientColosseum();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private initAmbientColosseum(): void {
    const moteColors = ['#fde047', '#f59e0b', '#38bdf8', '#c084fc', '#fb7185'];
    for (let i = 0; i < 48; i++) {
      this.motes.push({
        nx: Math.random(),
        ny: Math.random(),
        speedY: 0.015 + Math.random() * 0.035,
        driftX: (Math.random() - 0.5) * 0.02,
        size: 1.5 + Math.random() * 2.8,
        phase: Math.random() * Math.PI * 2,
        hue: moteColors[i % moteColors.length] ?? '#fde047',
      });
    }

    const crowdColors = ['#facc15', '#38bdf8', '#f472b6', '#a855f7', '#34d399', '#fb923c', '#e2e8f0'];
    for (let row = 0; row < 3; row++) {
      const count = 26 + row * 8;
      for (let i = 0; i < count; i++) {
        const angle = Math.PI + (i / (count - 1)) * Math.PI;
        this.crowd.push({
          angle,
          row,
          phase: Math.random() * Math.PI * 2,
          color: crowdColors[(i + row * 3) % crowdColors.length] ?? '#facc15',
          hasLight: Math.random() < 0.24,
        });
      }
    }
  }

  public resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(320, window.innerWidth);
    this.height = Math.max(320, window.innerHeight);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    this.emitHudSnapshot();
    const tick = (now: number): void => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      this.update(dt);
      this.render();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public setSubscriptionLocked(locked: boolean): void {
    this.subscriptionLocked = locked;
    if (locked && this.isCountdownActive) {
      this.cancelWinCountdown();
      this.emitHudSnapshot();
    }
  }

  public applyPreferences(next: StreamerPreferences): void {
    this.prefs = { ...next };

    if (this.isCountdownActive) {
      if (!this.prefs.winTimerEnabled) {
        this.cancelWinCountdown();
        if (this.king) {
          this.awardKingVictory();
          return;
        }
      } else if (!this.king || this.king.reignSeconds < this.prefs.secondsToWin) {
        this.cancelWinCountdown();
      } else if (this.winTimerRemainingSec > this.prefs.winTimerDurationSec) {
        this.winTimerRemainingSec = this.prefs.winTimerDurationSec;
        this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
      }
    }

    this.emitHudSnapshot();
  }

  public resetRound(): void {
    this.cancelWinCountdown();
    if (this.king) {
      this.launchFlyingAvatar(
        this.king.username,
        this.king.avatarUrl,
        this.king.country,
        this.king.accentColor,
        '🔄 NUEVA RONDA',
        0,
        -620,
      );
    }
    this.king = null;
    this.projectiles.length = 0;
    this.bombardments.length = 0;
    this.emitHudSnapshot();
  }

  public resetHallOfFame(): void {
    this.cancelWinCountdown();
    this.hallOfFame.clear();
    this.totalWinsAwarded = 0;
    this.dethronesCount = 0;
    this.king = null;
    this.projectiles.length = 0;
    this.bombardments.length = 0;
    this.emitHudSnapshot();
  }

  /**
   * Registra un espectador activo del chat (con su país/bandera si escribió uno)
   * para mostrar banderas en el podio y poblar `BOMBARDMENT_CROWD` con espectadores reales.
   */
  public registerChatViewer(viewer: ViewerAttribution, country: CountryBadge | null): void {
    const username = sanitizeUsername(viewer.username);
    const key = username.toLowerCase();

    if (country && this.prefs.flagCommentsEnabled) {
      this.viewerCountries.set(key, country);
      if (this.king && this.king.username.toLowerCase() === key) {
        this.king.country = country;
        this.emitHudSnapshot();
      }
      const hof = this.hallOfFame.get(key);
      if (hof) {
        hof.country = country;
      }
    }

    const resolvedCountry =
      (this.prefs.flagCommentsEnabled ? country ?? this.viewerCountries.get(key) : null) ?? null;

    const normalized: ViewerAttribution = {
      username,
      displayName: viewer.displayName || username,
      avatarUrl: viewer.avatarUrl ?? null,
      country: resolvedCountry,
    };

    if (normalized.avatarUrl) {
      this.avatarCache.getImage(normalized.avatarUrl);
    }

    const existingIdx = this.recentChatViewers.findIndex(
      (v) => v.username.toLowerCase() === key,
    );
    if (existingIdx >= 0) {
      this.recentChatViewers.splice(existingIdx, 1);
    }
    this.recentChatViewers.unshift(normalized);
    if (this.recentChatViewers.length > 40) {
      this.recentChatViewers.pop();
    }
  }

  /**
   * Ejecuta cualquiera de las 10 acciones oficiales de Rey de la Colina VS.
   */
  public executeAction(
    actionKey: KingHillActionKey,
    rawViewer: ViewerAttribution,
    params: Record<string, unknown> = {},
  ): void {
    if (this.subscriptionLocked) return;

    const viewer = this.enrichViewer(rawViewer);
    const geom = this.getArenaGeometry();

    switch (actionKey) {
      case 'CHALLENGE_PUSH': {
        this.spawnProjectile('gauntlet', viewer, 0);
        this.sound.playLaunch();
        break;
      }

      case 'SUPER_KNOCKOUT': {
        const bonusSec = readPositiveNumber(params, 'bonusSeconds', 10, 1, 120);
        this.triggerSuperKnockout(viewer, bonusSec, geom);
        break;
      }

      case 'BOMBARDMENT_CROWD': {
        const count = Math.round(readPositiveNumber(params, 'count', 5, 2, 12));
        this.bombardments.push({
          remaining: count,
          timer: 0,
          sourceViewer: viewer,
        });
        this.addCallout(geom.cx, geom.kingY - geom.avatarR * 1.6, `☄️ BOMBARDEO ×${count}!`, '#fb923c', 1.15);
        this.shakeIntensity = Math.max(this.shakeIntensity, 8);
        break;
      }

      case 'STEAL_15_SECONDS': {
        const stealSec = readPositiveNumber(params, 'seconds', 15, 1, 120);
        this.spawnProjectile('steal', viewer, stealSec);
        this.sound.playLaunch();
        break;
      }

      case 'KING_SHIELD': {
        const blocks = Math.round(readPositiveNumber(params, 'blocks', 3, 1, 10));
        this.ensureKingForDefense(viewer);
        if (this.king) {
          this.king.shieldCharges = Math.min(9, Math.max(this.king.shieldCharges + blocks, blocks));
          this.king.shieldFlash = 1;
          this.addShockwave(geom.cx, geom.kingY, geom.avatarR * 2.5, '#22d3ee', 5);
          this.spawnBurst(geom.cx, geom.kingY, 22, '#22d3ee', 'spark');
          this.addCallout(
            geom.cx,
            geom.kingY - geom.avatarR * 1.45,
            `🛡️ ESCUDO ×${this.king.shieldCharges}`,
            '#67e8f9',
            1.15,
          );
          this.sound.playShieldActivate();
          this.emitHudSnapshot();
        }
        break;
      }

      case 'DOUBLE_TIME_X2': {
        const duration = readPositiveNumber(params, 'duration', 15, 3, 90);
        this.ensureKingForDefense(viewer);
        if (this.king) {
          this.king.doubleTimeTimer = Math.max(this.king.doubleTimeTimer, duration);
          this.addShockwave(geom.cx, geom.kingY, geom.avatarR * 2.4, '#10b981', 5);
          this.spawnBurst(geom.cx, geom.kingY, 26, '#34d399', 'spark');
          this.addCallout(
            geom.cx,
            geom.kingY - geom.avatarR * 1.5,
            `⏱️ RELOJ X2 (${Math.round(duration)}s)`,
            '#34d399',
            1.18,
          );
          this.sound.playDoubleTime();
          this.emitHudSnapshot();
        }
        break;
      }

      case 'HEAL_PODIUM': {
        const duration = readPositiveNumber(params, 'duration', 12, 3, 60);
        this.ensureKingForDefense(viewer);
        if (this.king) {
          this.king.armorTimer = Math.max(this.king.armorTimer, duration);
          this.king.shieldCharges = Math.min(9, this.king.shieldCharges + 1);
          this.king.shieldFlash = 0.85;
          this.podiumPulse = 1;
          this.repelNearbyProjectiles(geom);
          this.addShockwave(geom.cx, geom.podiumTopY, Math.max(this.width, this.height) * 0.44, '#facc15', 7);
          this.addShockwave(geom.cx, geom.kingY, geom.avatarR * 2.8, '#fde047', 4);
          this.spawnBurst(geom.cx, geom.podiumTopY, 34, '#fde047', 'spark');
          this.addCallout(
            geom.cx,
            geom.kingY - geom.avatarR * 1.55,
            '✨ PODIO DORADO + ONDA',
            '#fde047',
            1.2,
          );
          this.sound.playHealWave();
          this.emitHudSnapshot();
        }
        break;
      }

      case 'EARTHQUAKE_RESET': {
        this.triggerEarthquakeReset(geom, viewer.username);
        break;
      }

      case 'FREEZE_CLOCK': {
        const duration = readPositiveNumber(params, 'duration', 10, 2, 60);
        if (!this.king) {
          this.addCallout(geom.cx, geom.kingY, '❄️ TRONO CONGELADO', '#7dd3fc', 1.05);
          this.spawnBurst(geom.cx, geom.kingY, 24, '#7dd3fc', 'snowflake');
          this.sound.playFreeze();
          break;
        }
        if (this.isCountdownActive) {
          this.interruptWinCountdown(viewer.username, true);
        }
        this.king.freezeTimer = Math.max(this.king.freezeTimer, duration);
        this.addShockwave(geom.cx, geom.kingY, geom.avatarR * 2.6, '#38bdf8', 5);
        this.spawnBurst(geom.cx, geom.kingY, 30, '#bae6fd', 'snowflake');
        this.addCallout(
          geom.cx,
          geom.kingY - geom.avatarR * 1.5,
          `❄️ RELOJ CONGELADO (${Math.round(duration)}s)`,
          '#7dd3fc',
          1.15,
        );
        this.sound.playFreeze();
        this.emitHudSnapshot();
        break;
      }

      case 'GIANT_KING_MODE': {
        const bonusSec = readPositiveNumber(params, 'bonusSeconds', 20, 5, 180);
        const duration = readPositiveNumber(params, 'duration', 15, 5, 60);
        this.ensureKingForDefense(viewer);
        if (this.king) {
          this.king.giantTimer = Math.max(this.king.giantTimer, duration);
          this.king.reignSeconds += bonusSec;
          this.king.bouncePhase = 1;
          this.shakeIntensity = Math.max(this.shakeIntensity, 10);
          this.screenFlashColor = '#fb923c';
          this.screenFlashAlpha = 0.28;
          this.addShockwave(geom.cx, geom.kingY, geom.avatarR * 3.1, '#fb923c', 6);
          this.spawnBurst(geom.cx, geom.kingY, 38, '#f97316', 'flame');
          this.addCallout(
            geom.cx,
            geom.kingY - geom.avatarR * 1.65,
            `🔥 REY GIGANTE +${Math.round(bonusSec)}s`,
            '#fdba74',
            1.28,
          );
          this.sound.playGiantMode();
          this.checkKingWin();
          this.emitHudSnapshot();
        }
        break;
      }
    }
  }

  private enrichViewer(raw: ViewerAttribution): ViewerAttribution {
    const username = sanitizeUsername(raw.username);
    const key = username.toLowerCase();
    const country = this.prefs.flagCommentsEnabled
      ? raw.country ?? this.viewerCountries.get(key) ?? null
      : null;

    if (country) {
      this.viewerCountries.set(key, country);
    }
    if (raw.avatarUrl) {
      this.avatarCache.getImage(raw.avatarUrl);
    }

    return {
      username,
      displayName: raw.displayName?.trim() || username,
      avatarUrl: raw.avatarUrl ?? null,
      country,
    };
  }

  private ensureKingForDefense(viewer: ViewerAttribution): void {
    if (this.king) return;
    this.crownNewKing(viewer, 0, '👑 ¡TOMÓ EL TRONO!');
  }

  private crownNewKing(viewer: ViewerAttribution, initialSeconds: number, bannerText: string): void {
    const geom = this.getArenaGeometry();
    const accentColor = this.avatarCache.getAccentColor(viewer.username);
    this.king = {
      username: viewer.username,
      displayName: viewer.displayName || viewer.username,
      avatarUrl: viewer.avatarUrl ?? null,
      country: this.prefs.flagCommentsEnabled ? viewer.country ?? null : null,
      accentColor,
      reignSeconds: Math.max(0, initialSeconds),
      shieldCharges: 0,
      doubleTimeTimer: 0,
      freezeTimer: 0,
      giantTimer: 0,
      armorTimer: 0,
      bouncePhase: 1,
      scaleCurrent: 0.72,
      hitFlash: 0,
      shieldFlash: 0,
      lastUrgentSecond: 99,
    };

    this.crownPop = 1;
    this.podiumPulse = 1;
    this.addShockwave(geom.cx, geom.kingY, geom.avatarR * 2.4, '#facc15', 5);
    this.spawnBurst(geom.cx, geom.kingY, 26, '#fde047', 'spark');
    this.addCallout(geom.cx, geom.kingY - geom.avatarR * 1.5, bannerText, '#fde047', 1.15);
    this.sound.playCrownCapture();
    this.checkKingWin();
    this.emitHudSnapshot();
  }

  private launchFlyingAvatar(
    username: string,
    avatarUrl: string | null,
    country: CountryBadge | null,
    accentColor: string,
    label: string,
    vxOverride?: number,
    vyOverride?: number,
  ): void {
    const geom = this.getArenaGeometry();
    const dir = Math.random() < 0.5 ? -1 : 1;
    const vx = vxOverride ?? dir * (380 + Math.random() * 260);
    const vy = vyOverride ?? -(480 + Math.random() * 240);
    this.flyingAvatars.push({
      username,
      avatarUrl,
      country,
      accentColor,
      x: geom.cx,
      y: geom.kingY,
      vx,
      vy,
      radius: geom.avatarR * 0.84,
      rotation: 0,
      vRot: dir * (7 + Math.random() * 6),
      life: 1.55,
      maxLife: 1.55,
      label,
    });
  }

  private spawnProjectile(
    kind: ProjectileKind,
    viewer: ViewerAttribution,
    stealAmountSec: number,
  ): void {
    const geom = this.getArenaGeometry();
    const side = Math.random() < 0.5 ? -1 : 1;
    const startX = side < 0 ? -46 : this.width + 46;
    const startY = geom.kingY + (Math.random() - 0.55) * Math.min(this.height * 0.52, 340);
    const ctrlX = (startX + geom.cx) * 0.5;
    const ctrlY = Math.min(startY, geom.kingY) - (75 + Math.random() * 110) * geom.scale;
    const duration = kind === 'crowd' ? 0.62 + Math.random() * 0.22 : 0.72;

    this.projectiles.push({
      id: this.projectileSeq++,
      kind,
      viewer,
      accentColor: this.avatarCache.getAccentColor(viewer.username),
      startX,
      startY,
      x: startX,
      y: startY,
      ctrlX,
      ctrlY,
      progress: 0,
      duration,
      radius: (kind === 'steal' ? 30 : kind === 'crowd' ? 24 : 28) * geom.scale,
      rotation: 0,
      stealAmountSec,
      trail: [],
    });
  }

  private triggerSuperKnockout(
    viewer: ViewerAttribution,
    bonusSec: number,
    geom: ArenaGeometry,
  ): void {
    this.spawnLightning(geom.cx, geom.kingY, '#fde047');
    this.spawnLightning(geom.cx + (Math.random() - 0.5) * 32, geom.kingY, '#38bdf8');
    this.shakeIntensity = Math.max(this.shakeIntensity, 18);
    this.screenFlashColor = '#fef08a';
    this.screenFlashAlpha = 0.45;
    this.sound.playSuperThunder();
    this.addShockwave(geom.cx, geom.kingY, geom.avatarR * 3.8, '#fde047', 8);
    this.addShockwave(geom.cx, geom.kingY, geom.avatarR * 2.5, '#f43f5e', 5);
    this.spawnBurst(geom.cx, geom.kingY, 46, '#fde047', 'spark');
    this.spawnBurst(geom.cx, geom.kingY, 24, '#38bdf8', 'spark');

    if (this.king && this.king.username.toLowerCase() === viewer.username.toLowerCase()) {
      this.king.reignSeconds += bonusSec;
      this.king.bouncePhase = 1;
      this.addCallout(
        geom.cx,
        geom.kingY - geom.avatarR * 1.65,
        `⚡ PODER REAL +${Math.round(bonusSec)}s`,
        '#fde047',
        1.25,
      );
      this.checkKingWin();
      this.emitHudSnapshot();
      return;
    }

    const wasCountdown = this.isCountdownActive;
    if (wasCountdown) {
      this.interruptWinCountdown(viewer.username, false);
    }

    if (this.king) {
      this.dethronesCount += 1;
      const hadShield = this.king.shieldCharges > 0;
      this.launchFlyingAvatar(
        this.king.username,
        this.king.avatarUrl,
        this.king.country,
        this.king.accentColor,
        hadShield ? '⚡ ESCUDO ROTO!' : '⚡ SUPER KO!',
      );
    }

    const effectiveBonus = wasCountdown
      ? Math.min(bonusSec, Math.max(0, this.prefs.secondsToWin - 4))
      : bonusSec;
    this.crownNewKing(viewer, effectiveBonus, `⚡ SUPER KO! +${Math.round(effectiveBonus)}s`);
  }

  private triggerEarthquakeReset(geom: ArenaGeometry, interrupterUsername = 'espectador'): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, 24);
    this.screenFlashColor = '#ef4444';
    this.screenFlashAlpha = 0.32;
    this.sound.playEarthquake();
    this.spawnQuakeCracks(geom);

    this.addShockwave(geom.cx, geom.podiumTopY, Math.max(this.width, this.height) * 0.46, '#ef4444', 8);
    this.addShockwave(geom.cx, geom.podiumTopY, geom.podiumW * 1.4, '#f97316', 5);
    this.spawnBurst(geom.cx, geom.podiumTopY, 42, '#f97316', 'spark');
    this.spawnBurst(geom.cx, geom.podiumTopY, 26, '#fbbf24', 'circle');

    if (this.isCountdownActive) {
      this.interruptWinCountdown(interrupterUsername, false);
    }

    if (this.king) {
      this.dethronesCount += 1;
      this.launchFlyingAvatar(
        this.king.username,
        this.king.avatarUrl,
        this.king.country,
        this.king.accentColor,
        '🌋 ¡DERROCAD@!',
        (Math.random() - 0.5) * 320,
        -760,
      );
      this.king = null;
    }

    this.addCallout(geom.cx, geom.kingY - geom.avatarR * 0.6, '🌋 ¡TERREMOTO! TRONO VACÍO', '#fca5a5', 1.3);
    this.emitHudSnapshot();
  }

  private repelNearbyProjectiles(geom: ArenaGeometry): void {
    if (this.projectiles.length === 0) return;
    let repelled = 0;
    for (const proj of this.projectiles) {
      const dx = proj.x - geom.cx;
      const dy = proj.y - geom.kingY;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = dx / len;
      const ny = dy / len;
      this.flyingAvatars.push({
        username: proj.viewer.username,
        avatarUrl: proj.viewer.avatarUrl ?? null,
        country: proj.viewer.country ?? null,
        accentColor: proj.accentColor,
        x: proj.x,
        y: proj.y,
        vx: nx * 560,
        vy: ny * 460 - 220,
        radius: proj.radius,
        rotation: 0,
        vRot: nx >= 0 ? 11 : -11,
        life: 1.0,
        maxLife: 1.0,
        label: '✨ REPELIDO',
      });
      this.spawnBurst(proj.x, proj.y, 12, '#fde047', 'spark');
      repelled += 1;
    }
    this.projectiles.length = 0;
    if (repelled > 0) {
      this.addCallout(
        geom.cx,
        geom.kingY - geom.avatarR * 2.1,
        `✨ ${repelled} ATAQUE${repelled > 1 ? 'S' : ''} REPELIDO${repelled > 1 ? 'S' : ''}!`,
        '#fde047',
        1.1,
      );
    }
  }

  private resolveProjectileImpact(proj: AttackProjectile, geom: ArenaGeometry): void {
    const attacker = proj.viewer;
    const isSameKing =
      this.king !== null && this.king.username.toLowerCase() === attacker.username.toLowerCase();

    // Si el rey actual se ataca a sí mismo con empuje normal, suma un mini-impulso de defensa
    if (isSameKing && this.king) {
      const boost = proj.kind === 'steal' ? 5 : 2;
      this.king.reignSeconds += boost;
      this.king.bouncePhase = 0.85;
      this.spawnBurst(geom.cx, geom.kingY, 16, '#fde047', 'spark');
      this.addCallout(
        geom.cx,
        geom.kingY - geom.avatarR * 1.45,
        `👑 ¡REFORZÓ +${boost}s!`,
        '#fde047',
        1.05,
      );
      this.sound.playCrownCapture();
      this.checkKingWin();
      this.emitHudSnapshot();
      return;
    }

    // Si hay rey con Escudo Real activo, bloquea el golpe y consume 1 carga
    if (this.king && this.king.shieldCharges > 0) {
      this.king.shieldCharges -= 1;
      this.king.shieldFlash = 1;
      this.king.hitFlash = 0.6;
      this.shakeIntensity = Math.max(this.shakeIntensity, 6);
      this.sound.playShieldBlock();

      const deflectDir = proj.startX < geom.cx ? -1 : 1;
      this.flyingAvatars.push({
        username: attacker.username,
        avatarUrl: attacker.avatarUrl ?? null,
        country: attacker.country ?? null,
        accentColor: proj.accentColor,
        x: geom.cx + deflectDir * geom.avatarR * 1.05,
        y: geom.kingY,
        vx: deflectDir * 520,
        vy: -360,
        radius: proj.radius,
        rotation: 0,
        vRot: deflectDir * 10,
        life: 1.0,
        maxLife: 1.0,
        label: '🛡️ BLOQUEADO',
      });

      this.addShockwave(geom.cx, geom.kingY, geom.avatarR * 2.1, '#22d3ee', 4);
      this.spawnBurst(geom.cx + deflectDir * geom.avatarR * 0.9, geom.kingY, 20, '#67e8f9', 'spark');
      this.addCallout(
        geom.cx,
        geom.kingY - geom.avatarR * 1.5,
        this.king.shieldCharges > 0
          ? `🛡️ ¡ESCUDO! (${this.king.shieldCharges} REST.)`
          : '🛡️ ¡ESCUDO ROTO!',
        '#67e8f9',
        1.1,
      );
      this.emitHudSnapshot();
      return;
    }

    // Impacto exitoso: destronar al rey anterior (si existía) y coronar al atacante
    const wasCountdown = this.isCountdownActive;
    if (wasCountdown) {
      this.interruptWinCountdown(attacker.username, false);
    }

    const prevKingTime = this.king ? this.king.reignSeconds : 0;
    const hitDir = proj.startX < geom.cx ? 1 : -1;

    if (this.king) {
      this.dethronesCount += 1;
      this.launchFlyingAvatar(
        this.king.username,
        this.king.avatarUrl,
        this.king.country,
        this.king.accentColor,
        proj.kind === 'steal' ? '🏴‍☠️ ¡ROBAD@!' : '💥 ¡DESTRONAD@!',
        hitDir * (440 + Math.random() * 200),
        -(520 + Math.random() * 180),
      );
    }

    this.shakeIntensity = Math.max(this.shakeIntensity, proj.kind === 'steal' ? 13 : 10);
    this.spawnBurst(
      geom.cx,
      geom.kingY,
      proj.kind === 'steal' ? 32 : 24,
      proj.kind === 'steal' ? '#e879f9' : '#fb7185',
      'spark',
    );

    if (proj.kind === 'steal') {
      const maxInitialAfterInterrupt = Math.max(0, this.prefs.secondsToWin - 4);
      const stolenSec = wasCountdown
        ? Math.min(prevKingTime, proj.stealAmountSec, maxInitialAfterInterrupt)
        : Math.min(prevKingTime, proj.stealAmountSec);
      this.sound.playSteal();
      const label =
        stolenSec >= 0.5
          ? `🏴‍☠️ ¡ROBÓ +${Math.round(stolenSec)}s!`
          : '🏴‍☠️ ¡NUEVO REY!';
      this.crownNewKing(attacker, stolenSec, label);
    } else {
      this.sound.playKnockoutImpact();
      this.crownNewKing(attacker, 0, `👑 ¡NUEVO REY @${attacker.username}!`);
    }
  }

  private pickCrowdChallenger(fallback: ViewerAttribution): ViewerAttribution {
    if (this.recentChatViewers.length > 0) {
      const idx = Math.floor(Math.random() * this.recentChatViewers.length);
      const picked = this.recentChatViewers[idx];
      if (picked) return picked;
    }

    const demoName =
      FALLBACK_CROWD_NAMES[Math.floor(Math.random() * FALLBACK_CROWD_NAMES.length)] ??
      fallback.username;
    const demoCountry =
      this.prefs.flagCommentsEnabled && DEMO_COUNTRIES.length > 0
        ? DEMO_COUNTRIES[Math.floor(Math.random() * DEMO_COUNTRIES.length)] ?? null
        : null;
    return {
      username: demoName,
      displayName: demoName,
      avatarUrl: null,
      country: demoCountry,
    };
  }

  private checkKingWin(): void {
    if (!this.king) return;
    if (this.king.reignSeconds < this.prefs.secondsToWin) return;

    this.king.reignSeconds = this.prefs.secondsToWin;

    if (this.prefs.winTimerEnabled) {
      if (!this.isCountdownActive) {
        this.startWinCountdown();
      }
    } else {
      this.awardKingVictory();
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

  private interruptWinCountdown(interrupterUsername: string, knockbackReignIfStillKing: boolean): void {
    if (!this.isCountdownActive) return;
    this.cancelWinCountdown();
    this.sound.playWinInterrupted();
    this.shakeIntensity = Math.max(this.shakeIntensity, 16);

    if (knockbackReignIfStillKing && this.king) {
      const knockbackSec = Math.min(5, Math.max(3, Math.round(this.prefs.secondsToWin * 0.1)));
      this.king.reignSeconds = Math.max(
        0,
        Math.min(this.king.reignSeconds, this.prefs.secondsToWin - knockbackSec),
      );
      this.king.lastUrgentSecond = Math.ceil(this.prefs.secondsToWin - this.king.reignSeconds) + 1;
    }

    this.callbacks.onWinInterrupted?.(interrupterUsername);
    this.emitHudSnapshot();
  }

  private awardKingVictory(): void {
    this.cancelWinCountdown();
    if (!this.king) return;

    const winner = this.king;
    const key = winner.username.toLowerCase();
    const existing = this.hallOfFame.get(key);
    const totalWinsForUser = (existing?.wins ?? 0) + 1;

    this.hallOfFame.set(key, {
      username: winner.username,
      displayName: winner.displayName,
      avatarUrl: winner.avatarUrl,
      country: winner.country,
      wins: totalWinsForUser,
      bestReignSec: Math.max(existing?.bestReignSec ?? 0, Math.round(winner.reignSeconds)),
      lastWinAt: Date.now(),
    });
    this.totalWinsAwarded += 1;

    const geom = this.getArenaGeometry();
    this.sound.playWinFanfare();
    this.shakeIntensity = Math.max(this.shakeIntensity, 14);
    this.screenFlashColor = '#fde047';
    this.screenFlashAlpha = 0.42;
    this.addShockwave(geom.cx, geom.kingY, Math.max(this.width, this.height) * 0.5, '#fde047', 9);
    this.addShockwave(geom.cx, geom.kingY, geom.avatarR * 3.4, '#34d399', 6);
    this.spawnConfettiExplosion(geom.cx, geom.kingY, 95);

    this.callbacks.onWinCelebration({
      username: winner.username,
      displayName: winner.displayName,
      avatarUrl: winner.avatarUrl,
      country: winner.country,
      totalWinsForUser,
      secondsToWin: this.prefs.secondsToWin,
    });

    // Inicia nueva ronda manteniendo al campeón en el trono desde 0s sin escudo para fomentar nuevos duelos
    winner.reignSeconds = 0;
    winner.shieldCharges = 0;
    winner.doubleTimeTimer = 0;
    winner.freezeTimer = 0;
    winner.giantTimer = 0;
    winner.armorTimer = 0;
    winner.bouncePhase = 1;
    winner.lastUrgentSecond = 99;
    this.emitHudSnapshot();
  }

  private update(dt: number): void {
    this.elapsed += dt;
    const geom = this.getArenaGeometry();

    // Decaimiento de efectos visuales de cámara
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 34);
    this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 1.45);
    this.crownPop = Math.max(0, this.crownPop - dt * 3.2);
    this.podiumPulse = Math.max(0, this.podiumPulse - dt * 2.2);

    // Motas ambientales
    for (const m of this.motes) {
      m.ny -= m.speedY * dt;
      m.nx += Math.sin(this.elapsed * 0.9 + m.phase) * m.driftX * dt;
      if (m.ny < -0.05) {
        m.ny = 1.05;
        m.nx = Math.random();
      }
      if (m.nx < -0.05) m.nx = 1.05;
      if (m.nx > 1.05) m.nx = -0.05;
    }

    // Lluvia escalonada de `BOMBARDMENT_CROWD`
    for (let i = this.bombardments.length - 1; i >= 0; i--) {
      const b = this.bombardments[i];
      if (!b) continue;
      b.timer -= dt;
      if (b.timer <= 0 && b.remaining > 0) {
        const challenger = this.pickCrowdChallenger(b.sourceViewer);
        this.spawnProjectile('crowd', challenger, 0);
        this.sound.playLaunch();
        b.remaining -= 1;
        b.timer = 0.19;
      }
      if (b.remaining <= 0) {
        this.bombardments.splice(i, 1);
      }
    }

    // Reloj y buffs del Rey actual
    if (this.king && !this.subscriptionLocked) {
      this.king.bouncePhase = Math.max(0, this.king.bouncePhase - dt * 3.6);
      this.king.hitFlash = Math.max(0, this.king.hitFlash - dt * 3.8);
      this.king.shieldFlash = Math.max(0, this.king.shieldFlash - dt * 2.8);

      const targetScale = this.king.giantTimer > 0 ? 1.34 : 1.0;
      this.king.scaleCurrent += (targetScale - this.king.scaleCurrent) * Math.min(1, dt * 8);

      if (this.king.doubleTimeTimer > 0) {
        this.king.doubleTimeTimer = Math.max(0, this.king.doubleTimeTimer - dt);
      }
      if (this.isCountdownActive) {
        // Mantener al Rey en el umbral mientras corre el Temporizador de Suspenso
        this.king.reignSeconds = this.prefs.secondsToWin;
        this.winTimerRemainingSec = Math.max(0, this.winTimerRemainingSec - dt);
        const wholeSec = Math.ceil(this.winTimerRemainingSec);
        if (wholeSec > 0 && wholeSec !== this.lastCountdownWholeSecond) {
          this.lastCountdownWholeSecond = wholeSec;
          this.sound.playCountdownTick(wholeSec <= 5);
        }
        if (this.winTimerRemainingSec <= 0) {
          this.awardKingVictory();
        }
      } else if (this.king.freezeTimer > 0) {
        this.king.freezeTimer = Math.max(0, this.king.freezeTimer - dt);
        if (Math.random() < dt * 8) {
          this.particles.push({
            x: geom.cx + (Math.random() - 0.5) * geom.avatarR * 2.1,
            y: geom.kingY - geom.avatarR + Math.random() * geom.avatarR * 1.4,
            vx: (Math.random() - 0.5) * 28,
            vy: 20 + Math.random() * 40,
            size: 3 + Math.random() * 3,
            color: '#bae6fd',
            alpha: 0.9,
            life: 0.9,
            maxLife: 0.9,
            gravity: 10,
            shape: 'snowflake',
            rotation: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 4,
          });
        }
      } else {
        const multiplier = this.king.doubleTimeTimer > 0 ? 2 : 1;
        this.king.reignSeconds += dt * multiplier;

        const remainingSec = Math.ceil(this.prefs.secondsToWin - this.king.reignSeconds);
        if (remainingSec <= 5 && remainingSec >= 1 && remainingSec < this.king.lastUrgentSecond) {
          this.king.lastUrgentSecond = remainingSec;
          this.sound.playTickUrgent();
        }
      }

      if (this.king.giantTimer > 0) {
        this.king.giantTimer = Math.max(0, this.king.giantTimer - dt);
        if (Math.random() < dt * 22) {
          const angle = Math.random() * Math.PI * 2;
          const r = geom.avatarR * this.king.scaleCurrent * 0.96;
          this.particles.push({
            x: geom.cx + Math.cos(angle) * r,
            y: geom.kingY + Math.sin(angle) * r * 0.9,
            vx: (Math.random() - 0.5) * 35,
            vy: -(65 + Math.random() * 90),
            size: 5 + Math.random() * 7,
            color: Math.random() < 0.5 ? '#fb923c' : '#fde047',
            alpha: 0.92,
            life: 0.55,
            maxLife: 0.55,
            gravity: -40,
            shape: 'flame',
            rotation: 0,
            vRot: 0,
          });
        }
      }

      if (this.king.armorTimer > 0) {
        this.king.armorTimer = Math.max(0, this.king.armorTimer - dt);
      }

      if (!this.isCountdownActive) {
        this.checkKingWin();
      }
    } else if (this.isCountdownActive) {
      this.cancelWinCountdown();
    }

    // Proyectiles en vuelo hacia el podio
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p) continue;
      p.progress += dt / Math.max(0.15, p.duration);
      const t = Math.min(1, p.progress);
      const inv = 1 - t;
      p.x = inv * inv * p.startX + 2 * inv * t * p.ctrlX + t * t * geom.cx;
      p.y = inv * inv * p.startY + 2 * inv * t * p.ctrlY + t * t * geom.kingY;
      p.rotation += dt * 9;

      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > 10) {
        p.trail.shift();
      }

      if (p.progress >= 1) {
        this.projectiles.splice(i, 1);
        this.resolveProjectileImpact(p, geom);
      }
    }

    // Reyes expulsados volando fuera de pantalla
    for (let i = this.flyingAvatars.length - 1; i >= 0; i--) {
      const f = this.flyingAvatars[i];
      if (!f) continue;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vy += 980 * dt;
      f.rotation += f.vRot * dt;
      f.life -= dt;
      if (f.life <= 0) {
        this.flyingAvatars.splice(i, 1);
      }
    }

    // Partículas
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      if (!pt) continue;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += pt.gravity * dt;
      pt.rotation += pt.vRot * dt;
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
      }
    }

    // Ondas de choque
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      if (!sw) continue;
      sw.life -= dt;
      const pct = 1 - Math.max(0, sw.life / sw.maxLife);
      sw.radius = sw.maxRadius * (1 - Math.pow(1 - pct, 3));
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
      }
    }

    // Rayos
    for (let i = this.lightnings.length - 1; i >= 0; i--) {
      const l = this.lightnings[i];
      if (!l) continue;
      l.life -= dt;
      if (l.life <= 0) this.lightnings.splice(i, 1);
    }

    // Grietas de terremoto
    for (let i = this.quakeCracks.length - 1; i >= 0; i--) {
      const q = this.quakeCracks[i];
      if (!q) continue;
      q.life -= dt;
      if (q.life <= 0) this.quakeCracks.splice(i, 1);
    }

    // Textos flotantes
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      if (!c) continue;
      c.y += c.vy * dt;
      c.vy *= 0.96;
      c.life -= dt;
      if (c.life <= 0) this.callouts.splice(i, 1);
    }

    // Sincronización periódica del HUD (~12 Hz)
    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.08) {
      this.hudSyncAccum = 0;
      this.emitHudSnapshot();
    }
  }

  private emitHudSnapshot(): void {
    const activeEffects: ActiveEffectHudItem[] = [];
    if (this.king) {
      if (this.king.shieldCharges > 0) {
        activeEffects.push({
          id: 'shield',
          label: 'ESCUDO',
          emoji: '🛡️',
          color: '#22d3ee',
          category: 'defense',
          remainingSec: this.king.shieldCharges,
          totalSec: Math.max(3, this.king.shieldCharges),
          chargesLabel: `×${this.king.shieldCharges}`,
        });
      }
      if (this.king.doubleTimeTimer > 0) {
        activeEffects.push({
          id: 'double',
          label: 'RELOJ X2',
          emoji: '⏱️',
          color: '#10b981',
          category: 'defense',
          remainingSec: this.king.doubleTimeTimer,
          totalSec: 15,
        });
      }
      if (this.king.giantTimer > 0) {
        activeEffects.push({
          id: 'giant',
          label: 'REY GIGANTE',
          emoji: '🔥',
          color: '#fb923c',
          category: 'defense',
          remainingSec: this.king.giantTimer,
          totalSec: 15,
        });
      }
      if (this.king.armorTimer > 0) {
        activeEffects.push({
          id: 'armor',
          label: 'ARMADURA',
          emoji: '✨',
          color: '#facc15',
          category: 'defense',
          remainingSec: this.king.armorTimer,
          totalSec: 12,
        });
      }
      if (this.king.freezeTimer > 0) {
        activeEffects.push({
          id: 'freeze',
          label: 'CONGELADO',
          emoji: '❄️',
          color: '#38bdf8',
          category: 'attack',
          remainingSec: this.king.freezeTimer,
          totalSec: 10,
        });
      }
    }

    const sortedHof = Array.from(this.hallOfFame.values()).sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      return b.lastWinAt - a.lastWinAt;
    });

    this.callbacks.onHudUpdate({
      king: this.king
        ? {
            username: this.king.username,
            displayName: this.king.displayName,
            avatarUrl: this.king.avatarUrl,
            country: this.king.country,
            reignSeconds: this.king.reignSeconds,
            shieldCharges: this.king.shieldCharges,
            isFrozen: this.king.freezeTimer > 0,
            isDoubleTime: this.king.doubleTimeTimer > 0,
            isGiant: this.king.giantTimer > 0,
            hasArmor: this.king.armorTimer > 0,
          }
        : null,
      secondsToWin: this.prefs.secondsToWin,
      winTimerEnabled: this.prefs.winTimerEnabled,
      winTimerDurationSec: this.prefs.winTimerDurationSec,
      isCountdownActive: this.isCountdownActive,
      winTimerRemainingSec: this.isCountdownActive ? this.winTimerRemainingSec : 0,
      totalWinsAwarded: this.totalWinsAwarded,
      dethronesCount: this.dethronesCount,
      hallOfFame: sortedHof.slice(0, 5),
      activeEffects,
    });
  }

  private addShockwave(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    lineWidth: number,
  ): void {
    this.shockwaves.push({
      x,
      y,
      radius: 14,
      maxRadius,
      color,
      lineWidth,
      life: 0.62,
      maxLife: 0.62,
    });
  }

  private addCallout(x: number, y: number, text: string, color: string, scale = 1): void {
    this.callouts.push({
      x,
      y,
      vy: -56,
      text,
      color,
      scale,
      life: 1.45,
      maxLife: 1.45,
    });
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    shape: Particle['shape'],
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 70 + Math.random() * 290;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        size: 3 + Math.random() * 5,
        color,
        alpha: 1,
        life: 0.55 + Math.random() * 0.55,
        maxLife: 1.1,
        gravity: shape === 'flame' ? -80 : 320,
        shape,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
      });
    }
  }

  private spawnConfettiExplosion(x: number, y: number, count: number): void {
    const palette = ['#fde047', '#f43f5e', '#22d3ee', '#34d399', '#c084fc', '#fb923c', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI * 0.92 + Math.random() * Math.PI * 0.84;
      const speed = 180 + Math.random() * 480;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed + (Math.random() - 0.5) * 140,
        vy: Math.sin(angle) * speed - 120,
        size: 6 + Math.random() * 6,
        color: palette[i % palette.length] ?? '#fde047',
        alpha: 1,
        life: 1.6 + Math.random() * 1.2,
        maxLife: 2.8,
        gravity: 380,
        shape: 'confetti',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 14,
      });
    }
  }

  private spawnLightning(targetX: number, targetY: number, color: string): void {
    const steps = 11;
    const points: Array<{ x: number; y: number }> = [];
    const startX = targetX + (Math.random() - 0.5) * 140;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const jitter = i === 0 || i === steps ? 0 : (Math.random() - 0.5) * 68;
      points.push({
        x: startX + (targetX - startX) * t + jitter,
        y: -20 + (targetY + 20) * t,
      });
    }
    const branches: Array<Array<{ x: number; y: number }>> = [];
    for (let b = 0; b < 3; b++) {
      const anchor = points[2 + b * 2];
      if (!anchor) continue;
      const dir = b % 2 === 0 ? -1 : 1;
      branches.push([
        { x: anchor.x, y: anchor.y },
        { x: anchor.x + dir * (38 + Math.random() * 40), y: anchor.y + 42 },
        { x: anchor.x + dir * (64 + Math.random() * 55), y: anchor.y + 92 },
      ]);
    }
    this.lightnings.push({ points, branches, life: 0.45, maxLife: 0.45, color });
  }

  private spawnQuakeCracks(geom: ArenaGeometry): void {
    const segments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    for (let ray = 0; ray < 7; ray++) {
      const baseAngle = (ray / 7) * Math.PI * 2 + Math.random() * 0.4;
      let px = geom.cx + Math.cos(baseAngle) * geom.podiumW * 0.35;
      let py = geom.podiumBaseY + Math.sin(baseAngle) * geom.podiumW * 0.12;
      for (let seg = 0; seg < 4; seg++) {
        const dist = (38 + Math.random() * 45) * geom.scale;
        const a = baseAngle + (Math.random() - 0.5) * 0.55;
        const nx = px + Math.cos(a) * dist;
        const ny = py + Math.sin(a) * dist * 0.42;
        segments.push({ x1: px, y1: py, x2: nx, y2: ny });
        px = nx;
        py = ny;
      }
    }
    this.quakeCracks.push({ segments, life: 1.5, maxLife: 1.5 });
  }

  private getArenaGeometry(): ArenaGeometry {
    const w = this.width;
    const h = this.height;
    const isPortrait = h > w;
    const scale = Math.max(
      0.56,
      Math.min(1.55, Math.min(w / (isPortrait ? 470 : 940), h / (isPortrait ? 860 : 620))),
    );
    const cx = w * 0.5;
    const podiumBaseY = isPortrait ? h * 0.69 : h * 0.74;
    const podiumW = (isPortrait ? 198 : 246) * scale;
    const podiumH = (isPortrait ? 92 : 104) * scale;
    const podiumTopY = podiumBaseY - podiumH;
    const avatarR = (isPortrait ? 52 : 58) * scale;
    const kingY = podiumTopY - avatarR - 22 * scale;
    return { w, h, isPortrait, scale, cx, podiumBaseY, podiumTopY, podiumW, podiumH, avatarR, kingY };
  }

  // =========================================================================
  // RENDERIZADO 60 FPS — COLISEO PANORÁMICO, PODIO DORADO Y CORONA REAL
  // =========================================================================
  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Temblor de cámara en impactos / terremoto
    if (this.shakeIntensity > 0.2) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity * 2;
      const sy = (Math.random() - 0.5) * this.shakeIntensity * 2;
      ctx.translate(sx, sy);
    }

    const geom = this.getArenaGeometry();
    this.drawBackgroundAndColosseum(ctx, geom);
    this.drawQuakeCracks(ctx);
    this.drawPodiumSpotlightAndPedestal(ctx, geom);
    this.drawKingOrEmptyThrone(ctx, geom);
    this.drawShockwaves(ctx);
    this.drawProjectiles(ctx);
    this.drawFlyingAvatars(ctx);
    this.drawLightnings(ctx);
    this.drawParticles(ctx);
    this.drawCallouts(ctx);

    if (this.screenFlashAlpha > 0.01) {
      ctx.fillStyle = this.screenFlashColor;
      ctx.globalAlpha = this.screenFlashAlpha;
      ctx.fillRect(-40, -40, geom.w + 80, geom.h + 80);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private drawBackgroundAndColosseum(ctx: CanvasRenderingContext2D, geom: ArenaGeometry): void {
    const { w, h, cx, podiumBaseY, scale } = geom;

    // 1. Cielo nocturno real del Coliseo
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#070412');
    sky.addColorStop(0.42, '#13092c');
    sky.addColorStop(0.72, '#1e1040');
    sky.addColorStop(1, '#0b0618');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // 2. Resplandor radial central detrás de la colina
    const auraColor = this.king
      ? this.king.freezeTimer > 0
        ? 'rgba(56, 189, 248, 0.24)'
        : this.king.giantTimer > 0
          ? 'rgba(251, 146, 60, 0.30)'
          : 'rgba(250, 204, 21, 0.22)'
      : 'rgba(168, 85, 247, 0.18)';
    const radial = ctx.createRadialGradient(
      cx,
      geom.kingY,
      20,
      cx,
      geom.kingY,
      Math.max(w, h) * 0.56,
    );
    radial.addColorStop(0, auraColor);
    radial.addColorStop(1, 'rgba(7, 4, 18, 0)');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, w, h);

    // 3. Reflectores panorámicos barriendo el estadio
    const beamAngleL = 0.42 + Math.sin(this.elapsed * 0.7) * 0.16;
    const beamAngleR = Math.PI - 0.42 + Math.cos(this.elapsed * 0.65) * 0.16;
    this.drawSpotlightBeam(ctx, w * 0.08, 0, beamAngleL, h * 0.95, 'rgba(250, 204, 21, 0.075)');
    this.drawSpotlightBeam(ctx, w * 0.92, 0, beamAngleR, h * 0.95, 'rgba(56, 189, 248, 0.07)');

    // 4. Arcos del coliseo al fondo
    const horizonY = podiumBaseY - 82 * scale;
    const archCount = geom.isPortrait ? 7 : 13;
    const archSpan = w / archCount;
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.12)';
    ctx.fillStyle = 'rgba(15, 8, 36, 0.68)';
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    for (let i = 0; i < archCount; i++) {
      const ax = i * archSpan + archSpan * 0.5;
      const archW = archSpan * 0.72;
      const archH = 115 * scale;
      ctx.beginPath();
      ctx.moveTo(ax - archW * 0.5, horizonY + 18 * scale);
      ctx.lineTo(ax - archW * 0.5, horizonY - archH * 0.48);
      ctx.arc(ax, horizonY - archH * 0.48, archW * 0.5, Math.PI, 0, false);
      ctx.lineTo(ax + archW * 0.5, horizonY + 18 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // 5. Gradas animadas con público y destellos
    const crowdRx = w * 0.56;
    const crowdRy = 76 * scale;
    const excitement = this.king && this.king.reignSeconds > this.prefs.secondsToWin * 0.7 ? 2.4 : 1;
    for (const fan of this.crowd) {
      const rx = crowdRx * (0.86 + fan.row * 0.09);
      const ry = crowdRy * (0.82 + fan.row * 0.18);
      const fx = cx + Math.cos(fan.angle) * rx;
      const jump = Math.abs(Math.sin(this.elapsed * 3.4 * excitement + fan.phase)) * 6 * scale;
      const fy = horizonY + 12 * scale + Math.sin(fan.angle) * ry * 0.5 - fan.row * 14 * scale - jump;
      ctx.fillStyle = fan.hasLight ? fan.color : 'rgba(148, 163, 184, 0.24)';
      ctx.globalAlpha = fan.hasLight ? 0.55 + Math.sin(this.elapsed * 6 + fan.phase) * 0.35 : 0.4;
      ctx.beginPath();
      ctx.arc(fx, fy, (fan.hasLight ? 3.1 : 2.3) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 6. Suelo elíptico del coliseo / colina
    const floorGrad = ctx.createRadialGradient(
      cx,
      podiumBaseY + 10 * scale,
      geom.podiumW * 0.2,
      cx,
      podiumBaseY + 10 * scale,
      w * 0.72,
    );
    floorGrad.addColorStop(0, '#2a1859');
    floorGrad.addColorStop(0.5, '#170d33');
    floorGrad.addColorStop(1, '#090517');
    ctx.fillStyle = floorGrad;
    ctx.beginPath();
    ctx.ellipse(cx, podiumBaseY + 36 * scale, w * 0.78, h * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Anillos luminosos concéntricos de la arena
    for (let ring = 1; ring <= 3; ring++) {
      const rx = geom.podiumW * (0.9 + ring * 0.62);
      const ry = rx * 0.28;
      ctx.strokeStyle =
        ring === 1
          ? 'rgba(250, 204, 21, 0.32)'
          : ring === 2
            ? 'rgba(168, 85, 247, 0.22)'
            : 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = Math.max(1.2, (2.6 - ring * 0.5) * scale);
      ctx.beginPath();
      ctx.ellipse(cx, podiumBaseY + 12 * scale, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 7. Motas doradas flotantes
    for (const m of this.motes) {
      ctx.fillStyle = m.hue;
      ctx.globalAlpha = 0.25 + 0.35 * Math.sin(this.elapsed * 2.5 + m.phase);
      ctx.beginPath();
      ctx.arc(m.nx * w, m.ny * h, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawSpotlightBeam(
    ctx: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    angle: number,
    length: number,
    color: string,
  ): void {
    const spread = 0.14;
    const grad = ctx.createLinearGradient(
      ox,
      oy,
      ox + Math.cos(angle) * length,
      oy + Math.sin(angle) * length,
    );
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.cos(angle - spread) * length, oy + Math.sin(angle - spread) * length);
    ctx.lineTo(ox + Math.cos(angle + spread) * length, oy + Math.sin(angle + spread) * length);
    ctx.closePath();
    ctx.fill();
  }

  private drawQuakeCracks(ctx: CanvasRenderingContext2D): void {
    for (const q of this.quakeCracks) {
      const alpha = Math.max(0, q.life / q.maxLife);
      ctx.save();
      ctx.strokeStyle = `rgba(251, 146, 60, ${alpha})`;
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 14;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      for (const s of q.segments) {
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawPodiumSpotlightAndPedestal(ctx: CanvasRenderingContext2D, geom: ArenaGeometry): void {
    const { cx, podiumBaseY, podiumTopY, podiumW, podiumH, scale } = geom;
    const hasArmor = Boolean(this.king && this.king.armorTimer > 0);
    const isFrozen = Boolean(this.king && this.king.freezeTimer > 0);
    const pulseBoost = 1 + this.podiumPulse * 0.08;

    // Haz vertical de luz real desde el podio hacia el cielo
    const pillarW = podiumW * 0.92 * pulseBoost;
    const pillarGrad = ctx.createLinearGradient(cx, podiumTopY, cx, 0);
    if (isFrozen) {
      pillarGrad.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
      pillarGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.08)');
    } else if (this.king?.giantTimer && this.king.giantTimer > 0) {
      pillarGrad.addColorStop(0, 'rgba(251, 146, 60, 0.38)');
      pillarGrad.addColorStop(0.55, 'rgba(250, 204, 21, 0.10)');
    } else {
      pillarGrad.addColorStop(0, 'rgba(250, 204, 21, 0.32)');
      pillarGrad.addColorStop(0.55, 'rgba(250, 204, 21, 0.06)');
    }
    pillarGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = pillarGrad;
    ctx.beginPath();
    ctx.moveTo(cx - pillarW * 0.45, podiumTopY);
    ctx.lineTo(cx - pillarW * 0.82, 0);
    ctx.lineTo(cx + pillarW * 0.82, 0);
    ctx.lineTo(cx + pillarW * 0.45, podiumTopY);
    ctx.closePath();
    ctx.fill();

    // Sombra bajo el podio
    ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
    ctx.beginPath();
    ctx.ellipse(cx, podiumBaseY + 12 * scale, podiumW * 0.72, podiumW * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Escalón inferior de la colina
    this.drawPodiumTier(
      ctx,
      cx,
      podiumBaseY + 4 * scale,
      podiumW * 1.18,
      podiumH * 0.36,
      hasArmor ? '#ca8a04' : '#312e81',
      hasArmor ? '#fde047' : '#6366f1',
      scale,
    );

    // Cuerpo principal dorado del podio
    this.drawPodiumTier(
      ctx,
      cx,
      podiumBaseY - podiumH * 0.28,
      podiumW * 0.88,
      podiumH * 0.74,
      isFrozen ? '#0284c7' : '#b45309',
      isFrozen ? '#7dd3fc' : '#facc15',
      scale,
    );

    // Armadura dorada brillante si `HEAL_PODIUM` está activo
    if (hasArmor) {
      ctx.save();
      ctx.strokeStyle = '#fef08a';
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 18;
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      ctx.ellipse(cx, podiumTopY + 4 * scale, podiumW * 0.48, podiumW * 0.13, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Placa luminosa del cronómetro en el frente del podio
    const plaqueW = podiumW * 0.68;
    const plaqueH = 38 * scale;
    const plaqueX = cx - plaqueW * 0.5;
    const plaqueY = podiumTopY + podiumH * 0.22;

    ctx.save();
    ctx.fillStyle = 'rgba(9, 7, 22, 0.9)';
    ctx.strokeStyle = isFrozen
      ? '#38bdf8'
      : this.king?.doubleTimeTimer && this.king.doubleTimeTimer > 0
        ? '#34d399'
        : '#facc15';
    ctx.lineWidth = Math.max(1.8, 2.4 * scale);
    this.roundRect(ctx, plaqueX, plaqueY, plaqueW, plaqueH, 10 * scale);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(18 * scale)}px "Chakra Petch", sans-serif`;
    if (this.king) {
      const secText = `${this.king.reignSeconds.toFixed(1)}s / ${this.prefs.secondsToWin}s`;
      ctx.fillStyle = isFrozen ? '#7dd3fc' : this.king.doubleTimeTimer > 0 ? '#6ee7b7' : '#fef08a';
      ctx.fillText(secText, cx, plaqueY + plaqueH * 0.52);
    } else {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `800 ${Math.round(13.5 * scale)}px "Chakra Petch", sans-serif`;
      ctx.fillText(`META: ${this.prefs.secondsToWin}s PARA WIN`, cx, plaqueY + plaqueH * 0.52);
    }
    ctx.restore();
  }

  private drawPodiumTier(
    ctx: CanvasRenderingContext2D,
    cx: number,
    bottomY: number,
    width: number,
    height: number,
    bodyColor: string,
    rimColor: string,
    scale: number,
  ): void {
    const halfW = width * 0.5;
    const topY = bottomY - height;
    const ellipseRy = Math.max(10, width * 0.115);

    const bodyGrad = ctx.createLinearGradient(cx - halfW, topY, cx + halfW, topY);
    bodyGrad.addColorStop(0, '#1e1b4b');
    bodyGrad.addColorStop(0.24, bodyColor);
    bodyGrad.addColorStop(0.5, rimColor);
    bodyGrad.addColorStop(0.76, bodyColor);
    bodyGrad.addColorStop(1, '#1e1b4b');

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(cx - halfW, topY);
    ctx.lineTo(cx - halfW * 1.04, bottomY);
    ctx.ellipse(cx, bottomY, halfW * 1.04, ellipseRy, 0, Math.PI, 0, true);
    ctx.lineTo(cx + halfW, topY);
    ctx.closePath();
    ctx.fill();

    // Superficie superior iluminada
    const topGrad = ctx.createRadialGradient(cx, topY, 6, cx, topY, halfW);
    topGrad.addColorStop(0, '#fef9c3');
    topGrad.addColorStop(0.55, rimColor);
    topGrad.addColorStop(1, bodyColor);
    ctx.fillStyle = topGrad;
    ctx.beginPath();
    ctx.ellipse(cx, topY, halfW, ellipseRy, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = Math.max(1.2, 1.8 * scale);
    ctx.stroke();
  }

  private drawKingOrEmptyThrone(ctx: CanvasRenderingContext2D, geom: ArenaGeometry): void {
    const { cx, kingY, avatarR, scale } = geom;

    if (!this.king) {
      // Trono vacío esperando al primer Rey
      const bob = Math.sin(this.elapsed * 2.6) * 8 * scale;
      const pulse = 0.72 + Math.sin(this.elapsed * 3.5) * 0.25;

      ctx.save();
      ctx.strokeStyle = `rgba(250, 204, 21, ${pulse * 0.65})`;
      ctx.setLineDash([8 * scale, 7 * scale]);
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      ctx.arc(cx, kingY, avatarR * 0.94, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      this.drawRoyalCrown(ctx, cx, kingY - 12 * scale + bob, 44 * scale, 0);

      ctx.textAlign = 'center';
      ctx.font = `900 ${Math.round(15 * scale)}px "Chakra Petch", sans-serif`;
      ctx.fillStyle = '#fde047';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 8;
      ctx.fillText('¡TRONO VACÍO!', cx, kingY + avatarR * 0.58);
      ctx.font = `700 ${Math.round(11.5 * scale)}px "Inter", sans-serif`;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText('Envía un regalo para coronarte', cx, kingY + avatarR * 0.9);
      ctx.restore();
      return;
    }

    const king = this.king;
    const bounceOffset = Math.sin(king.bouncePhase * Math.PI) * -18 * scale;
    const hoverOffset = Math.sin(this.elapsed * 2.4) * 4 * scale;
    const r = avatarR * king.scaleCurrent;
    const cy = kingY + bounceOffset + hoverOffset;

    // Aura de Rey Gigante (fuego)
    if (king.giantTimer > 0) {
      const fireGrad = ctx.createRadialGradient(cx, cy, r * 0.85, cx, cy, r * 1.65);
      fireGrad.addColorStop(0, 'rgba(251, 146, 60, 0.55)');
      fireGrad.addColorStop(0.55, 'rgba(239, 68, 68, 0.28)');
      fireGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = fireGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.65, 0, Math.PI * 2);
      ctx.fill();
    }

    // Aura eléctrica de Reloj X2
    if (king.doubleTimeTimer > 0) {
      ctx.save();
      ctx.strokeStyle = '#34d399';
      ctx.shadowColor = '#10b981';
      ctx.shadowBlur = 18;
      ctx.lineWidth = 3.2 * scale;
      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        r + 16 * scale,
        this.elapsed * 4.5,
        this.elapsed * 4.5 + Math.PI * 1.35,
      );
      ctx.stroke();
      ctx.restore();
    }

    // Anillo circular de progreso hacia la Win (0 -> secondsToWin)
    const progress = Math.max(0, Math.min(1, king.reignSeconds / Math.max(1, this.prefs.secondsToWin)));
    const ringR = r + 10 * scale;

    ctx.save();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.lineWidth = 8.5 * scale;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    const ringColor =
      king.freezeTimer > 0
        ? '#38bdf8'
        : king.doubleTimeTimer > 0
          ? '#34d399'
          : progress > 0.8
            ? '#fb7185'
            : '#facc15';
    ctx.strokeStyle = ringColor;
    ctx.shadowColor = ringColor;
    ctx.shadowBlur = 16;
    ctx.lineCap = 'round';
    ctx.lineWidth = 7.5 * scale;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * progress);
    ctx.stroke();
    ctx.restore();

    // Avatar circular grande del Rey
    this.drawCircularAvatar(ctx, cx, cy, r, king.username, king.avatarUrl, king.accentColor, '#fde047', 4.5 * scale);

    // Bloque de hielo cristalino si el reloj está congelado
    if (king.freezeTimer > 0) {
      ctx.save();
      const iceGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      iceGrad.addColorStop(0, 'rgba(186, 230, 253, 0.42)');
      iceGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.24)');
      iceGrad.addColorStop(1, 'rgba(14, 165, 233, 0.46)');
      ctx.fillStyle = iceGrad;
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 3 * scale;
      this.roundRect(ctx, cx - r * 1.06, cy - r * 1.06, r * 2.12, r * 2.12, 16 * scale);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Cúpula protectora si `KING_SHIELD` está activo
    if (king.shieldCharges > 0) {
      const domeR = r + 24 * scale;
      ctx.save();
      const domeGrad = ctx.createRadialGradient(cx, cy, domeR * 0.45, cx, cy, domeR);
      domeGrad.addColorStop(0, 'rgba(34, 211, 238, 0.04)');
      domeGrad.addColorStop(0.75, `rgba(34, 211, 238, ${0.22 + king.shieldFlash * 0.35})`);
      domeGrad.addColorStop(1, 'rgba(165, 243, 252, 0.65)');
      ctx.fillStyle = domeGrad;
      ctx.strokeStyle = king.shieldFlash > 0.2 ? '#ffffff' : '#67e8f9';
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 18;
      ctx.lineWidth = 3.2 * scale;
      ctx.beginPath();
      ctx.arc(cx, cy, domeR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();

      // Orbes de cargas de escudo orbitando
      const shownCharges = Math.min(king.shieldCharges, 6);
      for (let c = 0; c < shownCharges; c++) {
        const a = this.elapsed * 1.8 + (c / shownCharges) * Math.PI * 2;
        const ox = cx + Math.cos(a) * domeR;
        const oy = cy + Math.sin(a) * domeR;
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(ox, oy, 5.5 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Bandera de país grande en la esquina del avatar (si escribió un país en el chat)
    if (king.country && this.prefs.flagCommentsEnabled) {
      const flagX = cx + r * 0.74;
      const flagY = cy + r * 0.68;
      const badgeR = 19 * scale;
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.4 * scale;
      ctx.beginPath();
      ctx.arc(flagX, flagY, badgeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = `${Math.round(21 * scale)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(king.country.flag, flagX, flagY + 1 * scale);
      ctx.restore();
    }

    // Corona Real flotando sobre la cabeza del Rey
    const crownBob = Math.sin(this.elapsed * 3.6) * 5 * scale - this.crownPop * 18 * scale;
    const crownTilt = Math.sin(this.elapsed * 2.1) * 0.08;
    const crownSize = (king.giantTimer > 0 ? 50 : 40) * scale;
    this.drawRoyalCrown(ctx, cx, cy - r - 20 * scale + crownBob, crownSize, crownTilt);

    // Cartel del Rey (`@usuario` + país) encima del borde del podio
    const nameY = cy + r + 22 * scale;
    const nameLabel =
      king.country && this.prefs.flagCommentsEnabled
        ? `${king.country.flag} @${king.username}`
        : `👑 @${king.username}`;
    ctx.save();
    ctx.font = `900 ${Math.round(16 * scale)}px "Chakra Petch", sans-serif`;
    const measuredW = ctx.measureText(nameLabel).width;
    const pillW = Math.max(120 * scale, Math.min(geom.w * 0.62, measuredW + 28 * scale));
    const pillH = 29 * scale;

    ctx.fillStyle = 'rgba(9, 7, 22, 0.92)';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2 * scale;
    this.roundRect(ctx, cx - pillW * 0.5, nameY - pillH * 0.5, pillW, pillH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(nameLabel, cx, nameY + 0.5 * scale, pillW - 14 * scale);
    ctx.restore();
  }

  private drawRoyalCrown(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    tilt: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);

    const w = size;
    const h = size * 0.66;

    const grad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
    grad.addColorStop(0, '#fef08a');
    grad.addColorStop(0.45, '#facc15');
    grad.addColorStop(1, '#d97706');

    ctx.shadowColor = 'rgba(250, 204, 21, 0.85)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = Math.max(1.5, size * 0.055);
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(-w * 0.48, h * 0.42);
    ctx.lineTo(-w * 0.56, -h * 0.32);
    ctx.lineTo(-w * 0.22, h * 0.02);
    ctx.lineTo(0, -h * 0.54);
    ctx.lineTo(w * 0.22, h * 0.02);
    ctx.lineTo(w * 0.56, -h * 0.32);
    ctx.lineTo(w * 0.48, h * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Base aterciopelada de la corona
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(-w * 0.45, h * 0.25, w * 0.9, h * 0.16);

    // Gemas reales
    const gems: Array<[number, number, string]> = [
      [-w * 0.26, h * 0.16, '#38bdf8'],
      [0, -h * 0.04, '#f43f5e'],
      [w * 0.26, h * 0.16, '#34d399'],
    ];
    for (const [gx, gy, gColor] of gems) {
      ctx.fillStyle = gColor;
      ctx.beginPath();
      ctx.arc(gx, gy, size * 0.085, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawCircularAvatar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    username: string,
    avatarUrl: string | null,
    accentColor: string,
    borderColor: string,
    borderWidth: number,
  ): void {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    const img = this.avatarCache.getImage(avatarUrl);
    if (img) {
      ctx.drawImage(img, x - radius, y - radius, radius * 2, radius * 2);
    } else {
      const grad = ctx.createRadialGradient(
        x - radius * 0.25,
        y - radius * 0.25,
        radius * 0.1,
        x,
        y,
        radius,
      );
      grad.addColorStop(0, accentColor);
      grad.addColorStop(1, '#1e1b4b');
      ctx.fillStyle = grad;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);

      const initial = (username.replace(/^@+/, '').charAt(0) || '?').toUpperCase();
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(radius * 0.92)}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initial, x, y + radius * 0.05);
    }
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = borderColor;
    ctx.shadowColor = borderColor;
    ctx.shadowBlur = 14;
    ctx.lineWidth = borderWidth;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.projectiles) {
      const trailColor =
        p.kind === 'steal' ? '#e879f9' : p.kind === 'crowd' ? '#fb923c' : '#f43f5e';

      // Estela energética
      if (p.trail.length > 1) {
        ctx.save();
        for (let i = 1; i < p.trail.length; i++) {
          const prev = p.trail[i - 1];
          const curr = p.trail[i];
          if (!prev || !curr) continue;
          const pct = i / p.trail.length;
          ctx.strokeStyle = trailColor;
          ctx.globalAlpha = pct * 0.65;
          ctx.lineWidth = p.radius * 1.15 * pct;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Avatar circular del retador dentro de la esfera/guante de ataque
      this.drawCircularAvatar(
        ctx,
        p.x,
        p.y,
        p.radius,
        p.viewer.username,
        p.viewer.avatarUrl ?? null,
        p.accentColor,
        trailColor,
        3.2,
      );

      // Icono de acción junto al proyectil
      ctx.save();
      ctx.font = `${Math.round(p.radius * 0.95)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const icon = p.kind === 'steal' ? '🏴‍☠️' : p.kind === 'crowd' ? '☄️' : '🥊';
      ctx.fillText(icon, p.x + p.radius * 0.72, p.y - p.radius * 0.72);

      // Etiqueta compacta del atacante
      ctx.font = '800 11px "Inter", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(0,0,0,0.95)';
      ctx.shadowBlur = 6;
      const tag = p.viewer.country
        ? `${p.viewer.country.flag} @${p.viewer.username}`
        : `@${p.viewer.username}`;
      ctx.fillText(tag, p.x, p.y + p.radius + 14);
      ctx.restore();
    }
  }

  private drawFlyingAvatars(ctx: CanvasRenderingContext2D): void {
    for (const f of this.flyingAvatars) {
      const alpha = Math.max(0, Math.min(1, f.life / (f.maxLife * 0.45)));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rotation);
      this.drawCircularAvatar(
        ctx,
        0,
        0,
        f.radius,
        f.username,
        f.avatarUrl,
        f.accentColor,
        '#f43f5e',
        3,
      );
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '900 14px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fda4af';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 8;
      ctx.fillText(f.label, f.x, f.y - f.radius - 10);
      ctx.restore();
    }
  }

  private drawLightnings(ctx: CanvasRenderingContext2D): void {
    for (const l of this.lightnings) {
      const alpha = Math.max(0, l.life / l.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = l.color;
      ctx.shadowColor = l.color;
      ctx.shadowBlur = 24;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();
      l.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      ctx.lineWidth = 3;
      ctx.strokeStyle = l.color;
      for (const br of l.branches) {
        ctx.beginPath();
        br.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawShockwaves(ctx: CanvasRenderingContext2D): void {
    for (const sw of this.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.save();
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = sw.lineWidth * alpha;
      ctx.shadowColor = sw.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const pt of this.particles) {
      const alpha = Math.max(0, Math.min(1, pt.life / Math.max(0.1, pt.maxLife))) * pt.alpha;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rotation);
      ctx.fillStyle = pt.color;

      if (pt.shape === 'confetti') {
        ctx.fillRect(-pt.size * 0.6, -pt.size * 0.35, pt.size * 1.2, pt.size * 0.7);
      } else if (pt.shape === 'spark') {
        ctx.beginPath();
        ctx.moveTo(0, -pt.size * 1.3);
        ctx.lineTo(pt.size * 0.45, 0);
        ctx.lineTo(0, pt.size * 1.3);
        ctx.lineTo(-pt.size * 0.45, 0);
        ctx.closePath();
        ctx.fill();
      } else if (pt.shape === 'snowflake') {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 1.6;
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.moveTo(-pt.size, 0);
          ctx.lineTo(pt.size, 0);
          ctx.stroke();
          ctx.rotate(Math.PI / 3);
        }
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawCallouts(ctx: CanvasRenderingContext2D): void {
    for (const c of this.callouts) {
      const alpha = Math.max(0, Math.min(1, c.life / 0.45));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${Math.round(20 * c.scale)}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.94)';
      ctx.strokeText(c.text, c.x, c.y);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
}

interface ArenaGeometry {
  w: number;
  h: number;
  isPortrait: boolean;
  scale: number;
  cx: number;
  podiumBaseY: number;
  podiumTopY: number;
  podiumW: number;
  podiumH: number;
  avatarR: number;
  kingY: number;
}
