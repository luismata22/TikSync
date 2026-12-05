import type { RobloxQueuedEvent } from '@tiksync/shared';

interface PriorityQueueEntry {
  event: RobloxQueuedEvent;
  sequence: number;
}

const DEFAULT_MAX_BATCH_SIZE = 30;
const HARD_MAX_BATCH_SIZE = 100;

export interface DequeueBatchResult {
  events: RobloxQueuedEvent[];
  remainingInQueue: number;
  affectedUserIds: string[];
}

/**
 * Cola en memoria FIFO con prioridad por gameId, preparada para multi-streamer.
 * - Mayor prioridad se despacha primero.
 * - A igualdad de prioridad se respeta estrictamente el orden de llegada (FIFO).
 * - Soporta extracción filtrada por lote de jugadores conectados en un servidor de Roblox (`players`).
 */
export class EventQueueService {
  private readonly queues = new Map<string, PriorityQueueEntry[]>();
  private sequenceCounter = 0;

  /**
   * Encola un evento para el juego indicado y devuelve el tamaño actual de la cola del juego.
   */
  public enqueue(event: RobloxQueuedEvent): number {
    const queue = this.queues.get(event.gameId) ?? [];
    const entry: PriorityQueueEntry = {
      event,
      sequence: ++this.sequenceCounter,
    };

    // Inserción ordenada: prioridad descendente, secuencia ascendente (FIFO)
    let insertIndex = queue.length;
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i];
      if (current && entry.event.priority > current.event.priority) {
        insertIndex = i;
        break;
      }
    }

    queue.splice(insertIndex, 0, entry);
    this.queues.set(event.gameId, queue);
    return queue.length;
  }

  /**
   * Extrae un lote (batch) de eventos pendientes para los jugadores conectados en Roblox.
   * - Si `players` no está vacío, solo extrae eventos cuyo `targetRobloxUsername` coincida
   *   (insensible a mayúsculas/minúsculas) con alguno de los jugadores conectados, dejando
   *   intactos en la cola los eventos destinados a streamers en otros servidores de Roblox.
   * - Si `players` está vacío, extrae del frente de la cola del juego (compatibilidad legacy).
   */
  public dequeueBatchForPlayers(
    gameId: string,
    players: string[],
    requestedLimit = DEFAULT_MAX_BATCH_SIZE,
  ): DequeueBatchResult {
    const limit = Math.max(1, Math.min(requestedLimit, HARD_MAX_BATCH_SIZE));
    const queue = this.queues.get(gameId);

    if (!queue || queue.length === 0) {
      return { events: [], remainingInQueue: 0, affectedUserIds: [] };
    }

    const normalizedPlayers = new Set(
      players.map((p) => p.trim().toLowerCase()).filter((p) => p.length > 0),
    );

    const extracted: RobloxQueuedEvent[] = [];
    const remaining: PriorityQueueEntry[] = [];
    const affectedUsers = new Set<string>();

    for (const entry of queue) {
      const target = entry.event.targetRobloxUsername?.trim().toLowerCase() ?? null;
      const matches =
        normalizedPlayers.size === 0
          ? true
          : target !== null && normalizedPlayers.has(target);

      if (matches && extracted.length < limit) {
        extracted.push(entry.event);
        if (entry.event.userId) {
          affectedUsers.add(entry.event.userId);
        }
      } else {
        remaining.push(entry);
      }
    }

    if (remaining.length === 0) {
      this.queues.delete(gameId);
    } else {
      this.queues.set(gameId, remaining);
    }

    return {
      events: extracted,
      remainingInQueue: remaining.length,
      affectedUserIds: Array.from(affectedUsers),
    };
  }

  /**
   * Limpia todos los eventos pendientes de un streamer específico (opcionalmente filtrado por juego).
   * Evita que el botón de pánico de un streamer afecte a otros streamers en el mismo juego.
   */
  public clearForUser(userId: string, gameId?: string): RobloxQueuedEvent[] {
    const removed: RobloxQueuedEvent[] = [];
    const targetGameIds = gameId ? [gameId] : Array.from(this.queues.keys());

    for (const currentGameId of targetGameIds) {
      const queue = this.queues.get(currentGameId);
      if (!queue || queue.length === 0) continue;

      const kept: PriorityQueueEntry[] = [];
      for (const entry of queue) {
        if (entry.event.userId === userId) {
          removed.push(entry.event);
        } else {
          kept.push(entry);
        }
      }

      if (kept.length === 0) {
        this.queues.delete(currentGameId);
      } else {
        this.queues.set(currentGameId, kept);
      }
    }

    return removed;
  }

  /**
   * Limpia todos los eventos pendientes de un juego completo (uso administrativo).
   */
  public clear(gameId: string): RobloxQueuedEvent[] {
    const queue = this.queues.get(gameId);
    if (!queue || queue.length === 0) {
      return [];
    }
    this.queues.delete(gameId);
    return queue.map((item) => item.event);
  }

  /**
   * Devuelve una copia de los eventos encolados de un streamer para un juego dado.
   */
  public peekForUser(userId: string, gameId: string): RobloxQueuedEvent[] {
    const queue = this.queues.get(gameId);
    if (!queue) {
      return [];
    }
    return queue.filter((item) => item.event.userId === userId).map((item) => item.event);
  }

  public getSize(gameId: string): number {
    return this.queues.get(gameId)?.length ?? 0;
  }

  public getSizeForUser(userId: string, gameId?: string | null): number {
    if (gameId) {
      const queue = this.queues.get(gameId);
      if (!queue) return 0;
      return queue.filter((item) => item.event.userId === userId).length;
    }

    let total = 0;
    for (const queue of this.queues.values()) {
      for (const item of queue) {
        if (item.event.userId === userId) {
          total += 1;
        }
      }
    }
    return total;
  }

  public getTotalSize(): number {
    let total = 0;
    for (const queue of this.queues.values()) {
      total += queue.length;
    }
    return total;
  }
}

export const eventQueueService = new EventQueueService();
