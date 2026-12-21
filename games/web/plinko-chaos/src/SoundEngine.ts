/**
 * Sintetizador arcade procedural para Plinko Caos VS mediante Web Audio API.
 * Cero dependencias de archivos MP3 externos y limitación suave anti-saturación para lluvias de 20 bolas.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private lastPegSoundMs = 0;

  // Escala pentatónica arcade brillante (Do mayor / La menor brillante)
  private readonly pegScale = [
    523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98,
  ];

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
  }

  public unlock(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 1.0);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  /** Destello musical al rebotar una bola contra una clavija */
  public playPegBounce(rowRatio: number, isGiant = false): void {
    const nowPerf = performance.now();
    if (nowPerf - this.lastPegSoundMs < 26) return;
    this.lastPegSoundMs = nowPerf;

    const ctx = this.readyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, rowRatio));
    const idx = Math.min(
      this.pegScale.length - 1,
      Math.floor(clamped * this.pegScale.length),
    );
    const baseFreq = (this.pegScale[idx] ?? 659.25) * (isGiant ? 0.55 : 1);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isGiant ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * (isGiant ? 0.72 : 1.18), now + 0.065);

    gain.gain.setValueAtTime(isGiant ? 0.095 : 0.048, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (isGiant ? 0.13 : 0.075));

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (isGiant ? 0.14 : 0.08));
  }

  /** Lanzamiento de bola normal o dorada */
  public playBallDrop(isGold = false): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isGold ? 640 : 420, now);
    osc.frequency.exponentialRampToValueAtTime(isGold ? 980 : 280, now + 0.085);

    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  /** Bola gigante pesada */
  public playGiantBallSpawn(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [196, 293.66, 392, 587.33].forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1400;

      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  /** Ranura ganadora (+1 / +3 WINS) */
  public playSlotWin(big = false): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = big ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880];

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.05;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(big ? 0.095 : 0.068, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  /** Ranura x2 MULTIPLICADOR o activación de tablero x2 */
  public playMultiplierPowerup(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880, 1108.73];

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.23);
    });
  }

  /** JACKPOT (+10 WINS) */
  public playJackpot(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const melody = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];

    melody.forEach((freq, idx) => {
      const t = now + idx * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      const dur = idx === melody.length - 1 ? 0.42 : 0.16;
      gain.gain.setValueAtTime(0.115, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
  }

  /** Explosión de bomba / castigo (-2 WINS o Reiniciar Racha) */
  public playBombPenalty(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Golpe sub-grave descendente
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.34);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.37);

    // Ruido de explosión filtrado
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1200, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.32);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.14, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      noise.connect(filter).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.35);
    }
  }

  /** Imán Jackpot activado */
  public playMagnetActivate(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.32);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  /** Mezclar casillas (SHUFFLE_SLOTS) */
  public playShuffle(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [340, 480, 390, 560].forEach((freq, idx) => {
      const t = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.045, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.065);
    });
  }

  /** Pulso de gravedad inversa hacia arriba (REVERSE_GRAVITY_PULSE) */
  public playReverseGravity(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.36);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(600, now);
    filter.frequency.exponentialRampToValueAtTime(2200, now + 0.36);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  /** Encoger Jackpot (SHRINK_JACKPOT) */
  public playShrinkSabotage(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.28);

    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.31);
  }

  /** Sonido inicial cuando arranca la cuenta regresiva de Win */
  public playCountdownStart(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const t = now + idx * 0.06;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  /** Pulso de suspenso de cada segundo durante la cuenta regresiva de Win */
  public playCountdownTick(isUrgent: boolean): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isUrgent ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isUrgent ? 987.77 : 740, now);
    osc.frequency.exponentialRampToValueAtTime(isUrgent ? 1174.66 : 620, now + 0.075);
    gain.gain.setValueAtTime(isUrgent ? 0.11 : 0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /** Alarma de interrupción cuando un sabotaje cancela la cuenta regresiva de Win */
  public playWinInterrupted(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [
      { f0: 540, f1: 210, delay: 0 },
      { f0: 440, f1: 150, delay: 0.14 },
    ].forEach(({ f0, f1, delay }) => {
      const t = now + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + 0.13);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1400;

      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);

      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  /** Fanfarria al alcanzar la Meta de Wins */
  public playGoalFanfare(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51, 1567.98];

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      const dur = idx === notes.length - 1 ? 0.5 : 0.16;
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
  }

  private readyContext(): AudioContext | null {
    if (this.muted) return null;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }
}
