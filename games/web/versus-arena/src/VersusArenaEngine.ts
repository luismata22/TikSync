import { renderArenaContender, renderCenterSphere } from './CharacterRenderer';
import type { SoundEngine } from './SoundEngine';
import type {
  ArenaEngineSnapshot,
  RoundVictoryPayload,
  StreamerPreferences,
  TeamId,
  VersusArenaActionKey,
  ViewerAttribution,
  WinInterruptedPayload,
} from './types';

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'circle' | 'rect' | 'star';
  rotation: number;
  vRot: number;
}

interface FloatingBubble {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  team: TeamId;
  color: string;
  label: string;
  pointsText: string;
  avatarUrl: string | null;
  scale: number;
  life: number;
  maxLife: number;
  isMega: boolean;
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
}

interface EnergyBeam {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: string;
  width: number;
  life: number;
  maxLife: number;
}

interface SabotagePiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rot: number;
  vRot: number;
  life: number;
  maxLife: number;
}

interface CrowdPerson {
  side: TeamId;
  relX: number; // 0..1 dentro de su mitad
  row: number; // 0..1
  height: number;
  phase: number;
  speed: number;
  hasFlag: boolean;
}

interface VersusArenaEngineOptions {
  canvas: HTMLCanvasElement;
  sound: SoundEngine;
  prefs: StreamerPreferences;
  onSnapshot: (snapshot: ArenaEngineSnapshot) => void;
  onRoundVictory: (victory: RoundVictoryPayload) => void;
  onWinInterrupted?: (payload: WinInterruptedPayload) => void;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const parsed = Number.parseInt(clean.length === 6 ? clean : 'ffffff', 16);
  const r = (parsed >> 16) & 255;
  const g = (parsed >> 8) & 255;
  const b = parsed & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function normalizeKeyword(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class VersusArenaEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sound: SoundEngine;
  private prefs: StreamerPreferences;
  private readonly onSnapshot: (snapshot: ArenaEngineSnapshot) => void;
  private readonly onRoundVictory: (victory: RoundVictoryPayload) => void;
  private readonly onWinInterrupted?: (payload: WinInterruptedPayload) => void;

  private width = 1280;
  private height = 720;
  private dpr = 1;
  private isPortrait = false;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsed = 0;

  // Estado del duelo
  private team1Score = 0;
  private team2Score = 0;
  private team1Wins = 0;
  private team2Wins = 0;
  private roundNumber = 1;
  private isCelebrating = false;
  private celebrationTimer = 0;

  // Temporizador Central de Win (suspenso al alcanzar el extremo de empuje)
  private isCountdownActive = false;
  private winTimerRemainingSec = 0;
  private lastCountdownWholeSecond = -1;
  private pendingWinner: TeamId | null = null;
  private countdownSnapshotAcc = 0;

  // Física de la cuerda y del balón central (-1 = meta izq Equipo 1, +1 = meta der Equipo 2)
  private ballPos = 0;
  private ballVel = 0;
  private ballSpin = 0;
  private ballEnergyBoost = 0;

  // Estado de animación de contendientes
  private team1Effort = 0;
  private team2Effort = 0;
  private team1Stun = 0;
  private team2Stun = 0;
  private screenShake = 0;

  // Efectos visuales activos
  private readonly particles: SparkParticle[] = [];
  private readonly bubbles: FloatingBubble[] = [];
  private readonly shockwaves: ShockwaveRing[] = [];
  private readonly beams: EnergyBeam[] = [];
  private readonly sabotagePieces: SabotagePiece[] = [];
  private readonly crowd: CrowdPerson[] = [];
  private readonly avatarCache = new Map<string, HTMLImageElement | 'error'>();

  constructor(options: VersusArenaEngineOptions) {
    this.canvas = options.canvas;
    const context = this.canvas.getContext('2d');
    if (!context) {
      throw new Error('No se pudo inicializar el contexto 2D del lienzo Versus Arena.');
    }
    this.ctx = context;
    this.sound = options.sound;
    this.prefs = { ...options.prefs };
    this.team1Wins = this.prefs.team1Wins;
    this.team2Wins = this.prefs.team2Wins;
    this.roundNumber = this.prefs.roundNumber;
    this.onSnapshot = options.onSnapshot;
    this.onRoundVictory = options.onRoundVictory;
    this.onWinInterrupted = options.onWinInterrupted;

    this.initCrowd();
    this.handleResize();
    this.emitSnapshot();
  }

  private initCrowd(): void {
    this.crowd.length = 0;
    for (let sideIdx = 0; sideIdx < 2; sideIdx += 1) {
      const side: TeamId = sideIdx === 0 ? 1 : 2;
      for (let i = 0; i < 24; i += 1) {
        this.crowd.push({
          side,
          relX: (i + 0.3 + Math.random() * 0.4) / 24,
          row: i % 2,
          height: 24 + Math.random() * 18,
          phase: Math.random() * Math.PI * 2,
          speed: 3.4 + Math.random() * 3.2,
          hasFlag: i % 5 === 1,
        });
      }
    }
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number): void => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
      this.lastTimestamp = now;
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
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const cssW = Math.max(320, Math.floor(rect?.width || window.innerWidth));
    const cssH = Math.max(320, Math.floor(rect?.height || window.innerHeight));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = cssW;
    this.height = cssH;
    this.isPortrait = cssH > cssW;

    this.canvas.width = Math.floor(cssW * this.dpr);
    this.canvas.height = Math.floor(cssH * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.render();
  }

  public updatePreferences(next: StreamerPreferences): void {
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
    this.team1Score = 0;
    this.team2Score = 0;
    this.ballPos = 0;
    this.ballVel = 0;
    this.team1Effort = 0;
    this.team2Effort = 0;
    this.team1Stun = 0;
    this.team2Stun = 0;
    this.isCelebrating = false;
    this.celebrationTimer = 0;
    this.emitSnapshot();
  }

  public resetMatchAndWins(): void {
    this.team1Wins = 0;
    this.team2Wins = 0;
    this.roundNumber = 1;
    this.restartRound();
  }

  /**
   * Calcula las coordenadas clave de la arena adaptándose a Horizontal (16:9) y Vertical (9:16),
   * respetando el HUD superior y las columnas laterales externas de regalos.
   */
  private getArenaGeometry(): {
    centerX: number;
    arenaY: number;
    leftCharX: number;
    rightCharX: number;
    trackLeftX: number;
    trackRightX: number;
    charScale: number;
    ballRadius: number;
    horizonY: number;
  } {
    const w = this.width;
    const h = this.height;
    const centerX = w * 0.5;

    if (this.isPortrait) {
      // En vertical (9:16) la zona central queda despejada entre el HUD superior y las columnas inferiores
      const arenaY = h * 0.5;
      const sideMargin = Math.max(58, w * 0.14);
      const leftCharX = sideMargin;
      const rightCharX = w - sideMargin;
      const trackSpan = Math.max(90, (rightCharX - leftCharX) * 0.62);
      const charScale = Math.max(0.62, Math.min(1.08, w / 460));
      return {
        centerX,
        arenaY,
        leftCharX,
        rightCharX,
        trackLeftX: centerX - trackSpan * 0.5,
        trackRightX: centerX + trackSpan * 0.5,
        charScale,
        ballRadius: Math.max(22, Math.min(36, w * 0.068)),
        horizonY: arenaY - 75 * charScale,
      };
    }

    // En horizontal (16:9) dejamos espacio limpio a izquierda y derecha para las columnas de regalos externas
    const overlayReserve = this.prefs.showOverlay ? Math.min(220, w * 0.175) : Math.min(110, w * 0.08);
    const usableW = Math.max(420, w - overlayReserve * 2);
    const leftCharX = centerX - usableW * 0.34;
    const rightCharX = centerX + usableW * 0.34;
    const arenaY = h * 0.61;
    const trackSpan = Math.max(180, (rightCharX - leftCharX) * 0.7);
    const charScale = Math.max(0.75, Math.min(1.38, Math.min(usableW / 760, h / 620)));

    return {
      centerX,
      arenaY,
      leftCharX,
      rightCharX,
      trackLeftX: centerX - trackSpan * 0.5,
      trackRightX: centerX + trackSpan * 0.5,
      charScale,
      ballRadius: Math.max(26, Math.min(44, 34 * charScale)),
      horizonY: arenaY - 96 * charScale,
    };
  }

  /**
   * Procesa comentarios del chat en vivo de TikTok (ej. "13", "GIRLS", "MESSI" vs "22", "BOYS", "CR7").
   */
  public handleChatComment(comment: string, viewer: ViewerAttribution): TeamId | null {
    if (this.isCelebrating) return null;
    const normalizedComment = normalizeKeyword(comment);
    if (!normalizedComment) return null;

    const kw1 = normalizeKeyword(this.prefs.team1Label);
    const kw2 = normalizeKeyword(this.prefs.team2Label);
    if (!kw1 && !kw2) return null;

    const matchesKeyword = (kw: string): boolean => {
      if (!kw) return false;
      if (normalizedComment === kw) return true;
      const pattern = new RegExp(`(^|\\s)${escapeRegExp(kw)}(\\s|$)`, 'i');
      return pattern.test(normalizedComment);
    };

    const hit1 = matchesKeyword(kw1);
    const hit2 = matchesKeyword(kw2);

    let matchedTeam: TeamId | null = null;
    if (hit1 && !hit2) matchedTeam = 1;
    else if (hit2 && !hit1) matchedTeam = 2;
    else if (hit1 && hit2) {
      const idx1 = normalizedComment.indexOf(kw1);
      const idx2 = normalizedComment.indexOf(kw2);
      matchedTeam = idx1 <= idx2 ? 1 : 2;
    }

    if (!matchedTeam) return null;

    const interruptedTeam = this.consumeInterruptIfRival(matchedTeam);
    const pts = Math.max(1, this.prefs.chatPoints);
    this.applyScoreDelta(matchedTeam, pts);
    this.sound.playChatTick(matchedTeam);

    const geom = this.getArenaGeometry();
    const color = matchedTeam === 1 ? this.prefs.team1Color : this.prefs.team2Color;
    const spawnX =
      matchedTeam === 1
        ? geom.leftCharX + (Math.random() - 0.5) * 90
        : geom.rightCharX + (Math.random() - 0.5) * 90;
    const spawnY = geom.arenaY - 90 - Math.random() * 55;
    const ballX = this.getBallX(geom);

    this.preloadAvatar(viewer.avatarUrl);
    this.bubbles.push({
      x: spawnX,
      y: spawnY,
      vx: (ballX - spawnX) * 0.55,
      vy: -38 - Math.random() * 25,
      targetX: ballX,
      targetY: geom.arenaY - 12,
      team: matchedTeam,
      color,
      label: `@${(viewer.displayName || viewer.username).replace(/^@+/, '')}`,
      pointsText: `+${pts}`,
      avatarUrl: viewer.avatarUrl ?? null,
      scale: 0.9,
      life: 0,
      maxLife: 1.55,
      isMega: false,
    });

    this.bumpEffort(matchedTeam, 0.28);
    this.ballVel += (matchedTeam === 1 ? -1 : 1) * 0.16;
    this.spawnSparks(ballX, geom.arenaY - 12, color, 5, 160);
    if (interruptedTeam !== null) {
      this.finalizeWinInterruption(interruptedTeam, viewer);
    } else {
      this.checkRoundGoal();
    }
    this.emitSnapshot();
    return matchedTeam;
  }

  /**
   * Ejecuta cualquiera de las 10 acciones oficiales de Versus Arena TikTok.
   */
  public triggerAction(
    actionKey: VersusArenaActionKey,
    viewer: ViewerAttribution,
    params: Record<string, unknown> = {},
  ): void {
    if (this.isCelebrating) return;

    const team: TeamId = actionKey.startsWith('TEAM1_') ? 1 : 2;
    const opponent: TeamId = team === 1 ? 2 : 1;
    const interruptedTeam = this.consumeInterruptIfRival(team);
    const color = team === 1 ? this.prefs.team1Color : this.prefs.team2Color;
    const geom = this.getArenaGeometry();
    const ballX = this.getBallX(geom);
    const ballY = geom.arenaY - 12;
    const sourceX = team === 1 ? geom.leftCharX : geom.rightCharX;
    const rivalX = opponent === 1 ? geom.leftCharX : geom.rightCharX;

    this.preloadAvatar(viewer.avatarUrl);

    if (actionKey === 'TEAM1_SABOTAGE_OPPONENT_300' || actionKey === 'TEAM2_SABOTAGE_OPPONENT_300') {
      const dmg =
        typeof params['damage'] === 'number' && Number.isFinite(params['damage'])
          ? Math.max(1, Math.round(params['damage']))
          : 300;
      this.applyScoreDelta(opponent, -dmg);
      if (opponent === 1) this.team1Stun = 2.6;
      else this.team2Stun = 2.6;

      this.screenShake = Math.max(this.screenShake, 11);
      this.ballVel += (team === 1 ? -1 : 1) * 0.65;
      this.sound.playSabotage();

      // Lluvia de confeti / obstáculos frenando al rival
      const obstacleColors = ['#facc15', '#fb923c', '#f43f5e', '#a855f7', '#22d3ee'];
      for (let i = 0; i < 36; i += 1) {
        this.sabotagePieces.push({
          x: rivalX + (Math.random() - 0.5) * 140,
          y: geom.arenaY - 200 - Math.random() * 140,
          vx: (Math.random() - 0.5) * 90,
          vy: 160 + Math.random() * 190,
          size: 7 + Math.random() * 8,
          color: obstacleColors[i % obstacleColors.length] ?? '#facc15',
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 12,
          life: 0,
          maxLife: 1.9 + Math.random() * 0.6,
        });
      }

      this.shockwaves.push({
        x: rivalX,
        y: geom.arenaY,
        radius: 16,
        maxRadius: 140,
        color: '#facc15',
        life: 0,
        maxLife: 0.55,
        lineWidth: 6,
      });

      this.bubbles.push({
        x: rivalX,
        y: geom.arenaY - 120,
        vx: 0,
        vy: -32,
        targetX: rivalX,
        targetY: geom.arenaY - 170,
        team,
        color: '#facc15',
        label: `@${(viewer.displayName || viewer.username).replace(/^@+/, '')}`,
        pointsText: `-${dmg} SABOTAJE`,
        avatarUrl: viewer.avatarUrl ?? null,
        scale: 1.12,
        life: 0,
        maxLife: 2.1,
        isMega: true,
      });

      if (interruptedTeam !== null) {
        this.finalizeWinInterruption(interruptedTeam, viewer);
      } else {
        this.checkRoundGoal();
      }
      this.emitSnapshot();
      return;
    }

    const defaultPoints = actionKey.includes('ULTIMATE_2000')
      ? 2000
      : actionKey.includes('MEGA_PUSH_500')
        ? 500
        : actionKey.includes('PUSH_100')
          ? 100
          : 20;

    const pts =
      typeof params['points'] === 'number' && Number.isFinite(params['points'])
        ? Math.max(1, Math.round(params['points']))
        : defaultPoints;

    this.applyScoreDelta(team, pts);

    if (actionKey.includes('ULTIMATE_2000')) {
      this.sound.playPush(team, 'ultimate');
      this.bumpEffort(team, 1.0);
      this.ballEnergyBoost = 1.0;
      this.ballVel += (team === 1 ? -1 : 1) * 1.35;
      this.screenShake = Math.max(this.screenShake, 20);

      // Rayo masivo de energía + múltiples ondas expansivas
      this.beams.push({
        fromX: sourceX,
        fromY: ballY,
        toX: ballX,
        toY: ballY,
        color,
        width: 44,
        life: 0,
        maxLife: 0.9,
      });
      for (let r = 0; r < 3; r += 1) {
        this.shockwaves.push({
          x: ballX,
          y: ballY,
          radius: 14 + r * 18,
          maxRadius: 240 + r * 70,
          color: r === 1 ? '#ffffff' : color,
          life: 0,
          maxLife: 0.72 + r * 0.14,
          lineWidth: 9 - r * 2,
        });
      }
      this.spawnSparks(ballX, ballY, color, 70, 520);
      this.spawnSparks(ballX, ballY, '#fde047', 35, 420);

      this.bubbles.push({
        x: sourceX,
        y: geom.arenaY - 125,
        vx: (ballX - sourceX) * 0.8,
        vy: -26,
        targetX: ballX,
        targetY: geom.arenaY - 150,
        team,
        color,
        label: `@${(viewer.displayName || viewer.username).replace(/^@+/, '')}`,
        pointsText: `+${pts.toLocaleString('en-US')} ULTIMATE!`,
        avatarUrl: viewer.avatarUrl ?? null,
        scale: 1.35,
        life: 0,
        maxLife: 2.5,
        isMega: true,
      });
    } else if (actionKey.includes('MEGA_PUSH_500')) {
      this.sound.playPush(team, 'mega');
      this.bumpEffort(team, 0.9);
      this.ballEnergyBoost = Math.max(this.ballEnergyBoost, 0.8);
      this.ballVel += (team === 1 ? -1 : 1) * 0.85;
      this.screenShake = Math.max(this.screenShake, 12);

      this.beams.push({
        fromX: sourceX,
        fromY: ballY,
        toX: ballX,
        toY: ballY,
        color,
        width: 24,
        life: 0,
        maxLife: 0.65,
      });
      this.shockwaves.push({
        x: ballX,
        y: ballY,
        radius: 16,
        maxRadius: 170,
        color,
        life: 0,
        maxLife: 0.6,
        lineWidth: 6,
      });
      this.spawnSparks(ballX, ballY, color, 40, 380);

      this.bubbles.push({
        x: sourceX,
        y: geom.arenaY - 105,
        vx: (ballX - sourceX) * 0.9,
        vy: -24,
        targetX: ballX,
        targetY: geom.arenaY - 125,
        team,
        color,
        label: `@${(viewer.displayName || viewer.username).replace(/^@+/, '')}`,
        pointsText: `+${pts.toLocaleString('en-US')} MEGA`,
        avatarUrl: viewer.avatarUrl ?? null,
        scale: 1.2,
        life: 0,
        maxLife: 2.2,
        isMega: true,
      });
    } else if (actionKey.includes('PUSH_100')) {
      this.sound.playPush(team, 'medium');
      this.bumpEffort(team, 0.68);
      this.ballEnergyBoost = Math.max(this.ballEnergyBoost, 0.55);
      this.ballVel += (team === 1 ? -1 : 1) * 0.45;
      this.screenShake = Math.max(this.screenShake, 6);

      this.beams.push({
        fromX: sourceX,
        fromY: ballY,
        toX: ballX,
        toY: ballY,
        color,
        width: 14,
        life: 0,
        maxLife: 0.45,
      });
      this.shockwaves.push({
        x: ballX,
        y: ballY,
        radius: 12,
        maxRadius: 110,
        color,
        life: 0,
        maxLife: 0.45,
        lineWidth: 4,
      });
      this.spawnSparks(ballX, ballY, color, 24, 280);

      this.bubbles.push({
        x: sourceX + (ballX - sourceX) * 0.25,
        y: geom.arenaY - 95,
        vx: (ballX - sourceX) * 0.45,
        vy: -32,
        targetX: ballX,
        targetY: geom.arenaY - 115,
        team,
        color,
        label: `@${(viewer.displayName || viewer.username).replace(/^@+/, '')}`,
        pointsText: `+${pts}`,
        avatarUrl: viewer.avatarUrl ?? null,
        scale: 1.02,
        life: 0,
        maxLife: 1.85,
        isMega: false,
      });
    } else {
      // PUSH_20
      this.sound.playPush(team, 'small');
      this.bumpEffort(team, 0.42);
      this.ballEnergyBoost = Math.max(this.ballEnergyBoost, 0.3);
      this.ballVel += (team === 1 ? -1 : 1) * 0.25;
      this.spawnSparks(ballX, ballY, color, 14, 210);

      this.bubbles.push({
        x: sourceX + (ballX - sourceX) * 0.2,
        y: geom.arenaY - 82,
        vx: (ballX - sourceX) * 0.4,
        vy: -35,
        targetX: ballX,
        targetY: geom.arenaY - 98,
        team,
        color,
        label: `@${(viewer.displayName || viewer.username).replace(/^@+/, '')}`,
        pointsText: `+${pts}`,
        avatarUrl: viewer.avatarUrl ?? null,
        scale: 0.92,
        life: 0,
        maxLife: 1.55,
        isMega: false,
      });
    }

    if (interruptedTeam !== null) {
      this.finalizeWinInterruption(interruptedTeam, viewer);
    } else {
      this.checkRoundGoal();
    }
    this.emitSnapshot();
  }

  private consumeInterruptIfRival(actingTeam: TeamId): TeamId | null {
    if (!this.isCountdownActive || this.pendingWinner === null) return null;
    if (actingTeam === this.pendingWinner) return null;
    const interrupted = this.pendingWinner;
    this.cancelWinCountdown();
    this.sound.playWinInterrupted();
    this.screenShake = Math.max(this.screenShake, 16);
    return interrupted;
  }

  private finalizeWinInterruption(interruptedTeam: TeamId, viewer: ViewerAttribution): void {
    const goal = Math.max(100, this.prefs.roundGoalPoints);
    const minDrop = Math.max(Math.round(goal * 0.08), 10);

    if (interruptedTeam === 1) {
      if (this.team1Score - this.team2Score >= goal) {
        this.team1Score = Math.max(0, this.team2Score + goal - minDrop);
      }
      this.ballVel = Math.max(this.ballVel, 0.85);
      this.team1Stun = Math.max(this.team1Stun, 1.1);
    } else {
      if (this.team2Score - this.team1Score >= goal) {
        this.team2Score = Math.max(0, this.team1Score + goal - minDrop);
      }
      this.ballVel = Math.min(this.ballVel, -0.85);
      this.team2Stun = Math.max(this.team2Stun, 1.1);
    }

    this.onWinInterrupted?.({
      interruptedTeam,
      interruptedLabel: interruptedTeam === 1 ? this.prefs.team1Label : this.prefs.team2Label,
      interruptorName: viewer.displayName || viewer.username || 'espectador',
    });
  }

  private startWinCountdown(winner: TeamId): void {
    this.isCountdownActive = true;
    this.pendingWinner = winner;
    this.winTimerRemainingSec = this.prefs.winTimerDurationSec;
    this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
    this.countdownSnapshotAcc = 0;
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

  private applyScoreDelta(team: TeamId, delta: number): void {
    if (team === 1) {
      this.team1Score = Math.max(0, this.team1Score + delta);
    } else {
      this.team2Score = Math.max(0, this.team2Score + delta);
    }
  }

  private bumpEffort(team: TeamId, amount: number): void {
    if (team === 1) this.team1Effort = Math.min(1, Math.max(this.team1Effort, amount));
    else this.team2Effort = Math.min(1, Math.max(this.team2Effort, amount));
  }

  private getTargetBallNormalized(): number {
    const goal = Math.max(100, this.prefs.roundGoalPoints);
    const diff = this.team2Score - this.team1Score; // negativo = izquierda (Equipo 1), positivo = derecha (Equipo 2)
    return Math.max(-1, Math.min(1, diff / goal));
  }

  private getBallX(geom: ReturnType<VersusArenaEngine['getArenaGeometry']>): number {
    const halfTrack = (geom.trackRightX - geom.trackLeftX) * 0.5;
    return geom.centerX + this.ballPos * halfTrack;
  }

  private checkRoundGoal(): void {
    if (this.isCelebrating) return;
    const goal = Math.max(100, this.prefs.roundGoalPoints);
    const net1 = this.team1Score - this.team2Score;
    let candidate: TeamId | null = null;
    if (net1 >= goal) {
      candidate = 1;
    } else if (-net1 >= goal) {
      candidate = 2;
    }
    if (candidate === null) return;

    if (this.prefs.winTimerEnabled) {
      if (!this.isCountdownActive) {
        this.startWinCountdown(candidate);
      }
      return;
    }

    this.triggerRoundVictory(candidate);
  }

  private triggerRoundVictory(winner: TeamId): void {
    this.cancelWinCountdown();
    this.isCelebrating = true;
    this.celebrationTimer = 3.2;
    this.ballPos = winner === 1 ? -1 : 1;
    this.ballVel = 0;

    if (winner === 1) this.team1Wins += 1;
    else this.team2Wins += 1;

    const completedRound = this.roundNumber;
    const nextRound = completedRound + 1;
    const winnerWins = winner === 1 ? this.team1Wins : this.team2Wins;
    const reachedTargetWins = winnerWins >= this.prefs.targetWins;

    this.sound.playRoundWin(reachedTargetWins);
    this.screenShake = 22;

    // Fuegos artificiales y confeti masivo por toda la arena
    const winColor = winner === 1 ? this.prefs.team1Color : this.prefs.team2Color;
    const colors = [winColor, '#fde047', '#ffffff', '#38bdf8', '#f472b6'];
    for (let burst = 0; burst < 4; burst += 1) {
      const bx = this.width * (0.2 + burst * 0.2);
      const by = this.height * (0.28 + (burst % 2) * 0.14);
      for (let i = 0; i < 32; i += 1) {
        const ang = (Math.PI * 2 * i) / 32 + Math.random() * 0.2;
        const spd = 110 + Math.random() * 340;
        this.particles.push({
          x: bx,
          y: by,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 90,
          size: 5 + Math.random() * 7,
          color: colors[i % colors.length] ?? winColor,
          alpha: 1,
          life: 0,
          maxLife: 1.4 + Math.random() * 1.1,
          shape: i % 3 === 0 ? 'star' : 'rect',
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 14,
        });
      }
    }

    this.onRoundVictory({
      winner,
      winnerLabel: winner === 1 ? this.prefs.team1Label : this.prefs.team2Label,
      completedRound,
      nextRound,
      team1Wins: this.team1Wins,
      team2Wins: this.team2Wins,
      targetWins: this.prefs.targetWins,
      reachedTargetWins,
    });
    this.emitSnapshot();
  }

  private spawnSparks(x: number, y: number, color: string, count: number, maxSpeed: number): void {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * maxSpeed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        size: 3 + Math.random() * 5,
        color: i % 4 === 0 ? '#ffffff' : color,
        alpha: 1,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.55,
        shape: i % 3 === 0 ? 'star' : 'circle',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
      });
    }
    if (this.particles.length > 360) {
      this.particles.splice(0, this.particles.length - 360);
    }
  }

  private preloadAvatar(url?: string | null): void {
    if (!url || this.avatarCache.has(url)) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      this.avatarCache.set(url, img);
    };
    img.onerror = () => {
      this.avatarCache.set(url, 'error');
    };
    img.src = url;
  }

  private emitSnapshot(): void {
    const netAdvantage = this.team1Score - this.team2Score;
    const leader: TeamId | 0 = netAdvantage > 0 ? 1 : netAdvantage < 0 ? 2 : 0;
    this.onSnapshot({
      team1Score: this.team1Score,
      team2Score: this.team2Score,
      netAdvantage,
      ballNormalized: this.getTargetBallNormalized(),
      team1Wins: this.team1Wins,
      team2Wins: this.team2Wins,
      targetWins: this.prefs.targetWins,
      roundGoalPoints: this.prefs.roundGoalPoints,
      roundNumber: this.roundNumber,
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

  // ============================================================================
  // Bucle de Simulación Física (60 FPS)
  // ============================================================================

  private update(dt: number): void {
    this.elapsed += dt;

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

    if (this.isCelebrating) {
      this.celebrationTimer -= dt;
      if (this.celebrationTimer <= 0) {
        this.roundNumber += 1;
        this.restartRound();
      }
    }

    // Resorte amortiguado del balón hacia la posición objetivo por marcador relativo
    const targetNorm = this.getTargetBallNormalized();
    const stiffness = 34;
    const damping = 7.4;
    const accel = (targetNorm - this.ballPos) * stiffness - this.ballVel * damping;
    this.ballVel += accel * dt;
    this.ballPos = Math.max(-1.05, Math.min(1.05, this.ballPos + this.ballVel * dt));
    this.ballSpin += (this.ballVel * 6 + 0.9) * dt;

    // Decaimiento suave de esfuerzo, brillo, aturdimiento y temblor de cámara
    this.team1Effort = Math.max(0, this.team1Effort - dt * 0.72);
    this.team2Effort = Math.max(0, this.team2Effort - dt * 0.72);
    this.team1Stun = Math.max(0, this.team1Stun - dt);
    this.team2Stun = Math.max(0, this.team2Stun - dt);
    this.ballEnergyBoost = Math.max(0, this.ballEnergyBoost - dt * 1.15);
    this.screenShake = Math.max(0, this.screenShake - dt * 36);

    // Actualizar partículas
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i]!;
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += 320 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;
      p.alpha = 1 - p.life / p.maxLife;
    }

    // Actualizar burbujas con avatar/nombre
    for (let i = this.bubbles.length - 1; i >= 0; i -= 1) {
      const b = this.bubbles[i]!;
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.bubbles.splice(i, 1);
        continue;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= 0.95;
      b.vy *= 0.96;
    }

    // Actualizar ondas expansivas
    for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
      const sw = this.shockwaves[i]!;
      sw.life += dt;
      if (sw.life >= sw.maxLife) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const progress = sw.life / sw.maxLife;
      sw.radius = sw.maxRadius * (1 - (1 - progress) * (1 - progress));
    }

    // Actualizar rayos de energía
    for (let i = this.beams.length - 1; i >= 0; i -= 1) {
      const beam = this.beams[i]!;
      beam.life += dt;
      if (beam.life >= beam.maxLife) {
        this.beams.splice(i, 1);
      }
    }

    // Actualizar piezas de sabotaje rival
    for (let i = this.sabotagePieces.length - 1; i >= 0; i -= 1) {
      const s = this.sabotagePieces[i]!;
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.sabotagePieces.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt + Math.sin(this.elapsed * 8 + i) * 28 * dt;
      s.y += s.vy * dt;
      s.rot += s.vRot * dt;
    }
  }

  // ============================================================================
  // Renderizado 2.5D / 3D Procedural (60 FPS)
  // ============================================================================

  private render(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const geom = this.getArenaGeometry();
    const c1 = this.prefs.team1Color;
    const c2 = this.prefs.team2Color;

    ctx.save();
    if (this.screenShake > 0.2) {
      const sx = (Math.random() - 0.5) * this.screenShake;
      const sy = (Math.random() - 0.5) * this.screenShake;
      ctx.translate(sx, sy);
    }

    // 1. Fondo dividido verticalmente (Rojo/Equipo 1 vs Azul/Equipo 2)
    this.renderSplitBackdrop(ctx, w, h, geom, c1, c2);

    // 2. Multitud animada en silueta y banderas de estadio al fondo
    this.renderCrowdAndBanners(ctx, w, geom, c1, c2);

    // 3. Piso 3D en perspectiva + Zonas Extremas de Gol/Win
    this.renderArenaFloorAndTrack(ctx, w, h, geom, c1, c2);

    // 4. Contendientes (Personajes Chibi o Banderas Nacionales) y anclajes de cuerda
    const leftAnchor = renderArenaContender(ctx, {
      team: 1,
      x: geom.leftCharX,
      y: geom.arenaY,
      scale: geom.charScale,
      color: c1,
      label: this.prefs.team1Label,
      theme: this.prefs.theme,
      footballKit: this.prefs.footballKit,
      animeStyle: this.prefs.animeStyle,
      flagCode: this.prefs.team1Flag,
      effort: this.team1Effort,
      stunTimer: this.team1Stun,
      time: this.elapsed,
    });

    const rightAnchor = renderArenaContender(ctx, {
      team: 2,
      x: geom.rightCharX,
      y: geom.arenaY,
      scale: geom.charScale,
      color: c2,
      label: this.prefs.team2Label,
      theme: this.prefs.theme,
      footballKit: this.prefs.footballKit,
      animeStyle: this.prefs.animeStyle,
      flagCode: this.prefs.team2Flag,
      effort: this.team2Effort,
      stunTimer: this.team2Stun,
      time: this.elapsed,
    });

    // 5. Cuerda / Línea de Fuerza Eléctrica + Balón/Esfera Central
    const ballX = this.getBallX(geom);
    const ballY = (leftAnchor.y + rightAnchor.y) * 0.5 - 4;
    this.renderEnergyRope(ctx, leftAnchor, rightAnchor, ballX, ballY, c1, c2);

    // Rayos de energía Ultimate / Mega Push
    this.renderBeams(ctx);

    renderCenterSphere(
      ctx,
      ballX,
      ballY,
      geom.ballRadius,
      this.prefs.theme,
      c1,
      c2,
      this.ballPos,
      this.ballSpin,
      this.ballEnergyBoost,
      this.elapsed,
    );

    // 6. Ondas expansivas, lluvia de sabotaje, chispas y burbujas con avatares
    this.renderShockwaves(ctx);
    this.renderSabotageRain(ctx);
    this.renderParticles(ctx);
    this.renderFloatingBubbles(ctx);

    ctx.restore();
  }

  private renderSplitBackdrop(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    geom: ReturnType<VersusArenaEngine['getArenaGeometry']>,
    c1: string,
    c2: string,
  ): void {
    const midX = geom.centerX + this.ballPos * (w * 0.08);

    // Base oscura profunda
    ctx.fillStyle = '#070a14';
    ctx.fillRect(0, 0, w, h);

    // Mitad izquierda (Equipo 1)
    const leftGrad = ctx.createRadialGradient(
      w * 0.22,
      h * 0.36,
      20,
      w * 0.22,
      h * 0.42,
      Math.max(w, h) * 0.65,
    );
    leftGrad.addColorStop(0, hexToRgba(c1, 0.42));
    leftGrad.addColorStop(0.55, hexToRgba(c1, 0.14));
    leftGrad.addColorStop(1, 'rgba(7, 10, 20, 0.96)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, midX + 80, h);

    // Mitad derecha (Equipo 2)
    const rightGrad = ctx.createRadialGradient(
      w * 0.78,
      h * 0.36,
      20,
      w * 0.78,
      h * 0.42,
      Math.max(w, h) * 0.65,
    );
    rightGrad.addColorStop(0, hexToRgba(c2, 0.42));
    rightGrad.addColorStop(0.55, hexToRgba(c2, 0.14));
    rightGrad.addColorStop(1, 'rgba(7, 10, 20, 0.96)');
    ctx.fillStyle = rightGrad;
    ctx.fillRect(midX - 80, 0, w - midX + 80, h);

    // Reflectores de estadio desde las esquinas superiores
    const drawSpotlight = (ox: number, tx: number, color: string): void => {
      const grad = ctx.createLinearGradient(ox, 0, tx, geom.arenaY);
      grad.addColorStop(0, hexToRgba(color, 0.28));
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(ox - 24, 0);
      ctx.lineTo(ox + 24, 0);
      ctx.lineTo(tx + 130, geom.arenaY + 50);
      ctx.lineTo(tx - 130, geom.arenaY + 50);
      ctx.closePath();
      ctx.fill();
    };
    const sweep = Math.sin(this.elapsed * 0.9) * 55;
    drawSpotlight(w * 0.14, geom.leftCharX + sweep, c1);
    drawSpotlight(w * 0.86, geom.rightCharX - sweep, c2);

    // Grieta energética divisoria vertical en el centro
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(midX, 0);
    for (let y = 0; y <= geom.horizonY; y += 26) {
      const jitter = Math.sin(y * 0.06 + this.elapsed * 8) * 5;
      ctx.lineTo(midX + jitter, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private renderCrowdAndBanners(
    ctx: CanvasRenderingContext2D,
    w: number,
    geom: ReturnType<VersusArenaEngine['getArenaGeometry']>,
    c1: string,
    c2: string,
  ): void {
    const baseY = geom.horizonY + 18;
    const halfW = w * 0.5;

    // Gradas traseras oscuras
    ctx.fillStyle = 'rgba(6, 9, 18, 0.78)';
    ctx.fillRect(0, baseY - 62, w, 68);

    // Banderines colgantes de ambos bandos
    const drawBanner = (bx: number, color: string, side: TeamId): void => {
      const sway = Math.sin(this.elapsed * 3.5 + bx * 0.04) * 5;
      ctx.fillStyle = hexToRgba(color, 0.34);
      ctx.beginPath();
      ctx.moveTo(bx - 16, baseY - 62);
      ctx.lineTo(bx + 16, baseY - 62);
      ctx.lineTo(bx + 12 + sway, baseY - 14);
      ctx.lineTo(bx + sway, baseY - 4);
      ctx.lineTo(bx - 12 + sway, baseY - 14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = hexToRgba(color, 0.65);
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Pequeña estrella en el estandarte
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.arc(bx + sway * 0.4, baseY - 36, side === 1 ? 3.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    };

    for (let i = 1; i <= 4; i += 1) {
      drawBanner(halfW * (i / 5), c1, 1);
      drawBanner(halfW + halfW * (i / 5), c2, 2);
    }

    // Siluetas animadas de la multitud saltando y agitando banderas
    for (const person of this.crowd) {
      const px =
        person.side === 1 ? person.relX * (halfW - 18) : halfW + 18 + person.relX * (halfW - 18);
      const teamBoost = person.side === 1 ? this.team1Effort : this.team2Effort;
      const jump = Math.abs(Math.sin(this.elapsed * (person.speed + teamBoost * 4) + person.phase)) * (6 + teamBoost * 11);
      const py = baseY - person.row * 10 - jump;
      const teamColor = person.side === 1 ? c1 : c2;

      ctx.fillStyle = person.row === 0 ? 'rgba(12, 17, 30, 0.94)' : 'rgba(18, 26, 46, 0.85)';
      // Cuerpo silueta
      ctx.beginPath();
      ctx.arc(px, py - person.height * 0.65, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(px, py - person.height * 0.15, 11, person.height * 0.55, 0, Math.PI, Math.PI * 2);
      ctx.fill();

      // Brillo de borde con el color del equipo
      ctx.strokeStyle = hexToRgba(teamColor, 0.45 + teamBoost * 0.35);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(px, py - person.height * 0.65, 6.8, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();

      // Bandera pequeña ondeando en la multitud
      if (person.hasFlag) {
        const wave = Math.sin(this.elapsed * 7 + person.phase) * 5;
        ctx.strokeStyle = 'rgba(226,232,240,0.5)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(px + 6, py - person.height * 0.45);
        ctx.lineTo(px + 10 + wave * 0.3, py - person.height * 1.35);
        ctx.stroke();

        ctx.fillStyle = hexToRgba(teamColor, 0.8);
        ctx.beginPath();
        ctx.moveTo(px + 10 + wave * 0.3, py - person.height * 1.35);
        ctx.lineTo(px + 26 + wave, py - person.height * 1.2);
        ctx.lineTo(px + 10 + wave * 0.3, py - person.height * 1.0);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private renderArenaFloorAndTrack(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    geom: ReturnType<VersusArenaEngine['getArenaGeometry']>,
    c1: string,
    c2: string,
  ): void {
    const floorTop = geom.horizonY + 14;
    const floorH = h - floorTop;

    // Piso temático
    const floorGrad = ctx.createLinearGradient(0, floorTop, 0, h);
    if (this.prefs.theme === 'football') {
      floorGrad.addColorStop(0, '#0a291b');
      floorGrad.addColorStop(0.45, '#11442c');
      floorGrad.addColorStop(1, '#071c12');
    } else if (this.prefs.theme === 'anime') {
      floorGrad.addColorStop(0, '#161124');
      floorGrad.addColorStop(0.5, '#1d1532');
      floorGrad.addColorStop(1, '#0a0714');
    } else {
      floorGrad.addColorStop(0, '#0c1324');
      floorGrad.addColorStop(0.5, '#111b33');
      floorGrad.addColorStop(1, '#060a14');
    }
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorTop, w, floorH);

    // Tinte de bando sobre cada lado del suelo
    const leftFloorTint = ctx.createLinearGradient(0, floorTop, geom.centerX, floorTop);
    leftFloorTint.addColorStop(0, hexToRgba(c1, 0.22));
    leftFloorTint.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = leftFloorTint;
    ctx.fillRect(0, floorTop, geom.centerX, floorH);

    const rightFloorTint = ctx.createLinearGradient(geom.centerX, floorTop, w, floorTop);
    rightFloorTint.addColorStop(0, 'rgba(0,0,0,0)');
    rightFloorTint.addColorStop(1, hexToRgba(c2, 0.22));
    ctx.fillStyle = rightFloorTint;
    ctx.fillRect(geom.centerX, floorTop, w - geom.centerX, floorH);

    // Cuadrícula en perspectiva 3D o líneas de cancha de fútbol
    ctx.save();
    ctx.strokeStyle =
      this.prefs.theme === 'football' ? 'rgba(255,255,255,0.22)' : 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = this.prefs.theme === 'football' ? 2.2 : 1.2;

    // Líneas horizontales de profundidad
    for (let i = 1; i <= 6; i += 1) {
      const t = i / 6;
      const y = floorTop + floorH * (t * t);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Líneas radiales en perspectiva
    for (let i = -5; i <= 5; i += 1) {
      const topX = geom.centerX + i * (w * 0.085);
      const botX = geom.centerX + i * (w * 0.22);
      ctx.beginPath();
      ctx.moveTo(topX, floorTop);
      ctx.lineTo(botX, h);
      ctx.stroke();
    }

    // Círculo central de estadio (en Fútbol y Arena)
    ctx.strokeStyle =
      this.prefs.theme === 'football' ? 'rgba(255,255,255,0.38)' : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(
      geom.centerX,
      geom.arenaY + 62 * geom.charScale,
      110 * geom.charScale,
      30 * geom.charScale,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();

    // Carril de Meta de Empuje en el suelo (Zona Extrema Izquierda vs Zona Extrema Derecha)
    const trackY = geom.arenaY + 64 * geom.charScale;
    const goalGlow = 0.55 + Math.sin(this.elapsed * 5) * 0.25;

    ctx.save();
    // Línea central del carril
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(geom.trackLeftX, trackY);
    ctx.lineTo(geom.trackRightX, trackY);
    ctx.stroke();

    // Marcador central 0
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(geom.centerX, trackY - 12);
    ctx.lineTo(geom.centerX, trackY + 12);
    ctx.stroke();

    // Meta Extrema Izquierda (WIN Equipo 1)
    ctx.fillStyle = hexToRgba(c1, goalGlow);
    ctx.beginPath();
    ctx.ellipse(geom.trackLeftX, trackY, 16, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Meta Extrema Derecha (WIN Equipo 2)
    ctx.fillStyle = hexToRgba(c2, goalGlow);
    ctx.beginPath();
    ctx.ellipse(geom.trackRightX, trackY, 16, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Etiquetas sutiles de WIN / GOL en los extremos del carril
    ctx.font = '800 11px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    const goalWord = this.prefs.theme === 'football' ? 'GOL' : 'WIN';
    ctx.fillText(goalWord, geom.trackLeftX, trackY + 22);
    ctx.fillText(goalWord, geom.trackRightX, trackY + 22);
    ctx.restore();
  }

  private renderEnergyRope(
    ctx: CanvasRenderingContext2D,
    left: { x: number; y: number },
    right: { x: number; y: number },
    ballX: number,
    ballY: number,
    c1: string,
    c2: string,
  ): void {
    const drawSegment = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      color: string,
      effort: number,
    ): void => {
      const segs = 14;
      const amp = 2.5 + effort * 7.5;

      // Halo exterior de la cuerda de fuerza
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = hexToRgba(color, 0.55 + effort * 0.35);
      ctx.lineWidth = 10 + effort * 6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      for (let i = 1; i < segs; i += 1) {
        const t = i / segs;
        const px = x1 + (x2 - x1) * t;
        const py =
          y1 +
          (y2 - y1) * t +
          Math.sin(t * Math.PI) * Math.sin(this.elapsed * 24 + t * 12) * amp;
        ctx.lineTo(px, py);
      }
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Núcleo blanco brillante
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      // Arco eléctrico secundario
      if (effort > 0.15) {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        for (let i = 1; i < 9; i += 1) {
          const t = i / 9;
          const px = x1 + (x2 - x1) * t;
          const py = y1 + (y2 - y1) * t + (Math.random() - 0.5) * (14 * effort);
          ctx.lineTo(px, py);
        }
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawSegment(left.x, left.y, ballX, ballY, c1, this.team1Effort);
    drawSegment(ballX, ballY, right.x, right.y, c2, this.team2Effort);
  }

  private renderBeams(ctx: CanvasRenderingContext2D): void {
    for (const beam of this.beams) {
      const alpha = Math.max(0, 1 - beam.life / beam.maxLife);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = hexToRgba(beam.color, alpha * 0.72);
      ctx.lineWidth = beam.width * (0.6 + alpha * 0.6);
      ctx.beginPath();
      ctx.moveTo(beam.fromX, beam.fromY);
      ctx.lineTo(beam.toX, beam.toY);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255,255,255,${(alpha * 0.9).toFixed(3)})`;
      ctx.lineWidth = beam.width * 0.34 * alpha;
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderShockwaves(ctx: CanvasRenderingContext2D): void {
    for (const sw of this.shockwaves) {
      const alpha = Math.max(0, 1 - sw.life / sw.maxLife);
      ctx.save();
      ctx.strokeStyle = hexToRgba(sw.color, alpha * 0.85);
      ctx.lineWidth = sw.lineWidth * alpha;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderSabotageRain(ctx: CanvasRenderingContext2D): void {
    for (const s of this.sabotagePieces) {
      const alpha = Math.max(0, 1 - s.life / s.maxLife);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.fillRect(-s.size * 0.5, -s.size * 0.32, s.size, s.size * 0.64);
      ctx.restore();
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      if (p.shape === 'rect') {
        ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
      } else if (p.shape === 'star') {
        ctx.beginPath();
        for (let i = 0; i < 10; i += 1) {
          const r = i % 2 === 0 ? p.size : p.size * 0.42;
          const a = (i * Math.PI) / 5;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private renderFloatingBubbles(ctx: CanvasRenderingContext2D): void {
    for (const b of this.bubbles) {
      const t = b.life / b.maxLife;
      const popIn = Math.min(1, t * 7);
      const fadeOut = t > 0.7 ? Math.max(0, (1 - t) / 0.3) : 1;
      const alpha = popIn * fadeOut;
      const sc = b.scale * (0.7 + 0.3 * popIn);

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(sc, sc);
      ctx.globalAlpha = alpha;

      const avatarR = b.isMega ? 20 : 14;
      const pillH = avatarR * 2 + 6;
      ctx.font = b.isMega
        ? '800 13px "Inter", sans-serif'
        : '700 11px "Inter", sans-serif';
      const textWidth = Math.max(
        ctx.measureText(b.label).width,
        ctx.measureText(b.pointsText).width,
      );
      const pillW = avatarR * 2 + textWidth + 24;

      // Fondo píldora cristal oscuro con borde del equipo
      ctx.fillStyle = 'rgba(10, 15, 30, 0.9)';
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.isMega ? 2.6 : 1.8;
      ctx.beginPath();
      ctx.roundRect(-pillW * 0.5, -pillH * 0.5, pillW, pillH, pillH * 0.5);
      ctx.fill();
      ctx.stroke();

      // Avatar circular
      const ax = -pillW * 0.5 + avatarR + 4;
      const ay = 0;
      const cached = b.avatarUrl ? this.avatarCache.get(b.avatarUrl) : undefined;
      if (cached && cached !== 'error') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(ax, ay, avatarR - 1, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(cached, ax - avatarR + 1, ay - avatarR + 1, (avatarR - 1) * 2, (avatarR - 1) * 2);
        ctx.restore();
      } else {
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(ax, ay, avatarR - 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${Math.round(avatarR * 0.9)}px "Chakra Petch", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((b.label.replace(/^@/, '')[0] ?? 'T').toUpperCase(), ax, ay + 1);
      }

      // Nombre + Puntos
      const tx = ax + avatarR + 8;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      ctx.font = b.isMega ? '800 12px "Inter", sans-serif' : '700 11px "Inter", sans-serif';
      ctx.fillText(b.label.slice(0, 16), tx, -6);

      ctx.fillStyle = b.isMega ? '#fde047' : b.color;
      ctx.font = b.isMega
        ? '900 13px "Chakra Petch", sans-serif'
        : '800 11px "Chakra Petch", sans-serif';
      ctx.fillText(b.pointsText, tx, 8);

      ctx.restore();
    }
  }
}
