import crypto from 'node:crypto';
import type { User as PrismaUser } from '@prisma/client';
import {
  ControlEvent,
  TikTokLiveConnection,
  UserOfflineError,
  WebcastEvent,
  type TikTokLiveConstructorConnectionOptions,
  type User as TikTokSender,
  type WebcastChatMessage,
  type WebcastGiftMessage,
  type WebcastLikeMessage,
  type WebcastMemberMessage,
  type WebcastRoomUserSeqMessage,
  type WebcastSocialMessage,
} from 'tiktok-live-connector';
import type { InteractionState, LiveSessionState } from '@tiksync/shared';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { realtimeHub } from '../realtime/socket.js';
import { AppError } from '../utils/errors.js';
import { eventProcessorService } from './eventProcessor.js';
import { giftCatalogService } from './giftCatalogService.js';
import { sessionStateService } from './sessionState.js';

const BASE_RECONNECT_DELAY_MS = 2_000;
const MAX_RECONNECT_DELAY_MS = 60_000;
const MAX_RECONNECT_ATTEMPTS = 10;

interface ExtractedSender {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

interface StreamerLiveHandle {
  connection: TikTokLiveConnection | null;
  targetUsername: string | null;
  targetGameId: string | null;
  targetRobloxUsername: string | null;
  countryCode: string | null;
  manualDisconnect: boolean;
  reconnectAttempts: number;
  reconnectTimer: NodeJS.Timeout | null;
}

function extractAvatarUrl(user: TikTokSender | undefined): string | null {
  if (!user || typeof user !== 'object') return null;
  const record = user as unknown as Record<string, unknown>;
  for (const key of ['avatarThumb', 'avatarMedium', 'profilePicture']) {
    const candidate = record[key];
    if (candidate && typeof candidate === 'object') {
      const imgObj = candidate as { urlList?: unknown; url?: unknown };
      if (Array.isArray(imgObj.urlList) && typeof imgObj.urlList[0] === 'string') {
        return imgObj.urlList[0];
      }
      if (Array.isArray(imgObj.url) && typeof imgObj.url[0] === 'string') {
        return imgObj.url[0];
      }
    }
  }
  return null;
}

function extractSender(user: TikTokSender | undefined): ExtractedSender {
  const username = user?.displayId?.trim() || user?.nickname?.trim() || 'anonimo';
  const displayName = user?.nickname?.trim() || username;
  const userId = user?.id?.trim() || username;
  const avatarUrl = extractAvatarUrl(user);
  return { userId, username, displayName, avatarUrl };
}

function parsePositiveInt(raw: string | number | undefined, fallback = 0): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.floor(raw));
  }
  if (typeof raw === 'string') {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return fallback;
}

function formatTikTokErrorMessage(error: unknown, username: string): string {
  if (error instanceof UserOfflineError) {
    return `El usuario @${username} no está transmitiendo en vivo actualmente.`;
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return `No se pudo conectar al live de @${username}.`;
}

/**
 * Servicio TikTokManager Multi-Streamer:
 * - Administra conexiones simultáneas e independientes indexadas por `userId`.
 * - Maneja reconexión con backoff exponencial por streamer.
 * - Refresca automáticamente la caché regional de regalos (>24h) al conectar.
 * - Permite desconectar instantáneamente a un usuario cuando un Administrador lo inhabilita.
 */
export class TikTokManager {
  private readonly handles = new Map<string, StreamerLiveHandle>();

  private getOrCreateHandle(userId: string): StreamerLiveHandle {
    let handle = this.handles.get(userId);
    if (!handle) {
      handle = {
        connection: null,
        targetUsername: null,
        targetGameId: null,
        targetRobloxUsername: null,
        countryCode: null,
        manualDisconnect: false,
        reconnectAttempts: 0,
        reconnectTimer: null,
      };
      this.handles.set(userId, handle);
    }
    return handle;
  }

  public getActiveConnection(userId: string): TikTokLiveConnection | null {
    return this.handles.get(userId)?.connection ?? null;
  }

  /**
   * Busca una conexión activa de cualquier streamer en la misma región/país
   * para poder consultar regalos oficiales sin molestar a cuentas offline.
   */
  public findActiveConnectionByCountry(countryCode: string): TikTokLiveConnection | null {
    const normalized = countryCode.trim().toUpperCase();
    for (const handle of this.handles.values()) {
      if (
        handle.connection &&
        handle.connection.isConnected &&
        handle.connection.roomId &&
        (handle.countryCode ?? 'VE').toUpperCase() === normalized
      ) {
        return handle.connection;
      }
    }
    // Como segundo recurso, cualquier conexión en vivo activa en el servidor
    for (const handle of this.handles.values()) {
      if (handle.connection && handle.connection.isConnected && handle.connection.roomId) {
        return handle.connection;
      }
    }
    return null;
  }

  /**
   * Conecta dinámicamente a la transmisión de TikTok Live de un streamer específico.
   */
  public async connect(
    streamer: Pick<PrismaUser, 'id' | 'isActive' | 'robloxUsername' | 'countryCode'>,
    rawUsername: string,
    gameId: string,
  ): Promise<LiveSessionState> {
    if (!streamer.isActive) {
      throw new AppError(403, 'Tu cuenta está inhabilitada.', 'ACCOUNT_DISABLED');
    }

    const username = rawUsername.trim().replace(/^@+/, '');
    if (!username) {
      throw new AppError(
        400,
        'Debes indicar un nombre de usuario de TikTok válido.',
        'INVALID_USERNAME',
      );
    }

    const game = await prisma.game.findUnique({ where: { id: gameId } });
    if (!game) {
      throw new AppError(404, 'El juego seleccionado no existe.', 'GAME_NOT_FOUND');
    }
    if (!game.isActive) {
      throw new AppError(
        409,
        'El juego seleccionado está deshabilitado por el administrador.',
        'GAME_INACTIVE',
      );
    }

    const handle = this.getOrCreateHandle(streamer.id);
    await this.teardownConnection(handle, true);
    eventProcessorService.resetSessionTrackers(streamer.id);

    handle.targetUsername = username;
    handle.targetGameId = game.id;
    handle.targetRobloxUsername = streamer.robloxUsername?.trim() || null;
    handle.countryCode = streamer.countryCode;
    handle.manualDisconnect = false;
    handle.reconnectAttempts = 0;

    sessionStateService.setActiveGameId(streamer.id, game.id);
    if (sessionStateService.getState(streamer.id).interactionState === 'STOPPED') {
      sessionStateService.setInteractionState(streamer.id, 'RUNNING');
    }
    sessionStateService.updateTikTokState(streamer.id, {
      tiktokUsername: username,
      robloxUsername: handle.targetRobloxUsername,
      connectionStatus: 'CONNECTING',
      viewerCount: 0,
      totalLikes: 0,
      lastError: null,
    });

    try {
      await this.openConnection(streamer.id, handle, username, game.id);
      return sessionStateService.getState(streamer.id);
    } catch (error: unknown) {
      const message = formatTikTokErrorMessage(error, username);
      await this.teardownConnection(handle, true);
      handle.targetUsername = null;
      handle.targetGameId = null;

      sessionStateService.updateTikTokState(streamer.id, {
        connectionStatus: 'ERROR',
        lastError: message,
      });
      realtimeHub.emitTikTokError(streamer.id, message);

      const statusCode = error instanceof UserOfflineError ? 409 : 502;
      throw new AppError(statusCode, message, 'TIKTOK_CONNECT_FAILED');
    }
  }

  /**
   * Desconecta la transmisión activa de un streamer específico.
   */
  public async disconnectUser(userId: string, reason?: string): Promise<LiveSessionState> {
    const handle = this.getOrCreateHandle(userId);
    handle.manualDisconnect = true;
    this.clearReconnectTimer(handle);
    handle.targetUsername = null;
    handle.targetGameId = null;
    handle.reconnectAttempts = 0;

    await this.teardownConnection(handle, true);
    eventProcessorService.resetSessionTrackers(userId);

    return sessionStateService.updateTikTokState(userId, {
      tiktokUsername: null,
      connectionStatus: 'DISCONNECTED',
      viewerCount: 0,
      totalLikes: 0,
      lastError: reason ?? null,
    });
  }

  /**
   * Desconecta todas las sesiones activas (usado en apagado limpio del servidor).
   */
  public async disconnectAll(): Promise<void> {
    const userIds = Array.from(this.handles.keys());
    await Promise.all(userIds.map((uid) => this.disconnectUser(uid)));
  }

  /**
   * Actualiza el `robloxUsername` objetivo en caliente si el streamer edita su perfil.
   */
  public updateStreamerProfileCache(
    userId: string,
    robloxUsername: string | null,
    countryCode: string | null,
  ): void {
    const handle = this.handles.get(userId);
    if (handle) {
      handle.targetRobloxUsername = robloxUsername?.trim() || null;
      handle.countryCode = countryCode;
    }
    sessionStateService.updateTikTokState(userId, {
      robloxUsername: robloxUsername?.trim() || null,
    });
  }

  /**
   * Cambia el estado de interacción de un streamer (RUNNING | PAUSED | STOPPED).
   */
  public async handleInteractionStateChange(
    userId: string,
    nextState: InteractionState,
  ): Promise<LiveSessionState> {
    sessionStateService.setInteractionState(userId, nextState);
    const handle = this.handles.get(userId);

    if (nextState === 'STOPPED' && handle && (handle.connection || handle.reconnectTimer)) {
      await this.disconnectUser(userId);
    }

    return sessionStateService.getState(userId);
  }

  public computeBackoffDelayMs(attempt: number): number {
    const exponential = BASE_RECONNECT_DELAY_MS * Math.pow(2, Math.max(0, attempt - 1));
    const capped = Math.min(exponential, MAX_RECONNECT_DELAY_MS);
    const jitter = Math.floor(Math.random() * 500);
    return capped + jitter;
  }

  private async openConnection(
    userId: string,
    handle: StreamerLiveHandle,
    username: string,
    gameId: string,
  ): Promise<void> {
    const options: TikTokLiveConstructorConnectionOptions = {
      processInitialData: false,
      fetchRoomInfoOnConnect: true,
      enableExtendedGiftInfo: true,
      ...(env.TIKTOK_SIGN_API_KEY ? { signApiKey: env.TIKTOK_SIGN_API_KEY } : {}),
    };

    const conn = new TikTokLiveConnection(username, options);
    handle.connection = conn;

    this.attachListeners(userId, handle, conn, username, gameId);
    await conn.connect();
  }

  private attachListeners(
    userId: string,
    handle: StreamerLiveHandle,
    conn: TikTokLiveConnection,
    username: string,
    gameId: string,
  ): void {
    conn.on(ControlEvent.CONNECTED, () => {
      if (handle.connection !== conn) return;
      handle.reconnectAttempts = 0;
      this.clearReconnectTimer(handle);

      console.log(`[TikTokManager] Usuario ${userId} conectado a @${username} (juego ${gameId}).`);
      sessionStateService.updateTikTokState(userId, {
        tiktokUsername: username,
        connectionStatus: 'CONNECTED',
        lastError: null,
      });

      // Refrescar caché regional de regalos si supera las 24 horas (sin bloquear el stream)
      void giftCatalogService
        .syncGiftsForUser({
          user: {
            id: userId,
            tiktokUsername: username,
            countryCode: handle.countryCode,
          },
          activeConnection: conn,
          force: false,
        })
        .catch((err: unknown) => {
          console.warn(`[TikTokManager] No se pudo refrescar caché de regalos:`, err);
        });
    });

    conn.on(ControlEvent.DISCONNECTED, (info) => {
      if (handle.connection !== conn) return;
      console.warn(
        `[TikTokManager] Usuario ${userId} desconectado de @${username} (código ${info.code}: ${info.reason ?? 'sin detalle'}).`,
      );

      if (
        handle.manualDisconnect ||
        sessionStateService.getState(userId).interactionState === 'STOPPED'
      ) {
        sessionStateService.updateTikTokState(userId, {
          connectionStatus: 'DISCONNECTED',
        });
        return;
      }

      this.scheduleReconnect(userId, handle);
    });

    conn.on(ControlEvent.ERROR, (error: unknown) => {
      if (handle.connection !== conn) return;
      const message = formatTikTokErrorMessage(error, username);
      console.error(`[TikTokManager] Error en conexión @${username} (${userId}):`, error);
      sessionStateService.updateTikTokState(userId, { lastError: message });
      realtimeHub.emitTikTokError(userId, message);
    });

    conn.on(WebcastEvent.STREAM_END, () => {
      if (handle.connection !== conn) return;
      const msg = `La transmisión en vivo de @${username} ha finalizado.`;
      console.log(`[TikTokManager] ${msg}`);
      realtimeHub.emitTikTokError(userId, msg);
      void this.disconnectUser(userId, msg);
    });

    conn.on(WebcastEvent.ROOM_USER, (data: WebcastRoomUserSeqMessage) => {
      if (handle.connection !== conn) return;
      const viewers = parsePositiveInt(data.total, 0);
      sessionStateService.updateTikTokState(userId, { viewerCount: viewers });
    });

    conn.on(WebcastEvent.GIFT, (data: WebcastGiftMessage) => {
      if (handle.connection !== conn) return;
      void this.handleGiftMessage(userId, handle, data, gameId);
    });

    conn.on(WebcastEvent.LIKE, (data: WebcastLikeMessage) => {
      if (handle.connection !== conn) return;
      void this.handleLikeMessage(userId, handle, data, gameId);
    });

    conn.on(WebcastEvent.CHAT, (data: WebcastChatMessage) => {
      if (handle.connection !== conn) return;
      void this.handleChatMessage(userId, handle, data, gameId);
    });

    conn.on(WebcastEvent.FOLLOW, (data: WebcastSocialMessage) => {
      if (handle.connection !== conn) return;
      void this.handleSocialEvent(userId, handle, 'FOLLOW', data, gameId);
    });

    conn.on(WebcastEvent.SHARE, (data: WebcastSocialMessage) => {
      if (handle.connection !== conn) return;
      void this.handleSocialEvent(userId, handle, 'SHARE', data, gameId);
    });

    conn.on(WebcastEvent.MEMBER, (data: WebcastMemberMessage) => {
      if (handle.connection !== conn) return;
      void this.handleMemberJoin(userId, handle, data, gameId);
    });
  }

  private async handleGiftMessage(
    streamerUserId: string,
    handle: StreamerLiveHandle,
    data: WebcastGiftMessage,
    fallbackGameId: string,
  ): Promise<void> {
    try {
      const sender = extractSender(data.user);
      const giftId = parsePositiveInt(data.giftId, 0);
      const giftName = data.gift?.name?.trim() || `Regalo #${giftId}`;
      const giftType = data.gift?.type ?? (data.gift?.combo ? 1 : 0);
      const coinValue = data.gift?.diamondCount ?? 0;
      const repeatCount = Math.max(1, data.repeatCount || data.comboCount || 1);
      const repeatEnd = Boolean(data.repeatEnd);
      const groupId = data.groupId || '0';
      const giftImageUrl = data.gift?.image?.urlList?.[0] ?? null;

      await eventProcessorService.processGiftFromTikTok({
        streamerUserId,
        targetRobloxUsername: handle.targetRobloxUsername,
        gameId: this.getCurrentGameId(streamerUserId, handle, fallbackGameId),
        senderUserId: sender.userId,
        tiktokUser: sender.username,
        tiktokDisplayName: sender.displayName,
        tiktokAvatarUrl: sender.avatarUrl,
        giftId,
        giftName,
        giftImageUrl,
        giftType,
        coinValue,
        repeatCount,
        repeatEnd,
        groupId,
      });
    } catch (error: unknown) {
      console.error('[TikTokManager] Error al procesar regalo:', error);
    }
  }

  private async handleLikeMessage(
    streamerUserId: string,
    handle: StreamerLiveHandle,
    data: WebcastLikeMessage,
    fallbackGameId: string,
  ): Promise<void> {
    try {
      const sender = extractSender(data.user);
      const likeCount = Math.max(1, data.count || 1);
      const totalRoomLikes = parsePositiveInt(data.total, 0);

      await eventProcessorService.processLikesFromTikTok({
        streamerUserId,
        targetRobloxUsername: handle.targetRobloxUsername,
        gameId: this.getCurrentGameId(streamerUserId, handle, fallbackGameId),
        tiktokUser: sender.username,
        tiktokDisplayName: sender.displayName,
        tiktokAvatarUrl: sender.avatarUrl,
        likeCount,
        totalRoomLikes: totalRoomLikes > 0 ? totalRoomLikes : undefined,
      });
    } catch (error: unknown) {
      console.error('[TikTokManager] Error al procesar likes:', error);
    }
  }

  private async handleChatMessage(
    streamerUserId: string,
    handle: StreamerLiveHandle,
    data: WebcastChatMessage,
    fallbackGameId: string,
  ): Promise<void> {
    try {
      const content = data.content?.trim();
      if (!content) return;

      const sender = extractSender(data.user);
      const currentGameId = this.getCurrentGameId(streamerUserId, handle, fallbackGameId);

      // Reenviar comentarios en tiempo real a la sala del juego web activo cuando las interacciones estén en marcha
      if (sessionStateService.getState(streamerUserId).interactionState === 'RUNNING') {
        await realtimeHub.emitWebGameChat(streamerUserId, currentGameId, {
          id: crypto.randomUUID(),
          gameId: currentGameId,
          userId: streamerUserId,
          tiktokUser: sender.username,
          tiktokDisplayName: sender.displayName,
          avatarUrl: sender.avatarUrl,
          comment: content,
          isSimulated: false,
          createdAt: new Date().toISOString(),
        });
      }

      await eventProcessorService.processIncomingEvent({
        streamerUserId,
        targetRobloxUsername: handle.targetRobloxUsername,
        gameId: currentGameId,
        eventType: 'CHAT_COMMAND',
        tiktokUser: sender.username,
        tiktokDisplayName: sender.displayName,
        tiktokAvatarUrl: sender.avatarUrl,
        comment: content,
        isSimulated: false,
      });
    } catch (error: unknown) {
      console.error('[TikTokManager] Error al procesar mensaje de chat:', error);
    }
  }

  private async handleSocialEvent(
    streamerUserId: string,
    handle: StreamerLiveHandle,
    eventType: 'FOLLOW' | 'SHARE',
    data: WebcastSocialMessage,
    fallbackGameId: string,
  ): Promise<void> {
    try {
      const sender = extractSender(data.user);
      await eventProcessorService.processIncomingEvent({
        streamerUserId,
        targetRobloxUsername: handle.targetRobloxUsername,
        gameId: this.getCurrentGameId(streamerUserId, handle, fallbackGameId),
        eventType,
        tiktokUser: sender.username,
        tiktokDisplayName: sender.displayName,
        tiktokAvatarUrl: sender.avatarUrl,
        isSimulated: false,
      });
    } catch (error: unknown) {
      console.error(`[TikTokManager] Error al procesar evento ${eventType}:`, error);
    }
  }

  private async handleMemberJoin(
    streamerUserId: string,
    handle: StreamerLiveHandle,
    data: WebcastMemberMessage,
    fallbackGameId: string,
  ): Promise<void> {
    try {
      const sender = extractSender(data.user);
      await eventProcessorService.processIncomingEvent({
        streamerUserId,
        targetRobloxUsername: handle.targetRobloxUsername,
        gameId: this.getCurrentGameId(streamerUserId, handle, fallbackGameId),
        eventType: 'JOIN',
        tiktokUser: sender.username,
        tiktokDisplayName: sender.displayName,
        tiktokAvatarUrl: sender.avatarUrl,
        isSimulated: false,
      });
    } catch (error: unknown) {
      console.error('[TikTokManager] Error al procesar ingreso de espectador (JOIN):', error);
    }
  }

  private getCurrentGameId(
    userId: string,
    handle: StreamerLiveHandle,
    fallbackGameId: string,
  ): string {
    return sessionStateService.getState(userId).activeGameId ?? handle.targetGameId ?? fallbackGameId;
  }

  private scheduleReconnect(userId: string, handle: StreamerLiveHandle): void {
    if (handle.manualDisconnect || !handle.targetUsername || !handle.targetGameId) {
      return;
    }

    if (handle.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      const msg = `Se agotaron los ${MAX_RECONNECT_ATTEMPTS} intentos de reconexión automática a @${handle.targetUsername}.`;
      console.error(`[TikTokManager] ${msg}`);
      realtimeHub.emitTikTokError(userId, msg);
      sessionStateService.updateTikTokState(userId, {
        connectionStatus: 'ERROR',
        lastError: msg,
      });
      return;
    }

    handle.reconnectAttempts += 1;
    const delayMs = this.computeBackoffDelayMs(handle.reconnectAttempts);
    const username = handle.targetUsername;
    const gameId = handle.targetGameId;

    sessionStateService.updateTikTokState(userId, {
      connectionStatus: 'RECONNECTING',
      lastError: `Reconectando a @${username} (intento ${handle.reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})...`,
    });

    this.clearReconnectTimer(handle);
    handle.reconnectTimer = setTimeout(() => {
      handle.reconnectTimer = null;
      void this.attemptReconnect(userId, handle, username, gameId);
    }, delayMs);
  }

  private async attemptReconnect(
    userId: string,
    handle: StreamerLiveHandle,
    username: string,
    gameId: string,
  ): Promise<void> {
    if (
      handle.manualDisconnect ||
      sessionStateService.getState(userId).interactionState === 'STOPPED'
    ) {
      return;
    }

    // Comprobar que el usuario siga activo antes de reconectar
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { isActive: true },
    });
    if (!user || !user.isActive) {
      await this.disconnectUser(userId, 'Cuenta inhabilitada por un administrador.');
      return;
    }

    await this.teardownConnection(handle, false);

    try {
      await this.openConnection(userId, handle, username, gameId);
    } catch (error: unknown) {
      const message = formatTikTokErrorMessage(error, username);
      realtimeHub.emitTikTokError(userId, message);

      if (error instanceof UserOfflineError) {
        await this.disconnectUser(userId, message);
        return;
      }

      this.scheduleReconnect(userId, handle);
    }
  }

  private clearReconnectTimer(handle: StreamerLiveHandle): void {
    if (handle.reconnectTimer) {
      clearTimeout(handle.reconnectTimer);
      handle.reconnectTimer = null;
    }
  }

  private async teardownConnection(
    handle: StreamerLiveHandle,
    removeListeners: boolean,
  ): Promise<void> {
    const conn = handle.connection;
    handle.connection = null;

    if (!conn) {
      return;
    }

    if (removeListeners) {
      conn.removeAllListeners();
    }

    try {
      await conn.disconnect();
    } catch {
      // Ignorar errores al cerrar una conexión ya cerrada
    }
  }
}

export const tiktokManager = new TikTokManager();
