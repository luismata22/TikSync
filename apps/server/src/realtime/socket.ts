import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import type {
  ClientToServerEvents,
  LiveFeedEvent,
  LiveSessionState,
  ServerToClientEvents,
  WebGameChatPayload,
  WebGameConnectedPayload,
  WebGameEventPayload,
  WebGameUnauthorizedPayload,
} from '@tiksync/shared';
import { createCorsOptions } from '../config/cors.js';
import { prisma } from '../db/prisma.js';
import {
  webGameBridgeService,
  type RawWebGameHandshakeInput,
  type WebGameHandshakeOutcome,
} from '../services/webGameBridge.js';
import { verifyJwtToken } from '../utils/auth.js';

type TypedSocketServer = SocketIOServer<ClientToServerEvents, ServerToClientEvents>;
type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

function emitUnauthorizedToSocket(socket: TypedSocket, payload: WebGameUnauthorizedPayload): void {
  if (payload.code === 'SUBSCRIPTION_REQUIRED') {
    socket.emit('subscription:inactive', payload);
  }
  socket.emit('unauthorized', payload);
}

function userRoom(userId: string): string {
  return `user:${userId}`;
}

function webGameUserAllRoom(userId: string): string {
  return `webgame-user:${userId}`;
}

function webGameRoom(gameId: string, userId: string): string {
  return `webgame:${gameId}:user:${userId}`;
}

function webGameChatRoom(gameId: string, userId: string): string {
  return `webgame-chat:${gameId}:user:${userId}`;
}

function readHandshakeString(
  authObj: Record<string, unknown>,
  queryObj: Record<string, unknown>,
  key: string,
): string | null {
  const fromAuth = authObj[key];
  if (typeof fromAuth === 'string' && fromAuth.trim().length > 0) {
    return fromAuth.trim();
  }
  const fromQuery = queryObj[key];
  if (typeof fromQuery === 'string' && fromQuery.trim().length > 0) {
    return fromQuery.trim();
  }
  return null;
}

/**
 * Hub de Socket.IO con salas aisladas por usuario (`user:<userId>`) para el panel SaaS
 * y salas dedicadas por juego/streamer (`webgame:<gameId>:user:<userId>`) para juegos web interactivos.
 */
class RealtimeHub {
  private io: TypedSocketServer | null = null;
  private onWebGameDisconnectedCb: ((userId: string, gameId: string) => void) | undefined;

  public init(
    httpServer: HttpServer,
    corsOrigins: string[],
    getSessionStateForUser: (userId: string) => LiveSessionState,
    onWebGameConnected?: (userId: string, gameId: string) => void,
    onWebGameDisconnected?: (userId: string, gameId: string) => void,
  ): TypedSocketServer {
    this.onWebGameDisconnectedCb = onWebGameDisconnected;
    this.io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(httpServer, {
      cors: createCorsOptions(corsOrigins),
    });

    // Autenticación dual en el handshake de Socket.IO:
    // A) Juegos Web (`sdks/web-js`): cuando incluye `clientType === 'web-game'`, `gameId`, `gameSlug` o `apiKey`.
    // B) Panel SaaS (`apps/web`): autenticación estándar por JWT.
    this.io.use(async (socket, next) => {
      try {
        const authObj = (socket.handshake.auth ?? {}) as Record<string, unknown>;
        const queryObj = (socket.handshake.query ?? {}) as Record<string, unknown>;

        const clientType = readHandshakeString(authObj, queryObj, 'clientType');
        const gameId = readHandshakeString(authObj, queryObj, 'gameId');
        const gameSlug = readHandshakeString(authObj, queryObj, 'gameSlug');
        const apiKey = readHandshakeString(authObj, queryObj, 'apiKey');

        const headerAuth = socket.handshake.headers.authorization;
        const bearerToken =
          typeof headerAuth === 'string' && headerAuth.toLowerCase().startsWith('bearer ')
            ? headerAuth.slice(7).trim()
            : null;
        const token = readHandshakeString(authObj, queryObj, 'token') || bearerToken;

        const isWebGameClient =
          clientType === 'web-game' ||
          clientType === 'web-game-chat' ||
          Boolean(gameId || gameSlug || apiKey);

        if (isWebGameClient) {
          const chatOnly =
            clientType === 'web-game-chat' ||
            readHandshakeString(authObj, queryObj, 'chatOnly') === 'true';
          const handshakeInput: RawWebGameHandshakeInput = {
            gameId,
            gameSlug,
            apiKey,
            token,
            userId: readHandshakeString(authObj, queryObj, 'userId'),
            tiktokUsername: readHandshakeString(authObj, queryObj, 'tiktokUsername'),
          };

          const outcome = await webGameBridgeService.authenticateHandshake(handshakeInput);
          socket.data['clientKind'] = chatOnly ? 'web-game-chat' : 'web-game';
          socket.data['webGameHandshakeInput'] = handshakeInput;
          socket.data['webGameOutcome'] = outcome;
          if (outcome.authorized) {
            socket.data['userId'] = outcome.connected.userId;
            socket.data['webGameId'] = outcome.connected.gameId;
          }
          // Permitimos completar el handshake para poder emitir el evento tipado `subscription:inactive` / `unauthorized`
          next();
          return;
        }

        // Flujo estándar del Panel SaaS (apps/web)
        if (!token) {
          next(new Error('Token de autenticación requerido.'));
          return;
        }

        const payload = verifyJwtToken(token);
        if (!payload) {
          next(new Error('Token inválido o expirado.'));
          return;
        }

        const user = await prisma.user.findUnique({
          where: { id: payload.sub },
          select: { id: true, isActive: true, role: true },
        });

        if (!user || !user.isActive) {
          next(new Error('Cuenta inhabilitada o inexistente.'));
          return;
        }

        socket.data['clientKind'] = 'dashboard';
        socket.data['userId'] = user.id;
        next();
      } catch {
        next(new Error('Error autenticando conexión en tiempo real.'));
      }
    });

    this.io.on('connection', (socket) => {
      const clientKind = socket.data['clientKind'];

      // 1. Conexión de Juego Web (sdks/web-js) o canal auxiliar de chat en vivo
      if (clientKind === 'web-game' || clientKind === 'web-game-chat') {
        const handshakeInput = (socket.data['webGameHandshakeInput'] ??
          {}) as RawWebGameHandshakeInput;
        let activeConnected: WebGameConnectedPayload | null = null;
        let boundAuthorizedListeners = false;

        const leaveAuthorizedRooms = (): void => {
          if (!activeConnected) return;
          const prev = activeConnected;
          activeConnected = null;
          void socket.leave(webGameRoom(prev.gameId, prev.userId));
          void socket.leave(webGameChatRoom(prev.gameId, prev.userId));
          void socket.leave(webGameUserAllRoom(prev.userId));
          if (clientKind === 'web-game') {
            queueMicrotask(() => {
              onWebGameDisconnected?.(prev.userId, prev.gameId);
            });
          }
        };

        const pushFreshConfig = async (connected: WebGameConnectedPayload): Promise<void> => {
          try {
            const configResult = await webGameBridgeService.buildConfigPayload(
              connected.gameId,
              connected.userId,
            );
            if (!configResult.authorized) {
              leaveAuthorizedRooms();
              emitUnauthorizedToSocket(socket, configResult.unauthorized);
              return;
            }
            socket.emit('game:config', configResult.config);
          } catch (err) {
            console.error('[RealtimeHub] Error enviando game:config inicial:', err);
          }
        };

        const activateWebGameSession = (connected: WebGameConnectedPayload): void => {
          const wasAlreadyConnected =
            activeConnected !== null &&
            activeConnected.gameId === connected.gameId &&
            activeConnected.userId === connected.userId;

          activeConnected = connected;
          socket.data['userId'] = connected.userId;
          socket.data['webGameId'] = connected.gameId;
          void socket.join(webGameUserAllRoom(connected.userId));

          if (clientKind === 'web-game-chat') {
            void socket.join(webGameChatRoom(connected.gameId, connected.userId));
            socket.emit('game:connected', connected);
            return;
          }

          const roomName = webGameRoom(connected.gameId, connected.userId);
          void socket.join(roomName);

          if (!wasAlreadyConnected) {
            // Notificar al dashboard del streamer tras unirse a la sala
            queueMicrotask(() => {
              onWebGameConnected?.(connected.userId, connected.gameId);
            });
          }

          socket.emit('game:connected', connected);
          void pushFreshConfig(connected);

          if (!boundAuthorizedListeners) {
            boundAuthorizedListeners = true;

            socket.on('game:requestConfig', () => {
              if (!activeConnected) return;
              void pushFreshConfig(activeConnected);
            });

            socket.on('game:ack', (ackPayload) => {
              if (!activeConnected) return;
              void webGameBridgeService.acknowledgeEvent(
                activeConnected.gameId,
                activeConnected.userId,
                ackPayload,
              );
            });

            socket.on('disconnect', () => {
              if (!activeConnected) return;
              const prev = activeConnected;
              activeConnected = null;
              queueMicrotask(() => {
                onWebGameDisconnected?.(prev.userId, prev.gameId);
              });
            });
          }
        };

        socket.on('game:recheckSubscription', () => {
          void (async () => {
            const freshOutcome = await webGameBridgeService.authenticateHandshake(handshakeInput);
            socket.data['webGameOutcome'] = freshOutcome;
            if (!freshOutcome.authorized) {
              leaveAuthorizedRooms();
              emitUnauthorizedToSocket(socket, freshOutcome.unauthorized);
              return;
            }
            activateWebGameSession(freshOutcome.connected);
          })();
        });

        const outcome = socket.data['webGameOutcome'] as WebGameHandshakeOutcome | undefined;
        if (!outcome || !outcome.authorized) {
          emitUnauthorizedToSocket(
            socket,
            outcome?.unauthorized ?? {
              code: 'MISSING_CREDENTIALS',
              message: 'No se pudo autenticar la sesión del juego web.',
              gameId: null,
              timestamp: new Date().toISOString(),
            },
          );
          return;
        }

        activateWebGameSession(outcome.connected);
        return;
      }

      // 2. Conexión del Panel Web SaaS (apps/web)
      const userId = typeof socket.data['userId'] === 'string' ? socket.data['userId'] : null;
      if (!userId) {
        socket.disconnect(true);
        return;
      }

      void socket.join(userRoom(userId));
      socket.emit('session:state', getSessionStateForUser(userId));

      socket.on('session:requestState', () => {
        socket.emit('session:state', getSessionStateForUser(userId));
      });
    });

    return this.io;
  }

  public emitSessionState(userId: string, state: LiveSessionState): void {
    this.io?.to(userRoom(userId)).emit('session:state', state);
  }

  public emitFeedEvent(userId: string, event: LiveFeedEvent): void {
    this.io?.to(userRoom(userId)).emit('feed:event', event);
  }

  public emitQueueUpdated(userId: string, gameId: string, queueSize: number): void {
    this.io?.to(userRoom(userId)).emit('queue:updated', { gameId, queueSize });
  }

  public emitTikTokError(userId: string, message: string): void {
    this.io?.to(userRoom(userId)).emit('tiktok:error', {
      message,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Indica cuántos clientes de juego web tiene abiertos el streamer para un `gameId` específico.
   */
  public getConnectedWebGameCount(userId: string, gameId: string): number {
    if (!this.io) return 0;
    const room = this.io.sockets.adapter.rooms.get(webGameRoom(gameId, userId));
    return room?.size ?? 0;
  }

  public hasConnectedWebGame(userId: string, gameId: string): boolean {
    return this.getConnectedWebGameCount(userId, gameId) > 0;
  }

  private revokeWebGameRooms(
    userId: string,
    gameId: string,
    payload: WebGameUnauthorizedPayload,
  ): void {
    if (!this.io) return;
    const gameRoom = webGameRoom(gameId, userId);
    const chatRoom = webGameChatRoom(gameId, userId);
    if (payload.code === 'SUBSCRIPTION_REQUIRED') {
      this.io.to(gameRoom).to(chatRoom).emit('subscription:inactive', payload);
    }
    this.io.to(gameRoom).to(chatRoom).emit('unauthorized', payload);
    this.io.in(gameRoom).socketsLeave(gameRoom);
    this.io.in(chatRoom).socketsLeave(chatRoom);
    queueMicrotask(() => {
      this.onWebGameDisconnectedCb?.(userId, gameId);
    });
  }

  /**
   * Emite en tiempo real una acción/evento interactivo (`game:event`) a la sala del juego web del streamer,
   * validando estrictamente que la suscripción siga activa (`ACTIVE` + `expiresAt > now`) o rol `ADMIN`.
   * Si la suscripción venció o no existe, no despacha el evento y emite `subscription:inactive` / `unauthorized`.
   */
  public async emitWebGameEvent(
    userId: string,
    gameId: string,
    event: WebGameEventPayload,
  ): Promise<number> {
    if (!this.io) return 0;
    const count = this.getConnectedWebGameCount(userId, gameId);
    if (count === 0) return 0;

    const access = await webGameBridgeService.verifyLiveRoomAccess(userId, gameId, 0);
    if (!access.authorized) {
      this.revokeWebGameRooms(userId, gameId, access.unauthorized);
      return 0;
    }

    const currentCount = this.getConnectedWebGameCount(userId, gameId);
    if (currentCount > 0) {
      this.io.to(webGameRoom(gameId, userId)).emit('game:event', event);
    }
    return currentCount;
  }

  /**
   * Emite en tiempo real comentarios del chat de TikTok Live (`game:chat` y `tiktok:chat`)
   * hacia la sala del juego web activo y su canal dedicado de chat, previa verificación de suscripción activa.
   */
  public async emitWebGameChat(
    userId: string,
    gameId: string,
    chat: WebGameChatPayload,
  ): Promise<number> {
    if (!this.io) return 0;
    const gameRoom = webGameRoom(gameId, userId);
    const chatRoom = webGameChatRoom(gameId, userId);
    const gameCount = this.io.sockets.adapter.rooms.get(gameRoom)?.size ?? 0;
    const chatCount = this.io.sockets.adapter.rooms.get(chatRoom)?.size ?? 0;
    if (gameCount + chatCount === 0) return 0;

    const access = await webGameBridgeService.verifyLiveRoomAccess(userId, gameId, 2000);
    if (!access.authorized) {
      this.revokeWebGameRooms(userId, gameId, access.unauthorized);
      return 0;
    }

    const activeGameCount = this.io.sockets.adapter.rooms.get(gameRoom)?.size ?? 0;
    const activeChatCount = this.io.sockets.adapter.rooms.get(chatRoom)?.size ?? 0;
    const total = activeGameCount + activeChatCount;
    if (total > 0) {
      this.io.to(gameRoom).to(chatRoom).emit('game:chat', chat);
      this.io.to(gameRoom).to(chatRoom).emit('tiktok:chat', chat);
    }
    return total;
  }

  /**
   * Sincroniza en caliente las reglas activas y títulos de columnas (`game:config`) hacia cualquier
   * pestaña abierta del juego web de ese streamer. Si la suscripción venció, emite `subscription:inactive` y `unauthorized`.
   */
  public async emitWebGameConfig(userId: string, gameId: string): Promise<void> {
    if (!this.io || !this.hasConnectedWebGame(userId, gameId)) {
      return;
    }

    try {
      const roomName = webGameRoom(gameId, userId);
      const result = await webGameBridgeService.buildConfigPayload(gameId, userId);
      if (!result.authorized) {
        this.revokeWebGameRooms(userId, gameId, result.unauthorized);
        return;
      }

      this.io.to(roomName).emit('game:config', result.config);
    } catch (err) {
      console.error('[RealtimeHub] Error emitiendo game:config en tiempo real:', err);
    }
  }

  /**
   * Devuelve el conteo en tiempo real de sockets activos y usuarios únicos conectados.
   */
  public getConnectionStats(): {
    connectedSocketsCount: number;
    uniqueConnectedUsersCount: number;
  } {
    if (!this.io) {
      return { connectedSocketsCount: 0, uniqueConnectedUsersCount: 0 };
    }

    const sockets = this.io.sockets.sockets;
    const uniqueUsers = new Set<string>();
    for (const socket of sockets.values()) {
      const uid = socket.data['userId'];
      if (typeof uid === 'string' && uid.length > 0) {
        uniqueUsers.add(uid);
      }
    }

    return {
      connectedSocketsCount: sockets.size,
      uniqueConnectedUsersCount: uniqueUsers.size,
    };
  }

  /**
   * Desconecta los sockets activos (panel web y juegos web) de un usuario cuando su cuenta es inhabilitada.
   */
  public disconnectUserSockets(userId: string): void {
    this.io?.in(userRoom(userId)).disconnectSockets(true);
    this.io?.in(webGameUserAllRoom(userId)).disconnectSockets(true);
  }

  public close(): void {
    if (this.io) {
      this.io.close();
      this.io = null;
    }
  }
}

export const realtimeHub = new RealtimeHub();
