import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@tiksync/shared';

const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL as string | undefined) || undefined;

export type TypedClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socketInstance: TypedClientSocket | null = null;
let currentToken: string | null = null;

/**
 * Conecta (o reutiliza) la instancia autenticada de Socket.IO usando el JWT del usuario.
 */
export function connectSocket(token: string): TypedClientSocket {
  if (socketInstance && currentToken === token) {
    if (!socketInstance.connected) {
      socketInstance.connect();
    }
    return socketInstance;
  }

  disconnectSocket();
  currentToken = token;
  socketInstance = io(SOCKET_URL, {
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
    auth: { token },
  });

  return socketInstance;
}

/**
 * Cierra la conexión Socket.IO al cerrar sesión o cambiar de usuario.
 */
export function disconnectSocket(): void {
  if (socketInstance) {
    socketInstance.removeAllListeners();
    socketInstance.disconnect();
    socketInstance = null;
  }
  currentToken = null;
}
