import type { StreakMode } from '@tiksync/shared';

interface StreakEntry {
  lastCount: number;
  finalized: boolean;
  updatedAt: number;
}

const STALE_ENTRY_TTL_MS = 5 * 60 * 1000;
const MAX_UNITS_PER_PACKET = 50;

export interface StreakEvaluationInput {
  mappingId: string;
  userId: string;
  giftId: number;
  groupId: string;
  giftType: number;
  repeatCount: number;
  repeatEnd: boolean;
  streakMode: StreakMode;
}

export interface StreakEvaluationResult {
  /** Cantidad de ejecuciones a disparar (0 = ignorar/esperar, 1+ = ejecutar) */
  triggerUnits: number;
  /** Cantidad total que representa el evento para mostrar en el resumen */
  effectiveRepeatCount: number;
}

/**
 * Controla las rachas (streaks) de regalos tipo `giftType === 1` en TikTok Live
 * para evitar ejecuciones duplicadas según el `streakMode` configurado por regla.
 */
export class StreakTracker {
  private readonly entries = new Map<string, StreakEntry>();

  public evaluate(input: StreakEvaluationInput): StreakEvaluationResult {
    this.pruneStaleEntries();

    const safeRepeatCount = Math.max(1, input.repeatCount);

    // Regalos que NO son en racha (giftType !== 1): se disparan inmediatamente una vez
    if (input.giftType !== 1) {
      return {
        triggerUnits: 1,
        effectiveRepeatCount: safeRepeatCount,
      };
    }

    const key = `${input.mappingId}:${input.userId}:${input.giftId}:${input.groupId || 'default'}`;
    const now = Date.now();
    const existing = this.entries.get(key);

    if (input.streakMode === 'ON_REPEAT_END') {
      // Esperar hasta que la racha termine (repeatEnd === true)
      if (!input.repeatEnd) {
        this.entries.set(key, {
          lastCount: Math.max(existing?.lastCount ?? 0, safeRepeatCount),
          finalized: false,
          updatedAt: now,
        });
        return { triggerUnits: 0, effectiveRepeatCount: safeRepeatCount };
      }

      // Evitar doble ejecución si TikTok reenvía el paquete final de la misma racha
      if (existing?.finalized) {
        return { triggerUnits: 0, effectiveRepeatCount: safeRepeatCount };
      }

      this.entries.set(key, {
        lastCount: safeRepeatCount,
        finalized: true,
        updatedAt: now,
      });

      return {
        triggerUnits: 1,
        effectiveRepeatCount: safeRepeatCount,
      };
    }

    // Modo PER_UNIT: calcular delta respecto al último conteo procesado
    const previousCount = existing?.lastCount ?? 0;
    const rawDelta = safeRepeatCount - previousCount;

    if (rawDelta <= 0) {
      if (input.repeatEnd && existing) {
        existing.finalized = true;
        existing.updatedAt = now;
      }
      return { triggerUnits: 0, effectiveRepeatCount: safeRepeatCount };
    }

    const cappedDelta = Math.min(rawDelta, MAX_UNITS_PER_PACKET);
    this.entries.set(key, {
      lastCount: safeRepeatCount,
      finalized: input.repeatEnd,
      updatedAt: now,
    });

    return {
      triggerUnits: cappedDelta,
      effectiveRepeatCount: 1,
    };
  }

  public reset(): void {
    this.entries.clear();
  }

  private pruneStaleEntries(): void {
    if (this.entries.size < 200) {
      return;
    }
    const cutoff = Date.now() - STALE_ENTRY_TTL_MS;
    for (const [key, entry] of this.entries.entries()) {
      if (entry.updatedAt < cutoff) {
        this.entries.delete(key);
      }
    }
  }
}
