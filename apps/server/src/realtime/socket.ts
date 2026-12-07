import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import type {
  ClientToServerEvents,
  LiveFeedEvent,
  LiveSessionState,
  ServerToClientEvents,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { verifyJwtToken } from '../utils/auth.js';

type TypedSocketServer = SocketIOServer<ClientToServerEvents, ServerToClientEvents>;

function userRoom(userId: string): string {
  return `user:${userId}`;
}

/**
 * Hub de Socket.IO con salas aisladas por usuario (`user:<userId>`).
 * Cada streamer autenticado recibe exclusivamente su estado, su feed y sus alertas.
 */
class RealtimeHub {
  private io: TypedSocketServer | null = null;

  public init(
    httpServer: HttpServer,
    corsOrigins: string[],
    getSessionStateForUser: (userId: string) => LiveSessionState,
  ): TypedSocketServer {
    this.io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(httpServer, {
      cors: {
        origin: corsOrigins.length > 0 ? corsOrigins : '*',
        methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      },
    });

    // Autenticación JWT en el handshake de Socket.IO
    this.io.use(async (socket, next) => {
      try {
        const authToken =
          typeof socket.handshake.auth['token'] === 'string'
            ? socket.handshake.auth['token']
            : null;
        const headerAuth = socket.handshake.headers.authorization;
        const bearerToken =
          typeof headerAuth === 'string' && headerAuth.toLowerCase().startsWith('bearer ')
            ? headerAuth.slice(7).trim()
            : null;

        const token = authToken || bearerToken;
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

        socket.data['userId'] = user.id;
        next();
      } catch {
        next(new Error('Error autenticando conexión en tiempo real.'));
      }
    });

    this.io.on('connection', (socket) => {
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
   * Desconecta los sockets activos de un usuario cuando su cuenta es inhabilitada.
   */
  public disconnectUserSockets(userId: string): void {
    this.io?.in(userRoom(userId)).disconnectSockets(true);
  }

  public close(): void {
    if (this.io) {
      this.io.close();
      this.io = null;
    }
  }
}

export const realtimeHub = new RealtimeHub();
