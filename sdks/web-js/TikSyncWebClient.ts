import { io, type Socket } from 'socket.io-client';
import type {
  ActionParams,
  ClientToServerEvents,
  ServerToClientEvents,
  WebGameChatPayload,
  WebGameConfigPayload,
  WebGameConnectedPayload,
  WebGameEventPayload,
  WebGameRuleItem,
  WebGameUnauthorizedPayload,
} from '@tiksync/shared';

export type {
  ActionParams,
  WebGameChatPayload,
  WebGameConfigPayload,
  WebGameConnectedPayload,
  WebGameEventPayload,
  WebGameRuleItem,
  WebGameUnauthorizedPayload,
};

export type TikSyncWebConnectionStatus =
  | 'DISCONNECTED'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'RECONNECTING'
  | 'UNAUTHORIZED'
  | 'ERROR';

export type TikSyncSubscriptionState = 'CHECKING' | 'ACTIVE' | 'INACTIVE';

export interface TikSyncSubscriptionRecheckResult {
  active: boolean;
  status: TikSyncWebConnectionStatus;
  code?: WebGameUnauthorizedPayload['code'] | 'NETWORK_ERROR' | 'TIMEOUT';
  message: string;
}

export interface TikSyncWebCredentials {
  /** URL base del servidor Socket.IO de TikSync (ej. http://localhost:3001). Si se omite usa el mismo origen / proxy. */
  serverUrl?: string;
  /** UUID del juego en TikSync (o slug si no se conoce el UUID). */
  gameId?: string;
  /** Slug único del juego web (ej. "robot-cleaner") usado como respaldo si no viene `gameId`. */
  gameSlug?: string;
  /** Clave API del juego (`Game.apiKey`) para conexiones directas SDK / OBS sin JWT. */
  apiKey?: string;
  /** UUID del streamer en TikSync (para autenticación con `apiKey`). */
  userId?: string;
  /** @usuario_tiktok del streamer (alternativa a `userId` al autenticar con `apiKey`). */
  tiktokUsername?: string;
  /** Token JWT de sesión del streamer enviado automáticamente al abrir el juego desde el panel web. */
  token?: string;
}

export interface TikSyncWebClientOptions extends TikSyncWebCredentials {
  /** Conectar automáticamente al instanciar (por defecto `false`, llamar `.connect()` tras registrar handlers). */
  autoConnect?: boolean;
  /** Leer parámetros de autenticación desde `window.location` (`?query` / `#hash`) y `sessionStorage` (por defecto `true`). */
  autoReadBrowserUrl?: boolean;
  /** Limpiar `token` y `apiKey` de la barra de direcciones tras guardarlos en `sessionStorage` para proteger el stream (por defecto `true`). */
  scrubUrlSecrets?: boolean;
  /** Enviar automáticamente confirmación `game:ack` tras ejecutar un handler de acción (por defecto `true`). */
  autoAckEvents?: boolean;
}

export type WebGameActionHandler = (
  event: WebGameEventPayload,
) => void | boolean | Promise<void | boolean>;

export interface TikSyncWebClientListeners {
  statusChange: (status: TikSyncWebConnectionStatus, detail?: string) => void;
  connected: (info: WebGameConnectedPayload) => void;
  config: (config: WebGameConfigPayload) => void;
  event: (event: WebGameEventPayload) => void;
  chat: (chat: WebGameChatPayload) => void;
  subscriptionInactive: (payload: WebGameUnauthorizedPayload) => void;
  unauthorized: (payload: WebGameUnauthorizedPayload) => void;
  error: (error: Error) => void;
}

type TypedWebGameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const SESSION_STORAGE_PREFIX = 'tiksync_web_sdk_auth_v1:';

function readStorageJson(key: string): Partial<TikSyncWebCredentials> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Partial<TikSyncWebCredentials>;
    }
  } catch {
    // Ignorar errores de sessionStorage en contextos restringidos
  }
  return null;
}

function writeStorageJson(key: string, value: Partial<TikSyncWebCredentials>): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignorar errores de cuota o iframes sin almacenamiento
  }
}

/**
 * Extrae credenciales pasadas al juego web por query string (`?...`) o hash (`#...`),
 * las combina con `sessionStorage` para soportar recargas (`F5`) y opcionalmente limpia
 * secretos (`token`, `apiKey`) de la URL visible en pantalla durante el stream.
 */
export function resolveBrowserWebCredentials(
  defaults: TikSyncWebCredentials,
  scrubUrlSecrets = true,
): TikSyncWebCredentials {
  if (typeof window === 'undefined') {
    return { ...defaults };
  }

  const searchParams = new URLSearchParams(window.location.search);
  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(rawHash);

  const pickParam = (...names: string[]): string | undefined => {
    for (const name of names) {
      const fromHash = hashParams.get(name)?.trim();
      if (fromHash) return fromHash;
      const fromSearch = searchParams.get(name)?.trim();
      if (fromSearch) return fromSearch;
    }
    return undefined;
  };

  const urlGameId = pickParam('gameId', 'game_id');
  const urlGameSlug = pickParam('gameSlug', 'slug');
  const storageScope = urlGameId || defaults.gameId || urlGameSlug || defaults.gameSlug || 'default';
  const storageKey = `${SESSION_STORAGE_PREFIX}${storageScope}`;
  const cached = readStorageJson(storageKey) ?? {};

  const resolved: TikSyncWebCredentials = {
    serverUrl:
      pickParam('apiUrl', 'serverUrl', 'socketUrl') ||
      cached.serverUrl ||
      defaults.serverUrl ||
      undefined,
    gameId: urlGameId || cached.gameId || defaults.gameId || undefined,
    gameSlug: urlGameSlug || cached.gameSlug || defaults.gameSlug || undefined,
    apiKey: pickParam('apiKey', 'api_key') || cached.apiKey || defaults.apiKey || undefined,
    userId: pickParam('userId', 'user_id') || cached.userId || defaults.userId || undefined,
    tiktokUsername:
      pickParam('tiktokUsername', 'tiktok', 'streamer', 'user') ||
      cached.tiktokUsername ||
      defaults.tiktokUsername ||
      undefined,
    token: pickParam('token', 'jwt') || cached.token || defaults.token || undefined,
  };

  // Persistir en sessionStorage para que recargar la pestaña mantenga la sesión activa
  const finalStorageKey = `${SESSION_STORAGE_PREFIX}${
    resolved.gameId || resolved.gameSlug || 'default'
  }`;
  writeStorageJson(finalStorageKey, resolved);

  // Limpiar token/apiKey de la barra de direcciones para evitar exponerlos en vivo
  if (scrubUrlSecrets && window.history && typeof window.history.replaceState === 'function') {
    let mutated = false;
    for (const secretKey of ['token', 'jwt', 'apiKey', 'api_key']) {
      if (searchParams.has(secretKey)) {
        searchParams.delete(secretKey);
        mutated = true;
      }
      if (hashParams.has(secretKey)) {
        hashParams.delete(secretKey);
        mutated = true;
      }
    }

    if (mutated) {
      const nextSearch = searchParams.toString();
      const nextHash = hashParams.toString();
      const cleanUrl =
        window.location.pathname +
        (nextSearch ? `?${nextSearch}` : '') +
        (nextHash ? `#${nextHash}` : '');
      window.history.replaceState(null, '', cleanUrl);
    }
  }

  return resolved;
}

/**
 * SDK Web Compartido de TikSync (`sdks/web-js/TikSyncWebClient.ts`).
 * Conecta cualquier juego web HTML5 / Canvas / Three.js con el backend de TikSync vía Socket.IO:
 * - Maneja autenticación por sesión (`token` + `gameId`) o credenciales de juego (`gameId` + `apiKey` + `userId`/`tiktokUsername`).
 * - Reconecta automáticamente ante cortes de red y detiene reintentos si recibe `unauthorized` (sin suscripción activa).
 * - Sincroniza en caliente la leyenda de regalos (`game:config`) y despacha acciones (`game:event`) hacia el motor del juego.
 */
export class TikSyncWebClient {
  private socket: TypedWebGameSocket | null = null;
  private credentials: TikSyncWebCredentials;
  private readonly autoAckEvents: boolean;
  private readonly autoReadBrowserUrl: boolean;
  private readonly scrubUrlSecrets: boolean;

  private status: TikSyncWebConnectionStatus = 'DISCONNECTED';
  private subscriptionActive = false;
  private subscriptionState: TikSyncSubscriptionState = 'CHECKING';
  private connectedInfo: WebGameConnectedPayload | null = null;
  private currentConfig: WebGameConfigPayload | null = null;
  private unauthorizedInfo: WebGameUnauthorizedPayload | null = null;

  private pendingRecheck: {
    promise: Promise<TikSyncSubscriptionRecheckResult>;
    resolve: (result: TikSyncSubscriptionRecheckResult) => void;
    timerId: ReturnType<typeof setTimeout>;
  } | null = null;

  private configRefreshIntervalId: ReturnType<typeof setInterval> | null = null;
  private lastAutoConfigRefreshAt = 0;
  private browserRefreshCleanup: (() => void) | null = null;

  private readonly processedChatIds = new Set<string>();
  private readonly actionHandlers = new Map<string, Set<WebGameActionHandler>>();
  private readonly wildcardActionHandlers = new Set<WebGameActionHandler>();

  private readonly statusListeners = new Set<TikSyncWebClientListeners['statusChange']>();
  private readonly connectedListeners = new Set<TikSyncWebClientListeners['connected']>();
  private readonly configListeners = new Set<TikSyncWebClientListeners['config']>();
  private readonly eventListeners = new Set<TikSyncWebClientListeners['event']>();
  private readonly chatListeners = new Set<TikSyncWebClientListeners['chat']>();
  private readonly subscriptionInactiveListeners = new Set<
    TikSyncWebClientListeners['subscriptionInactive']
  >();
  private readonly unauthorizedListeners = new Set<TikSyncWebClientListeners['unauthorized']>();
  private readonly errorListeners = new Set<TikSyncWebClientListeners['error']>();

  constructor(options: TikSyncWebClientOptions = {}) {
    this.autoReadBrowserUrl = options.autoReadBrowserUrl ?? true;
    this.scrubUrlSecrets = options.scrubUrlSecrets ?? true;
    this.autoAckEvents = options.autoAckEvents ?? true;

    this.credentials = this.autoReadBrowserUrl
      ? resolveBrowserWebCredentials(options, this.scrubUrlSecrets)
      : {
          serverUrl: options.serverUrl,
          gameId: options.gameId,
          gameSlug: options.gameSlug,
          apiKey: options.apiKey,
          userId: options.userId,
          tiktokUsername: options.tiktokUsername,
          token: options.token,
        };

    if (options.autoConnect) {
      this.connect();
    }
  }

  public getStatus(): TikSyncWebConnectionStatus {
    return this.status;
  }

  public isSubscriptionActive(): boolean {
    return this.subscriptionActive;
  }

  public getSubscriptionState(): TikSyncSubscriptionState {
    return this.subscriptionState;
  }

  public getConnectedInfo(): WebGameConnectedPayload | null {
    return this.connectedInfo;
  }

  public getConfig(): WebGameConfigPayload | null {
    return this.currentConfig;
  }

  public getUnauthorizedInfo(): WebGameUnauthorizedPayload | null {
    return this.unauthorizedInfo;
  }

  public getCredentials(): Readonly<TikSyncWebCredentials> {
    return { ...this.credentials };
  }

  public hasCredentials(): boolean {
    const hasGame = Boolean(
      this.credentials.gameId || this.credentials.gameSlug || this.credentials.apiKey,
    );
    if (!hasGame) return false;
    if (this.credentials.token) return true;
    return Boolean(
      this.credentials.apiKey && (this.credentials.userId || this.credentials.tiktokUsername),
    );
  }

  /**
   * Construye una URL lista para pegar en OBS Browser Source conservando la sesión actual.
   */
  public buildObsBrowserSourceUrl(): string | null {
    if (typeof window === 'undefined') return null;
    const url = new URL(window.location.origin + window.location.pathname);
    const gameId = this.connectedInfo?.gameId || this.credentials.gameId;
    const gameSlug = this.connectedInfo?.gameSlug || this.credentials.gameSlug;
    if (gameId) url.searchParams.set('gameId', gameId);
    else if (gameSlug) url.searchParams.set('gameSlug', gameSlug);
    if (this.credentials.serverUrl) {
      url.searchParams.set('apiUrl', this.credentials.serverUrl);
    }
    if (this.credentials.token) {
      url.searchParams.set('token', this.credentials.token);
    } else if (this.credentials.apiKey) {
      url.searchParams.set('apiKey', this.credentials.apiKey);
      if (this.credentials.userId) {
        url.searchParams.set('userId', this.credentials.userId);
      } else if (this.credentials.tiktokUsername) {
        url.searchParams.set('tiktokUsername', this.credentials.tiktokUsername);
      }
    } else {
      return null;
    }
    return url.toString();
  }

  /**
   * Actualiza credenciales en caliente (útil para formularios manuales dentro del juego) y reconecta.
   */
  public updateCredentials(next: Partial<TikSyncWebCredentials>, reconnectNow = true): void {
    this.credentials = {
      ...this.credentials,
      ...next,
    };
    const scope = this.credentials.gameId || this.credentials.gameSlug || 'default';
    writeStorageJson(`${SESSION_STORAGE_PREFIX}${scope}`, this.credentials);

    if (reconnectNow) {
      this.connect();
    }
  }

  /**
   * Inicia o reinicia la conexión Socket.IO con el servidor de TikSync.
   */
  public connect(): void {
    this.disconnect(true);
    this.unauthorizedInfo = null;
    this.subscriptionActive = false;

    if (!this.hasCredentials()) {
      const missingPayload: WebGameUnauthorizedPayload = {
        code: 'MISSING_CREDENTIALS',
        message:
          'Suscripción inactiva — Activa un plan que incluya este juego en apptiksync.com para habilitar las interacciones en vivo.',
        gameId: this.credentials.gameId ?? null,
        timestamp: new Date().toISOString(),
      };
      this.subscriptionState = 'INACTIVE';
      this.unauthorizedInfo = missingPayload;
      this.setStatus('UNAUTHORIZED', missingPayload.message);
      this.notifyBlockedListeners(missingPayload);
      this.settlePendingRecheck({
        active: false,
        status: 'UNAUTHORIZED',
        code: missingPayload.code,
        message: missingPayload.message,
      });
      return;
    }

    this.subscriptionState = 'CHECKING';
    this.setStatus('CONNECTING');

    const normalizedUrl = this.credentials.serverUrl?.trim().replace(/\/+$/, '') || undefined;
    const authPayload: Record<string, string> = {
      clientType: 'web-game',
    };

    if (this.credentials.gameId) authPayload['gameId'] = this.credentials.gameId;
    if (this.credentials.gameSlug) authPayload['gameSlug'] = this.credentials.gameSlug;
    if (this.credentials.apiKey) authPayload['apiKey'] = this.credentials.apiKey;
    if (this.credentials.userId) authPayload['userId'] = this.credentials.userId;
    if (this.credentials.tiktokUsername) {
      authPayload['tiktokUsername'] = this.credentials.tiktokUsername.replace(/^@+/, '');
    }
    if (this.credentials.token) authPayload['token'] = this.credentials.token;

    const socket: TypedWebGameSocket = io(normalizedUrl, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 8000,
      auth: authPayload,
    });

    this.socket = socket;
    let socketBlockHandled = false;

    const handleBlocked = (payload: WebGameUnauthorizedPayload): void => {
      if (socketBlockHandled) {
        return;
      }
      socketBlockHandled = true;
      this.stopAutoConfigRefresh();
      this.subscriptionActive = false;
      this.subscriptionState = 'INACTIVE';
      this.unauthorizedInfo = payload;
      this.currentConfig = null;
      this.connectedInfo = null;
      this.setStatus('UNAUTHORIZED', payload.message);

      // Detener reconexión automática mientras esté bloqueado por falta de suscripción/credenciales
      socket.io.opts.reconnection = false;
      socket.disconnect();

      this.notifyBlockedListeners(payload);
      this.settlePendingRecheck({
        active: false,
        status: 'UNAUTHORIZED',
        code: payload.code,
        message: payload.message,
      });
    };

    socket.on('connect', () => {
      // El estado pasa oficialmente a CONNECTED al recibir `game:connected` + `game:config`
      // (evitando habilitar interacciones si el servidor responde `subscription:inactive` o `unauthorized`).
      socketBlockHandled = false;
    });

    socket.io.on('reconnect_attempt', () => {
      if (this.status !== 'UNAUTHORIZED') {
        this.subscriptionActive = false;
        this.setStatus('RECONNECTING');
      }
    });

    socket.on('disconnect', (reason) => {
      this.subscriptionActive = false;
      if (this.status === 'UNAUTHORIZED') {
        return;
      }
      if (reason === 'io client disconnect') {
        this.setStatus('DISCONNECTED');
      } else {
        this.setStatus('RECONNECTING', reason);
      }
    });

    socket.on('connect_error', (err) => {
      this.subscriptionActive = false;
      if (this.status === 'UNAUTHORIZED') {
        return;
      }
      this.setStatus('ERROR', err.message);
      this.settlePendingRecheck({
        active: false,
        status: 'ERROR',
        code: 'NETWORK_ERROR',
        message: err.message || 'No se pudo conectar con el servidor de TikSync.',
      });
      for (const listener of this.errorListeners) {
        listener(err);
      }
    });

    socket.on('game:connected', (payload) => {
      socketBlockHandled = false;
      this.unauthorizedInfo = null;
      this.connectedInfo = payload;
      this.subscriptionActive = true;
      this.subscriptionState = 'ACTIVE';
      this.setStatus('CONNECTED');
      this.startAutoConfigRefresh();
      for (const listener of this.connectedListeners) {
        listener(payload);
      }
    });

    socket.on('game:config', (config) => {
      if (!config.isAuthorized || !config.hasActiveSubscription) {
        handleBlocked({
          code: 'SUBSCRIPTION_REQUIRED',
          message:
            'Suscripción inactiva — Activa un plan que incluya este juego en apptiksync.com para habilitar las interacciones en vivo.',
          gameId: config.gameId,
          timestamp: config.serverTime,
        });
        return;
      }

      socketBlockHandled = false;
      this.unauthorizedInfo = null;
      this.currentConfig = config;
      this.subscriptionActive = true;
      this.subscriptionState = 'ACTIVE';
      if (this.status !== 'CONNECTED') {
        this.setStatus('CONNECTED');
      }
      for (const listener of this.configListeners) {
        listener(config);
      }
      this.settlePendingRecheck({
        active: true,
        status: 'CONNECTED',
        message: 'Suscripción activa confirmada.',
      });
    });

    socket.on('subscription:inactive', handleBlocked);
    socket.on('unauthorized', handleBlocked);

    socket.on('game:event', (event) => {
      void this.handleIncomingGameEvent(event);
    });

    socket.on('game:chat', (chat) => {
      this.handleIncomingChat(chat);
    });

    socket.on('tiktok:chat', (chat) => {
      this.handleIncomingChat(chat);
    });
  }

  /**
   * Vuelve a consultar en tiempo real el estado de suscripción del streamer contra el servidor
   * sin necesidad de recargar la página. Si el plan ya fue activado, desbloquea el juego al instante
   * y recarga `game:config`.
   */
  public recheckSubscription(timeoutMs = 8000): Promise<TikSyncSubscriptionRecheckResult> {
    if (this.pendingRecheck) {
      return this.pendingRecheck.promise;
    }

    if (this.autoReadBrowserUrl) {
      this.credentials = resolveBrowserWebCredentials(this.credentials, this.scrubUrlSecrets);
    }

    let resolveFn!: (result: TikSyncSubscriptionRecheckResult) => void;
    const promise = new Promise<TikSyncSubscriptionRecheckResult>((resolve) => {
      resolveFn = resolve;
    });

    const timerId = setTimeout(() => {
      this.settlePendingRecheck({
        active: false,
        status: this.status,
        code: 'TIMEOUT',
        message: 'Tiempo de espera agotado al verificar la suscripción. Intenta de nuevo.',
      });
    }, Math.max(2000, timeoutMs));

    this.pendingRecheck = {
      promise,
      resolve: resolveFn,
      timerId,
    };

    if (!this.hasCredentials()) {
      this.connect();
      return promise;
    }

    if (this.socket && this.socket.connected) {
      this.unauthorizedInfo = null;
      this.socket.emit('game:recheckSubscription');
    } else {
      this.connect();
    }

    return promise;
  }

  /**
   * Solicita manualmente al backend refrescar `game:config` (reglas activas y títulos de columnas).
   * Si el socket se desconectó temporalmente (sin estar bloqueado por suscripción), intenta reconectar.
   */
  public requestConfig(): void {
    if (this.socket && this.socket.connected) {
      this.lastAutoConfigRefreshAt = Date.now();
      this.socket.emit('game:requestConfig');
      return;
    }
    if (this.status !== 'UNAUTHORIZED' && this.hasCredentials()) {
      this.connect();
    }
  }

  /**
   * Confirma manualmente al backend la ejecución o fallo de un evento.
   */
  public acknowledgeEvent(
    eventId: string,
    status: 'EXECUTED' | 'FAILED',
    errorMessage?: string,
  ): void {
    if (!this.socket || !this.socket.connected) return;
    this.socket.emit('game:ack', {
      eventId,
      status,
      ...(errorMessage ? { errorMessage: errorMessage.slice(0, 500) } : {}),
    });
  }

  /**
   * Registra un manejador del motor del juego para una `actionKey` específica (ej. `"MUD_SPLASH"`).
   * Retorna una función para desuscribir el manejador.
   */
  public registerAction(actionKey: string, handler: WebGameActionHandler): () => void {
    const normalized = actionKey.trim().toUpperCase();
    if (normalized === '*') {
      this.wildcardActionHandlers.add(handler);
      return () => {
        this.wildcardActionHandlers.delete(handler);
      };
    }

    const set = this.actionHandlers.get(normalized) ?? new Set<WebGameActionHandler>();
    set.add(handler);
    this.actionHandlers.set(normalized, set);

    return () => {
      const current = this.actionHandlers.get(normalized);
      if (!current) return;
      current.delete(handler);
      if (current.size === 0) {
        this.actionHandlers.delete(normalized);
      }
    };
  }

  /**
   * Registra múltiples acciones del motor del juego en una sola llamada.
   */
  public registerActions(handlers: Record<string, WebGameActionHandler>): () => void {
    const unsubscribers = Object.entries(handlers).map(([key, fn]) =>
      this.registerAction(key, fn),
    );
    return () => {
      for (const unsub of unsubscribers) {
        unsub();
      }
    };
  }

  public onStatusChange(listener: TikSyncWebClientListeners['statusChange']): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  public onConnected(listener: TikSyncWebClientListeners['connected']): () => void {
    this.connectedListeners.add(listener);
    return () => this.connectedListeners.delete(listener);
  }

  public onConfig(listener: TikSyncWebClientListeners['config']): () => void {
    this.configListeners.add(listener);
    if (this.currentConfig) {
      listener(this.currentConfig);
    }
    return () => this.configListeners.delete(listener);
  }

  public onEvent(listener: TikSyncWebClientListeners['event']): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  public onChat(listener: TikSyncWebClientListeners['chat']): () => void {
    this.chatListeners.add(listener);
    return () => this.chatListeners.delete(listener);
  }

  public onSubscriptionInactive(
    listener: TikSyncWebClientListeners['subscriptionInactive'],
  ): () => void {
    this.subscriptionInactiveListeners.add(listener);
    if (this.unauthorizedInfo) {
      listener(this.unauthorizedInfo);
    }
    return () => this.subscriptionInactiveListeners.delete(listener);
  }

  public onUnauthorized(listener: TikSyncWebClientListeners['unauthorized']): () => void {
    this.unauthorizedListeners.add(listener);
    if (this.unauthorizedInfo) {
      listener(this.unauthorizedInfo);
    }
    return () => this.unauthorizedListeners.delete(listener);
  }

  public onError(listener: TikSyncWebClientListeners['error']): () => void {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  public disconnect(silent = false): void {
    this.stopAutoConfigRefresh();
    this.subscriptionActive = false;
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.io.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    if (!silent && this.status !== 'UNAUTHORIZED') {
      this.setStatus('DISCONNECTED');
    }
  }

  private startAutoConfigRefresh(): void {
    this.stopAutoConfigRefresh();

    const triggerThrottledRefresh = (): void => {
      if (!this.subscriptionActive || !this.socket || !this.socket.connected) return;
      const now = Date.now();
      if (now - this.lastAutoConfigRefreshAt < 2500) return;
      this.lastAutoConfigRefreshAt = now;
      this.socket.emit('game:requestConfig');
    };

    // Respaldo periódico suave (30s) para OBS Browser Source y sesiones largas
    this.configRefreshIntervalId = setInterval(() => {
      triggerThrottledRefresh();
    }, 30_000);

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const onVisibilityChange = (): void => {
        if (document.visibilityState === 'visible') {
          triggerThrottledRefresh();
        }
      };
      const onFocus = (): void => {
        triggerThrottledRefresh();
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      window.addEventListener('focus', onFocus);
      this.browserRefreshCleanup = () => {
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('focus', onFocus);
      };
    }
  }

  private stopAutoConfigRefresh(): void {
    if (this.configRefreshIntervalId !== null) {
      clearInterval(this.configRefreshIntervalId);
      this.configRefreshIntervalId = null;
    }
    if (this.browserRefreshCleanup) {
      this.browserRefreshCleanup();
      this.browserRefreshCleanup = null;
    }
  }

  private settlePendingRecheck(result: TikSyncSubscriptionRecheckResult): void {
    if (!this.pendingRecheck) return;
    const current = this.pendingRecheck;
    this.pendingRecheck = null;
    clearTimeout(current.timerId);
    current.resolve(result);
  }

  private notifyBlockedListeners(payload: WebGameUnauthorizedPayload): void {
    for (const listener of this.subscriptionInactiveListeners) {
      listener(payload);
    }
    for (const listener of this.unauthorizedListeners) {
      listener(payload);
    }
  }

  private setStatus(next: TikSyncWebConnectionStatus, detail?: string): void {
    this.status = next;
    for (const listener of this.statusListeners) {
      listener(next, detail);
    }
  }

  private handleIncomingChat(chat: WebGameChatPayload): void {
    if (!this.subscriptionActive || !chat || !chat.comment) {
      return;
    }
    if (chat.id) {
      if (this.processedChatIds.has(chat.id)) {
        return;
      }
      this.processedChatIds.add(chat.id);
      if (this.processedChatIds.size > 400) {
        const first = this.processedChatIds.values().next().value;
        if (first) this.processedChatIds.delete(first);
      }
    }
    for (const listener of this.chatListeners) {
      listener(chat);
    }
  }

  private async handleIncomingGameEvent(event: WebGameEventPayload): Promise<void> {
    if (!this.subscriptionActive) {
      return;
    }

    for (const listener of this.eventListeners) {
      listener(event);
    }

    const key = event.actionKey.trim().toUpperCase();
    const specificHandlers = this.actionHandlers.get(key);
    const allHandlers: WebGameActionHandler[] = [
      ...(specificHandlers ? Array.from(specificHandlers) : []),
      ...Array.from(this.wildcardActionHandlers),
    ];

    if (allHandlers.length === 0) {
      return;
    }

    try {
      let allSucceeded = true;
      for (const handler of allHandlers) {
        const res = await handler(event);
        if (res === false) {
          allSucceeded = false;
        }
      }
      if (this.autoAckEvents) {
        this.acknowledgeEvent(
          event.eventId,
          allSucceeded ? 'EXECUTED' : 'FAILED',
          allSucceeded ? undefined : `Handler rechazó la acción ${key}`,
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error ejecutando acción en el juego web';
      if (this.autoAckEvents) {
        this.acknowledgeEvent(event.eventId, 'FAILED', msg);
      }
    }
  }
}
