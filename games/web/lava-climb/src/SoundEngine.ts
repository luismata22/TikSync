/**
 * Sintetizador de audio volcánico y arcade procedural vía Web Audio API para "Lava Climb TikTok".
 * Cero dependencias de archivos de audio externos y control anti-saturación.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private lastStepMs = 0;
  private lastDangerMs = 0;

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
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 1.8);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  /** Pequeño salto al pisar cada plataforma */
  public playStep(isSlippery = false): void {
    const nowPerf = performance.now();
    if (nowPerf - this.lastStepMs < 130) return;
    this.lastStepMs = nowPerf;

    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isSlippery ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(isSlippery ? 320 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(isSlippery ? 160 : 390, now + 0.075);

    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /** Salto manual arcade: suelo, doble salto aéreo o salto en pared */
  public playJump(kind: 'ground' | 'double' | 'wall' = 'ground'): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    if (kind === 'double') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.12);
      gain.gain.setValueAtTime(0.065, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    } else if (kind === 'wall') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.11);
      gain.gain.setValueAtTime(0.062, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(510, now + 0.1);
      gain.gain.setValueAtTime(0.058, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    }

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /** Plataforma frágil que se desmorona al pisarla */
  public playPlatformBreak(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.14);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /** Cambio entre modo Manual y Automático */
  public playModeSwitch(isAuto: boolean): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const notes = isAuto ? [440, 587.33] : [587.33, 440];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  /** CLIMB_BOOST_25M: Impulso energético ascendente */
  public playBoost(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const freqs = [330, 495, 660, 990];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.035;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.45, t + 0.16);
      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  /** JETPACK_FLIGHT_100M: Ignición y propulsor de cohete */
  public playJetpack(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.55);
    osc.frequency.exponentialRampToValueAtTime(420, now + 1.15);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.25);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(750, now);
      bp.frequency.exponentialRampToValueAtTime(2200, now + 0.6);
      bp.Q.value = 1.2;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.01, now);
      ng.gain.linearRampToValueAtTime(0.14, now + 0.08);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);

      noise.connect(bp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 1.4);
    }
  }

  /** COOL_DOWN_LAVA: Chorro criogénico + vapor */
  public playCryoLava(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [1560, 1280, 960, 720, 520].forEach((freq, idx) => {
      const t = now + idx * 0.05;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, t + 0.22);
      gain.gain.setValueAtTime(0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2200, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.11, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
      noise.connect(hp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.78);
    }
  }

  /** MAGIC_ESCALATOR: Acorde dorado mágico */
  public playMagicEscalator(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((f, i) => {
      const t = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  /** HEAT_SHIELD: Activación o salvación de escudo térmico */
  public playShield(saved = false): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const notes = saved ? [392, 587.33, 880, 1174.66] : [330, 440, 659.25];
    notes.forEach((freq, i) => {
      const t = now + i * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = saved ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * (saved ? 1.25 : 1.08), t + 0.25);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2400;

      gain.gain.setValueAtTime(saved ? 0.09 : 0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /** RISE_LAVA_60M: Erupción volcánica grave */
  public playLavaEruption(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.65);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
    osc.connect(lp).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.75);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'lowpass';
      bp.frequency.setValueAtTime(640, now);
      bp.frequency.exponentialRampToValueAtTime(180, now + 0.85);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.18, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.88);
      noise.connect(bp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.92);
    }
  }

  /** DROP_ANVIL: Golpe metálico pesado */
  public playAnvilCrash(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Impacto grave
    const thud = ctx.createOscillator();
    const tg = ctx.createGain();
    thud.type = 'square';
    thud.frequency.setValueAtTime(175, now);
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    tg.gain.setValueAtTime(0.16, now);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    thud.connect(tg).connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.28);

    // Timbre metálico inarmónico
    [720, 1145, 1690].forEach((freq) => {
      const clang = ctx.createOscillator();
      const cg = ctx.createGain();
      clang.type = 'triangle';
      clang.frequency.setValueAtTime(freq, now);
      cg.gain.setValueAtTime(0.06, now);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      clang.connect(cg).connect(ctx.destination);
      clang.start(now);
      clang.stop(now + 0.44);
    });
  }

  /** FREEZE_CLIMBER: Cristalización helada */
  public playFreeze(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [1380, 1840, 2240, 2760].forEach((freq, idx) => {
      const t = now + idx * 0.032;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.85, t + 0.16);
      gain.gain.setValueAtTime(0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  /** SLIPPERY_STEPS: Aceite resbaloso */
  public playOilSplash(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.15);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.28);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.31);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.33);
  }

  /** METEOR_BARRAGE: Explosión de bola de fuego */
  public playMeteorImpact(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.32);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.37);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, now);
      lp.frequency.exponentialRampToValueAtTime(220, now + 0.42);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.16, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
      noise.connect(lp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.48);
    }
  }

  /** Pulso suave de alerta cuando la lava está muy cerca (< 35m) */
  public playDangerPulse(intensity: number): void {
    const nowPerf = performance.now();
    const minInterval = intensity > 0.7 ? 420 : 760;
    if (nowPerf - this.lastDangerMs < minInterval) return;
    this.lastDangerMs = nowPerf;

    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(98 + intensity * 45, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);

    gain.gain.setValueAtTime(0.04 + intensity * 0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /** Caída en la lava */
  public playLavaBurn(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.55);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.62);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1100, now);
      bp.frequency.exponentialRampToValueAtTime(360, now + 0.65);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.15, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
      noise.connect(bp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.72);
    }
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

  /** Fanfarria de +1 WIN al alcanzar la cima */
  public playWinFanfare(): void {
    const ctx = this.readyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const melody = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51, 1567.98];

    melody.forEach((freq, idx) => {
      const t = now + idx * 0.082;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      const dur = idx === melody.length - 1 ? 0.58 : 0.17;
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
