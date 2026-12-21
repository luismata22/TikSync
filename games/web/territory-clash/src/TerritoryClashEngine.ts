import {
  drawAnimatedFanCrowd,
  drawPushingFighter,
  hexToRgba,
  shadeHex,
} from './CharacterRenderer';
import type { SoundEngine } from './SoundEngine';
import type {
  RoundVictoryPayload,
  TeamSide,
  TerritoryActionKey,
  TerritoryPreferences,
  TerritorySnapshot,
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
  life: number;
  maxLife: number;
  gravity: number;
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

interface FloatingBadge {
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext: string;
  color: string;
  avatarImg: HTMLImageElement | null;
  initial: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rotation: number;
  vRot: number;
  life: number;
}

export interface TerritoryClashEngineOptions {
  canvas: HTMLCanvasElement;
  sound: SoundEngine;
  prefs: TerritoryPreferences;
  onSnapshot: (snapshot: TerritorySnapshot) => void;
  onRoundVictory: (victory: RoundVictoryPayload) => void;
  onWinInterrupted?: (payload: WinInterruptedPayload) => void;
}

const DOMINATING_THRESHOLD = 0.7;

export class TerritoryClashEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sound: SoundEngine;
  private prefs: TerritoryPreferences;
  private readonly onSnapshot: (snapshot: TerritorySnapshot) => void;
  private readonly onRoundVictory: (victory: RoundVictoryPayload) => void;
  private readonly onWinInterrupted?: (payload: WinInterruptedPayload) => void;

  private width = 1280;
  private height = 720;
  private dpr = 1;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private elapsed = 0;

  // Estado de la ronda
  private leftScore = 0;
  private rightScore = 0;
  private leftWins = 0;
  private rightWins = 0;
  private roundNumber = 1;

  // Física de resorte (spring) para la frontera divisoria (0..1, 0.5 = centro)
  private borderRatio = 0.5;
  private borderVelocity = 0;
  private targetRatio = 0.5;

  // Multiplicadores temporales (X4 -> X8 -> X12 ⚡ por 12s)
  private leftMultiplier = 1;
  private leftMultiplierTimer = 0;
  private rightMultiplier = 1;
  private rightMultiplierTimer = 0;

  // Estado visual de combate
  private leftEffort = 0;
  private rightEffort = 0;
  private leftImpactPulse = 0;
  private rightImpactPulse = 0;
  private leftHurtTimer = 0;
  private rightHurtTimer = 0;
  private borderFlash = 0;
  private shakeIntensity = 0;
  private dominatingTeam: TeamSide | null = null;
  private isCelebrating = false;
  private celebrationTimer = 0;

  // Temporizador Central de Win (suspenso al dominar el 100%)
  private isCountdownActive = false;
  private winTimerRemainingSec = 0;
  private lastCountdownWholeSecond = -1;
  private pendingWinnerSide: TeamSide | null = null;

  // Partículas, ondas y avatares
  private readonly sparks: SparkParticle[] = [];
  private readonly shockwaves: ShockwaveRing[] = [];
  private readonly badges: FloatingBadge[] = [];
  private readonly confetti: ConfettiPiece[] = [];
  private readonly avatarCache = new Map<string, HTMLImageElement | null>();

  private lastSnapshotEmitMs = 0;

  constructor(options: TerritoryClashEngineOptions) {
    this.canvas = options.canvas;
    const context = this.canvas.getContext('2d');
    if (!context) {
      throw new Error('No se pudo inicializar el contexto 2D de Canvas.');
    }
    this.ctx = context;
    this.sound = options.sound;
    this.prefs = options.prefs;
    this.onSnapshot = options.onSnapshot;
    this.onRoundVictory = options.onRoundVictory;
    this.onWinInterrupted = options.onWinInterrupted;

    this.leftWins = options.prefs.leftWins;
    this.rightWins = options.prefs.rightWins;
    this.roundNumber = options.prefs.roundNumber;

    this.handleResize();
    this.emitSnapshot(true);
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    const tick = (now: number): void => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
      this.lastFrameMs = now;
      this.update(dt, now);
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

  public updatePreferences(next: TerritoryPreferences): void {
    this.prefs = next;
    if (this.isCountdownActive && this.winTimerRemainingSec > this.prefs.winTimerDurationSec) {
      this.winTimerRemainingSec = this.prefs.winTimerDurationSec;
      this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
    }
    if (!this.prefs.winTimerEnabled && this.isCountdownActive && this.pendingWinnerSide) {
      const winner = this.pendingWinnerSide;
      this.cancelWinCountdown();
      this.triggerRoundVictory(winner);
      return;
    }
    this.recomputeTargetRatio();
    this.emitSnapshot(true);
  }

  public handleResize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(320, Math.floor(rect.height || window.innerHeight));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
  }

  public resetRound(keepWins = true): void {
    this.leftScore = 0;
    this.rightScore = 0;
    this.borderRatio = 0.5;
    this.borderVelocity = 0;
    this.targetRatio = 0.5;
    this.leftMultiplier = 1;
    this.leftMultiplierTimer = 0;
    this.rightMultiplier = 1;
    this.rightMultiplierTimer = 0;
    this.leftEffort = 0;
    this.rightEffort = 0;
    this.leftImpactPulse = 0;
    this.rightImpactPulse = 0;
    this.leftHurtTimer = 0;
    this.rightHurtTimer = 0;
    this.dominatingTeam = null;
    this.isCelebrating = false;
    this.celebrationTimer = 0;
    this.cancelWinCountdown();

    if (!keepWins) {
      this.leftWins = 0;
      this.rightWins = 0;
      this.roundNumber = 1;
    }

    this.emitSnapshot(true);
  }

  public handleChatComment(comment: string, viewer: ViewerAttribution): TeamSide | null {
    if (this.isCelebrating) return null;
    const normalized = this.normalizeText(comment);
    if (!normalized) return null;

    const leftTokens = this.collectMatchTokens(this.prefs.leftKeyword, this.prefs.leftName);
    const rightTokens = this.collectMatchTokens(this.prefs.rightKeyword, this.prefs.rightName);

    const matchedLeft = leftTokens.some((tok) => this.matchesComment(normalized, tok));
    const matchedRight = rightTokens.some((tok) => this.matchesComment(normalized, tok));

    if (matchedLeft && !matchedRight) {
      this.applyPoints('left', this.prefs.chatPoints, viewer, 'chat');
      return 'left';
    }
    if (matchedRight && !matchedLeft) {
      this.applyPoints('right', this.prefs.chatPoints, viewer, 'chat');
      return 'right';
    }
    return null;
  }

  public triggerAction(
    actionKey: TerritoryActionKey,
    viewer: ViewerAttribution,
    params: Record<string, unknown> = {},
  ): void {
    if (this.isCelebrating) return;

    const readNum = (key: string, fallback: number): number => {
      const raw = params[key];
      return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
    };

    const side: TeamSide = actionKey.startsWith('LEFT_') ? 'left' : 'right';

    switch (actionKey) {
      case 'LEFT_PUSH_20':
      case 'RIGHT_PUSH_20': {
        const pts = Math.max(1, Math.round(readNum('points', 20)));
        this.applyPoints(side, pts, viewer, 'push20');
        break;
      }
      case 'LEFT_PUSH_100':
      case 'RIGHT_PUSH_100': {
        const pts = Math.max(1, Math.round(readNum('points', 100)));
        this.applyPoints(side, pts, viewer, 'push100');
        break;
      }
      case 'LEFT_MULTIPLIER_X4':
      case 'RIGHT_MULTIPLIER_X4': {
        const mult = Math.max(2, Math.round(readNum('multiplier', 4)));
        const dur = Math.max(4, Math.min(60, readNum('duration', 12)));
        this.activateMultiplier(side, mult, dur, viewer);
        break;
      }
      case 'LEFT_MEGA_INVASION_1000':
      case 'RIGHT_MEGA_INVASION_1000': {
        const pts = Math.max(50, Math.round(readNum('points', 1000)));
        this.applyPoints(side, pts, viewer, 'mega1000');
        break;
      }
      case 'LEFT_SHRINK_RIVAL_300':
      case 'RIGHT_SHRINK_RIVAL_300': {
        const dmg = Math.max(10, Math.round(readNum('damage', 300)));
        this.applyShrinkRival(side, dmg, viewer);
        break;
      }
    }
  }

  private activateMultiplier(
    side: TeamSide,
    increment: number,
    durationSec: number,
    viewer: ViewerAttribution,
  ): void {
    const interruptedSide = this.consumeInterruptIfRival(side);

    let nextMult: number;
    if (side === 'left') {
      if (this.leftMultiplierTimer > 0) {
        this.leftMultiplier = Math.min(12, this.leftMultiplier + increment);
      } else {
        this.leftMultiplier = Math.min(12, increment);
      }
      this.leftMultiplierTimer = durationSec;
      this.leftEffort = 1;
      this.leftImpactPulse = 1;
      nextMult = this.leftMultiplier;
    } else {
      if (this.rightMultiplierTimer > 0) {
        this.rightMultiplier = Math.min(12, this.rightMultiplier + increment);
      } else {
        this.rightMultiplier = Math.min(12, increment);
      }
      this.rightMultiplierTimer = durationSec;
      this.rightEffort = 1;
      this.rightImpactPulse = 1;
      nextMult = this.rightMultiplier;
    }

    this.borderFlash = 1;
    this.shakeIntensity = Math.max(this.shakeIntensity, 9);
    this.sound.playMultiplierCharge(nextMult);

    const bx = this.borderRatio * this.width;
    const cy = this.getClashY();
    this.spawnShockwave(bx, cy, '#fde047', 230, 8);
    this.spawnBurstSparks(bx, cy, 34, '#fde047', side === 'left' ? 1 : -1);
    this.spawnViewerBadge(side, viewer, `X${nextMult} ⚡`, `${Math.round(durationSec)}s`, '#fde047', 1.2);

    if (interruptedSide) {
      this.finalizeWinInterruption(interruptedSide, viewer);
    }
    this.emitSnapshot(true);
  }

  private applyShrinkRival(
    attacker: TeamSide,
    damage: number,
    viewer: ViewerAttribution,
  ): void {
    const interruptedSide = this.consumeInterruptIfRival(attacker);
    const rival: TeamSide = attacker === 'left' ? 'right' : 'left';
    const mult = attacker === 'left' ? this.leftMultiplier : this.rightMultiplier;
    const effectiveDamage = Math.round(damage * (mult > 1 ? 1.25 : 1));

    if (rival === 'left') {
      this.leftScore = Math.max(0, this.leftScore - effectiveDamage);
      // Si el rival ya estaba en 0, convertir parte en avance del atacante para asegurar retroceso visual
      if (this.leftScore === 0) {
        this.rightScore += Math.round(effectiveDamage * 0.65);
      }
      this.leftHurtTimer = 1.6;
      this.rightImpactPulse = 1;
      this.rightEffort = 1;
      this.borderVelocity -= 0.72;
    } else {
      this.rightScore = Math.max(0, this.rightScore - effectiveDamage);
      if (this.rightScore === 0) {
        this.leftScore += Math.round(effectiveDamage * 0.65);
      }
      this.rightHurtTimer = 1.6;
      this.leftImpactPulse = 1;
      this.leftEffort = 1;
      this.borderVelocity += 0.72;
    }

    this.borderFlash = 0.9;
    this.shakeIntensity = Math.max(this.shakeIntensity, 14);
    this.sound.playShrinkRival();

    const bx = this.borderRatio * this.width;
    const cy = this.getClashY();
    this.spawnShockwave(bx, cy, '#f97316', 240, 8);
    this.spawnBurstSparks(bx, cy, 38, '#fb923c', attacker === 'left' ? 1 : -1);
    this.spawnViewerBadge(
      rival,
      viewer,
      `-${effectiveDamage.toLocaleString('en-US')}`,
      'RETROCESO!',
      '#f97316',
      1.15,
    );

    if (interruptedSide) {
      this.finalizeWinInterruption(interruptedSide, viewer);
    } else {
      this.recomputeTargetRatio();
      this.checkRoundWin();
    }
    this.emitSnapshot(true);
  }

  private applyPoints(
    side: TeamSide,
    basePoints: number,
    viewer: ViewerAttribution,
    kind: 'chat' | 'push20' | 'push100' | 'mega1000',
  ): void {
    const interruptedSide = this.consumeInterruptIfRival(side);
    const mult = side === 'left' ? this.leftMultiplier : this.rightMultiplier;
    const totalPoints = Math.max(1, Math.round(basePoints * mult));

    if (side === 'left') {
      this.leftScore += totalPoints;
      this.leftEffort = Math.min(1, this.leftEffort + (kind === 'chat' ? 0.25 : 0.75));
      this.leftImpactPulse = Math.max(this.leftImpactPulse, kind === 'chat' ? 0.35 : 1);
      if (kind === 'mega1000') this.rightHurtTimer = Math.max(this.rightHurtTimer, 1.8);
    } else {
      this.rightScore += totalPoints;
      this.rightEffort = Math.min(1, this.rightEffort + (kind === 'chat' ? 0.25 : 0.75));
      this.rightImpactPulse = Math.max(this.rightImpactPulse, kind === 'chat' ? 0.35 : 1);
      if (kind === 'mega1000') this.leftHurtTimer = Math.max(this.leftHurtTimer, 1.8);
    }

    const dir = side === 'left' ? 1 : -1;
    const bx = this.borderRatio * this.width;
    const cy = this.getClashY();
    const color = side === 'left' ? this.prefs.leftColor : this.prefs.rightColor;

    if (kind === 'chat') {
      this.borderVelocity += dir * 0.14;
      this.spawnBurstSparks(bx, cy, 6, '#ffffff', dir);
      this.sound.playChatPush(side === 'left');
      this.spawnViewerBadge(
        side,
        viewer,
        `+${totalPoints.toLocaleString('en-US')}`,
        mult > 1 ? `X${mult} ⚡` : '',
        color,
        0.86,
      );
    } else if (kind === 'push20') {
      this.borderVelocity += dir * 0.36;
      this.borderFlash = Math.max(this.borderFlash, 0.55);
      this.shakeIntensity = Math.max(this.shakeIntensity, 5);
      this.spawnShockwave(bx, cy, color, 145, 5);
      this.spawnBurstSparks(bx, cy, 18, '#fef08a', dir);
      this.sound.playPushSmall(side === 'left');
      this.spawnViewerBadge(
        side,
        viewer,
        `+${totalPoints.toLocaleString('en-US')}`,
        mult > 1 ? `EMPUJE X${mult}` : 'EMPUJE!',
        color,
        1.0,
      );
    } else if (kind === 'push100') {
      this.borderVelocity += dir * 0.62;
      this.borderFlash = 1;
      this.shakeIntensity = Math.max(this.shakeIntensity, 12);
      this.spawnShockwave(bx, cy, '#ffffff', 220, 7);
      this.spawnShockwave(bx, cy, color, 170, 5);
      this.spawnBurstSparks(bx, cy, 34, '#ffffff', dir);
      this.sound.playSuperPush(side === 'left');
      this.spawnViewerBadge(
        side,
        viewer,
        `+${totalPoints.toLocaleString('en-US')}`,
        'SÚPER EMPUJE ⚡',
        '#fde047',
        1.14,
      );
    } else {
      // mega1000: invasión masiva con lluvia de partículas y temblor de pantalla
      this.borderVelocity += dir * 1.15;
      this.borderFlash = 1.4;
      this.shakeIntensity = Math.max(this.shakeIntensity, 22);
      this.spawnShockwave(bx, cy, '#fde047', 340, 10);
      this.spawnShockwave(bx, cy, color, 260, 8);
      this.spawnBurstSparks(bx, cy, 65, '#fde047', dir);
      this.spawnParticleRain(side, color, 48);
      this.sound.playMegaInvasion();
      this.spawnViewerBadge(
        side,
        viewer,
        `+${totalPoints.toLocaleString('en-US')}`,
        'MEGA INVASIÓN 🔥',
        '#fde047',
        1.32,
      );
    }

    if (interruptedSide) {
      this.finalizeWinInterruption(interruptedSide, viewer);
    } else {
      this.recomputeTargetRatio();
      this.checkRoundWin();
    }
    this.emitSnapshot(true);
  }

  private consumeInterruptIfRival(actingSide: TeamSide): TeamSide | null {
    if (!this.isCountdownActive || !this.pendingWinnerSide) return null;
    if (actingSide === this.pendingWinnerSide) return null;
    const interrupted = this.pendingWinnerSide;
    this.cancelWinCountdown();
    this.sound.playWinInterrupted();
    this.shakeIntensity = Math.max(this.shakeIntensity, 16);
    return interrupted;
  }

  private finalizeWinInterruption(interruptedSide: TeamSide, viewer: ViewerAttribution): void {
    const goal = Math.max(100, this.prefs.pushGoalPoints);
    const minDrop = Math.max(Math.round(goal * 0.08), 10);

    if (interruptedSide === 'left') {
      if (this.leftScore - this.rightScore >= goal) {
        this.leftScore = Math.max(0, this.rightScore + goal - minDrop);
      }
      this.borderVelocity = Math.min(this.borderVelocity, -0.58);
      this.leftHurtTimer = Math.max(this.leftHurtTimer, 1.0);
    } else {
      if (this.rightScore - this.leftScore >= goal) {
        this.rightScore = Math.max(0, this.leftScore + goal - minDrop);
      }
      this.borderVelocity = Math.max(this.borderVelocity, 0.58);
      this.rightHurtTimer = Math.max(this.rightHurtTimer, 1.0);
    }

    this.recomputeTargetRatio();
    this.onWinInterrupted?.({
      interruptedSide,
      interruptedTeamName:
        interruptedSide === 'left' ? this.prefs.leftName : this.prefs.rightName,
      interruptorName: viewer.displayName || viewer.username || 'espectador',
    });
  }

  private recomputeTargetRatio(): void {
    const goal = Math.max(100, this.prefs.pushGoalPoints);
    const diff = this.leftScore - this.rightScore;
    const raw = 0.5 + (diff / goal) * 0.5;
    this.targetRatio = Math.max(0, Math.min(1, raw));
  }

  private startWinCountdown(winner: TeamSide): void {
    this.isCountdownActive = true;
    this.pendingWinnerSide = winner;
    this.winTimerRemainingSec = this.prefs.winTimerDurationSec;
    this.lastCountdownWholeSecond = Math.ceil(this.winTimerRemainingSec);
    this.sound.playCountdownStart();
    this.emitSnapshot(true);
  }

  private cancelWinCountdown(): void {
    this.isCountdownActive = false;
    this.pendingWinnerSide = null;
    this.winTimerRemainingSec = 0;
    this.lastCountdownWholeSecond = -1;
  }

  private checkRoundWin(): void {
    if (this.isCelebrating) return;
    let candidate: TeamSide | null = null;
    if (this.targetRatio >= 1) {
      candidate = 'left';
    } else if (this.targetRatio <= 0) {
      candidate = 'right';
    }
    if (!candidate) return;

    if (this.prefs.winTimerEnabled) {
      if (!this.isCountdownActive) {
        this.startWinCountdown(candidate);
      }
    } else {
      this.triggerRoundVictory(candidate);
    }
  }

  private triggerRoundVictory(winner: TeamSide): void {
    this.cancelWinCountdown();
    this.isCelebrating = true;
    this.celebrationTimer = 3.2;
    this.targetRatio = winner === 'left' ? 1 : 0;
    this.borderVelocity = winner === 'left' ? 1.8 : -1.8;
    this.shakeIntensity = 20;

    const completedRound = this.roundNumber;
    if (winner === 'left') {
      this.leftWins += 1;
    } else {
      this.rightWins += 1;
    }

    const reachedTargetWins =
      this.leftWins >= this.prefs.targetWins || this.rightWins >= this.prefs.targetWins;
    this.roundNumber += 1;

    this.sound.playVictoryFanfare(reachedTargetWins);
    this.spawnVictoryConfetti(winner === 'left' ? this.prefs.leftColor : this.prefs.rightColor);

    this.onRoundVictory({
      winner,
      winnerName: winner === 'left' ? this.prefs.leftName : this.prefs.rightName,
      leftWins: this.leftWins,
      rightWins: this.rightWins,
      completedRound,
      nextRound: this.roundNumber,
      targetWins: this.prefs.targetWins,
      reachedTargetWins,
    });

    this.emitSnapshot(true);
  }

  private update(dt: number, nowMs: number): void {
    this.elapsed += dt;

    // Física de resorte (spring-damper) para la frontera divisoria
    const stiffness = this.isCelebrating ? 28 : 42;
    const damping = this.isCelebrating ? 7.5 : 8.2;
    const force = (this.targetRatio - this.borderRatio) * stiffness;
    this.borderVelocity += force * dt;
    this.borderVelocity *= Math.exp(-damping * dt);
    this.borderRatio += this.borderVelocity * dt;
    this.borderRatio = Math.max(0.02, Math.min(0.98, this.borderRatio));
    if (this.isCelebrating) {
      if (this.targetRatio >= 1) this.borderRatio = Math.min(1, this.borderRatio + dt * 0.45);
      if (this.targetRatio <= 0) this.borderRatio = Math.max(0, this.borderRatio - dt * 0.45);
    }

    // Detectar estado DOMINATING!! (>70%)
    const prevDom = this.dominatingTeam;
    if (this.borderRatio >= DOMINATING_THRESHOLD) {
      this.dominatingTeam = 'left';
    } else if (1 - this.borderRatio >= DOMINATING_THRESHOLD) {
      this.dominatingTeam = 'right';
    } else {
      this.dominatingTeam = null;
    }
    if (this.dominatingTeam && this.dominatingTeam !== prevDom && !this.isCelebrating) {
      this.sound.playDominatingAlert();
    }

    // Multiplicadores temporales
    if (this.leftMultiplierTimer > 0) {
      this.leftMultiplierTimer = Math.max(0, this.leftMultiplierTimer - dt);
      if (this.leftMultiplierTimer === 0) this.leftMultiplier = 1;
    }
    if (this.rightMultiplierTimer > 0) {
      this.rightMultiplierTimer = Math.max(0, this.rightMultiplierTimer - dt);
      if (this.rightMultiplierTimer === 0) this.rightMultiplier = 1;
    }

    // Decaimiento de pulsos de combate
    this.leftEffort = Math.max(0, this.leftEffort - dt * 0.65);
    this.rightEffort = Math.max(0, this.rightEffort - dt * 0.65);
    this.leftImpactPulse = Math.max(0, this.leftImpactPulse - dt * 3.8);
    this.rightImpactPulse = Math.max(0, this.rightImpactPulse - dt * 3.8);
    this.leftHurtTimer = Math.max(0, this.leftHurtTimer - dt);
    this.rightHurtTimer = Math.max(0, this.rightHurtTimer - dt);
    this.borderFlash = Math.max(0, this.borderFlash - dt * 2.8);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 36);

    // Temporizador Central de Win (cuenta regresiva de suspenso)
    if (this.isCountdownActive && !this.isCelebrating && this.pendingWinnerSide) {
      this.winTimerRemainingSec = Math.max(0, this.winTimerRemainingSec - dt);
      const wholeSec = Math.ceil(this.winTimerRemainingSec);
      if (wholeSec > 0 && wholeSec !== this.lastCountdownWholeSecond) {
        this.lastCountdownWholeSecond = wholeSec;
        this.sound.playCountdownTick(wholeSec <= 5);
        this.emitSnapshot(true);
      }
      if (this.winTimerRemainingSec <= 0) {
        const winner = this.pendingWinnerSide;
        this.cancelWinCountdown();
        this.triggerRoundVictory(winner);
      }
    }

    // Celebración de fin de ronda -> reinicia frontera al 50%
    if (this.isCelebrating) {
      this.celebrationTimer -= dt;
      if (this.celebrationTimer <= 0) {
        const shouldResetSeries =
          this.leftWins >= this.prefs.targetWins || this.rightWins >= this.prefs.targetWins;
        this.resetRound(!shouldResetSeries);
      }
    }

    // Chispas ambientales en la línea de choque
    if (!this.isCelebrating && Math.random() < dt * 28) {
      const bx = this.borderRatio * this.width;
      const cy = this.getClashY();
      this.sparks.push({
        x: bx + (Math.random() - 0.5) * 6,
        y: cy + (Math.random() - 0.5) * 54,
        vx: (Math.random() - 0.5) * 210,
        vy: -50 - Math.random() * 140,
        size: 2.2 + Math.random() * 3.2,
        color: Math.random() < 0.5 ? '#ffffff' : '#fde047',
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.65,
        gravity: 340,
      });
    }

    // Actualizar chispas
    for (let i = this.sparks.length - 1; i >= 0; i -= 1) {
      const p = this.sparks[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // Actualizar ondas de choque
    for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
      const sw = this.shockwaves[i]!;
      sw.life -= dt;
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const prog = 1 - sw.life / sw.maxLife;
      sw.radius = sw.maxRadius * (0.15 + prog * 0.85);
    }

    // Actualizar badges flotantes de espectadores
    for (let i = this.badges.length - 1; i >= 0; i -= 1) {
      const b = this.badges[i]!;
      b.life -= dt;
      if (b.life <= 0) {
        this.badges.splice(i, 1);
        continue;
      }
      b.y += b.vy * dt;
      b.vy *= Math.exp(-1.2 * dt);
    }

    // Actualizar confeti
    for (let i = this.confetti.length - 1; i >= 0; i -= 1) {
      const c = this.confetti[i]!;
      c.life -= dt;
      if (c.life <= 0) {
        this.confetti.splice(i, 1);
        continue;
      }
      c.vy += 420 * dt;
      c.vx *= Math.exp(-0.5 * dt);
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rotation += c.vRot * dt;
    }

    if (nowMs - this.lastSnapshotEmitMs >= 80) {
      this.emitSnapshot(false);
      this.lastSnapshotEmitMs = nowMs;
    }
  }

  private getClashY(): number {
    const isPortrait = this.height > this.width;
    return isPortrait ? this.height * 0.53 : this.height * 0.58;
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Temblor de cámara en impactos grandes
    if (this.shakeIntensity > 0.2) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity;
      const sy = (Math.random() - 0.5) * this.shakeIntensity;
      ctx.translate(sx, sy);
    }

    const w = this.width;
    const h = this.height;
    const isPortrait = h > w;
    const borderX = Math.max(0, Math.min(w, this.borderRatio * w));
    const clashY = this.getClashY();
    const groundY = clashY + (isPortrait ? 52 : 66);

    // 1. Dos bloques vibrantes de territorio (Izquierdo vs Derecho)
    this.drawTerritoryBlock('left', 0, borderX, w, h, clashY);
    this.drawTerritoryBlock('right', borderX, w, w, h, clashY);

    // 2. Piso de escenario estilizado (sutil perspectiva arcade)
    this.drawArenaFloor(borderX, groundY, w, h);

    // 3. Multitud animada de fans con banderas y pancartas en cada bloque
    drawAnimatedFanCrowd(ctx, {
      side: 'left',
      xStart: 0,
      xEnd: borderX,
      groundY,
      height: h,
      teamColor: this.prefs.leftColor,
      teamName: this.prefs.leftName,
      excitement: this.leftEffort + (this.leftMultiplier > 1 ? 0.45 : 0),
      isDominating: this.dominatingTeam === 'left',
      time: this.elapsed,
      isPortrait,
    });

    drawAnimatedFanCrowd(ctx, {
      side: 'right',
      xStart: borderX,
      xEnd: w,
      groundY,
      height: h,
      teamColor: this.prefs.rightColor,
      teamName: this.prefs.rightName,
      excitement: this.rightEffort + (this.rightMultiplier > 1 ? 0.45 : 0),
      isDominating: this.dominatingTeam === 'right',
      time: this.elapsed,
      isPortrait,
    });

    // 4. Personajes principales frente a frente empujándose en la frontera
    const baseUnit = Math.min(w, h) / 620;
    const baseScale = Math.max(0.68, Math.min(1.42, baseUnit * (isPortrait ? 1.05 : 1.18)));
    const leftScale = baseScale * (0.76 + this.borderRatio * 0.54);
    const rightScale = baseScale * (0.76 + (1 - this.borderRatio) * 0.54);

    if (borderX > 26) {
      drawPushingFighter(ctx, {
        side: 'left',
        borderX,
        clashY,
        scale: leftScale,
        teamColor: this.prefs.leftColor,
        teamName: this.prefs.leftName,
        theme: this.prefs.theme,
        footballKit: this.prefs.footballKit,
        flagCode: this.prefs.leftFlag,
        effort: this.leftEffort,
        impactPulse: this.leftImpactPulse,
        hurtTimer: this.leftHurtTimer,
        multiplier: this.leftMultiplier,
        isDominating: this.dominatingTeam === 'left',
        time: this.elapsed,
      });
    }

    if (w - borderX > 26) {
      drawPushingFighter(ctx, {
        side: 'right',
        borderX,
        clashY,
        scale: rightScale,
        teamColor: this.prefs.rightColor,
        teamName: this.prefs.rightName,
        theme: this.prefs.theme,
        footballKit: this.prefs.footballKit,
        flagCode: this.prefs.rightFlag,
        effort: this.rightEffort,
        impactPulse: this.rightImpactPulse,
        hurtTimer: this.rightHurtTimer,
        multiplier: this.rightMultiplier,
        isDominating: this.dominatingTeam === 'right',
        time: this.elapsed,
      });
    }

    // 5. Línea central luminosa de energía con chispas y núcleo de choque
    if (borderX > 2 && borderX < w - 2) {
      this.drawEnergyBorder(borderX, clashY, h);
    }

    // 6. Badge ardiente DOMINATING!! sobre el territorio dominante (>70%)
    if (this.dominatingTeam && !this.isCelebrating) {
      this.drawDominatingBadge(this.dominatingTeam, borderX, w, clashY, isPortrait);
    }

    // 7. Ondas de choque, chispas, avatares flotantes y confeti
    this.drawShockwaves();
    this.drawSparks();
    this.drawViewerBadges();
    this.drawConfetti();

    ctx.restore();
  }

  private drawTerritoryBlock(
    side: TeamSide,
    xStart: number,
    xEnd: number,
    fullW: number,
    fullH: number,
    clashY: number,
  ): void {
    const bw = xEnd - xStart;
    if (bw <= 0) return;

    const ctx = this.ctx;
    const baseColor = side === 'left' ? this.prefs.leftColor : this.prefs.rightColor;
    const isDom = this.dominatingTeam === side;
    const mult = side === 'left' ? this.leftMultiplier : this.rightMultiplier;

    ctx.save();
    ctx.beginPath();
    ctx.rect(xStart, 0, bw, fullH);
    ctx.clip();

    // Gradiente sólido y vibrante del bloque
    const grad = ctx.createLinearGradient(xStart, 0, xEnd, fullH);
    grad.addColorStop(0, shadeHex(baseColor, 26));
    grad.addColorStop(0.55, baseColor);
    grad.addColorStop(1, shadeHex(baseColor, -42));
    ctx.fillStyle = grad;
    ctx.fillRect(xStart, 0, bw, fullH);

    // Rayos rotativos tipo cómic/arcade detrás del bloque
    const rayOriginX = side === 'left' ? xEnd - Math.min(bw * 0.45, 220) : xStart + Math.min(bw * 0.45, 220);
    const rayOriginY = clashY - 20;
    const maxRay = Math.max(fullW, fullH) * 1.1;
    const rayCount = 12;
    const rotSpeed = isDom ? 0.34 : 0.14;
    ctx.fillStyle = isDom ? 'rgba(255, 245, 180, 0.12)' : 'rgba(255, 255, 255, 0.08)';

    for (let i = 0; i < rayCount; i += 1) {
      const a0 = (i / rayCount) * Math.PI * 2 + this.elapsed * rotSpeed * (side === 'left' ? 1 : -1);
      const a1 = a0 + (Math.PI / rayCount) * 0.55;
      ctx.beginPath();
      ctx.moveTo(rayOriginX, rayOriginY);
      ctx.lineTo(rayOriginX + Math.cos(a0) * maxRay, rayOriginY + Math.sin(a0) * maxRay);
      ctx.lineTo(rayOriginX + Math.cos(a1) * maxRay, rayOriginY + Math.sin(a1) * maxRay);
      ctx.closePath();
      ctx.fill();
    }

    // Aura ardiente al superar 70% de dominio
    if (isDom) {
      const pulse = 0.22 + Math.sin(this.elapsed * 7) * 0.08;
      const fireGrad = ctx.createLinearGradient(0, fullH, 0, 0);
      fireGrad.addColorStop(0, `rgba(251, 146, 60, ${pulse + 0.14})`);
      fireGrad.addColorStop(0.45, `rgba(250, 204, 21, ${pulse * 0.6})`);
      fireGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = fireGrad;
      ctx.fillRect(xStart, 0, bw, fullH);
    }

    // Destellos eléctricos cuando hay multiplicador activo (X4 / X8 / X12)
    if (mult > 1) {
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.48)';
      ctx.lineWidth = 2.5;
      for (let b = 0; b < 3; b += 1) {
        const boltY = fullH * (0.24 + b * 0.22) + Math.sin(this.elapsed * 12 + b * 2) * 18;
        ctx.beginPath();
        ctx.moveTo(xStart, boltY);
        const segs = 6;
        for (let s = 1; s <= segs; s += 1) {
          const px = xStart + (bw * s) / segs;
          const py = boltY + Math.sin(this.elapsed * 24 + s * 2.7 + b) * 16;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    }

    // Marca de agua gigante con el porcentaje de dominio al fondo
    const pct = Math.round((bw / fullW) * 100);
    if (bw > 120) {
      ctx.font = `900 ${Math.min(130, Math.max(46, bw * 0.24))}px "Chakra Petch", sans-serif`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${pct}%`, xStart + bw * 0.5, clashY - 95);
    }

    ctx.restore();
  }

  private drawArenaFloor(borderX: number, groundY: number, w: number, h: number): void {
    const ctx = this.ctx;
    ctx.save();

    // Banda de suelo con contraste para anclar a los personajes
    const floorGrad = ctx.createLinearGradient(0, groundY, 0, h);
    floorGrad.addColorStop(0, 'rgba(8, 12, 24, 0.34)');
    floorGrad.addColorStop(1, 'rgba(8, 12, 24, 0.66)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, groundY, w, h - groundY);

    // Línea brillante de horizonte del suelo
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(w, groundY);
    ctx.stroke();

    // Resplandor bajo la línea central
    const glow = ctx.createRadialGradient(borderX, groundY, 4, borderX, groundY, 110);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.75)');
    glow.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(borderX - 110, groundY - 26, 220, 60);

    ctx.restore();
  }

  private drawEnergyBorder(borderX: number, clashY: number, h: number): void {
    const ctx = this.ctx;
    const flash = this.borderFlash;

    ctx.save();

    // Resplandor exterior de la frontera
    const beamW = 26 + flash * 26;
    const beamGrad = ctx.createLinearGradient(borderX - beamW, 0, borderX + beamW, 0);
    beamGrad.addColorStop(0, 'rgba(255,255,255,0)');
    beamGrad.addColorStop(0.35, `rgba(250, 204, 21, ${0.42 + flash * 0.35})`);
    beamGrad.addColorStop(0.5, `rgba(255, 255, 255, ${0.95})`);
    beamGrad.addColorStop(0.65, `rgba(250, 204, 21, ${0.42 + flash * 0.35})`);
    beamGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(borderX - beamW, 0, beamW * 2, h);

    // Núcleo blanco vertical luminoso
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(borderX - 3, 0, 6, h);

    // Rayo eléctrico animado recorriendo la frontera
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.5 + flash * 2;
    ctx.beginPath();
    const steps = 22;
    for (let i = 0; i <= steps; i += 1) {
      const py = (i / steps) * h;
      const jitter = Math.sin(this.elapsed * 28 + i * 2.1) * (4 + flash * 8);
      if (i === 0) ctx.moveTo(borderX + jitter, py);
      else ctx.lineTo(borderX + jitter, py);
    }
    ctx.stroke();

    // Núcleo explosivo en el punto exacto de choque de manos
    const orbR = 20 + Math.sin(this.elapsed * 16) * 4 + flash * 16;
    const orbGrad = ctx.createRadialGradient(borderX, clashY - 8, 2, borderX, clashY - 8, orbR * 2.1);
    orbGrad.addColorStop(0, '#ffffff');
    orbGrad.addColorStop(0.38, '#fef08a');
    orbGrad.addColorStop(0.75, 'rgba(251, 146, 60, 0.45)');
    orbGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(borderX, clashY - 8, orbR * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Destello en cruz en el punto de impacto
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    const starSize = 18 + flash * 18;
    ctx.beginPath();
    ctx.moveTo(borderX - starSize, clashY - 8);
    ctx.lineTo(borderX + starSize, clashY - 8);
    ctx.moveTo(borderX, clashY - 8 - starSize);
    ctx.lineTo(borderX, clashY - 8 + starSize);
    ctx.stroke();

    ctx.restore();
  }

  private drawDominatingBadge(
    side: TeamSide,
    borderX: number,
    w: number,
    clashY: number,
    isPortrait: boolean,
  ): void {
    const ctx = this.ctx;
    const cx = side === 'left' ? borderX * 0.5 : borderX + (w - borderX) * 0.5;
    const cy = clashY - (isPortrait ? 136 : 152);
    const pulse = 1 + Math.sin(this.elapsed * 10) * 0.065;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);
    ctx.rotate(Math.sin(this.elapsed * 6) * 0.03);

    const text = '🔥 DOMINATING!! 🔥';
    const fontSize = isPortrait ? 18 : 26;
    ctx.font = `900 ${fontSize}px "Chakra Petch", sans-serif`;
    const tw = ctx.measureText(text).width;
    const padX = isPortrait ? 16 : 24;
    const bh = isPortrait ? 38 : 48;
    const bw = tw + padX * 2;

    // Aura ardiente detrás del badge
    ctx.shadowColor = '#f97316';
    ctx.shadowBlur = 24;

    const bgGrad = ctx.createLinearGradient(-bw / 2, -bh / 2, bw / 2, bh / 2);
    bgGrad.addColorStop(0, '#dc2626');
    bgGrad.addColorStop(0.5, '#f97316');
    bgGrad.addColorStop(1, '#facc15');
    ctx.fillStyle = bgGrad;

    ctx.beginPath();
    ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 999);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 4;
    ctx.strokeText(text, 0, 1);
    ctx.fillText(text, 0, 1);

    ctx.restore();
  }

  private drawShockwaves(): void {
    const ctx = this.ctx;
    for (const sw of this.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.save();
      ctx.strokeStyle = hexToRgba(sw.color, alpha * 0.88);
      ctx.lineWidth = Math.max(1.5, sw.lineWidth * alpha);
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawSparks(): void {
    const ctx = this.ctx;
    for (const p of this.sparks) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawViewerBadges(): void {
    const ctx = this.ctx;
    for (const b of this.badges) {
      const alpha = Math.min(1, (b.life / b.maxLife) * 2.2);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(b.x, b.y);
      ctx.scale(b.scale, b.scale);

      const label = b.subtext ? `${b.text} · ${b.subtext}` : b.text;
      ctx.font = '800 13px "Chakra Petch", sans-serif';
      const tw = ctx.measureText(label).width;
      const pillW = Math.max(96, tw + 46);
      const pillH = 34;

      ctx.fillStyle = 'rgba(9, 13, 27, 0.88)';
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, 999);
      ctx.fill();
      ctx.stroke();

      // Avatar circular o inicial
      const avX = -pillW / 2 + 17;
      ctx.save();
      ctx.beginPath();
      ctx.arc(avX, 0, 12, 0, Math.PI * 2);
      ctx.clip();
      if (b.avatarImg && b.avatarImg.complete && b.avatarImg.naturalWidth > 0) {
        ctx.drawImage(b.avatarImg, avX - 12, -12, 24, 24);
      } else {
        ctx.fillStyle = b.color;
        ctx.fillRect(avX - 12, -12, 24, 24);
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 12px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.initial, avX, 0.5);
      }
      ctx.restore();

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 13px "Chakra Petch", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, -pillW / 2 + 34, 0.5);

      ctx.restore();
    }
  }

  private drawConfetti(): void {
    const ctx = this.ctx;
    for (const c of this.confetti) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, c.life);
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rotation);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }
  }

  private spawnShockwave(
    x: number,
    y: number,
    color: string,
    maxRadius: number,
    lineWidth: number,
  ): void {
    this.shockwaves.push({
      x,
      y,
      radius: 12,
      maxRadius,
      color,
      lineWidth,
      life: 0.45,
      maxLife: 0.45,
    });
  }

  private spawnBurstSparks(
    x: number,
    y: number,
    count: number,
    color: string,
    biasDir: 1 | -1,
  ): void {
    for (let i = 0; i < count; i += 1) {
      const ang = (Math.random() - 0.5) * Math.PI * 1.4;
      const spd = 120 + Math.random() * 340;
      this.sparks.push({
        x,
        y: y + (Math.random() - 0.5) * 40,
        vx: Math.cos(ang) * spd * biasDir + (Math.random() - 0.5) * 140,
        vy: Math.sin(ang) * spd - 90,
        size: 2.5 + Math.random() * 4.5,
        color: i % 3 === 0 ? '#ffffff' : color,
        life: 0.4 + Math.random() * 0.45,
        maxLife: 0.85,
        gravity: 480,
      });
    }
  }

  private spawnParticleRain(side: TeamSide, color: string, count: number): void {
    const bx = this.borderRatio * this.width;
    const xMin = side === 'left' ? 16 : Math.min(this.width - 40, bx);
    const xMax = side === 'left' ? Math.max(40, bx) : this.width - 16;
    for (let i = 0; i < count; i += 1) {
      this.sparks.push({
        x: xMin + Math.random() * Math.max(20, xMax - xMin),
        y: -10 - Math.random() * 140,
        vx: (side === 'left' ? 1 : -1) * (40 + Math.random() * 120),
        vy: 180 + Math.random() * 240,
        size: 3.5 + Math.random() * 5,
        color: i % 2 === 0 ? '#fde047' : color,
        life: 1.0 + Math.random() * 0.7,
        maxLife: 1.7,
        gravity: 220,
      });
    }
  }

  private spawnVictoryConfetti(teamColor: string): void {
    const palette = [teamColor, '#facc15', '#ffffff', '#38bdf8', '#f472b6', '#4ade80'];
    for (let i = 0; i < 160; i += 1) {
      this.confetti.push({
        x: this.width * (0.1 + Math.random() * 0.8),
        y: this.height * 0.28 + (Math.random() - 0.5) * 80,
        vx: (Math.random() - 0.5) * 520,
        vy: -240 - Math.random() * 360,
        w: 7 + Math.random() * 7,
        h: 4 + Math.random() * 5,
        color: palette[i % palette.length] ?? '#ffffff',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 14,
        life: 2.2 + Math.random() * 1.3,
      });
    }
  }

  private spawnViewerBadge(
    side: TeamSide,
    viewer: ViewerAttribution,
    text: string,
    subtext: string,
    color: string,
    scale: number,
  ): void {
    if (this.badges.length > 18) {
      this.badges.shift();
    }
    const bx = this.borderRatio * this.width;
    const offset = Math.max(58, Math.min(180, this.width * 0.14));
    const rawX =
      side === 'left'
        ? Math.max(76, bx - offset + (Math.random() - 0.5) * 50)
        : Math.min(this.width - 76, bx + offset + (Math.random() - 0.5) * 50);

    const nameClean = (viewer.displayName || viewer.username || 'U').replace(/^@+/, '');
    const initial = (nameClean[0] ?? 'U').toUpperCase();
    const avatarImg = this.resolveAvatarImage(viewer.avatarUrl);

    this.badges.push({
      x: rawX,
      y: this.getClashY() - 54 + (Math.random() - 0.5) * 32,
      vy: -78 - Math.random() * 28,
      text: `@${nameClean.slice(0, 12)} ${text}`,
      subtext,
      color,
      avatarImg,
      initial,
      life: 1.75,
      maxLife: 1.75,
      scale,
    });
  }

  private resolveAvatarImage(url?: string | null): HTMLImageElement | null {
    if (!url) return null;
    if (this.avatarCache.has(url)) {
      return this.avatarCache.get(url) ?? null;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    this.avatarCache.set(url, img);
    if (this.avatarCache.size > 120) {
      const firstKey = this.avatarCache.keys().next().value;
      if (firstKey) this.avatarCache.delete(firstKey);
    }
    return img;
  }

  private normalizeText(raw: string): string {
    return raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  private collectMatchTokens(keyword: string, name: string): string[] {
    const out = new Set<string>();
    for (const src of [keyword, name]) {
      const norm = this.normalizeText(src);
      if (norm) out.add(norm);
    }
    return Array.from(out);
  }

  private matchesComment(commentNorm: string, token: string): boolean {
    if (!token) return false;
    if (commentNorm === token) return true;
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, 'i');
    return regex.test(commentNorm);
  }

  private emitSnapshot(force: boolean): void {
    const leftPct = Math.round(this.borderRatio * 100);
    const rightPct = 100 - leftPct;
    const leader: TeamSide | null =
      this.leftScore > this.rightScore
        ? 'left'
        : this.rightScore > this.leftScore
          ? 'right'
          : null;

    const snap: TerritorySnapshot = {
      leftScore: this.leftScore,
      rightScore: this.rightScore,
      leftWins: this.leftWins,
      rightWins: this.rightWins,
      roundNumber: this.roundNumber,
      targetWins: this.prefs.targetWins,
      pushGoalPoints: this.prefs.pushGoalPoints,
      leftRatio: this.borderRatio,
      rightRatio: 1 - this.borderRatio,
      leftPercent: leftPct,
      rightPercent: rightPct,
      leftMultiplier: this.leftMultiplier,
      leftMultiplierRemaining: this.leftMultiplierTimer,
      rightMultiplier: this.rightMultiplier,
      rightMultiplierRemaining: this.rightMultiplierTimer,
      dominatingTeam: this.dominatingTeam,
      leader,
      isCelebrating: this.isCelebrating,
      winTimerEnabled: this.prefs.winTimerEnabled,
      winTimerDurationSec: this.prefs.winTimerDurationSec,
      isCountdownActive: this.isCountdownActive,
      winTimerRemainingSec: this.isCountdownActive ? this.winTimerRemainingSec : 0,
      pendingWinnerSide: this.isCountdownActive ? this.pendingWinnerSide : null,
      pendingWinnerName:
        this.isCountdownActive && this.pendingWinnerSide
          ? this.pendingWinnerSide === 'left'
            ? this.prefs.leftName
            : this.prefs.rightName
          : null,
    };

    if (force) {
      this.lastSnapshotEmitMs = performance.now();
    }
    this.onSnapshot(snap);
  }
}
