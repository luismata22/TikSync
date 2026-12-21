/**
 * Motor de audio procedural (Web Audio API) sin archivos externos para Subway Runner TikTok.
 * Genera efectos arcade en tiempo real para movimientos, trenes, sabotajes anime y poderes.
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
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state === 'suspended') return null;
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.14,
    delaySec = 0,
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + durationSec);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  private playNoise(durationSec: number, gainPeak = 0.16, filterFreq = 850, delaySec = 0): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);
    source.stop(now + durationSec + 0.02);
  }

  public playLaneSwitch(): void {
    this.playTone(260, 420, 0.08, 'triangle', 0.08);
  }

  public playJump(): void {
    this.playTone(230, 620, 0.16, 'sine', 0.12);
  }

  public playRoll(): void {
    this.playTone(320, 140, 0.14, 'sawtooth', 0.08);
  }

  public playCoin(): void {
    this.playTone(980, 1480, 0.09, 'sine', 0.09);
    this.playTone(1480, 1980, 0.09, 'triangle', 0.07, 0.045);
  }

  public playTrainHorn(): void {
    this.playTone(185, 180, 0.42, 'sawtooth', 0.12);
    this.playTone(233, 228, 0.42, 'sawtooth', 0.11);
    this.playTone(185, 178, 0.36, 'sawtooth', 0.1, 0.48);
    this.playTone(233, 226, 0.36, 'sawtooth', 0.09, 0.48);
  }

  public playMeteor(): void {
    this.playTone(420, 58, 0.65, 'sawtooth', 0.16);
    this.playNoise(0.55, 0.24, 520, 0.18);
  }

  public playExplosion(): void {
    this.playNoise(0.45, 0.28, 460);
    this.playTone(130, 38, 0.42, 'square', 0.16);
  }

  public playHulkSmash(): void {
    this.playTone(120, 42, 0.5, 'sawtooth', 0.2);
    this.playNoise(0.4, 0.26, 360, 0.06);
  }

  public playRhinoCharge(): void {
    this.playTone(150, 92, 0.3, 'sawtooth', 0.14);
    this.playNoise(0.32, 0.18, 620, 0.05);
  }

  public playTornado(): void {
    this.playNoise(0.6, 0.16, 1200);
    this.playTone(240, 520, 0.55, 'sine', 0.08);
  }

  public playPowerUp(): void {
    this.playTone(440, 660, 0.14, 'triangle', 0.12, 0);
    this.playTone(660, 880, 0.16, 'triangle', 0.12, 0.1);
    this.playTone(880, 1320, 0.24, 'sine', 0.13, 0.2);
  }

  public playShieldBlock(): void {
    this.playTone(720, 1240, 0.18, 'sine', 0.16);
    this.playTone(480, 960, 0.22, 'triangle', 0.12, 0.05);
  }

  public playCrash(): void {
    this.playNoise(0.3, 0.22, 650);
    this.playTone(220, 62, 0.28, 'sawtooth', 0.18);
  }

  public playKuramaHeal(): void {
    this.playTone(360, 720, 0.25, 'sine', 0.14, 0);
    this.playTone(540, 1080, 0.3, 'triangle', 0.13, 0.12);
    this.playTone(720, 1440, 0.35, 'sine', 0.12, 0.24);
  }

  /** Sonido inicial cuando arranca la cuenta regresiva de Win */
  public playCountdownStart(): void {
    const ctx = this.getContext();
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
    const ctx = this.getContext();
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
    const ctx = this.getContext();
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

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.01, 0.22, 'triangle', 0.14, idx * 0.11);
    });
  }
}
