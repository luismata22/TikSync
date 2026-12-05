import type { ClientEventMap } from 'tiktok-live-connector';

/**
 * Aumentación tipada de TikTokLiveConnection bajo resolución ESM NodeNext.
 * Restaura los métodos de EventEmitter tipados con ClientEventMap sin usar `any`.
 */
declare module 'tiktok-live-connector' {
  interface TikTokLiveConnection {
    on<E extends keyof ClientEventMap>(event: E, listener: ClientEventMap[E]): this;
    once<E extends keyof ClientEventMap>(event: E, listener: ClientEventMap[E]): this;
    off<E extends keyof ClientEventMap>(event: E, listener: ClientEventMap[E]): this;
    removeAllListeners<E extends keyof ClientEventMap>(event?: E): this;
  }
}
