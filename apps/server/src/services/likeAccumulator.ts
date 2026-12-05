const MAX_TRIGGERS_PER_LIKE_BATCH = 20;

/**
 * Acumulador en memoria de likes por sesión y por regla LIKE_THRESHOLD.
 * Permite disparar una acción cada N likes acumulados conservando el residuo.
 */
export class LikeAccumulator {
  private sessionLikes = 0;
  private readonly pendingByMapping = new Map<string, number>();

  /**
   * Suma un incremento de likes a la sesión y devuelve el total acumulado en memoria.
   */
  public addSessionLikes(delta: number, reportedRoomTotal?: number): number {
    const safeDelta = Math.max(0, Math.floor(delta));
    this.sessionLikes += safeDelta;

    if (reportedRoomTotal !== undefined && reportedRoomTotal > this.sessionLikes) {
      return reportedRoomTotal;
    }
    return this.sessionLikes;
  }

  /**
   * Acumula likes para una regla específica y calcula cuántas veces cruzó su umbral.
   */
  public recordForMapping(mappingId: string, likeDelta: number, threshold: number): number {
    if (likeDelta <= 0 || threshold <= 0) {
      return 0;
    }

    const accumulated = (this.pendingByMapping.get(mappingId) ?? 0) + likeDelta;
    const triggers = Math.floor(accumulated / threshold);
    const remainder = accumulated % threshold;

    this.pendingByMapping.set(mappingId, remainder);
    return Math.min(triggers, MAX_TRIGGERS_PER_LIKE_BATCH);
  }

  public getSessionLikes(): number {
    return this.sessionLikes;
  }

  public reset(): void {
    this.sessionLikes = 0;
    this.pendingByMapping.clear();
  }
}
