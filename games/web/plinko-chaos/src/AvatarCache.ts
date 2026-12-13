interface CachedAvatarEntry {
  status: 'loading' | 'loaded' | 'failed';
  img: HTMLImageElement;
}

const NEON_PALETTE = [
  '#22d3ee',
  '#38bdf8',
  '#a855f7',
  '#f472b6',
  '#34d399',
  '#facc15',
  '#fb923c',
  '#60a5fa',
  '#e879f9',
  '#2dd4bf',
] as const;

/**
 * Caché liviana de avatares de espectadores de TikTok con respaldo determinista por color neón.
 */
export class AvatarCache {
  private readonly cache = new Map<string, CachedAvatarEntry>();

  public getImage(url: string | null | undefined): HTMLImageElement | null {
    const trimmed = url?.trim();
    if (!trimmed) return null;

    const existing = this.cache.get(trimmed);
    if (existing) {
      return existing.status === 'loaded' ? existing.img : null;
    }

    // Limitar memoria en sesiones muy largas
    if (this.cache.size > 240) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    const entry: CachedAvatarEntry = { status: 'loading', img };
    this.cache.set(trimmed, entry);

    img.onload = () => {
      entry.status = 'loaded';
    };
    img.onerror = () => {
      entry.status = 'failed';
    };
    img.src = trimmed;
    return null;
  }

  public getAccentColor(username: string): string {
    let hash = 0;
    for (let i = 0; i < username.length; i++) {
      hash = (hash * 31 + username.charCodeAt(i)) | 0;
    }
    const idx = Math.abs(hash) % NEON_PALETTE.length;
    return NEON_PALETTE[idx] ?? '#22d3ee';
  }
}
