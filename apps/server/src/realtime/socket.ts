import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import type {
  ClientToServerEvents,
  LiveFeedEvent,
  LiveSessionState,
  ServerToClientEvents,
  WebGameEventPayload,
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

function userRoom(userId: string): string {
  return `user:${userId}`;
}

function webGameUserAllRoom(userId: string): string {
  return `webgame-user:${userId}`;
}

function webGameRoom(gameId: string, userId: string): string {
  return `webgame:${gameId}:user:${userId}`;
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

  public init(
    httpServer: HttpServer,
    corsOrigins: string[],
    getSessionStateForUser: (userId: string) => LiveSessionState,
    onWebGameConnected?: (userId: string, gameId: string) => void,
    onWebGameDisconnected?: (userId: string, gameId: string) => void,
  ): TypedSocketServer {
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
          clientType === 'web-game' || Boolean(gameId || gameSlug || apiKey);

        if (isWebGameClient) {
          const handshakeInput: RawWebGameHandshakeInput = {
            gameId,
            gameSlug,
            apiKey,
            token,
            userId: readHandshakeString(authObj, queryObj, 'userId'),
            tiktokUsername: readHandshakeString(authObj, queryObj, 'tiktokUsername'),
          };

          const outcome = await webGameBridgeService.authenticateHandshake(handshakeInput);
          socket.data['clientKind'] = 'web-game';
          socket.data['webGameOutcome'] = outcome;
          if (outcome.authorized) {
            socket.data['userId'] = outcome.connected.userId;
            socket.data['webGameId'] = outcome.connected.gameId;
          }
          // Permitimos completar el handshake para poder emitir el evento tipado `unauthorized` al juego web si falló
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

      // 1. Conexión de Juego Web (sdks/web-js)
      if (clientKind === 'web-game') {
        const outcome = socket.data['webGameOutcome'] as WebGameHandshakeOutcome | undefined;
        if (!outcome || !outcome.authorized) {
          socket.emit(
            'unauthorized',
            outcome?.unauthorized ?? {
              code: 'MISSING_CREDENTIALS',
              message: 'No se pudo autenticar la sesión del juego web.',
              gameId: null,
              timestamp: new Date().toISOString(),
            },
          );
          return;
        }

        const { connected } = outcome;
        const roomName = webGameRoom(connected.gameId, connected.userId);
        void socket.join(roomName);
        void socket.join(webGameUserAllRoom(connected.userId));

        // Notificar al dashboard del streamer tras unirse a la sala (queueMicrotask asegura que el room ya refleje el socket)
        queueMicrotask(() => {
          onWebGameConnected?.(connected.userId, connected.gameId);
        });
        socket.emit('game:connected', connected);

        const pushFreshConfig = async (): Promise<void> => {
          const configResult = await webGameBridgeService.buildConfigPayload(
            connected.gameId,
            connected.userId,
          );
          if (!configResult.authorized) {
            void socket.leave(roomName);
            socket.emit('unauthorized', configResult.unauthorized);
            return;
          }
          socket.emit('game:config', configResult.config);
        };

        void pushFreshConfig();

        socket.on('game:requestConfig', () => {
          void pushFreshConfig();
        });

        socket.on('game:ack', (ackPayload) => {
          void webGameBridgeService.acknowledgeEvent(
            connected.gameId,
            connected.userId,
            ackPayload,
          );
        });

        socket.on('disconnect', () => {
          queueMicrotask(() => {
            onWebGameDisconnected?.(connected.userId, connected.gameId);
          });
        });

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

  /**
   * Emite en tiempo real una acción/evento interactivo (`game:event`) a la sala del juego web del streamer.
   * Retorna la cantidad de clientes de juego conectados que recibieron el evento.
   */
  public emitWebGameEvent(
    userId: string,
    gameId: string,
    event: WebGameEventPayload,
  ): number {
    const count = this.getConnectedWebGameCount(userId, gameId);
    if (count > 0 && this.io) {
      this.io.to(webGameRoom(gameId, userId)).emit('game:event', event);
    }
    return count;
  }

  /**
   * Sincroniza en caliente las reglas activas y títulos de columnas (`game:config`) hacia cualquier
   * pestaña abierta del juego web de ese streamer. Si la suscripción venció, emite `unauthorized`.
   */
  public async emitWebGameConfig(userId: string, gameId: string): Promise<void> {
    if (!this.io || !this.hasConnectedWebGame(userId, gameId)) {
      return;
    }

    const roomName = webGameRoom(gameId, userId);
    const result = await webGameBridgeService.buildConfigPayload(gameId, userId);
    if (!result.authorized) {
      this.io.to(roomName).emit('unauthorized', result.unauthorized);
      this.io.in(roomName).socketsLeave(roomName);
      return;
    }

    this.io.to(roomName).emit('game:config', result.config);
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
