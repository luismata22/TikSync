import type { SoundEngine } from './SoundEngine';
import type {
  RoundVictoryPayload,
  TeamId,
  TowerBattleActionKey,
  TowerBattlePreferences,
  TowerEngineSnapshot,
  ViewerAttribution,
  WinInterruptedPayload,
} from './types';

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

type BlockStyle = 'chat' | 'medium' | 'laser' | 'gold' | 'rain';

interface TowerBlock {
  id: number;
  team: TeamId;
  style: BlockStyle;
  scoreMark: number;
  pointsValue: number;
  heightUnits: number;
  targetHeight: number;
  currentHeight: number;
  velocityY: number;
  landed: boolean;
  bouncePhase: number;
  glowTimer: number;
  colorOverride: string | null;
  viewer: ViewerAttribution | null;
  largeAvatar: boolean;
}

interface DebrisShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  angularVel: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  kind: 'spark' | 'confetti' | 'ring';
  angle: number;
  spin: number;
}

interface FloatingTag {
  id: number;
  team: TeamId;
  worldHeight: number;
  offsetX: number;
  offsetY: number;
  text: string;
  subText: string;
  color: string;
  avatarUrl: string | null;
  initials: string;
  large: boolean;
  life: number;
  maxLife: number;
}

interface LaserBeam {
  team: TeamId;
  color: string;
  life: number;
  maxLife: number;
}

interface AttackProjectile {
  fromTeam: TeamId;
  targetTeam: TeamId;
  damage: number;
  shatterBlocks: number;
  viewer: ViewerAttribution;
  progress: number;
  duration: number;
  icon: string;
  alreadyAppliedScoreReduction?: number;
}

interface Star {
  x: number;
  y: number;
  size: number;
  speed: number;
  phase: number;
  alpha: number;
}

interface ScheduledDrop {
  remainingSec: number;
  team: TeamId;
  points: number;
  style: BlockStyle;
  viewer: ViewerAttribution;
  showTag: boolean;
  largeAvatar: boolean;
  colorOverride: string | null;
}

interface TowerState {
  score: number;
  blocks: TowerBlock[];
  totalHeightUnits: number;
  baseHeightUnits: number;
  hitFlash: number;
}

export interface TowerBattleEngineOptions {
  canvas: HTMLCanvasElement;
  sound: SoundEngine;
  prefs: TowerBattlePreferences;
  onSnapshot: (snap: TowerEngineSnapshot) => void;
  onRoundVictory: (payload: RoundVictoryPayload) => void;
  onWinInterrupted?: (payload: WinInterruptedPayload) => void;
}

const MAX_RENDERED_BLOCKS_PER_TOWER = 130;
const RAINBOW_COLORS = ['#ff2e5b', '#f97316', '#facc15', '#22c55e', '#06b6d4', '#8b5cf6', '#ec4899'];

function hexToRgb(hex: string): RgbColor {
  const clean = hex.replace('#', '').trim();
  const num = Number.parseInt(clean.length === 6 ? clean : 'ffffff', 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbCss(c: RgbColor, alpha = 1): string {
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha})`;
}

function shadeRgb(c: RgbColor, factor: number): RgbColor {
  return {
    r: Math.max(0, Math.min(255, Math.round(c.r * factor))),
    g: Math.max(0, Math.min(255, Math.round(c.g * factor))),
    b: Math.max(0, Math.min(255, Math.round(c.b * factor))),
  };
}

function tintRgb(c: RgbColor, amount: number): RgbColor {
  return {
    r: Math.max(0, Math.min(255, Math.round(c.r + (255 - c.r) * amount))),
    g: Math.max(0, Math.min(255, Math.round(c.g + (255 - c.g) * amount))),
    b: Math.max(0, Math.min(255, Math.round(c.b + (255 - c.b) * amount))),
  };
}

function extractInitials(name: string): string {
  const clean = name.replace(/^@+/, '').trim();
  if (!clean) return 'TK';
  return clean.slice(0, 2).toUpperCase();
}

export class TowerBattleEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sound: SoundEngine;
  private readonly onSnapshot: (snap: TowerEngineSnapshot) => void;
  private readonly onRoundVictory: (payload: RoundVictoryPayload) => void;
  private readonly onWinInterrupted?: (payload: WinInterruptedPayload) => void;

  private prefs: TowerBattlePreferences;
  private width = 1280;
  private height = 720;
  private dpr = 1;
  private isPortrait = false;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private elapsedSec = 0;
  private nextId = 1;

  private tower1: TowerState;
  private tower2: TowerState;
  private cameraHeightUnits = 0;
  private shakeIntensity = 0;
  private dividerBias = 0;

  private isCelebrating = false;
  private celebrationTimerSec = 0;

  // Temporizador Central de Win (suspenso al alcanzar la meta de puntos)
  private isCountdownActive = false;
  private winTimerRemainingSec = 0;
  private lastCountdownWholeSecond = -1;
  private pendingWinner: TeamId | null = null;
  private countdownSnapshotAcc = 0;

  private readonly stars: Star[] = [];
  private readonly particles: Particle[] = [];
  private readonly debris: DebrisShard[] = [];
  private readonly floatingTags: FloatingTag[] = [];
  private readonly lasers: LaserBeam[] = [];
  private readonly projectiles: AttackProjectile[] = [];
  private readonly scheduledDrops: ScheduledDrop[] = [];
  private readonly avatarCache = new Map<string, HTMLImageElement | 'loading' | 'failed'>();

  constructor(options: TowerBattleEngineOptions) {
    this.canvas = options.canvas;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el contexto 2D del lienzo.');
    }
    this.ctx = ctx;
    this.sound = options.sound;
    this.prefs = { ...options.prefs };
    this.onSnapshot = options.onSnapshot;
    this.onRoundVictory = options.onRoundVictory;
    this.onWinInterrupted = options.onWinInterrupted;

    this.tower1 = this.createInitialTower();
    this.tower2 = this.createInitialTower();

    this.initStars();
    this.handleResize();
    this.emitSnapshot();
  }

  private createInitialTower(): TowerState {
    return {
      score: 0,
      blocks: [],
      totalHeightUnits: 0,
      baseHeightUnits: 0,
      hitFlash: 0,
    };
  }

  private initStars(): void {
    this.stars.length = 0;
    for (let i = 0; i < 120; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random(),
        size: 0.8 + Math.random() * 2.1,
        speed: 0.004 + Math.random() * 0.014,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.25 + Math.random() * 0.7,
      });
    }
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    const tick = (nowMs: number): void => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
      this.lastFrameMs = nowMs;
      this.update(dt);
      this.render();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public stop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public handleResize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(300, Math.round(rect.width || window.innerWidth));
    this.height = Math.max(300, Math.round(rect.height || window.innerHeight));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.isPortrait = this.height > this.width;

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  public updatePreferences(next: TowerBattlePreferences): void {
    this.prefs = { ...next };
    if (this.isCountdownActive && this.winTimerRemainingSec > this.prefs.winTimerDurationSec) {
      this.winTimerRemainingSec = this.prefs.winTimerDurationSec;
      this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
    }
    if (!this.prefs.winTimerEnabled && this.isCountdownActive && this.pendingWinner !== null) {
      const winner = this.pendingWinner;
      this.cancelWinCountdown();
      this.triggerRoundVictory(winner);
      return;
    }
    this.emitSnapshot();
  }

  public restartRound(): void {
    this.cancelWinCountdown();
    this.tower1 = this.createInitialTower();
    this.tower2 = this.createInitialTower();
    this.scheduledDrops.length = 0;
    this.projectiles.length = 0;
    this.lasers.length = 0;
    this.floatingTags.length = 0;
    this.debris.length = 0;
    this.cameraHeightUnits = 0;
    this.isCelebrating = false;
    this.celebrationTimerSec = 0;
    this.emitSnapshot();
  }

  public resetCupsAndMatch(): void {
    this.prefs.team1Wins = 0;
    this.prefs.team2Wins = 0;
    this.prefs.roundNumber = 1;
    this.restartRound();
  }

  /**
   * Procesa un comentario del chat de TikTok Live (o simulado).
   * Retorna el equipo que coincidió (1 | 2) o null si no coincidió con ninguna palabra clave.
   */
  public handleChatComment(comment: string, viewer: ViewerAttribution): TeamId | null {
    const cleanComment = comment.trim().toLowerCase();
    if (!cleanComment) return null;

    const kw1 = this.prefs.team1Label.trim().toLowerCase();
    const kw2 = this.prefs.team2Label.trim().toLowerCase();

    const matches1 = kw1.length > 0 && cleanComment.includes(kw1);
    const matches2 = kw2.length > 0 && cleanComment.includes(kw2);

    let matchedTeam: TeamId | null = null;
    if (matches1 && !matches2) {
      matchedTeam = 1;
    } else if (matches2 && !matches1) {
      matchedTeam = 2;
    } else if (matches1 && matches2) {
      // Si contiene ambos, priorizar el que aparezca primero en el mensaje
      matchedTeam = cleanComment.indexOf(kw1) <= cleanComment.indexOf(kw2) ? 1 : 2;
    }

    if (!matchedTeam) return null;

    if (this.isCountdownActive && this.pendingWinner !== null && matchedTeam !== this.pendingWinner) {
      this.interruptWinCountdown(viewer, true);
    }

    this.enqueueBlockDrop({
      delaySec: 0,
      team: matchedTeam,
      points: this.prefs.chatPoints,
      style: 'chat',
      viewer,
      showTag: true,
      largeAvatar: false,
      colorOverride: null,
    });

    return matchedTeam;
  }

  /**
   * Ejecuta cualquiera de las 10 acciones oficiales de Tower Battle VS recibidas desde @tiksync/web-sdk.
   */
  public triggerAction(
    actionKey: TowerBattleActionKey,
    viewer: ViewerAttribution,
    params: Record<string, unknown> = {},
  ): void {
    const readPositiveInt = (key: string, fallback: number): number => {
      const raw = params[key];
      return typeof raw === 'number' && Number.isFinite(raw) && raw > 0
        ? Math.floor(raw)
        : fallback;
    };

    const team: TeamId = actionKey.startsWith('TEAM1_') ? 1 : 2;
    const rival: TeamId = team === 1 ? 2 : 1;

    switch (actionKey) {
      case 'TEAM1_ADD_20':
      case 'TEAM2_ADD_20': {
        if (this.isCountdownActive && this.pendingWinner !== null && team !== this.pendingWinner) {
          this.interruptWinCountdown(viewer, true);
        }
        const pts = readPositiveInt('points', 20);
        this.enqueueBlockDrop({
          delaySec: 0,
          team,
          points: pts,
          style: 'medium',
          viewer,
          showTag: true,
          largeAvatar: false,
          colorOverride: null,
        });
        break;
      }

      case 'TEAM1_ADD_100':
      case 'TEAM2_ADD_100': {
        if (this.isCountdownActive && this.pendingWinner !== null && team !== this.pendingWinner) {
          this.interruptWinCountdown(viewer, true);
        }
        const totalPts = readPositiveInt('points', 100);
        const blocks = Math.max(2, Math.min(8, readPositiveInt('blocks', 5)));
        const basePerBlock = Math.floor(totalPts / blocks);
        const remainder = totalPts - basePerBlock * blocks;

        this.lasers.push({
          team,
          color: this.getTeamColor(team),
          life: 0,
          maxLife: 0.72,
        });
        this.sound.playComboBig('burst');

        for (let i = 0; i < blocks; i++) {
          const pts = basePerBlock + (i === blocks - 1 ? remainder : 0);
          this.enqueueBlockDrop({
            delaySec: i * 0.075,
            team,
            points: pts,
            style: 'laser',
            viewer,
            showTag: i === 0,
            largeAvatar: false,
            colorOverride: null,
          });
        }
        break;
      }

      case 'TEAM1_ADD_500':
      case 'TEAM2_ADD_500': {
        if (this.isCountdownActive && this.pendingWinner !== null && team !== this.pendingWinner) {
          this.interruptWinCountdown(viewer, true);
        }
        const pts = readPositiveInt('points', 500);
        this.sound.playComboBig('mega');
        this.lasers.push({
          team,
          color: '#facc15',
          life: 0,
          maxLife: 0.9,
        });
        this.enqueueBlockDrop({
          delaySec: 0.04,
          team,
          points: pts,
          style: 'gold',
          viewer,
          showTag: true,
          largeAvatar: true,
          colorOverride: '#facc15',
        });
        break;
      }

      case 'TEAM1_MEGA_2000':
      case 'TEAM2_MEGA_2000': {
        if (this.isCountdownActive && this.pendingWinner !== null && team !== this.pendingWinner) {
          this.interruptWinCountdown(viewer, true);
        }
        const totalPts = readPositiveInt('points', 2000);
        const blocks = Math.max(8, Math.min(20, readPositiveInt('blocks', 14)));
        const basePerBlock = Math.floor(totalPts / blocks);
        const remainder = totalPts - basePerBlock * blocks;

        this.sound.playComboBig('rain');
        this.lasers.push({
          team,
          color: this.getTeamColor(team),
          life: 0,
          maxLife: 1.35,
        });
        this.spawnConfettiBurst(this.getTowerScreenX(team), this.height * 0.25, 75);

        for (let i = 0; i < blocks; i++) {
          const pts = basePerBlock + (i === blocks - 1 ? remainder : 0);
          const color = i % 3 === 0 ? '#facc15' : RAINBOW_COLORS[i % RAINBOW_COLORS.length]!;
          this.enqueueBlockDrop({
            delaySec: i * 0.06,
            team,
            points: pts,
            style: 'rain',
            viewer,
            showTag: i === 0 || i === blocks - 1,
            largeAvatar: i === 0,
            colorOverride: color,
          });
        }
        break;
      }

      case 'TEAM1_ATTACK_RIVAL_300':
      case 'TEAM2_ATTACK_RIVAL_300': {
        const damage = readPositiveInt('damage', 300);
        const shatterBlocks = Math.max(2, Math.min(10, readPositiveInt('shatterBlocks', 5)));
        let alreadyAppliedScoreReduction = 0;
        if (this.isCountdownActive && this.pendingWinner !== null && rival === this.pendingWinner) {
          alreadyAppliedScoreReduction = this.interruptWinCountdown(viewer, false);
        }
        this.sound.playDemolitionLaunch();
        this.projectiles.push({
          fromTeam: team,
          targetTeam: rival,
          damage,
          shatterBlocks,
          viewer,
          progress: 0,
          duration: 0.56,
          icon: Math.random() > 0.45 ? '☄️' : '🦫',
          alreadyAppliedScoreReduction,
        });
        break;
      }
    }
  }

  private enqueueBlockDrop(opts: {
    delaySec: number;
    team: TeamId;
    points: number;
    style: BlockStyle;
    viewer: ViewerAttribution;
    showTag: boolean;
    largeAvatar: boolean;
    colorOverride: string | null;
  }): void {
    if (this.isCelebrating) return;

    if (opts.viewer.avatarUrl) {
      this.preloadAvatar(opts.viewer.avatarUrl);
    }

    if (opts.delaySec <= 0) {
      this.spawnBlockImmediate(
        opts.team,
        opts.points,
        opts.style,
        opts.viewer,
        opts.showTag,
        opts.largeAvatar,
        opts.colorOverride,
      );
      return;
    }

    this.scheduledDrops.push({
      remainingSec: opts.delaySec,
      team: opts.team,
      points: opts.points,
      style: opts.style,
      viewer: opts.viewer,
      showTag: opts.showTag,
      largeAvatar: opts.largeAvatar,
      colorOverride: opts.colorOverride,
    });
  }

  private spawnBlockImmediate(
    team: TeamId,
    points: number,
    style: BlockStyle,
    viewer: ViewerAttribution,
    showTag: boolean,
    largeAvatar: boolean,
    colorOverride: string | null,
  ): void {
    if (this.isCelebrating) return;

    const tower = team === 1 ? this.tower1 : this.tower2;
    const prevScore = tower.score;
    tower.score = Math.max(0, prevScore + points);

    const heightUnits =
      style === 'gold'
        ? 2.1
        : style === 'rain'
          ? 1.35
          : style === 'laser'
            ? 1.15
            : style === 'medium'
              ? 1.25
              : 0.92;

    const targetHeight = tower.totalHeightUnits;
    tower.totalHeightUnits += heightUnits;

    const startHeight = Math.max(targetHeight + 11, this.cameraHeightUnits + 18);

    const block: TowerBlock = {
      id: this.nextId++,
      team,
      style,
      scoreMark: tower.score,
      pointsValue: points,
      heightUnits,
      targetHeight,
      currentHeight: startHeight,
      velocityY: -22,
      landed: false,
      bouncePhase: 0,
      glowTimer: style === 'gold' || style === 'rain' ? 1.5 : 0.75,
      colorOverride,
      viewer,
      largeAvatar,
    };

    tower.blocks.push(block);

    // Mantener el array de bloques liviano conservando la altura lógica total
    while (tower.blocks.length > MAX_RENDERED_BLOCKS_PER_TOWER) {
      const removed = tower.blocks.shift();
      if (removed) {
        tower.baseHeightUnits = removed.targetHeight + removed.heightUnits;
      }
    }

    if (showTag) {
      const labelPrefix = style === 'gold' ? '👑 ' : style === 'rain' ? '🚀 ' : '';
      const displayName = viewer.displayName?.trim() || viewer.username;
      const cleanName = displayName.length > 14 ? `${displayName.slice(0, 13)}…` : displayName;
      this.floatingTags.push({
        id: this.nextId++,
        team,
        worldHeight: targetHeight + heightUnits + 0.9,
        offsetX: (Math.random() - 0.5) * 34,
        offsetY: 0,
        text: `${labelPrefix}+${points.toLocaleString('en-US')}`,
        subText: `@${cleanName.replace(/^@+/, '')}`,
        color: colorOverride ?? this.getTeamColor(team),
        avatarUrl: viewer.avatarUrl ?? null,
        initials: extractInitials(cleanName),
        large: largeAvatar,
        life: 0,
        maxLife: largeAvatar ? 3.2 : 2.1,
      });
    }

    this.emitSnapshot();
    this.checkRoundVictory(team);
  }

  private applyRivalAttackImpact(proj: AttackProjectile): void {
    const targetTower = proj.targetTeam === 1 ? this.tower1 : this.tower2;
    const alreadyReduced = Math.max(0, proj.alreadyAppliedScoreReduction ?? 0);
    const remainingDamage = Math.max(0, proj.damage - alreadyReduced);
    targetTower.score = Math.max(0, targetTower.score - remainingDamage);
    targetTower.hitFlash = 1.0;

    // Si un proyectil ya venía volando cuando empezó la cuenta regresiva, interrumpir al impactar
    if (this.isCountdownActive && this.pendingWinner === proj.targetTeam) {
      this.interruptWinCountdown(proj.viewer, false);
    }

    this.shakeIntensity = Math.max(this.shakeIntensity, 18);
    this.sound.playDemolitionImpact();

    const towerX = this.getTowerScreenX(proj.targetTeam);
    const impactWorldH = Math.max(1.5, targetTower.totalHeightUnits);
    const impactY = this.worldHeightToScreenY(impactWorldH);
    const teamColor = this.getTeamColor(proj.targetTeam);

    // Fracturar y hacer volar los bloques superiores
    const blocksToShatter = Math.min(proj.shatterBlocks, targetTower.blocks.length);
    for (let i = 0; i < blocksToShatter; i++) {
      const popped = targetTower.blocks.pop();
      if (!popped) break;
      targetTower.totalHeightUnits = Math.max(
        targetTower.baseHeightUnits,
        targetTower.totalHeightUnits - popped.heightUnits,
      );

      const blockY = this.worldHeightToScreenY(popped.targetHeight + popped.heightUnits * 0.5);
      const shardColor = popped.colorOverride ?? teamColor;
      for (let s = 0; s < 5; s++) {
        const dir = s % 2 === 0 ? -1 : 1;
        this.debris.push({
          x: towerX + (Math.random() - 0.5) * 48,
          y: blockY + (Math.random() - 0.5) * 14,
          vx: dir * (110 + Math.random() * 240) + (Math.random() - 0.5) * 90,
          vy: -(160 + Math.random() * 260),
          size: 10 + Math.random() * 14,
          angle: Math.random() * Math.PI * 2,
          angularVel: (Math.random() - 0.5) * 14,
          color: shardColor,
          alpha: 1,
          life: 0,
          maxLife: 1.05 + Math.random() * 0.45,
        });
      }
    }

    // Si la torre quedó vacía en pantalla pero aún tiene puntaje acumulado, reconstruir altura visual proporcional
    if (targetTower.blocks.length === 0 && targetTower.score === 0) {
      targetTower.totalHeightUnits = 0;
      targetTower.baseHeightUnits = 0;
    }

    // Onda expansiva y chispas de explosión
    this.particles.push({
      x: towerX,
      y: impactY,
      vx: 0,
      vy: 0,
      size: 16,
      color: '#fb923c',
      life: 0,
      maxLife: 0.48,
      gravity: 0,
      kind: 'ring',
      angle: 0,
      spin: 0,
    });

    for (let i = 0; i < 36; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 320;
      this.particles.push({
        x: towerX,
        y: impactY,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 80,
        size: 3 + Math.random() * 5,
        color: i % 3 === 0 ? '#fef08a' : i % 2 === 0 ? '#f97316' : '#ef4444',
        life: 0,
        maxLife: 0.55 + Math.random() * 0.45,
        gravity: 480,
        kind: 'spark',
        angle: 0,
        spin: 0,
      });
    }

    // Etiqueta flotante de daño
    const attackerName = proj.viewer.displayName?.trim() || proj.viewer.username;
    this.floatingTags.push({
      id: this.nextId++,
      team: proj.targetTeam,
      worldHeight: Math.max(1.5, targetTower.totalHeightUnits) + 1.4,
      offsetX: 0,
      offsetY: 0,
      text: `-${proj.damage.toLocaleString('en-US')} 💥`,
      subText: `por @${attackerName.replace(/^@+/, '').slice(0, 14)}`,
      color: '#fb923c',
      avatarUrl: proj.viewer.avatarUrl ?? null,
      initials: extractInitials(attackerName),
      large: true,
      life: 0,
      maxLife: 2.5,
    });

    this.emitSnapshot();
  }

  private startWinCountdown(winner: TeamId): void {
    this.isCountdownActive = true;
    this.pendingWinner = winner;
    this.winTimerRemainingSec = this.prefs.winTimerDurationSec;
    this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
    this.countdownSnapshotAcc = 0;

    // Detener gotas pendientes del equipo ganador para que no sigan cayendo durante el suspenso
    for (let i = this.scheduledDrops.length - 1; i >= 0; i--) {
      if (this.scheduledDrops[i]?.team === winner) {
        this.scheduledDrops.splice(i, 1);
      }
    }

    this.sound.playCountdownStart();
    this.emitSnapshot();
  }

  private cancelWinCountdown(): void {
    this.isCountdownActive = false;
    this.pendingWinner = null;
    this.winTimerRemainingSec = 0;
    this.lastCountdownWholeSecond = -1;
    this.countdownSnapshotAcc = 0;
  }

  /**
   * Cancela inmediatamente el temporizador de Win cuando el bando rival actúa o ataca,
   * y garantiza que el puntaje/altura de la torre líder baje estrictamente por debajo de `roundGoalPoints`
   * para evitar que el temporizador se reactive en el siguiente fotograma.
   */
  private interruptWinCountdown(viewer: ViewerAttribution, popTopVisualBlock: boolean): number {
    if (!this.isCountdownActive || this.pendingWinner === null) return 0;

    const interruptedTeam = this.pendingWinner;
    const interruptedTower = interruptedTeam === 1 ? this.tower1 : this.tower2;
    const interruptedLabel =
      interruptedTeam === 1 ? this.prefs.team1Label : this.prefs.team2Label;

    this.cancelWinCountdown();
    this.sound.playWinInterrupted();
    this.shakeIntensity = Math.max(this.shakeIntensity, 16);

    const goal = Math.max(100, this.prefs.roundGoalPoints);
    const minDrop = Math.max(Math.round(goal * 0.06), 20);
    const targetCap = Math.max(0, goal - minDrop);
    const scoreBefore = interruptedTower.score;
    let appliedDrop = 0;

    if (interruptedTower.score > targetCap) {
      appliedDrop = interruptedTower.score - targetCap;
      interruptedTower.score = targetCap;
    } else if (interruptedTower.score >= goal) {
      appliedDrop = Math.min(interruptedTower.score, minDrop);
      interruptedTower.score = Math.max(0, interruptedTower.score - appliedDrop);
    }

    interruptedTower.hitFlash = Math.max(interruptedTower.hitFlash, 0.9);

    if (popTopVisualBlock && interruptedTower.blocks.length > 0) {
      const popped = interruptedTower.blocks.pop();
      if (popped) {
        interruptedTower.totalHeightUnits = Math.max(
          interruptedTower.baseHeightUnits,
          interruptedTower.totalHeightUnits - popped.heightUnits,
        );
        const towerX = this.getTowerScreenX(interruptedTeam);
        const blockY = this.worldHeightToScreenY(popped.targetHeight + popped.heightUnits * 0.5);
        const shardColor = popped.colorOverride ?? this.getTeamColor(interruptedTeam);
        for (let s = 0; s < 4; s++) {
          const dir = s % 2 === 0 ? -1 : 1;
          this.debris.push({
            x: towerX + (Math.random() - 0.5) * 36,
            y: blockY,
            vx: dir * (90 + Math.random() * 180),
            vy: -(120 + Math.random() * 180),
            size: 9 + Math.random() * 10,
            angle: Math.random() * Math.PI * 2,
            angularVel: (Math.random() - 0.5) * 12,
            color: shardColor,
            alpha: 1,
            life: 0,
            maxLife: 0.9,
          });
        }
      }
    }

    // Asegurar que la torre líder nunca quede >= goal aunque el goal sea pequeño
    if (interruptedTower.score >= goal && scoreBefore > 0) {
      const extra = interruptedTower.score - Math.max(0, goal - 1);
      appliedDrop += extra;
      interruptedTower.score = Math.max(0, goal - 1);
    }

    this.onWinInterrupted?.({
      interruptedTeam,
      interruptedLabel,
      interruptorName: viewer.displayName?.trim() || viewer.username || 'espectador',
    });

    this.emitSnapshot();
    return appliedDrop;
  }

  private checkRoundVictory(candidateTeam: TeamId): void {
    if (this.isCelebrating) return;
    const score = candidateTeam === 1 ? this.tower1.score : this.tower2.score;
    if (score < this.prefs.roundGoalPoints) return;

    if (this.prefs.winTimerEnabled) {
      if (!this.isCountdownActive) {
        this.startWinCountdown(candidateTeam);
      }
      return;
    }

    this.triggerRoundVictory(candidateTeam);
  }

  private triggerRoundVictory(candidateTeam: TeamId): void {
    this.cancelWinCountdown();
    this.isCelebrating = true;
    this.celebrationTimerSec = 3.2;
    this.scheduledDrops.length = 0;

    if (candidateTeam === 1) {
      this.prefs.team1Wins += 1;
    } else {
      this.prefs.team2Wins += 1;
    }

    const winnerWins = candidateTeam === 1 ? this.prefs.team1Wins : this.prefs.team2Wins;
    const reachedTargetWins = winnerWins >= this.prefs.targetWins;
    const completedRound = this.prefs.roundNumber;
    this.prefs.roundNumber += 1;

    this.sound.playVictoryFanfare(reachedTargetWins);
    this.shakeIntensity = 12;

    // Fuegos artificiales y confeti masivo en todo el escenario
    this.spawnConfettiBurst(this.width * 0.32, this.height * 0.34, 65);
    this.spawnConfettiBurst(this.width * 0.5, this.height * 0.24, 80);
    this.spawnConfettiBurst(this.width * 0.68, this.height * 0.34, 65);

    this.emitSnapshot();
    this.onRoundVictory({
      winner: candidateTeam,
      winnerLabel: candidateTeam === 1 ? this.prefs.team1Label : this.prefs.team2Label,
      team1Wins: this.prefs.team1Wins,
      team2Wins: this.prefs.team2Wins,
      targetWins: this.prefs.targetWins,
      reachedTargetWins,
      completedRound,
      nextRound: this.prefs.roundNumber,
    });
  }

  private spawnLandingSparks(x: number, y: number, color: string, intense: boolean): void {
    const count = intense ? 24 : 9;
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI + Math.random() * Math.PI;
      const spd = (intense ? 110 : 55) + Math.random() * (intense ? 210 : 125);
      this.particles.push({
        x: x + (Math.random() - 0.5) * 34,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        size: (intense ? 3.5 : 2.2) + Math.random() * 2.8,
        color: i % 3 === 0 ? '#ffffff' : color,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.35,
        gravity: 390,
        kind: 'spark',
        angle: 0,
        spin: 0,
      });
    }

    if (intense) {
      this.particles.push({
        x,
        y,
        vx: 0,
        vy: 0,
        size: 12,
        color,
        life: 0,
        maxLife: 0.42,
        gravity: 0,
        kind: 'ring',
        angle: 0,
        spin: 0,
      });
    }
  }

  private spawnConfettiBurst(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 280;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 120,
        size: 5 + Math.random() * 5,
        color: RAINBOW_COLORS[i % RAINBOW_COLORS.length]!,
        life: 0,
        maxLife: 1.4 + Math.random() * 1.1,
        gravity: 240,
        kind: 'confetti',
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 10,
      });
    }
  }

  private preloadAvatar(url: string): void {
    if (!url || this.avatarCache.has(url)) return;
    this.avatarCache.set(url, 'loading');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      this.avatarCache.set(url, img);
    };
    img.onerror = () => {
      this.avatarCache.set(url, 'failed');
    };
    img.src = url;
  }

  private getTeamColor(team: TeamId): string {
    return team === 1 ? this.prefs.team1Color : this.prefs.team2Color;
  }

  private getPixelsPerUnit(): number {
    return this.isPortrait ? Math.max(15, this.height * 0.022) : Math.max(18, this.height * 0.028);
  }

  private getBlockWidth(): number {
    if (this.isPortrait) {
      return Math.max(54, Math.min(92, this.width * 0.175));
    }
    return Math.max(92, Math.min(156, this.width * 0.115));
  }

  private getTowerScreenX(team: TeamId): number {
    if (this.isPortrait) {
      return team === 1 ? this.width * 0.365 : this.width * 0.635;
    }
    return team === 1 ? this.width * 0.37 : this.width * 0.63;
  }

  private getGroundBaseY(): number {
    return this.height * (this.isPortrait ? 0.855 : 0.84);
  }

  private worldHeightToScreenY(worldUnits: number): number {
    const ppu = this.getPixelsPerUnit();
    return this.getGroundBaseY() - (worldUnits - this.cameraHeightUnits) * ppu;
  }

  private emitSnapshot(): void {
    const leader: TeamId | 0 =
      this.tower1.score > this.tower2.score
        ? 1
        : this.tower2.score > this.tower1.score
          ? 2
          : 0;

    this.onSnapshot({
      team1Score: this.tower1.score,
      team2Score: this.tower2.score,
      team1Wins: this.prefs.team1Wins,
      team2Wins: this.prefs.team2Wins,
      targetWins: this.prefs.targetWins,
      roundGoalPoints: this.prefs.roundGoalPoints,
      roundNumber: this.prefs.roundNumber,
      leader,
      isCelebrating: this.isCelebrating,
      winTimerEnabled: this.prefs.winTimerEnabled,
      winTimerDurationSec: this.prefs.winTimerDurationSec,
      isCountdownActive: this.isCountdownActive,
      winTimerRemainingSec: this.isCountdownActive ? this.winTimerRemainingSec : 0,
      pendingWinner: this.isCountdownActive ? this.pendingWinner : null,
      pendingWinnerLabel:
        this.isCountdownActive && this.pendingWinner !== null
          ? this.pendingWinner === 1
            ? this.prefs.team1Label
            : this.prefs.team2Label
          : null,
    });
  }

  // ==========================================================================
  // ACTUALIZACIÓN DE FÍSICA Y ANIMACIONES (60 FPS)
  // ==========================================================================

  private update(dt: number): void {
    this.elapsedSec += dt;

    // Estrellas flotando suavemente
    for (const s of this.stars) {
      s.y += s.speed * dt;
      if (s.y > 1.02) {
        s.y = -0.02;
        s.x = Math.random();
      }
    }

    // Temporizador Central de Win (cuenta regresiva de suspenso)
    if (this.isCountdownActive && !this.isCelebrating && this.pendingWinner !== null) {
      this.winTimerRemainingSec = Math.max(0, this.winTimerRemainingSec - dt);
      const wholeSec = Math.ceil(this.winTimerRemainingSec);
      if (wholeSec > 0 && wholeSec !== this.lastCountdownWholeSecond) {
        this.lastCountdownWholeSecond = wholeSec;
        this.sound.playCountdownTick(wholeSec <= 5);
        this.emitSnapshot();
        this.countdownSnapshotAcc = 0;
      } else {
        this.countdownSnapshotAcc += dt;
        if (this.countdownSnapshotAcc >= 0.065) {
          this.countdownSnapshotAcc = 0;
          this.emitSnapshot();
        }
      }

      if (this.winTimerRemainingSec <= 0) {
        const winner = this.pendingWinner;
        this.cancelWinCountdown();
        this.triggerRoundVictory(winner);
      }
    }

    // Temporizador de fin de celebración -> reinicio limpio de ronda
    if (this.isCelebrating) {
      this.celebrationTimerSec -= dt;
      if (this.celebrationTimerSec <= 0) {
        this.restartRound();
      }
    }

    // Procesar gotas/ráfagas programadas (+100 / +2000)
    for (let i = this.scheduledDrops.length - 1; i >= 0; i--) {
      const item = this.scheduledDrops[i]!;
      item.remainingSec -= dt;
      if (item.remainingSec <= 0) {
        this.scheduledDrops.splice(i, 1);
        this.spawnBlockImmediate(
          item.team,
          item.points,
          item.style,
          item.viewer,
          item.showTag,
          item.largeAvatar,
          item.colorOverride,
        );
      }
    }

    // Física de bloques cayendo y rebotando en ambas torres
    const updateTower = (tower: TowerState, team: TeamId): void => {
      if (tower.hitFlash > 0) {
        tower.hitFlash = Math.max(0, tower.hitFlash - dt * 2.8);
      }

      for (const b of tower.blocks) {
        if (b.glowTimer > 0) {
          b.glowTimer = Math.max(0, b.glowTimer - dt);
        }

        if (!b.landed) {
          b.velocityY -= 88 * dt;
          b.currentHeight += b.velocityY * dt;
          if (b.currentHeight <= b.targetHeight) {
            b.currentHeight = b.targetHeight;
            b.velocityY = 0;
            b.landed = true;
            b.bouncePhase = 1.0;

            const screenX = this.getTowerScreenX(team);
            const screenY = this.worldHeightToScreenY(b.targetHeight);
            const sparkColor = b.colorOverride ?? this.getTeamColor(team);
            const isIntense = b.style === 'gold' || b.style === 'rain' || b.style === 'medium';

            this.spawnLandingSparks(screenX, screenY, sparkColor, isIntense);
            if (b.style === 'gold') {
              this.shakeIntensity = Math.max(this.shakeIntensity, 9);
            } else if (b.style === 'rain') {
              this.shakeIntensity = Math.max(this.shakeIntensity, 5);
            }
            this.sound.playBlockStack(team, tower.blocks.length);
          }
        } else if (b.bouncePhase > 0) {
          b.bouncePhase = Math.max(0, b.bouncePhase - dt * 5.2);
        }
      }
    };

    updateTower(this.tower1, 1);
    updateTower(this.tower2, 2);

    // Seguimiento suave de cámara hacia la torre más alta
    const maxTowerH = Math.max(this.tower1.totalHeightUnits, this.tower2.totalHeightUnits);
    const desiredHeadroomUnits = (this.height * 0.44) / this.getPixelsPerUnit();
    const targetCamHeight = Math.max(0, maxTowerH - desiredHeadroomUnits);
    this.cameraHeightUnits += (targetCamHeight - this.cameraHeightUnits) * Math.min(1, dt * 4.5);

    // Desplazamiento dinámico del divisor neón según ventaja de puntuación
    const diffRatio =
      (this.tower1.score - this.tower2.score) / Math.max(400, this.prefs.roundGoalPoints * 0.4);
    const targetBias = Math.max(-1, Math.min(1, diffRatio)) * (this.isPortrait ? 14 : 34);
    this.dividerBias += (targetBias - this.dividerBias) * Math.min(1, dt * 4);

    // Decaimiento del temblor de cámara
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 36);
    }

    // Proyectiles de ataque rival (-300)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]!;
      p.progress += dt / p.duration;

      // Estela de fuego del proyectil
      const pos = this.computeProjectilePos(p);
      this.particles.push({
        x: pos.x + (Math.random() - 0.5) * 10,
        y: pos.y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 45,
        vy: (Math.random() - 0.5) * 45,
        size: 3 + Math.random() * 4,
        color: Math.random() > 0.4 ? '#fb923c' : '#fde047',
        life: 0,
        maxLife: 0.28,
        gravity: 60,
        kind: 'spark',
        angle: 0,
        spin: 0,
      });

      if (p.progress >= 1) {
        this.projectiles.splice(i, 1);
        this.applyRivalAttackImpact(p);
      }
    }

    // Rayos láser
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i]!;
      l.life += dt;
      if (l.life >= l.maxLife) {
        this.lasers.splice(i, 1);
      }
    }

    // Escombros de bloques destruidos
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]!;
      d.life += dt;
      d.vy += 680 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.angle += d.angularVel * dt;
      d.alpha = Math.max(0, 1 - d.life / d.maxLife);
      if (d.life >= d.maxLife) {
        this.debris.splice(i, 1);
      }
    }

    // Partículas (chispas, confeti, ondas)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i]!;
      pt.life += dt;
      if (pt.kind === 'ring') {
        pt.size += 260 * dt;
      } else {
        pt.vy += pt.gravity * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.angle += pt.spin * dt;
      }
      if (pt.life >= pt.maxLife) {
        this.particles.splice(i, 1);
      }
    }

    // Etiquetas flotantes de espectadores
    for (let i = this.floatingTags.length - 1; i >= 0; i--) {
      const tag = this.floatingTags[i]!;
      tag.life += dt;
      tag.offsetY -= (tag.large ? 22 : 34) * dt;
      if (tag.life >= tag.maxLife) {
        this.floatingTags.splice(i, 1);
      }
    }
  }

  private computeProjectilePos(p: AttackProjectile): { x: number; y: number } {
    const t = Math.max(0, Math.min(1, p.progress));
    const startX = this.getTowerScreenX(p.fromTeam);
    const endX = this.getTowerScreenX(p.targetTeam);

    const fromTower = p.fromTeam === 1 ? this.tower1 : this.tower2;
    const targetTower = p.targetTeam === 1 ? this.tower1 : this.tower2;
    const startY = Math.min(
      this.height * 0.55,
      this.worldHeightToScreenY(Math.max(2, fromTower.totalHeightUnits)),
    );
    const endY = this.worldHeightToScreenY(Math.max(1.5, targetTower.totalHeightUnits));

    const x = startX + (endX - startX) * t;
    const linearY = startY + (endY - startY) * t;
    const arcLift = Math.sin(t * Math.PI) * Math.min(220, this.height * 0.28);
    return { x, y: linearY - arcLift };
  }

  // ==========================================================================
  // RENDERIZADO 2.5D / 3D ISOMÉTRICO EN CANVAS
  // ==========================================================================

  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Aplicar temblor de cámara en impactos
    if (this.shakeIntensity > 0.2) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity;
      const sy = (Math.random() - 0.5) * this.shakeIntensity;
      ctx.translate(sx, sy);
    }

    this.drawCosmicSplitBackground(ctx);
    this.drawAltitudeGuides(ctx);
    this.drawLasers(ctx);
    this.drawTowerPedestal(ctx, 1);
    this.drawTowerPedestal(ctx, 2);
    this.drawTowerBlocks(ctx, this.tower1, 1);
    this.drawTowerBlocks(ctx, this.tower2, 2);
    this.drawDebris(ctx);
    this.drawProjectiles(ctx);
    this.drawParticles(ctx);
    this.drawFloatingTags(ctx);

    ctx.restore();
  }

  private drawCosmicSplitBackground(ctx: CanvasRenderingContext2D): void {
    const w = this.width;
    const h = this.height;
    const c1 = hexToRgb(this.prefs.team1Color);
    const c2 = hexToRgb(this.prefs.team2Color);
    const splitX = w * 0.5 + this.dividerBias;

    // Fondo espacial profundo
    const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
    baseGrad.addColorStop(0, '#040613');
    baseGrad.addColorStop(0.55, '#070b1f');
    baseGrad.addColorStop(1, '#090e26');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    // Nebulosa lateral Equipo 1 (Izquierda)
    const leftGlow = ctx.createRadialGradient(
      w * 0.26,
      h * 0.56,
      10,
      w * 0.26,
      h * 0.56,
      Math.max(w * 0.52, h * 0.55),
    );
    leftGlow.addColorStop(0, rgbCss(c1, 0.26));
    leftGlow.addColorStop(0.5, rgbCss(c1, 0.09));
    leftGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = leftGlow;
    ctx.fillRect(0, 0, w, h);

    // Nebulosa lateral Equipo 2 (Derecha)
    const rightGlow = ctx.createRadialGradient(
      w * 0.74,
      h * 0.56,
      10,
      w * 0.74,
      h * 0.56,
      Math.max(w * 0.52, h * 0.55),
    );
    rightGlow.addColorStop(0, rgbCss(c2, 0.26));
    rightGlow.addColorStop(0.5, rgbCss(c2, 0.09));
    rightGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rightGlow;
    ctx.fillRect(0, 0, w, h);

    // Estrellas parpadeantes
    for (const s of this.stars) {
      const twinkle = 0.55 + 0.45 * Math.sin(this.elapsedSec * 2.6 + s.phase);
      ctx.fillStyle = `rgba(235, 244, 255, ${(s.alpha * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cuadrícula espacial en perspectiva cerca del suelo
    const groundY = this.worldHeightToScreenY(0);
    if (groundY < h + 140) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        const gy = groundY + i * 24;
        if (gy > h) break;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Haz energético divisor en el centro
    ctx.save();
    const beamGrad = ctx.createLinearGradient(0, 0, 0, h);
    beamGrad.addColorStop(0, 'rgba(255,255,255,0)');
    beamGrad.addColorStop(0.2, 'rgba(255,255,255,0.22)');
    beamGrad.addColorStop(0.5, 'rgba(255,255,255,0.36)');
    beamGrad.addColorStop(0.85, 'rgba(255,255,255,0.16)');
    beamGrad.addColorStop(1, 'rgba(255,255,255,0)');

    ctx.strokeStyle = beamGrad;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.lineDashOffset = -this.elapsedSec * 28;
    ctx.beginPath();
    ctx.moveTo(splitX, 95);
    ctx.lineTo(splitX, h - 40);
    ctx.stroke();
    ctx.restore();
  }

  private drawAltitudeGuides(ctx: CanvasRenderingContext2D): void {
    const ppu = this.getPixelsPerUnit();
    const firstUnit = Math.max(0, Math.floor(this.cameraHeightUnits / 5) * 5);
    const maxVisibleUnits = firstUnit + Math.ceil(this.height / ppu) + 8;

    ctx.save();
    ctx.font = '600 11px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';

    for (let u = firstUnit; u <= maxVisibleUnits; u += 5) {
      if (u === 0) continue;
      const y = this.worldHeightToScreenY(u);
      if (y < 105 || y > this.height - 45) continue;

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(this.width * 0.2, y);
      ctx.lineTo(this.width * 0.8, y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.fillText(`${u * 10}m`, this.width * 0.5 + this.dividerBias, y - 4);
    }
    ctx.restore();
  }

  private drawLasers(ctx: CanvasRenderingContext2D): void {
    for (const l of this.lasers) {
      const progress = l.life / l.maxLife;
      const alpha = Math.sin(progress * Math.PI) * 0.72;
      const x = this.getTowerScreenX(l.team);
      const bw = this.getBlockWidth();
      const rgb = hexToRgb(l.color);

      ctx.save();
      const grad = ctx.createLinearGradient(x - bw * 0.6, 0, x + bw * 0.6, 0);
      grad.addColorStop(0, rgbCss(rgb, 0));
      grad.addColorStop(0.5, rgbCss(rgb, alpha));
      grad.addColorStop(1, rgbCss(rgb, 0));

      ctx.fillStyle = grad;
      ctx.fillRect(x - bw * 0.6, 0, bw * 1.2, this.height);

      ctx.fillStyle = `rgba(255,255,255,${(alpha * 0.85).toFixed(3)})`;
      ctx.fillRect(x - 4, 0, 8, this.height);
      ctx.restore();
    }
  }

  private drawTowerPedestal(ctx: CanvasRenderingContext2D, team: TeamId): void {
    const y = this.worldHeightToScreenY(0);
    if (y > this.height + 90) return;

    const x = this.getTowerScreenX(team);
    const bw = this.getBlockWidth() * 1.28;
    const isoY = bw * 0.22;
    const baseThick = 16;
    const c = hexToRgb(this.getTeamColor(team));

    ctx.save();
    // Resplandor inferior del pedestal
    const glow = ctx.createRadialGradient(x, y + 6, 8, x, y + 6, bw * 0.95);
    glow.addColorStop(0, rgbCss(c, 0.45));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(x, y + 10, bw * 0.92, isoY * 1.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Base 2.5D isométrica
    this.drawIsoBox(ctx, x, y + baseThick, bw, baseThick, isoY, {
      top: rgbCss(tintRgb(c, 0.25), 0.95),
      front: rgbCss(shadeRgb(c, 0.45), 0.98),
      side: rgbCss(shadeRgb(c, 0.28), 0.98),
      stroke: rgbCss(tintRgb(c, 0.55), 0.9),
    });

    // Etiqueta del bando grabada en el pedestal
    const label = (team === 1 ? this.prefs.team1Label : this.prefs.team2Label).toUpperCase();
    ctx.font = `700 ${this.isPortrait ? 13 : 16}px "Chakra Petch", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, x, y + baseThick + isoY + 14);
    ctx.restore();
  }

  private drawTowerBlocks(ctx: CanvasRenderingContext2D, tower: TowerState, team: TeamId): void {
    const x = this.getTowerScreenX(team);
    const ppu = this.getPixelsPerUnit();
    const baseBlockW = this.getBlockWidth();
    const teamColorHex = this.getTeamColor(team);

    for (let idx = 0; idx < tower.blocks.length; idx++) {
      const b = tower.blocks[idx]!;
      const blockH = Math.max(14, b.heightUnits * ppu);
      const bottomY = this.worldHeightToScreenY(b.currentHeight);

      // Recorte fuera de viewport
      if (bottomY - blockH - 60 > this.height || bottomY + 60 < 0) {
        continue;
      }

      // Squash & stretch elástico al aterrizar
      const bounceWave = b.bouncePhase > 0 ? Math.sin(b.bouncePhase * Math.PI) : 0;
      const scaleX = 1 + bounceWave * 0.14;
      const scaleY = 1 - bounceWave * 0.16;

      const isGold = b.style === 'gold';
      const w = baseBlockW * (isGold ? 1.12 : 1) * scaleX;
      const h = blockH * scaleY;
      const isoY = Math.max(8, w * 0.19);

      const baseRgb = hexToRgb(b.colorOverride ?? teamColorHex);
      const hitBoost = tower.hitFlash > 0 && idx >= tower.blocks.length - 6 ? tower.hitFlash * 0.65 : 0;
      const glowBoost = b.glowTimer > 0 ? Math.min(0.4, b.glowTimer * 0.3) : 0;

      const topRgb = tintRgb(baseRgb, Math.min(0.85, 0.36 + glowBoost + hitBoost));
      const frontRgb = tintRgb(baseRgb, Math.min(0.75, 0.04 + hitBoost));
      const sideRgb = shadeRgb(baseRgb, 0.56);

      ctx.save();
      if (isGold || b.glowTimer > 0.1) {
        ctx.shadowColor = isGold ? 'rgba(250, 204, 21, 0.85)' : rgbCss(baseRgb, 0.7);
        ctx.shadowBlur = isGold ? 24 : 12;
      }

      this.drawIsoBox(ctx, x, bottomY, w, h, isoY, {
        top: rgbCss(topRgb, 0.98),
        front: rgbCss(frontRgb, 0.98),
        side: rgbCss(sideRgb, 0.98),
        stroke: isGold ? '#fef08a' : rgbCss(tintRgb(baseRgb, 0.58), 0.85),
      });
      ctx.restore();

      // Numeración de altura sobre los bloques (siempre en bloque superior, dorados o cada 2 bloques)
      const isTopBlock = idx === tower.blocks.length - 1;
      const shouldShowNumber = isTopBlock || isGold || idx % 2 === 0;
      if (shouldShowNumber && h >= 14) {
        ctx.save();
        ctx.font = `700 ${Math.max(10, Math.min(16, Math.round(h * 0.54)))}px "Chakra Petch", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isGold ? '#1e1b4b' : 'rgba(255, 255, 255, 0.95)';
        ctx.fillText(
          b.scoreMark.toLocaleString('en-US'),
          x - w * 0.12,
          bottomY - h * 0.48 + isoY * 0.32,
        );
        ctx.restore();
      }

      // Corona brillante flotando encima del bloque superior del líder
      if (isTopBlock && tower.score > 0) {
        const rivalScore = team === 1 ? this.tower2.score : this.tower1.score;
        if (tower.score >= rivalScore) {
          const bob = Math.sin(this.elapsedSec * 4.2) * 5;
          ctx.save();
          ctx.font = `${this.isPortrait ? 20 : 26}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = 'rgba(250, 204, 21, 0.9)';
          ctx.shadowBlur = 14;
          ctx.fillText('👑', x, bottomY - h - isoY - 14 + bob);
          ctx.restore();
        }
      }
    }
  }

  /**
   * Dibuja un bloque 2.5D isométrico con cara superior, cara frontal iluminada y profundidad lateral 3D.
   */
  private drawIsoBox(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    bottomY: number,
    width: number,
    height: number,
    isoDepthY: number,
    palette: { top: string; front: string; side: string; stroke: string },
  ): void {
    const halfW = width * 0.5;
    const frontSplitX = centerX + halfW * 0.42;
    const topY = bottomY - height;

    // Cara frontal izquierda (principal, orientada al espectador)
    ctx.beginPath();
    ctx.moveTo(centerX - halfW, topY);
    ctx.lineTo(frontSplitX, topY + isoDepthY * 0.65);
    ctx.lineTo(frontSplitX, bottomY + isoDepthY * 0.65);
    ctx.lineTo(centerX - halfW, bottomY);
    ctx.closePath();
    ctx.fillStyle = palette.front;
    ctx.fill();
    ctx.strokeStyle = palette.stroke;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Cara lateral derecha (sombra 3D)
    ctx.beginPath();
    ctx.moveTo(frontSplitX, topY + isoDepthY * 0.65);
    ctx.lineTo(centerX + halfW, topY - isoDepthY * 0.15);
    ctx.lineTo(centerX + halfW, bottomY - isoDepthY * 0.15);
    ctx.lineTo(frontSplitX, bottomY + isoDepthY * 0.65);
    ctx.closePath();
    ctx.fillStyle = palette.side;
    ctx.fill();
    ctx.stroke();

    // Cara superior (brillo neón isométrico)
    ctx.beginPath();
    ctx.moveTo(centerX - halfW, topY);
    ctx.lineTo(centerX - halfW + (centerX + halfW - frontSplitX), topY - isoDepthY * 0.8);
    ctx.lineTo(centerX + halfW, topY - isoDepthY * 0.15);
    ctx.lineTo(frontSplitX, topY + isoDepthY * 0.65);
    ctx.closePath();
    ctx.fillStyle = palette.top;
    ctx.fill();
    ctx.stroke();
  }

  private drawDebris(ctx: CanvasRenderingContext2D): void {
    for (const d of this.debris) {
      ctx.save();
      ctx.globalAlpha = d.alpha;
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle);
      ctx.fillStyle = d.color;
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1;
      ctx.fillRect(-d.size * 0.5, -d.size * 0.35, d.size, d.size * 0.7);
      ctx.strokeRect(-d.size * 0.5, -d.size * 0.35, d.size, d.size * 0.7);
      ctx.restore();
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.projectiles) {
      const pos = this.computeProjectilePos(p);
      ctx.save();
      const glow = ctx.createRadialGradient(pos.x, pos.y, 4, pos.x, pos.y, 34);
      glow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
      glow.addColorStop(0.5, 'rgba(249, 115, 22, 0.65)');
      glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 34, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = `${this.isPortrait ? 30 : 40}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.icon, pos.x, pos.y);
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const pt of this.particles) {
      const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;

      if (pt.kind === 'ring') {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 3.5 * alpha;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pt.kind === 'confetti') {
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.angle);
        ctx.fillStyle = pt.color;
        ctx.fillRect(-pt.size * 0.5, -pt.size * 0.3, pt.size, pt.size * 0.6);
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawFloatingTags(ctx: CanvasRenderingContext2D): void {
    for (const tag of this.floatingTags) {
      const t = tag.life / tag.maxLife;
      const alpha = t < 0.15 ? t / 0.15 : t > 0.72 ? Math.max(0, (1 - t) / 0.28) : 1;
      const x = this.getTowerScreenX(tag.team) + tag.offsetX;
      const y = this.worldHeightToScreenY(tag.worldHeight) + tag.offsetY;

      const avatarRadius = tag.large ? (this.isPortrait ? 18 : 24) : this.isPortrait ? 11 : 14;
      const pillH = avatarRadius * 2 + 8;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${tag.large ? 14 : 11}px "Chakra Petch", sans-serif`;
      const mainW = ctx.measureText(tag.text).width;
      ctx.font = `700 ${tag.large ? 11 : 10}px "Inter", sans-serif`;
      const subW = ctx.measureText(tag.subText).width;
      const textColW = Math.max(mainW, subW);
      const pillW = avatarRadius * 2 + textColW + 24;
      const left = x - pillW * 0.5;
      const top = y - pillH * 0.5;

      // Fondo cápsula cristal
      ctx.fillStyle = 'rgba(7, 10, 26, 0.88)';
      ctx.strokeStyle = tag.color;
      ctx.lineWidth = tag.large ? 2.2 : 1.4;
      ctx.beginPath();
      ctx.roundRect(left, top, pillW, pillH, pillH * 0.5);
      ctx.fill();
      ctx.stroke();

      // Avatar circular del espectador (o iniciales con brillo)
      const avX = left + avatarRadius + 5;
      const avY = y;
      const cached = tag.avatarUrl ? this.avatarCache.get(tag.avatarUrl) : null;
      ctx.save();
      ctx.beginPath();
      ctx.arc(avX, avY, avatarRadius, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      if (cached && cached !== 'loading' && cached !== 'failed') {
        ctx.drawImage(
          cached,
          avX - avatarRadius,
          avY - avatarRadius,
          avatarRadius * 2,
          avatarRadius * 2,
        );
      } else {
        ctx.fillStyle = tag.color;
        ctx.fillRect(avX - avatarRadius, avY - avatarRadius, avatarRadius * 2, avatarRadius * 2);
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${Math.max(9, Math.round(avatarRadius * 0.85))}px "Inter", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag.initials, avX, avY + 0.5);
      }
      ctx.restore();

      // Borde blanco del avatar
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(avX, avY, avatarRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Textos (+puntos y @usuario)
      const textX = avX + avatarRadius + 7;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${tag.large ? 14 : 11}px "Chakra Petch", sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(tag.text, textX, y - (tag.large ? 7 : 5.5));

      ctx.font = `700 ${tag.large ? 11 : 10}px "Inter", sans-serif`;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(tag.subText, textX, y + (tag.large ? 8 : 6.5));

      ctx.restore();
    }
  }
}
