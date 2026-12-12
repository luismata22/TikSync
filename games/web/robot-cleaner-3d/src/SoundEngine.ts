/**
 * Sintetizador de audio procedural mediante Web Audio API para Robot Cleaner 3D.
 * Genera motor dinámico de aspiradora, atasco mecánico, turbo, mopa, escudo,
 * explosión de espuma, caída de productos y fanfarrias de victoria sin MP3 externos.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  private motorOsc: OscillatorNode | null = null;
  private motorSubOsc: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(nextMuted: boolean): void {
    this.muted = nextMuted;
    if (this.motorGain && this.ctx) {
      this.motorGain.gain.setTargetAtTime(nextMuted ? 0 : 0.018, this.ctx.currentTime, 0.06);
    }
  }

  public unlock(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createWhiteNoiseBuffer(this.ctx, 1.2);
      this.initVacuumMotorHum(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public updateVacuumMotor(
    speedRatio: number,
    isTurbo: boolean,
    isJammed: boolean,
    isMop: boolean,
  ): void {
    if (
      !this.ctx ||
      !this.motorOsc ||
      !this.motorSubOsc ||
      !this.motorGain ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    if (this.muted) {
      this.motorGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const baseFreq = isJammed ? 54 : isTurbo ? 178 : isMop ? 118 : 98;
    const jitter = isJammed ? Math.sin(now * 28) * 14 : 0;
    const targetFreq = baseFreq + Math.min(1.6, Math.max(0, speedRatio)) * 42 + jitter;
    const targetVol = isJammed ? 0.014 : isTurbo ? 0.032 : 0.018;

    this.motorOsc.frequency.setTargetAtTime(targetFreq, now, 0.07);
    this.motorSubOsc.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.07);
    this.motorGain.gain.setTargetAtTime(targetVol, now, 0.08);
  }

  /** Destello suave al limpiar bastante suciedad */
  public playCleanPop(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const startFreq = 600 + Math.random() * 280;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 1.48, now + 0.065);

    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  /** Sonido de alerta de regalo/evento recibido */
  public playGiftChime(isHelp: boolean): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = isHelp ? [523.25, 659.25, 783.99, 1046.5] : [440, 392, 329.63];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isHelp ? 'triangle' : 'sawtooth';
      const t = now + idx * 0.05;
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(isHelp ? 0.08 : 0.05, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  /** Ignición de Turbo Neón */
  public playTurboIgnite(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.32);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2200, now);

    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  /** Activación de Escudo Burbuja */
  public playShieldActivate(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [392, 587.33, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.045;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, t + 0.22);

      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  /** Bloqueo de sabotaje con escudo */
  public playShieldDeflect(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(1480, now + 0.18);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  /** Explosión de espuma limpiadora (`CLEAN_BOMB`) */
  public playFoamExplosion(): void {
    const ctx = this.readyContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.58);
    filter.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.62);

    [587.33, 880, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.03);
      g.gain.setValueAtTime(0.08, now + idx * 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + idx * 0.03);
      osc.stop(now + 0.48);
    });
  }

  /** Alerta de cepillo atascado (`SOCK_JAM`) */
  public playJamAlert(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.13;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.linearRampToValueAtTime(135, t + 0.1);

      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.115);
    }
  }

  /** Salpicadura de barro / impacto de producto caído */
  public playMudSplat(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(230, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.21);

    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  /** Confusión de ruta (`CONFUSE_PATH`) */
  public playConfuseWarble(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.linearRampToValueAtTime(290, now + 0.12);
    osc.frequency.linearRampToValueAtTime(520, now + 0.24);
    osc.frequency.linearRampToValueAtTime(310, now + 0.36);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  /** Fanfarria de nivel completado o meta de Wins alcanzada */
  public playVictoryFanfare(isGrandGoal: boolean): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const melody = isGrandGoal
      ? [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51]
      : [523.25, 659.25, 783.99, 1046.5];

    melody.forEach((freq, idx) => {
      const t = now + idx * 0.095;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      const dur = idx === melody.length - 1 ? 0.48 : 0.14;
      gain.gain.setValueAtTime(0.13, t);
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

  private createWhiteNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      channel[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private initVacuumMotorHum(ctx: AudioContext): void {
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.value = 98;

    sub.type = 'sine';
    sub.frequency.value = 49;

    filter.type = 'lowpass';
    filter.frequency.value = 260;

    gain.gain.value = this.muted ? 0 : 0.016;

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain).connect(ctx.destination);

    osc.start();
    sub.start();

    this.motorOsc = osc;
    this.motorSubOsc = sub;
    this.motorGain = gain;
  }
}
