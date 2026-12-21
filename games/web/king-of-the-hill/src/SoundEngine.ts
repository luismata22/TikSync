/**
 * Motor de audio arcade/coliseo sintetizado vía Web Audio API (sin archivos externos).
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  constructor(muted = false) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public unlock(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + durationSec);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  private noiseBurst(durationSec: number, volume: number, filterFreq: number, delaySec = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(1.1, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  public playLaunch(): void {
    this.tone(240, 620, 0.14, 'triangle', 0.11);
  }

  public playCrownCapture(): void {
    this.tone(523.25, 523.25, 0.11, 'triangle', 0.16, 0);
    this.tone(659.25, 659.25, 0.11, 'triangle', 0.16, 0.07);
    this.tone(783.99, 1046.5, 0.24, 'sine', 0.18, 0.14);
  }

  public playKnockoutImpact(): void {
    this.tone(175, 48, 0.22, 'sawtooth', 0.2);
    this.noiseBurst(0.18, 0.18, 420);
  }

  public playSuperThunder(): void {
    this.noiseBurst(0.36, 0.26, 900);
    this.tone(980, 110, 0.34, 'sawtooth', 0.22, 0.02);
    this.tone(180, 42, 0.42, 'square', 0.18, 0.06);
  }

  public playShieldBlock(): void {
    this.tone(820, 1280, 0.13, 'sine', 0.16);
    this.tone(620, 420, 0.16, 'triangle', 0.12, 0.05);
  }

  public playShieldActivate(): void {
    this.tone(440, 880, 0.2, 'sine', 0.14);
    this.tone(660, 1320, 0.22, 'triangle', 0.12, 0.08);
  }

  public playSteal(): void {
    this.tone(760, 320, 0.16, 'sawtooth', 0.14);
    this.tone(420, 960, 0.2, 'triangle', 0.15, 0.12);
  }

  public playDoubleTime(): void {
    this.tone(520, 780, 0.1, 'square', 0.1, 0);
    this.tone(780, 1170, 0.12, 'square', 0.11, 0.08);
    this.tone(1040, 1560, 0.18, 'triangle', 0.13, 0.16);
  }

  public playHealWave(): void {
    this.tone(392, 784, 0.26, 'sine', 0.15, 0);
    this.tone(587.33, 1174.66, 0.3, 'triangle', 0.13, 0.07);
  }

  public playEarthquake(): void {
    this.tone(95, 34, 0.55, 'sawtooth', 0.24, 0);
    this.noiseBurst(0.55, 0.24, 210, 0.02);
    this.tone(110, 40, 0.4, 'square', 0.14, 0.18);
  }

  public playFreeze(): void {
    this.tone(1400, 1900, 0.14, 'sine', 0.12, 0);
    this.tone(1850, 980, 0.25, 'triangle', 0.13, 0.06);
    this.noiseBurst(0.22, 0.1, 3200, 0.02);
  }

  public playGiantMode(): void {
    this.tone(196, 520, 0.26, 'sawtooth', 0.16, 0);
    this.tone(293.66, 783.99, 0.3, 'triangle', 0.15, 0.1);
    this.noiseBurst(0.24, 0.14, 650, 0.05);
  }

  public playWinFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, idx) => {
      this.tone(freq, freq * 1.01, 0.24, 'triangle', 0.18, idx * 0.09);
      this.tone(freq * 0.5, freq * 0.5, 0.26, 'sine', 0.1, idx * 0.09);
    });
  }

  public playCountdownStart(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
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

  public playCountdownTick(isUrgent: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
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

  public playWinInterrupted(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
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

  public playTickUrgent(): void {
    this.tone(880, 920, 0.05, 'sine', 0.08);
  }
}
