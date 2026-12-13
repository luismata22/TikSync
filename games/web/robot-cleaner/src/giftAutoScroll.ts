/**
 * Controlador de auto-desplazamiento / paginación suave para listas de regalos
 * cuando el número de reglas excede la altura disponible del panel en OBS / móvil 9:16.
 */
export class GiftListAutoScroller {
  private readonly containers = new Set<HTMLElement>();
  private readonly paused = new WeakSet<HTMLElement>();
  private readonly scrollDirections = new WeakMap<HTMLElement, 'down' | 'reset'>();
  private timerId: number | null = null;
  private readonly intervalMs: number;

  constructor(intervalMs = 3400) {
    this.intervalMs = intervalMs;
  }

  public register(el: HTMLElement): void {
    if (this.containers.has(el)) return;
    this.containers.add(el);

    const onPause = (): void => {
      this.paused.add(el);
    };
    const onResume = (): void => {
      this.paused.delete(el);
    };

    el.addEventListener('mouseenter', onPause);
    el.addEventListener('mouseleave', onResume);
    el.addEventListener('touchstart', onPause, { passive: true });
    el.addEventListener('touchend', onResume, { passive: true });
    this.ensureRunning();
  }

  public resetPositions(): void {
    for (const el of this.containers) {
      el.scrollTop = 0;
      this.scrollDirections.set(el, 'down');
    }
  }

  private ensureRunning(): void {
    if (this.timerId !== null) return;
    this.timerId = window.setInterval(() => {
      this.stepAll();
    }, this.intervalMs);
  }

  private stepAll(): void {
    for (const el of this.containers) {
      if (!el.isConnected || this.paused.has(el)) continue;
      const maxScroll = el.scrollHeight - el.clientHeight;
      if (maxScroll <= 10) continue;

      const atBottom = el.scrollTop >= maxScroll - 8;
      if (atBottom || this.scrollDirections.get(el) === 'reset') {
        el.scrollTo({ top: 0, behavior: 'smooth' });
        this.scrollDirections.set(el, 'down');
        continue;
      }

      const pageStep = Math.max(72, Math.floor(el.clientHeight * 0.82));
      const nextTop = Math.min(maxScroll, el.scrollTop + pageStep);
      el.scrollTo({ top: nextTop, behavior: 'smooth' });
      if (nextTop >= maxScroll - 8) {
        this.scrollDirections.set(el, 'reset');
      }
    }
  }
}
