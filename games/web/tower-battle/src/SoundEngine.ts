/**
 * Motor de efectos de sonido sintetizados con Web Audio API (sin archivos externos).
 * Incluye sonidos para apilar bloque, combo/ráfaga grande, mega bloque, demolición y fanfarria de victoria.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;
  private lastBlockSoundAt = 0;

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
      void ctx.resume().catch(() => {
        // Ignorar hasta la próxima interacción del usuario
      });
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
  ): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freqStart), now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.015, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  private playNoiseBurst(durationSec: number, volume: number, delaySec = 0): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;

    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / sampleCount, 1.4);
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + durationSec);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);
    source.stop(now + durationSec + 0.02);
  }

  /** Apilar bloque individual (chat o +20) con tono sutilmente ascendente según altura. */
  public playBlockStack(team: 1 | 2, pitchBoost = 0): void {
    const nowMs = performance.now();
    if (nowMs - this.lastBlockSoundAt < 45) return;
    this.lastBlockSoundAt = nowMs;

    const base = team === 1 ? 310 : 370;
    const freq = Math.min(920, base + (pitchBoost % 16) * 18);
    this.playTone(freq, freq * 1.24, 0.095, 'triangle', 0.13);
    this.playTone(freq * 0.5, freq * 0.48, 0.07, 'sine', 0.08);
  }

  /** Combo grande (+100 ráfaga láser, +500 mega-bloque dorado, +2000 lluvia masiva). */
  public playComboBig(tier: 'burst' | 'mega' | 'rain'): void {
    if (tier === 'burst') {
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((n, idx) => {
        this.playTone(n, n * 1.06, 0.12, 'sawtooth', 0.09, idx * 0.045);
      });
      return;
    }

    if (tier === 'mega') {
      const chord = [523.25, 659.25, 783.99, 1046.5];
      chord.forEach((n, idx) => {
        this.playTone(n, n * 1.03, 0.28, 'triangle', 0.13, idx * 0.055);
      });
      this.playTone(130.81, 196, 0.3, 'sine', 0.16, 0);
      return;
    }

    // Lluvia masiva (+2,000)
    const arpeggio = [392, 493.88, 587.33, 783.99, 987.77, 1174.66];
    arpeggio.forEach((n, idx) => {
      this.playTone(n, n * 1.04, 0.22, 'triangle', 0.12, idx * 0.05);
    });
    this.playTone(196, 392, 0.35, 'sawtooth', 0.08, 0.05);
  }

  /** Lanzamiento de ataque y demolición de bloques rivales (-300). */
  public playDemolitionLaunch(): void {
    this.playTone(680, 190, 0.28, 'sawtooth', 0.1);
  }

  public playDemolitionImpact(): void {
    this.playNoiseBurst(0.36, 0.28, 0);
    this.playTone(150, 42, 0.34, 'sawtooth', 0.22, 0);
    this.playTone(92, 34, 0.38, 'sine', 0.24, 0.02);
  }

  /** Sonido inicial cuando arranca la cuenta regresiva de Win */
  public playCountdownStart(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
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

  /** Pulso de suspenso de cada segundo durante la cuenta regresiva de Win */
  public playCountdownTick(isUrgent: boolean): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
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

  /** Alarma de interrupción cuando un ataque o acción rival cancela la cuenta regresiva de Win */
  public playWinInterrupted(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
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

  /** Fanfarria triunfal al ganar una Copa/Ronda o alcanzar la meta total de Copas. */
  public playVictoryFanfare(isGrandChampion = false): void {
    const melody = isGrandChampion
      ? [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.51]
      : [523.25, 659.25, 783.99, 1046.5];

    melody.forEach((note, idx) => {
      const start = idx * 0.11;
      const dur = idx === melody.length - 1 ? 0.55 : 0.18;
      this.playTone(note, note, dur, 'triangle', 0.15, start);
      this.playTone(note * 0.5, note * 0.5, dur, 'sine', 0.11, start);
    });
  }
}
