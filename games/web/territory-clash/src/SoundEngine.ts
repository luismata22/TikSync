/**
 * Motor de audio arcade sintetizado mediante Web Audio API (sin dependencias ni archivos externos).
 * Produce impactos de empuje, súper empujes, carga de multiplicador X4/X12, sabotaje rival,
 * alerta de dominio (>70%) y fanfarria de victoria.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;
  private lastChatSoundMs = 0;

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
      void ctx.resume().catch(() => {});
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainPeak: number,
    delaySec = 0,
  ): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freqStart), now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.02, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  /** Golpe ligero por comentario del chat (limitado a ~14/seg para evitar saturación). */
  public playChatPush(isLeft: boolean): void {
    if (this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastChatSoundMs < 70) return;
    this.lastChatSoundMs = nowMs;

    const base = isLeft ? 420 : 510;
    this.playTone(base, base * 1.28, 0.085, 'triangle', 0.08);
  }

  /** Empuje estándar (+20). */
  public playPushSmall(isLeft: boolean): void {
    const base = isLeft ? 280 : 340;
    this.playTone(base, base * 1.65, 0.14, 'sawtooth', 0.11);
    this.playTone(130, 70, 0.12, 'sine', 0.14);
  }

  /** Súper empuje (+100) con destello energético. */
  public playSuperPush(isLeft: boolean): void {
    const root = isLeft ? 330 : 392;
    this.playTone(160, 58, 0.22, 'sine', 0.22);
    this.playTone(root, root * 2.0, 0.2, 'sawtooth', 0.12);
    this.playTone(root * 1.5, root * 2.4, 0.18, 'triangle', 0.1, 0.06);
  }

  /** Carga de multiplicador (X4 / X8 / X12 ⚡). */
  public playMultiplierCharge(multiplier: number): void {
    const notes = multiplier >= 8 ? [523, 659, 784, 1046, 1318] : [440, 554, 659, 880];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.06, 0.16, 'triangle', 0.13, idx * 0.055);
    });
  }

  /** Invasión masiva (+1,000) con bajo sísmico y acorde épico. */
  public playMegaInvasion(): void {
    this.playTone(150, 42, 0.45, 'sawtooth', 0.24);
    this.playTone(95, 38, 0.5, 'sine', 0.26);
    const chord = [392, 494, 587, 784, 988];
    chord.forEach((freq, i) => {
      this.playTone(freq, freq * 1.04, 0.34, 'triangle', 0.11, 0.05 + i * 0.045);
    });
  }

  /** Sabotaje / retroceso rival (-300). */
  public playShrinkRival(): void {
    this.playTone(640, 170, 0.24, 'sawtooth', 0.14);
    this.playTone(420, 110, 0.26, 'square', 0.09, 0.05);
  }

  /** Alerta de dominio (>70% de territorio). */
  public playDominatingAlert(): void {
    this.playTone(587, 880, 0.16, 'sawtooth', 0.12, 0);
    this.playTone(740, 1174, 0.22, 'sawtooth', 0.13, 0.12);
  }

  /** Fanfarria de victoria de ronda o campeón final. */
  public playVictoryFanfare(isGrandChampion: boolean): void {
    const melody = isGrandChampion
      ? [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5]
      : [523.25, 659.25, 783.99, 1046.5];

    melody.forEach((freq, i) => {
      const dur = i === melody.length - 1 ? 0.52 : 0.16;
      const delay = i * 0.11;
      this.playTone(freq, freq, dur, 'triangle', 0.16, delay);
      this.playTone(freq * 0.5, freq * 0.5, dur, 'sawtooth', 0.07, delay);
    });
  }
}
