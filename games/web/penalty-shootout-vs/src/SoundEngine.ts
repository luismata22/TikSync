/**
 * Sintetizador de audio de estadio procedural para "Penales en Vivo VS" vía Web Audio API.
 * Cero dependencias de archivos de audio externos y control anti-saturación para ráfagas rápidas.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private lastKickMs = 0;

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
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 1.4);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  /** Golpe seco de balón al patear el penal */
  public playKick(isFire = false): void {
    const nowPerf = performance.now();
    if (!isFire && nowPerf - this.lastKickMs < 55) return;
    this.lastKickMs = nowPerf;

    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isFire ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(isFire ? 230 : 165, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + (isFire ? 0.19 : 0.12));

    gain.gain.setValueAtTime(isFire ? 0.16 : 0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (isFire ? 0.21 : 0.13));

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (isFire ? 0.22 : 0.14));

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = isFire ? 'bandpass' : 'highpass';
      filter.frequency.setValueAtTime(isFire ? 900 : 1400, now);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(isFire ? 0.13 : 0.045, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + (isFire ? 0.26 : 0.06));

      noise.connect(filter).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + (isFire ? 0.28 : 0.07));
    }
  }

  /** ¡GOL! Estruendo de red + rugido del público + acorde brillante */
  public playGoal(isFire = false): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Acorde de celebración de estadio
    const notes = isFire
      ? [392, 523.25, 659.25, 783.99, 1046.5]
      : [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.04;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isFire ? 'sawtooth' : 'triangle';

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = isFire ? 2100 : 2400;

      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(isFire ? 0.08 : 0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });

    // Rugido del estadio / red vibrando
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(720, now);
      filter.frequency.linearRampToValueAtTime(1280, now + 0.25);
      filter.Q.value = 0.8;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.01, now);
      ng.gain.linearRampToValueAtTime(isFire ? 0.12 : 0.085, now + 0.07);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

      noise.connect(filter).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.58);
    }
  }

  /** Atajada del portero (guante + rebote) */
  public playSave(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.14);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1800;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.08, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

      noise.connect(filter).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.09);
    }
  }

  /** Impacto contra el Muro de Ladrillos */
  public playBrickHit(shattered = false): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(shattered ? 150 : 195, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + (shattered ? 0.28 : 0.14));

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (shattered ? 0.3 : 0.16));

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (shattered ? 0.31 : 0.17));

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = shattered ? 1500 : 950;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(shattered ? 0.14 : 0.09, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + (shattered ? 0.34 : 0.12));

      noise.connect(filter).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + (shattered ? 0.36 : 0.14));
    }
  }

  /** Congelar al portero (cristales de hielo) */
  public playFreeze(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [1180, 1560, 1980, 2340].forEach((freq, idx) => {
      const t = now + idx * 0.04;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.84, t + 0.16);

      gain.gain.setValueAtTime(0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  /** Cambio de tamaño del portero (Mini o Gigante) */
  public playSizeTransform(giant: boolean): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = giant ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(giant ? 140 : 720, now);
    osc.frequency.exponentialRampToValueAtTime(giant ? 380 : 280, now + 0.28);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1600;

    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  /** Invocar Clon de Doble Portero */
  public playCloneSpawn(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [330, 495, 660].forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  /** Ráfaga de viento lateral */
  public playWindGust(): void {
    const ctx = this.readyContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.26);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.56);
    filter.Q.value = 3.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.6);
  }

  /** Silbato de árbitro + tarjeta roja (-2 Goles) */
  public playRedCard(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Silbato con trino (LFO)
    const whistle = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    whistle.type = 'sine';
    whistle.frequency.setValueAtTime(2820, now);
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(34, now);
    lfoGain.gain.setValueAtTime(110, now);

    lfo.connect(lfoGain).connect(whistle.frequency);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.03);
    gain.gain.setValueAtTime(0.085, now + 0.24);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    whistle.connect(gain).connect(ctx.destination);
    lfo.start(now);
    whistle.start(now);
    lfo.stop(now + 0.35);
    whistle.stop(now + 0.35);

    // Buzzer grave de penalización
    const buzz = ctx.createOscillator();
    const bg = ctx.createGain();
    buzz.type = 'sawtooth';
    buzz.frequency.setValueAtTime(155, now + 0.12);
    buzz.frequency.exponentialRampToValueAtTime(92, now + 0.44);

    bg.gain.setValueAtTime(0.09, now + 0.12);
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);

    buzz.connect(bg).connect(ctx.destination);
    buzz.start(now + 0.12);
    buzz.stop(now + 0.48);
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

  /** Fanfarria de +1 WIN al completar la tanda de goles */
  public playWinFanfare(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const melody = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51, 1567.98];

    melody.forEach((freq, idx) => {
      const t = now + idx * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      const dur = idx === melody.length - 1 ? 0.55 : 0.17;
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });

    // Ovación del estadio
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 950;
      filter.Q.value = 0.65;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.01, now);
      ng.gain.linearRampToValueAtTime(0.11, now + 0.15);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

      noise.connect(filter).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 1.2);
    }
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
